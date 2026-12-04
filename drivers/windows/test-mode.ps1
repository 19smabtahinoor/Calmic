<#
.SYNOPSIS
  Lets THIS PC load the test-signed Calmic Microphone driver (for development and testing only).

.DESCRIPTION
  Until Microsoft signs the driver, Windows only loads the test-signed build when:
    1. Secure Boot is off (a firmware/BIOS setting; this script only checks it),
    2. Windows test mode is on (bcdedit /set testsigning on), and
    3. the WDK test certificate that signed CalmicAudio.cat is trusted.
  "-Action on" does 2 and 3, "-Action off" undoes them. Restart afterwards either way.
  Windows shows a "Test Mode" watermark on the desktop while test mode is on.

  If BitLocker protects C:, it is suspended for one restart first, so changing the boot settings
  doesn't make Windows ask for the BitLocker recovery key.

  Never ask users to do this: real releases need the Microsoft-signed driver (see drivers/README.md).

.EXAMPLE
  Run in PowerShell opened with "Run as administrator":
  powershell -ExecutionPolicy Bypass -File drivers\windows\test-mode.ps1 -Action on
  powershell -ExecutionPolicy Bypass -File drivers\windows\test-mode.ps1 -Action off
#>
param(
    [Parameter(Mandatory)]
    [ValidateSet('on', 'off')]
    [string] $Action,

    # The signed catalog whose certificate should be trusted.
    [string] $Catalog = (Join-Path $PSScriptRoot 'package-testsigned\CalmicAudio.cat')
)

$ErrorActionPreference = 'Stop'

$id = [Security.Principal.WindowsIdentity]::GetCurrent()
if (-not (New-Object Security.Principal.WindowsPrincipal $id).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Run this from PowerShell opened with "Run as administrator".'
}

$secureBoot = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\SecureBoot\State' -ErrorAction SilentlyContinue).UEFISecureBootEnabled
if ($Action -eq 'on' -and $secureBoot -eq 1) {
    throw 'Secure Boot is on. Windows ignores test mode while it is on: turn it off in your PC''s firmware (BIOS) settings first.'
}

if (-not (Test-Path $Catalog)) { throw "Not found: $Catalog. Build the driver first (npm run driver:win)." }
$cert = (Get-AuthenticodeSignature $Catalog).SignerCertificate
if (-not $cert) { throw "$Catalog has no signature." }

# Suspend BitLocker for one restart, so the boot change doesn't ask for the recovery key.
$bitlocker = Get-BitLockerVolume -MountPoint $env:SystemDrive -ErrorAction SilentlyContinue
if ($bitlocker -and $bitlocker.ProtectionStatus -eq 'On') {
    Suspend-BitLocker -MountPoint $env:SystemDrive -RebootCount 1 | Out-Null
    Write-Output 'BitLocker is paused until the next restart.'
}

$stores = 'Cert:\LocalMachine\Root', 'Cert:\LocalMachine\TrustedPublisher'
if ($Action -eq 'on') {
    $file = Join-Path $env:TEMP 'calmic-test-cert.cer'
    [IO.File]::WriteAllBytes($file, $cert.Export('Cert'))
    foreach ($store in $stores) { Import-Certificate -FilePath $file -CertStoreLocation $store | Out-Null }
    Remove-Item $file
    Write-Output "Trusted the test certificate $($cert.Subject)."
    bcdedit /set testsigning on | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "bcdedit failed (exit code $LASTEXITCODE)." }
    Write-Output 'Test mode is on. Restart the PC, then open Calmic and choose Install Calmic Microphone.'
} else {
    foreach ($store in $stores) { Get-ChildItem $store | Where-Object Thumbprint -eq $cert.Thumbprint | Remove-Item }
    bcdedit /set testsigning off | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "bcdedit failed (exit code $LASTEXITCODE)." }
    Write-Output 'Test mode is off and the test certificate is no longer trusted. Restart the PC.'
}
