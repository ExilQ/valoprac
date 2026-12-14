# VALOPRAC 12.50 — Unreal native client (High/Ultra tier) Windows build.
# Requires a licensed Unreal Engine 5.7 install, Visual Studio 2022 with the
# "Game development with C++" workload, Node 24 and pnpm (corepack).
# Not yet run on real hardware: see docs/unreal/NATIVE_TIER_12.50.md.
param(
  [string]$EngineRoot = $env:VALOPRAC_UE_ROOT,
  [string]$Output = $(Join-Path $PSScriptRoot '..\unreal\builds\Win64'),
  [ValidateSet('Development','Shipping')][string]$Config = 'Shipping'
)
$ErrorActionPreference = 'Stop'
if (-not $EngineRoot) { throw 'Set VALOPRAC_UE_ROOT (e.g. C:\Program Files\Epic Games\UE_5.7)' }
$Root = Resolve-Path (Join-Path $PSScriptRoot '..')
$Project = Join-Path $Root 'unreal\VALOPRAC\VALOPRAC.uproject'
Push-Location $Root
try {
  # 1. Data parity: weapons/profiles and every browser map are exported from the TypeScript source.
  node scripts/export-unreal-data.mjs
  if ($LASTEXITCODE) { throw 'export-unreal-data failed' }
  node scripts/export-unreal-maps.mjs
  if ($LASTEXITCODE) { throw 'export-unreal-maps failed' }
  node scripts/export-unreal-weapons.mjs
  if ($LASTEXITCODE) { throw 'export-unreal-weapons failed' }
  # 2. Editor module (needed by the asset preparation script), then cook + package.
  & (Join-Path $EngineRoot 'Engine\Build\BatchFiles\Build.bat') VALOPRACEditor Win64 Development "$Project" -WaitMutex
  if ($LASTEXITCODE) { throw 'Editor build failed' }
  & (Join-Path $EngineRoot 'Engine\Binaries\Win64\UnrealEditor-Cmd.exe') "$Project" -unattended -nullrhi `
    "-ExecutePythonScript=$(Join-Path $Root 'unreal\VALOPRAC\Scripts\prepare_assets.py')" -stdout -FullStdOutLogOutput
  if ($LASTEXITCODE) { throw 'Asset preparation failed' }
  & (Join-Path $EngineRoot 'Engine\Binaries\Win64\UnrealEditor-Cmd.exe') "$Project" -unattended -nullrhi `
    "-ExecutePythonScript=$(Join-Path $Root 'unreal\VALOPRAC\Scripts\prepare_weapons.py')" -stdout -FullStdOutLogOutput
  if ($LASTEXITCODE) { throw 'Weapon preparation failed' }
  & (Join-Path $EngineRoot 'Engine\Build\BatchFiles\RunUAT.bat') BuildCookRun "-project=$Project" -noP4 `
    -platform=Win64 "-clientconfig=$Config" -build -cook -map=/Game/Maps/Range -stage -pak -archive `
    "-archivedirectory=$Output" -utf8output
  if ($LASTEXITCODE) { throw 'BuildCookRun failed' }
  Write-Host "Packaged to $Output. Run: VALOPRAC.exe -profile=<path to valoprac-profile.json>"
} finally { Pop-Location }
