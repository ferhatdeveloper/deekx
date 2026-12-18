# Deekx NSIS: kurulum/kaldırma öncesi kilitli süreçleri kapatır.
# Yalnızca bu kurulum dizinindeki (veya Deekx adlı) süreçlere dokunur.
param(
    [string]$InstallDir = ""
)

$ErrorActionPreference = "SilentlyContinue"
$ourNames = @("deekx.exe", "deekx-engine.exe")
$engineNames = @("rustdesk.exe")

function Test-UnderInstallDir([string]$path) {
    if (-not $InstallDir -or -not $path) { return $false }
    $root = $InstallDir.TrimEnd("\", "/")
    return $path.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)
}

function Get-DeekxLockPids {
    Get-CimInstance Win32_Process | Where-Object {
        $name = [string]$_.Name
        $path = [string]$_.ExecutablePath
        $isOurs = $ourNames -contains $name.ToLowerInvariant()
        $isEngine = $engineNames -contains $name.ToLowerInvariant()
        if (-not $isOurs -and -not $isEngine) { return $false }
        if (Test-UnderInstallDir $path) { return $true }
        if ($isOurs -and $path -match "(?i)\\Deekx\\") { return $true }
        if ($isOurs -and -not $path) { return $true }
        if ($isEngine -and $path -match "(?i)\\Deekx\\") { return $true }
        return $false
    }
}

function Stop-DeekxLockPids {
    foreach ($proc in @(Get-DeekxLockPids)) {
        Stop-Process -Id $proc.ProcessId -Force
    }
    foreach ($image in @("deekx.exe", "deekx-engine.exe")) {
        & "$env:SystemRoot\System32\taskkill.exe" /F /T /IM $image 2>$null | Out-Null
    }
}

function Test-FileWritable([string]$path) {
    if (-not (Test-Path -LiteralPath $path)) { return $true }
    try {
        $stream = [System.IO.File]::Open($path, "Open", "ReadWrite", "None")
        $stream.Close()
        return $true
    } catch {
        return $false
    }
}

function Get-LockedInstallFiles {
    $locked = @()
    if (-not $InstallDir) { return $locked }
    $candidates = @(
        (Join-Path $InstallDir "deekx.exe"),
        (Join-Path $InstallDir "resources\rustdesk\deekx-engine.exe")
    )
    $dllDir = Join-Path $InstallDir "resources\rustdesk"
    if (Test-Path -LiteralPath $dllDir) {
        $candidates += @(Get-ChildItem -LiteralPath $dllDir -Filter "*.dll" | ForEach-Object { $_.FullName })
        $candidates += @(Get-ChildItem -LiteralPath $dllDir -Filter "*.exe" | ForEach-Object { $_.FullName })
    }
    foreach ($file in $candidates | Select-Object -Unique) {
        if (-not (Test-FileWritable $file)) { $locked += $file }
    }
    return $locked
}

for ($attempt = 1; $attempt -le 12; $attempt++) {
    Stop-DeekxLockPids
    Start-Sleep -Milliseconds 400
    $alive = @(Get-DeekxLockPids)
    $locked = @(Get-LockedInstallFiles)
    if ($alive.Count -eq 0 -and $locked.Count -eq 0) {
        exit 0
    }
}

exit 2
