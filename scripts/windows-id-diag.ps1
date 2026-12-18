# Windows: deekx-engine --get-id / prefs / --server kanıtı
param(
  [Parameter(Mandatory = $true)][string]$EngineDir
)

$ErrorActionPreference = "Continue"
$engine = Join-Path $EngineDir "deekx-engine.exe"
$rustdesk = Join-Path $EngineDir "RustDesk.exe"
if (-not (Test-Path $rustdesk)) { $rustdesk = Join-Path $EngineDir "rustdesk.exe" }

function Show-ProcOut([string]$label, [string]$exe, [string]$argLine, [bool]$noWindow, [string]$cwd = "") {
  Write-Host "---- $label ----"
  if (-not $cwd) { $cwd = Split-Path $exe -Parent }
  Write-Host "exe=$exe args=[$argLine] CreateNoWindow=$noWindow cwd=$cwd"
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $exe
  $psi.Arguments = $argLine
  $psi.WorkingDirectory = $cwd
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $noWindow
  $p = New-Object System.Diagnostics.Process
  $p.StartInfo = $psi
  [void]$p.Start()
  if (-not $p.WaitForExit(20000)) {
    Write-Host "TIMEOUT 20s — killing"
    try { $p.Kill() } catch {}
  }
  $stdout = $p.StandardOutput.ReadToEnd()
  $stderr = $p.StandardError.ReadToEnd()
  Write-Host ("exit={0}" -f $p.ExitCode)
  Write-Host ("stdout_len={0} stdout=[{1}]" -f $stdout.Length, ($stdout -replace "`r|`n", " | "))
  Write-Host ("stderr_len={0} stderr=[{1}]" -f $stderr.Length, ($stderr.Substring(0, [Math]::Min(400, $stderr.Length)) -replace "`r|`n", " | "))
}

function Dump-Configs {
  Write-Host "---- APPDATA configs ----"
  $roots = @(
    (Join-Path $env:APPDATA "RustDesk"),
    (Join-Path $env:APPDATA "deekx-engine"),
    (Join-Path $env:APPDATA "Deekx"),
    (Join-Path $env:APPDATA "RustDesk.exe")
  )
  Get-ChildItem $env:APPDATA -Directory -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match 'RustDesk|deekx|Deekx' } |
    ForEach-Object { Write-Host ("appdata_dir={0}" -f $_.FullName) }
  foreach ($r in $roots) {
    $cfg = Join-Path $r "config"
    if (Test-Path $cfg) {
      Write-Host "config_dir=$cfg"
      Get-ChildItem $cfg | ForEach-Object { Write-Host ("  {0} {1}" -f $_.Name, $_.Length) }
      foreach ($name in @("RustDesk.toml", "RustDesk2.toml", "deekx-engine.toml", "Deekx.toml")) {
        $f = Join-Path $cfg $name
        if (Test-Path $f) {
          Write-Host "FILE $f"
          Get-Content $f | ForEach-Object {
            if ($_ -match '^\s*(id|enc_id|password|salt|rendezvous_server)\s*=') {
              $line = $_
              if ($line.Length -gt 160) { $line = $line.Substring(0, 160) + "..." }
              Write-Host "  $line"
            }
          }
        }
      }
    } else {
      Write-Host "missing $cfg"
    }
  }
}

Write-Host "APPDATA=$env:APPDATA USERPROFILE=$env:USERPROFILE"
Write-Host "engine exists=$(Test-Path $engine) rustdesk exists=$(Test-Path $rustdesk)"
if (Test-Path $engine) {
  $info = [System.Diagnostics.FileVersionInfo]::GetVersionInfo($engine)
  Write-Host ("brand FileDescription={0} ProductName={1} OriginalFilename={2}" -f $info.FileDescription, $info.ProductName, $info.OriginalFilename)
}

# 1) CWD = engine dir vs Deekx-like other dir
Show-ProcOut "RustDesk --get-id CREATE_NO_WINDOW cwd=engine" $rustdesk "--get-id" $true $EngineDir
Show-ProcOut "deekx-engine --get-id CREATE_NO_WINDOW cwd=engine" $engine "--get-id" $true $EngineDir
Show-ProcOut "deekx-engine --get-id window cwd=engine" $engine "--get-id" $false $EngineDir
Show-ProcOut "deekx-engine --get-id CREATE_NO_WINDOW cwd=TEMP (Tauri default)" $engine "--get-id" $true $env:TEMP

# cmd pipe (FAQ | more equivalent)
Write-Host "---- cmd /c deekx-engine --get-id ----"
$cmdOut = cmd /c "`"$engine`" --get-id"
Write-Host ("cmd_stdout=[{0}]" -f (($cmdOut | Out-String).Trim()))

# Start --server like Deekx (CREATE_NO_WINDOW, null stdio)
Write-Host "---- spawn --server ----"
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $engine
$psi.Arguments = "--server"
$psi.WorkingDirectory = $EngineDir
$psi.UseShellExecute = $false
$psi.CreateNoWindow = $true
$psi.RedirectStandardOutput = $true
$psi.RedirectStandardError = $true
$srv = [Diagnostics.Process]::Start($psi)
Start-Sleep -Seconds 4
Write-Host ("server_pid={0} has_exited={1}" -f $srv.Id, $srv.HasExited)
Get-CimInstance Win32_Process | Where-Object { $_.Name -match 'deekx-engine|RustDesk|rustdesk' } |
  ForEach-Object { Write-Host ("proc pid={0} name={1} cmd={2}" -f $_.ProcessId, $_.Name, $_.CommandLine) }

Show-ProcOut "after --server: --get-id cwd=TEMP" $engine "--get-id" $true $env:TEMP
Show-ProcOut "after --server: --get-id cwd=engine" $engine "--get-id" $true $EngineDir

Dump-Configs

Write-Host "---- logs ----"
$logRoots = @(
  (Join-Path $env:APPDATA "RustDesk\log"),
  (Join-Path $env:APPDATA "deekx-engine\log"),
  (Join-Path $env:APPDATA "Deekx\log")
)
foreach ($lr in $logRoots) {
  if (Test-Path $lr) {
    Write-Host "log_dir=$lr"
    Get-ChildItem $lr -Recurse -File | Select-Object -First 20 | ForEach-Object {
      Write-Host ("  {0} {1}" -f $_.FullName, $_.Length)
    }
    Get-ChildItem $lr -Recurse -Filter "*CURRENT*" | ForEach-Object {
      Write-Host "LOG $($_.FullName)"
      Get-Content $_.FullName -Tail 30 | ForEach-Object { Write-Host "  $_" }
    }
  }
}

try { if (-not $srv.HasExited) { $srv.Kill() } } catch {}
Get-Process | Where-Object { $_.Name -match 'deekx-engine|RustDesk|rustdesk' } | Stop-Process -Force -ErrorAction SilentlyContinue
Write-Host "DIAG DONE"
