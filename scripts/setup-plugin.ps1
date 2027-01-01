param(
  [switch]$Force
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$temp = Join-Path $root '_temp'
$version = '0.2.9'
$archive = Join-Path $temp "tauri-plugin-proxmark3-$version.crate"
$extractRoot = Join-Path $temp 'plugin-crate'
$pluginDir = Join-Path $extractRoot "tauri-plugin-proxmark3-$version"
$manifest = Join-Path $pluginDir 'Cargo.toml'
$url = "https://github.com/xianglin1998/tauri-plugin-proxmark3/releases/download/v$version/tauri-plugin-proxmark3-$version.crate"
$sha256 = '458d3a9fa93b87a35ddaedbdafce75af26f271963dce542bfcfe1ee9fbad50d8'

New-Item -ItemType Directory -Force $temp | Out-Null
if ($Force -and (Test-Path $archive)) {
  Remove-Item $archive -Force
}
if (-not (Test-Path $archive)) {
  Write-Host "Downloading tauri-plugin-proxmark3 $version..." -ForegroundColor Cyan
  Invoke-WebRequest -UseBasicParsing $url -OutFile $archive
}

$actual = (Get-FileHash -Algorithm SHA256 $archive).Hash.ToLowerInvariant()
if ($actual -ne $sha256) {
  Remove-Item $archive -Force
  throw "Plugin archive checksum mismatch. expected=$sha256 actual=$actual"
}

# Always start from the checksum-verified crate archive. Never reuse a
# previously patched or partially extracted directory.
if (Test-Path $extractRoot) { Remove-Item $extractRoot -Recurse -Force }
New-Item -ItemType Directory -Force $extractRoot | Out-Null
# Use the Windows bsdtar explicitly. MSYS2's GNU tar (which setup-msys2 puts on
# PATH) treats the drive letter in D:\... as a remote host.
$tar = Join-Path $env:SystemRoot 'System32/tar.exe'
if (-not (Test-Path $tar)) { $tar = 'tar' }
& $tar -xzf $archive -C $extractRoot
if ($LASTEXITCODE -ne 0) {
  throw "Could not extract the plugin archive with $tar"
}
if (-not (Test-Path $manifest)) {
  throw "Extraction failed; expected $manifest"
}

node (Join-Path $root 'scripts/patch-proxmark-plugin.mjs') $pluginDir
if ($LASTEXITCODE -ne 0) {
  throw "The pinned Proxmark3 plugin source overlay failed."
}
Write-Host "Proxmark3 plugin $version ready with the pinned Phase 6 P0 + Phase 4.1 cooperative-cancel overlays." -ForegroundColor Green
