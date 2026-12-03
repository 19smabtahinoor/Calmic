<#
.SYNOPSIS
  Packs the built driver into an EV-signed CAB for Microsoft attestation signing.

.DESCRIPTION
  1. Run build-driver.ps1 first.
  2. Run this script with your EV code-signing certificate available (USB token or cloud HSM).
  3. Upload drivers\windows\CalmicAudio.cab in Partner Center (Hardware > Submit new hardware),
     choosing the Windows 10 and Windows 11 x64 signatures.
  4. Download the signed result and replace the files in drivers\windows\package.
  See SIGNING.md for the full walkthrough.

.PARAMETER CertificateThumbprint
  Thumbprint of the EV certificate in your certificate store (signtool /sha1).
#>
param(
    [Parameter(Mandatory = $true)]
    [string] $CertificateThumbprint,
    [string] $TimestampUrl = 'http://timestamp.digicert.com'
)

$ErrorActionPreference = 'Stop'
$package = Join-Path $PSScriptRoot 'package-testsigned'
$cab = Join-Path $PSScriptRoot 'CalmicAudio.cab'
$ddf = Join-Path $env:TEMP 'CalmicAudio.ddf'

foreach ($file in 'CalmicAudio.inf', 'CalmicAudio.sys') {
    if (-not (Test-Path (Join-Path $package $file))) { throw "Missing $file. Run build-driver.ps1 first." }
}

# The CAB must contain a folder with the driver files.
@"
.OPTION EXPLICIT
.Set CabinetFileCountThreshold=0
.Set FolderFileCountThreshold=0
.Set FolderSizeThreshold=0
.Set MaxCabinetSize=0
.Set MaxDiskFileCount=0
.Set MaxDiskSize=0
.Set CompressionType=MSZIP
.Set Cabinet=on
.Set Compress=on
.Set CabinetNameTemplate=CalmicAudio.cab
.Set DiskDirectoryTemplate=$PSScriptRoot
.Set DestinationDir=CalmicAudio
"$(Join-Path $package 'CalmicAudio.inf')"
"$(Join-Path $package 'CalmicAudio.sys')"
"@ | Set-Content -Encoding ASCII $ddf

makecab /f $ddf | Out-Null
if (-not (Test-Path $cab)) { throw 'makecab failed.' }
Remove-Item -Force setup.inf, setup.rpt -ErrorAction SilentlyContinue

$signtool = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin" -Recurse -Filter signtool.exe |
    Where-Object { $_.FullName -match '\\x64\\' } | Sort-Object FullName -Descending | Select-Object -First 1
if (-not $signtool) { throw 'signtool.exe not found. Install the Windows SDK.' }

& $signtool.FullName sign /fd sha256 /sha1 $CertificateThumbprint /tr $TimestampUrl /td sha256 $cab
if ($LASTEXITCODE -ne 0) { throw 'Signing the CAB failed.' }
Write-Output "Ready to upload: $cab"
