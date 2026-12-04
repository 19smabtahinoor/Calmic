<#
.SYNOPSIS
  Installs, removes or checks the Calmic Audio driver ("Calmic Microphone" + "Calmic Input").

.DESCRIPTION
  Calmic Audio is a root-enumerated virtual device, so installing it takes two steps that
  pnputil alone cannot do: create the ROOT\CalmicAudio device node, then install the driver
  on it. This script does both with the same Windows SetupAPI calls Microsoft's devcon tool
  uses. It must run elevated and as a 64-bit process.

  Exit codes: 0 success, 1 failure, 2 not elevated, 3 driver files missing, 4 unsupported OS,
              5 installed but Windows asks for a restart, 6 Windows blocked the driver because
              Microsoft hasn't signed it.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File install-driver.ps1 -Action install
  powershell -ExecutionPolicy Bypass -File install-driver.ps1 -Action uninstall
  powershell -ExecutionPolicy Bypass -File install-driver.ps1 -Action status
#>
param(
    [ValidateSet('install', 'uninstall', 'status')]
    [string] $Action = 'status',

    # Folder with CalmicAudio.inf, CalmicAudio.sys and CalmicAudio.cat.
    [string] $DriverDir = (Join-Path $PSScriptRoot 'package')
)

$ErrorActionPreference = 'Stop'
$HardwareId = 'ROOT\CalmicAudio'
$InfName = 'CalmicAudio.inf'

# Every message is also logged, so a failure shown in the app can be explained afterwards.
$LogFile = Join-Path $env:ProgramData 'Calmic\driver-setup.log'
function Write-Result([string] $message) {
    Write-Output "[calmic-driver] $message"
    try {
        New-Item -ItemType Directory -Force -Path (Split-Path $LogFile) | Out-Null
        Add-Content -Path $LogFile -Value "$(Get-Date -Format s) ${Action}: $message"
    } catch { }
}

Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;

public static class CalmicSetupApi
{
    const int DICD_GENERATE_ID = 0x1;
    const int SPDRP_HARDWAREID = 0x1;
    const int DIF_REGISTERDEVICE = 0x19;
    const int INSTALLFLAG_FORCE = 0x1;

    [StructLayout(LayoutKind.Sequential)]
    struct SP_DEVINFO_DATA
    {
        public int cbSize;
        public Guid ClassGuid;
        public int DevInst;
        public IntPtr Reserved;
    }

    [DllImport("setupapi.dll", SetLastError = true)]
    static extern IntPtr SetupDiCreateDeviceInfoList(ref Guid classGuid, IntPtr hwndParent);

    [DllImport("setupapi.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern bool SetupDiCreateDeviceInfoW(IntPtr deviceInfoSet, string deviceName, ref Guid classGuid,
        string deviceDescription, IntPtr hwndParent, int creationFlags, ref SP_DEVINFO_DATA deviceInfoData);

    [DllImport("setupapi.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern bool SetupDiSetDeviceRegistryPropertyW(IntPtr deviceInfoSet, ref SP_DEVINFO_DATA deviceInfoData,
        int property, byte[] propertyBuffer, int propertyBufferSize);

    [DllImport("setupapi.dll", SetLastError = true)]
    static extern bool SetupDiCallClassInstaller(int installFunction, IntPtr deviceInfoSet, ref SP_DEVINFO_DATA deviceInfoData);

    [DllImport("setupapi.dll", SetLastError = true)]
    static extern bool SetupDiDestroyDeviceInfoList(IntPtr deviceInfoSet);

    [DllImport("newdev.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern bool UpdateDriverForPlugAndPlayDevicesW(IntPtr hwndParent, string hardwareId, string fullInfPath,
        int installFlags, out bool rebootRequired);

    // Creates the ROOT\CalmicAudio device node (like "devcon install", first half).
    public static void CreateRootDevice(string hardwareId)
    {
        Guid mediaClass = new Guid("4d36e96c-e325-11ce-bfc1-08002be10318");
        IntPtr set = SetupDiCreateDeviceInfoList(ref mediaClass, IntPtr.Zero);
        if (set == new IntPtr(-1)) throw new Win32Exception(Marshal.GetLastWin32Error());
        try
        {
            SP_DEVINFO_DATA data = new SP_DEVINFO_DATA();
            data.cbSize = Marshal.SizeOf(typeof(SP_DEVINFO_DATA));
            if (!SetupDiCreateDeviceInfoW(set, "MEDIA", ref mediaClass, null, IntPtr.Zero, DICD_GENERATE_ID, ref data))
                throw new Win32Exception(Marshal.GetLastWin32Error());

            // REG_MULTI_SZ: the ID, then an empty string.
            byte[] ids = System.Text.Encoding.Unicode.GetBytes(hardwareId + "\0\0");
            if (!SetupDiSetDeviceRegistryPropertyW(set, ref data, SPDRP_HARDWAREID, ids, ids.Length))
                throw new Win32Exception(Marshal.GetLastWin32Error());

            if (!SetupDiCallClassInstaller(DIF_REGISTERDEVICE, set, ref data))
                throw new Win32Exception(Marshal.GetLastWin32Error());
        }
        finally
        {
            SetupDiDestroyDeviceInfoList(set);
        }
    }

    // Installs the driver on every device with this hardware ID (second half).
    public static bool InstallDriver(string hardwareId, string infPath)
    {
        bool reboot;
        if (!UpdateDriverForPlugAndPlayDevicesW(IntPtr.Zero, hardwareId, infPath, INSTALLFLAG_FORCE, out reboot))
            throw new Win32Exception(Marshal.GetLastWin32Error());
        return reboot;
    }
}
'@

function Test-Admin {
    $id = [Security.Principal.WindowsIdentity]::GetCurrent()
    return (New-Object Security.Principal.WindowsPrincipal $id).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Get-CalmicDevices {
    # Every device with Calmic's hardware ID, of any class (one without a driver has none),
    # including devices that are installed but not present.
    Get-PnpDevice -ErrorAction SilentlyContinue | Where-Object { $_.HardwareID -contains $HardwareId }
}

function Remove-CalmicDevices {
    foreach ($device in @(Get-CalmicDevices)) {
        Write-Result "removing device $($device.InstanceId)"
        pnputil /remove-device "$($device.InstanceId)" | Out-Null
    }
}

function Get-CalmicDriverPackages {
    # Published names (oemNN.inf) of every Calmic driver package in the driver store.
    $packages = @()
    $current = $null
    foreach ($line in (pnputil /enum-drivers)) {
        if ($line -match '^\s*Published Name\s*:\s*(oem\d+\.inf)') { $current = $Matches[1] }
        elseif ($line -match '^\s*Original Name\s*:\s*(.+)$' -and $current) {
            if ($Matches[1].Trim() -ieq $InfName) { $packages += $current }
            $current = $null
        }
    }
    return $packages
}

function Invoke-Status {
    $devices = @(Get-CalmicDevices)
    $working = @($devices | Where-Object { $_.Status -eq 'OK' })
    if ($working.Count -gt 0) { Write-Result 'installed'; exit 0 }
    if ($devices.Count -gt 0) { Write-Result "present but not working ($($devices[0].Status))"; exit 1 }
    Write-Result 'not installed'
    exit 1
}

function Invoke-Install {
    if (-not [Environment]::Is64BitProcess) { Write-Result 'must run as a 64-bit process'; exit 1 }
    if ($env:PROCESSOR_ARCHITECTURE -ne 'AMD64') { Write-Result "unsupported CPU: $env:PROCESSOR_ARCHITECTURE"; exit 4 }
    if ([Environment]::OSVersion.Version.Build -lt 19041) { Write-Result 'needs Windows 10 version 2004 or newer'; exit 4 }
    if (-not (Test-Admin)) { Write-Result 'needs administrator rights'; exit 2 }

    $inf = Join-Path $DriverDir $InfName
    foreach ($file in @($InfName, 'CalmicAudio.sys', 'CalmicAudio.cat')) {
        if (-not (Test-Path (Join-Path $DriverDir $file))) { Write-Result "missing $file in $DriverDir"; exit 3 }
    }

    # Windows only installs a driver whose signature it trusts: one signed by Microsoft, or a
    # test-signed one whose test certificate is trusted (test-mode.ps1). Checking first means
    # nothing on the PC is changed when Windows would refuse the driver anyway.
    $signature = Get-AuthenticodeSignature (Join-Path $DriverDir 'CalmicAudio.cat')
    if ($signature.Status -ne 'Valid') {
        Write-Result "Windows does not trust the driver signature ($($signature.Status), $($signature.SignerCertificate.Subject)): it is not signed by Microsoft"
        Remove-CalmicDevices # leftovers from earlier failed attempts
        exit 6
    }

    # More than one device means leftovers from failed attempts: the driver would go on each of
    # them, giving several Calmic microphones. Start again from one.
    if (@(Get-CalmicDevices).Count -gt 1) { Remove-CalmicDevices }
    $hadDevice = @(Get-CalmicDevices).Count -gt 0
    try {
        if (-not $hadDevice) {
            Write-Result 'creating the Calmic Audio device'
            [CalmicSetupApi]::CreateRootDevice($HardwareId)
        }
        Write-Result 'installing the driver'
        $reboot = [CalmicSetupApi]::InstallDriver($HardwareId, (Resolve-Path $inf).Path)
    } catch {
        $ex = $_.Exception
        if ($ex.InnerException) { $ex = $ex.InnerException }
        Write-Result ('failed: {0} (0x{1:X8})' -f $ex.Message, $ex.NativeErrorCode)
        # Don't leave an empty "Calmic Audio" device behind.
        if (-not $hadDevice) { Remove-CalmicDevices }
        # 0x800B0109 untrusted root, 0x800B0100 no signature, 0xE0000242 publisher not trusted.
        if (@(-2146762487, -2146762496, -536870334) -contains $ex.NativeErrorCode) { exit 6 }
        exit 1
    }

    # Problem code 52 (CM_PROB_UNSIGNED_DRIVER): the driver is installed but Windows won't load it,
    # for example a test-signed driver with its certificate trusted but test mode off.
    foreach ($device in @(Get-CalmicDevices)) {
        $problem = (Get-PnpDeviceProperty -InstanceId $device.InstanceId -KeyName 'DEVPKEY_Device_ProblemCode' -ErrorAction SilentlyContinue).Data
        if ($problem -eq 52) { Write-Result 'Windows blocked the driver: it is not signed by Microsoft'; exit 6 }
    }
    if ($reboot) { Write-Result 'installed, restart required'; exit 5 }
    Write-Result 'installed'
    exit 0
}

function Invoke-Uninstall {
    if (-not (Test-Admin)) { Write-Result 'needs administrator rights'; exit 2 }

    Remove-CalmicDevices
    foreach ($package in @(Get-CalmicDriverPackages)) {
        Write-Result "removing driver package $package"
        pnputil /delete-driver $package /uninstall /force | Out-Null
    }
    Write-Result 'removed'
    exit 0
}

try {
    switch ($Action) {
        'install' { Invoke-Install }
        'uninstall' { Invoke-Uninstall }
        default { Invoke-Status }
    }
} catch {
    Write-Result "failed: $($_.Exception.Message)"
    exit 1
}
