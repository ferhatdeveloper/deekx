# Sidecar Windows kimliği: UAC / görev çubuğu "RustDesk" göstermesin.
# rcedit VERSIONINFO + icon değiştirir; Authenticode imzası bozulur.
# Öncelik: kullanıcıya RustDesk adı/ikonu çıkmasın (Unknown publisher + Deekx adı kabul).
param(
  [Parameter(Mandatory = $true)][string]$EngineDir,
  [string]$IconPath = "",
  [string]$RceditPath = ""
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $EngineDir)) { throw "EngineDir yok: $EngineDir" }

if (-not $IconPath) {
  $cand = @(
    (Join-Path $PSScriptRoot "..\src-tauri\icons\icon.ico"),
    (Join-Path $EngineDir "deekx.ico")
  )
  $IconPath = $cand | Where-Object { Test-Path $_ } | Select-Object -First 1
}
if (-not $IconPath -or -not (Test-Path $IconPath)) {
  throw "Deekx icon.ico bulunamadı"
}

if (-not $RceditPath) {
  $RceditPath = Join-Path $env:RUNNER_TEMP "rcedit-x64.exe"
  if (-not $env:RUNNER_TEMP) {
    $RceditPath = Join-Path $env:TEMP "rcedit-x64.exe"
  }
}
if (-not (Test-Path $RceditPath)) {
  $url = "https://github.com/electron/rcedit/releases/download/v2.0.0/rcedit-x64.exe"
  Write-Host "Downloading rcedit: $url"
  Invoke-WebRequest -Uri $url -OutFile $RceditPath
}

function Brand-Exe([string]$exe) {
  if (-not (Test-Path $exe)) { return }
  Write-Host "Branding $exe"
  & $RceditPath $exe --set-icon $IconPath
  if ($LASTEXITCODE -ne 0) { throw "rcedit icon failed: $exe" }
  $pairs = @{
    "FileDescription"  = "Deekx"
    "ProductName"      = "Deekx"
    "CompanyName"      = "Deekx"
    "Comments"         = "Deekx"
    "InternalName"     = "Deekx"
    "OriginalFilename" = [IO.Path]::GetFileName($exe)
    "LegalCopyright"   = "Deekx"
  }
  foreach ($k in $pairs.Keys) {
    & $RceditPath $exe --set-version-string $k $pairs[$k]
    if ($LASTEXITCODE -ne 0) { throw "rcedit $k failed: $exe" }
  }
}

Get-ChildItem -Path $EngineDir -Filter "*.exe" | ForEach-Object {
  Brand-Exe $_.FullName
}

# Flutter çalışma anında görev çubuğu/pencere ikonunu assets/icon.svg'den alır.
$svgSrc = Join-Path $PSScriptRoot "..\src-tauri\resources\deekx-mark.svg"
$svgDests = @(
  (Join-Path $EngineDir "data\flutter_assets\assets\icon.svg"),
  (Join-Path $EngineDir "flutter_assets\assets\icon.svg")
)
if (Test-Path $svgSrc) {
  foreach ($svgDest in $svgDests) {
    $parent = Split-Path $svgDest -Parent
    if (Test-Path $parent) {
      Copy-Item -Force $svgSrc $svgDest
      Write-Host "Replaced Flutter icon: $svgDest"
    }
  }
}

# Kanıt: FileDescription Deekx olmalı
$engine = Join-Path $EngineDir "deekx-engine.exe"
if (-not (Test-Path $engine)) { throw "deekx-engine.exe yok" }
$info = [System.Diagnostics.FileVersionInfo]::GetVersionInfo($engine)
Write-Host ("FileDescription={0}; ProductName={1}; CompanyName={2}" -f $info.FileDescription, $info.ProductName, $info.CompanyName)
if ($info.FileDescription -notmatch "Deekx" -and $info.ProductName -notmatch "Deekx") {
  throw "Sidecar hâlâ Deekx olarak işaretlenmedi (FileDescription=$($info.FileDescription))"
}
if ($info.FileDescription -match "RustDesk" -or $info.ProductName -match "RustDesk") {
  throw "Sidecar VERSIONINFO içinde RustDesk kaldı"
}
Write-Host "Windows sidecar Deekx olarak markalandı (imza geçersizleşmiş olabilir)."
