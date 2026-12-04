<#
.SYNOPSIS
  Builds the Calmic Audio driver and copies the package to drivers\windows\package-testsigned.

.DESCRIPTION
  Needs Visual Studio 2022 with the "Desktop development with C++" workload and the
  Windows Driver Kit (WDK) for the same SDK version.

  The result is TEST-SIGNED by the WDK. It only loads on a machine in test-signing mode
  (bcdedit /set testsigning on). For release, submit the CAB made by make-cab.ps1 to
  Microsoft for attestation signing and put the signed files in drivers\windows\package.
  See SIGNING.md.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File drivers\windows\build-driver.ps1
#>
param(
    [ValidateSet('Release', 'Debug')]
    [string] $Configuration = 'Release',
    [ValidateSet('x64', 'ARM64')]
    [string] $Platform = 'x64'
)

$ErrorActionPreference = 'Stop'
$root = Join-Path $PSScriptRoot 'CalmicAudio'
$out = Join-Path $PSScriptRoot 'package-testsigned'

$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
if (-not (Test-Path $vswhere)) { throw 'Visual Studio 2022 is not installed (vswhere.exe not found).' }
# 64-bit MSBuild: the WDK 10.0.26100 INF check only ships a 64-bit infverif.dll, so the 32-bit MSBuild fails
# with "Unable to load DLL 'x86\InfVerif.dll'".
$msbuild = & $vswhere -latest -requires Microsoft.Component.MSBuild -find 'MSBuild\**\Bin\amd64\MSBuild.exe' | Select-Object -First 1
if (-not $msbuild) {
    $msbuild = & $vswhere -latest -requires Microsoft.Component.MSBuild -find 'MSBuild\**\Bin\MSBuild.exe' | Select-Object -First 1
}
if (-not $msbuild) { throw 'MSBuild was not found. Install the "Desktop development with C++" workload.' }

Write-Output "Building Calmic Audio ($Configuration|$Platform) with $msbuild"
& $msbuild (Join-Path $root 'CalmicAudio.sln') `
    /m /nologo /verbosity:minimal `
    "/p:Configuration=$Configuration" "/p:Platform=$Platform" `
    /p:SignMode=TestSign
if ($LASTEXITCODE -ne 0) { throw "MSBuild failed with exit code $LASTEXITCODE." }

# The package project writes CalmicAudio.inf/.sys/.cat into a "package" folder.
$inf = Get-ChildItem -Path $root -Recurse -Filter 'CalmicAudio.inf' |
    Where-Object { $_.FullName -match "\\$Platform\\$Configuration\\" -and $_.Directory.Name -ieq 'package' } |
    Select-Object -First 1
if (-not $inf) { throw 'Built package not found (CalmicAudio.inf).' }

New-Item -ItemType Directory -Force -Path $out | Out-Null
foreach ($file in 'CalmicAudio.inf', 'CalmicAudio.sys', 'CalmicAudio.cat') {
    Copy-Item -Force (Join-Path $inf.Directory.FullName $file) $out
}
# Check the INF with the same rules Microsoft uses for a signature (/h).
$infverif = Get-ChildItem -Path "${env:ProgramFiles(x86)}\Windows Kits\10\Tools" -Recurse -Filter 'infverif.exe' -ErrorAction SilentlyContinue |
    Where-Object { $_.Directory.Name -eq 'x64' } | Sort-Object FullName -Descending | Select-Object -First 1
if ($infverif) {
    & $infverif.FullName /h (Join-Path $out 'CalmicAudio.inf')
    if ($LASTEXITCODE -ne 0) { throw "CalmicAudio.inf failed InfVerif /h (exit code $LASTEXITCODE)." }
    Write-Output 'CalmicAudio.inf passes InfVerif /h (signature requirements).'
}

Write-Output "Driver package ready in $out (test-signed)."
