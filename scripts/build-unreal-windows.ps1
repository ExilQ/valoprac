# VALOPRAC desktop (Unreal Engine 5.7) Windows build and installer.
#
# Needs, on a Windows 10/11 x64 PC:
#   - Unreal Engine 5.7 from the Epic Games Launcher (free account)
#   - Visual Studio 2022 with the "Game development with C++" workload
#   - Optional: Inno Setup 6 (makes VALOPRAC-<version>-Setup.exe; without it you still get a .zip)
#   - Node 24 + pnpm, and `pnpm install` once (the guns are exported from the web build every time;
#     -Reexport also re-exports data, maps and the character)
#
# Quick start: double-click scripts\build-unreal-windows.bat, or run
#   powershell -ExecutionPolicy Bypass -File scripts\build-unreal-windows.ps1
# Output: unreal\builds\Win64 (game), unreal\builds\VALOPRAC-<version>-Win64.zip and,
# with Inno Setup, unreal\builds\VALOPRAC-<version>-Setup.exe.
# This script has not been run on real hardware yet: see docs/unreal/WINDOWS_INSTALLER.md.
param(
  [string]$EngineRoot = $env:VALOPRAC_UE_ROOT,
  [string]$Output = $(Join-Path $PSScriptRoot '..\unreal\builds'),
  [ValidateSet('Development','Shipping')][string]$Config = 'Shipping',
  [switch]$Reexport,
  [switch]$SkipInstaller
)
$ErrorActionPreference = 'Stop'
$Root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$Project = Join-Path $Root 'unreal\VALOPRAC\VALOPRAC.uproject'

function Find-Engine {
  $candidates = @()
  if ($EngineRoot) { $candidates += $EngineRoot }
  foreach ($key in 'HKLM:\SOFTWARE\EpicGames\Unreal Engine\5.7','HKLM:\SOFTWARE\WOW6432Node\EpicGames\Unreal Engine\5.7') {
    $item = Get-ItemProperty -Path $key -Name InstalledDirectory -ErrorAction SilentlyContinue
    if ($item) { $candidates += $item.InstalledDirectory }
  }
  $candidates += (Join-Path $env:ProgramFiles 'Epic Games\UE_5.7')
  foreach ($drive in (Get-PSDrive -PSProvider FileSystem -ErrorAction SilentlyContinue)) {
    $candidates += (Join-Path $drive.Root 'Epic Games\UE_5.7')
    $candidates += (Join-Path $drive.Root 'Program Files\Epic Games\UE_5.7')
  }
  foreach ($c in $candidates) {
    if ($c -and (Test-Path (Join-Path $c 'Engine\Build\BatchFiles\RunUAT.bat'))) { return (Resolve-Path $c).Path }
  }
  throw 'Unreal Engine 5.7 not found. Install it from the Epic Games Launcher, or set VALOPRAC_UE_ROOT (e.g. C:\Program Files\Epic Games\UE_5.7).'
}

function Assert-VisualStudio {
  $vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
  if (-not (Test-Path $vswhere)) { throw 'Visual Studio 2022 not found. Install it with the "Game development with C++" workload.' }
  $vs = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
  if (-not $vs) { throw 'Visual Studio is missing the C++ tools. In Visual Studio Installer add the "Game development with C++" workload.' }
  Write-Host "Visual Studio: $vs"
}

function Find-InnoSetup {
  $iscc = Get-Command iscc.exe -ErrorAction SilentlyContinue
  if ($iscc) { return $iscc.Source }
  foreach ($c in (Join-Path ${env:ProgramFiles(x86)} 'Inno Setup 6\ISCC.exe'),(Join-Path $env:ProgramFiles 'Inno Setup 6\ISCC.exe'),(Join-Path $env:LOCALAPPDATA 'Programs\Inno Setup 6\ISCC.exe')) {
    if (Test-Path $c) { return $c }
  }
  return $null
}

$Engine = Find-Engine
Write-Host "Unreal Engine: $Engine"
Assert-VisualStudio
$Version = ((Get-Content (Join-Path $Root 'unreal\VALOPRAC\Config\DefaultGame.ini')) | Where-Object { $_ -like 'ProjectVersion=*' } | Select-Object -First 1)
$Version = if ($Version) { $Version.Split('=')[1].Trim() } else { '0.0.0' }
$GameDir = Join-Path $Output 'Win64'
New-Item -ItemType Directory -Force -Path $Output | Out-Null

Push-Location $Root
try {
  # Data parity with the browser game. The guns (Content/Weapons and their textures) are generated, not in git,
  # so they are always exported from the HD models (needs Node 24 and `pnpm install`). Weapon data, maps and the
  # character are committed and are exported again only with -Reexport.
  if (-not (Test-Path (Join-Path $Root 'node_modules'))) { throw 'Run "pnpm install" in the repository first (the guns are exported with Node).' }
  node scripts/export-unreal-weapons.mjs
  if ($LASTEXITCODE) { throw 'export-unreal-weapons failed' }
  if ($Reexport) {
    foreach ($s in 'export-unreal-data.mjs','export-unreal-maps.mjs','export-unreal-character.mjs') {
      node (Join-Path 'scripts' $s)
      if ($LASTEXITCODE) { throw "$s failed" }
    }
  }
  # 1. Editor module, needed by the asset preparation script.
  & (Join-Path $Engine 'Engine\Build\BatchFiles\Build.bat') VALOPRACEditor Win64 Development "-Project=$Project" -WaitMutex
  if ($LASTEXITCODE) { throw 'Editor build failed' }
  # 2. Materials, the Range level, audio and the SK_FieldAgent character mesh.
  & (Join-Path $Engine 'Engine\Binaries\Win64\UnrealEditor-Cmd.exe') "$Project" -unattended -nullrhi -nosplash `
    "-ExecutePythonScript=$(Join-Path $Root 'unreal\VALOPRAC\Scripts\prepare_assets.py')" -stdout -FullStdOutLogOutput
  if ($LASTEXITCODE) { throw 'Asset preparation failed' }
  # 2b. The guns: import the exported finish textures and meshes.
  & (Join-Path $Engine 'Engine\Binaries\Win64\UnrealEditor-Cmd.exe') "$Project" -unattended -nullrhi -nosplash `
    "-ExecutePythonScript=$(Join-Path $Root 'unreal\VALOPRAC\Scripts\prepare_weapons.py')" -stdout -FullStdOutLogOutput
  if ($LASTEXITCODE) { throw 'Weapon preparation failed' }
  # 3. Compile, cook and package the desktop target (no Pixel Streaming).
  foreach ($d in $GameDir,(Join-Path $Output 'Windows')) { if (Test-Path $d) { Remove-Item -Recurse -Force $d } }
  & (Join-Path $Engine 'Engine\Build\BatchFiles\RunUAT.bat') BuildCookRun "-project=$Project" -noP4 `
    -target=VALOPRAC -platform=Win64 "-clientconfig=$Config" -build -cook -map=/Game/Maps/Range `
    -stage -pak -iostore -prereqs -archive "-archivedirectory=$Output" -utf8output
  if ($LASTEXITCODE) { throw 'BuildCookRun failed' }
  # UAT archives to <Output>\Windows (the UE5 platform folder); keep a stable name.
  $Archived = Join-Path $Output 'Windows'
  if (Test-Path $Archived) { Move-Item $Archived $GameDir }
  if (-not (Test-Path (Join-Path $GameDir 'VALOPRAC.exe'))) { throw "Packaged game not found in $GameDir" }

  # 4. Portable zip.
  $Zip = Join-Path $Output "VALOPRAC-$Version-Win64.zip"
  if (Test-Path $Zip) { Remove-Item -Force $Zip }
  Compress-Archive -Path (Join-Path $GameDir '*') -DestinationPath $Zip -CompressionLevel Optimal
  Write-Host "Portable zip: $Zip"

  # 5. Installer.
  if (-not $SkipInstaller) {
    $Iscc = Find-InnoSetup
    if ($Iscc) {
      & $Iscc "/DAppVersion=$Version" "/DSourceDir=$GameDir" "/DOutputDir=$Output" (Join-Path $Root 'unreal\installer\valoprac.iss')
      if ($LASTEXITCODE) { throw 'Inno Setup failed' }
      Write-Host "Installer: $(Join-Path $Output "VALOPRAC-$Version-Setup.exe")"
    } else {
      Write-Warning 'Inno Setup 6 not found, so only the zip was made. Install Inno Setup 6 and run again to get the Setup.exe.'
    }
  }
  Get-ChildItem $Output -File | Where-Object { $_.Extension -in '.zip','.exe' } |
    ForEach-Object { '{0}  {1}' -f (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLower(), $_.Name } |
    Set-Content -Encoding ascii (Join-Path $Output 'SHA256SUMS.txt')
  Write-Host "Done. Try the game first: $(Join-Path $GameDir 'VALOPRAC.exe')"
} finally { Pop-Location }
