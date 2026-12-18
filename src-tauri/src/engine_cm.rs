//! Motor Connection Manager (gelen bağlantı onay penceresi).
//! Native CM süreci kabul/red için ayakta kalır; kullanıcıya Deekx onay UI gösterilir.

use std::process::{Command, Stdio};
use std::sync::Mutex;
use std::time::Duration;

use serde::{Deserialize, Serialize};

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct EngineCmPermissions {
    pub keyboard: bool,
    pub clipboard: bool,
    pub audio: bool,
    pub file: bool,
    pub restart: bool,
    pub recording: bool,
    pub block_input: bool,
    pub privacy_mode: bool,
}

impl EngineCmPermissions {
    fn all_on() -> Self {
        Self {
            keyboard: true,
            clipboard: true,
            audio: true,
            file: true,
            restart: true,
            recording: true,
            block_input: true,
            privacy_mode: true,
        }
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct EngineCmStatus {
    pub pending: bool,
    pub authorized: bool,
    pub peer_name: String,
    pub peer_id: String,
    pub title: String,
    pub permissions: EngineCmPermissions,
}

static LAST: Mutex<EngineCmStatus> = Mutex::new(EngineCmStatus {
    pending: false,
    authorized: false,
    peer_name: String::new(),
    peer_id: String::new(),
    title: String::new(),
    permissions: EngineCmPermissions {
        keyboard: true,
        clipboard: true,
        audio: true,
        file: true,
        restart: true,
        recording: true,
        block_input: true,
        privacy_mode: true,
    },
});

pub fn start_watcher() {
    std::thread::Builder::new()
        .name("deekx-cm-watch".into())
        .spawn(|| loop {
            let snap = snapshot_and_replace_native_cm();
            if let Ok(mut g) = LAST.lock() {
                *g = snap;
            }
            std::thread::sleep(Duration::from_millis(450));
        })
        .ok();
}

#[tauri::command]
pub fn engine_cm_status() -> EngineCmStatus {
    LAST.lock().map(|g| g.clone()).unwrap_or_default()
}

#[tauri::command]
pub fn engine_cm_accept() -> Result<(), String> {
    click_cm_button(&["Accept", "Kabul", "Kabul Et"])?;
    Ok(())
}

#[tauri::command]
pub fn engine_cm_reject() -> Result<(), String> {
    click_cm_button(&["Cancel", "Dismiss", "Reject", "İptal", "Reddet"])?;
    Ok(())
}

#[tauri::command]
pub fn engine_cm_disconnect() -> Result<(), String> {
    click_cm_button(&["Disconnect", "Bağlantıyı kes", "Close"])?;
    Ok(())
}

#[tauri::command]
pub fn engine_cm_toggle_permission(name: String) -> Result<(), String> {
    toggle_permission(&name)
}

fn snapshot_and_replace_native_cm() -> EngineCmStatus {
    match snapshot_cm() {
        Ok(mut snap) => {
            if snap.pending || snap.authorized {
                hide_native_cm_windows();
            }
            if snap.permissions.keyboard
                || snap.permissions.clipboard
                || snap.permissions.audio
                || snap.permissions.file
            {
                // keep parsed
            } else if snap.pending {
                snap.permissions = EngineCmPermissions::all_on();
            }
            snap
        }
        Err(_) => EngineCmStatus::default(),
    }
}

fn snapshot_cm() -> Result<EngineCmStatus, String> {
    #[cfg(windows)]
    {
        windows_cm_action("snapshot", None)
    }
    #[cfg(target_os = "macos")]
    {
        macos_cm_snapshot()
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        Ok(EngineCmStatus::default())
    }
}

fn hide_native_cm_windows() {
    #[cfg(windows)]
    {
        let _ = windows_cm_action("hide", None);
    }
    #[cfg(target_os = "macos")]
    {
        let _ = macos_cm_hide();
    }
}

fn click_cm_button(labels: &[&str]) -> Result<(), String> {
    #[cfg(windows)]
    {
        windows_cm_action("click", Some(labels.join("|")))?;
        return Ok(());
    }
    #[cfg(target_os = "macos")]
    {
        macos_cm_click(labels)?;
        return Ok(());
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        let _ = labels;
        Err("Bu platformda motor onay penceresi yok".into())
    }
}

fn toggle_permission(name: &str) -> Result<(), String> {
    let key = name.trim();
    if key.is_empty() {
        return Err("izin adı boş".into());
    }
    #[cfg(windows)]
    {
        windows_cm_action("toggle", Some(key.to_string()))?;
        return Ok(());
    }
    #[cfg(target_os = "macos")]
    {
        macos_cm_toggle(key)?;
        return Ok(());
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        Err("izin değiştirilemedi".into())
    }
}

fn parse_peer_id(text: &str) -> String {
    let mut best = String::new();
    let mut cur = String::new();
    for ch in text.chars() {
        if ch.is_ascii_digit() {
            cur.push(ch);
        } else {
            if (9..=12).contains(&cur.len()) && cur.len() > best.len() {
                best = cur.clone();
            }
            cur.clear();
        }
    }
    if (9..=12).contains(&cur.len()) && cur.len() > best.len() {
        best = cur;
    }
    best
}

#[cfg(target_os = "macos")]
fn parse_peer_name(title: &str, blob: &str) -> String {
    let t = title.trim();
    if let Some((left, _)) = t.split_once(" - ") {
        let name = left.trim();
        if !name.is_empty() && !name.chars().all(|c| c.is_ascii_digit() || c == ' ') {
            return name.to_string();
        }
    }
    for line in blob.lines() {
        let s = line.trim();
        if s.is_empty() {
            continue;
        }
        let lower = s.to_ascii_lowercase();
        if lower.contains("request access")
            || lower.contains("permission")
            || lower.contains("accept")
            || lower.contains("cancel")
            || lower.contains("rustdesk")
            || lower.contains("deekx")
        {
            continue;
        }
        if s.chars().any(|c| c.is_alphabetic()) && s.len() < 64 {
            return s.to_string();
        }
    }
    if !t.is_empty() {
        t.to_string()
    } else {
        "Deekx yetkili".into()
    }
}

#[cfg(target_os = "macos")]
fn blob_authorized(blob: &str) -> bool {
    let l = blob.to_ascii_lowercase();
    (l.contains("connected") || l.contains("bağlandı") || l.contains("disconnect"))
        && !l.contains("request access")
}

#[cfg(target_os = "macos")]
fn blob_pending(blob: &str) -> bool {
    let l = blob.to_ascii_lowercase();
    l.contains("request access")
        || l.contains("erişim")
        || (l.contains("accept") && l.contains("cancel"))
        || l.contains("permissions")
}

fn run_hidden(cmd: &mut Command) -> Result<std::process::Output, String> {
    cmd.stdin(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd.output().map_err(|e| format!("komut: {e}"))
}

#[cfg(windows)]
fn windows_cm_action(action: &str, arg: Option<String>) -> Result<EngineCmStatus, String> {
    let arg = arg.unwrap_or_default().replace('\'', "''");
    let action_esc = action.replace('\'', "''");
    let script = format!("$Action = '{action_esc}'; $Arg = '{arg}';\n{WINDOWS_CM_PS}");
    let mut cmd = Command::new("powershell");
    cmd.args([
        "-NoProfile",
        "-NonInteractive",
        "-WindowStyle",
        "Hidden",
        "-Command",
        &script,
    ]);
    let out = run_hidden(&mut cmd)?;
    let stdout = String::from_utf8_lossy(&out.stdout);
    if action == "snapshot" {
        return parse_snapshot_json(stdout.trim());
    }
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        return Err(format!("CM işlem başarısız: {err}"));
    }
    Ok(EngineCmStatus::default())
}

#[cfg(windows)]
fn parse_snapshot_json(raw: &str) -> Result<EngineCmStatus, String> {
    if raw.is_empty() {
        return Ok(EngineCmStatus::default());
    }
    serde_json::from_str(raw).map_err(|e| format!("CM snapshot parse: {e} / {raw}"))
}

#[cfg(windows)]
const WINDOWS_CM_PS: &str = r#"
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class DeekxCmWin {
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
}
"@

function Get-CmPids {
  $ids = @()
  Get-CimInstance Win32_Process | ForEach-Object {
    $cl = $_.CommandLine
    $nm = $_.Name
    if ($cl -and $cl -match '--cm(\s|$)' -and $nm -match 'deekx-engine|rustdesk|RustDesk|Deekx') {
      $ids += [int]$_.ProcessId
    }
  }
  return $ids
}

function Get-CmHwnds([int[]]$pids) {
  $script:hwnds = New-Object System.Collections.Generic.List[IntPtr]
  $cb = [DeekxCmWin+EnumProc]{
    param($h, $l)
    $pid = 0
    [void][DeekxCmWin]::GetWindowThreadProcessId($h, [ref]$pid)
    if ($pids -contains [int]$pid) {
      $sb = New-Object System.Text.StringBuilder 512
      [void][DeekxCmWin]::GetWindowText($h, $sb, 512)
      $t = $sb.ToString()
      if ($t -ne 'Deekx') { $script:hwnds.Add($h) }
    }
    return $true
  }
  [void][DeekxCmWin]::EnumWindows($cb, [IntPtr]::Zero)
  return $script:hwnds
}

function Get-UiaText($hwnd) {
  $el = [System.Windows.Automation.AutomationElement]::FromHandle($hwnd)
  if (-not $el) { return '' }
  $bits = New-Object System.Collections.Generic.List[string]
  $walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
  $stack = New-Object System.Collections.Stack
  $stack.Push($el)
  $guard = 0
  while ($stack.Count -gt 0 -and $guard -lt 400) {
    $guard++
    $n = $stack.Pop()
    try {
      $name = $n.Current.Name
      if ($name) { $bits.Add($name) }
    } catch {}
    try {
      $child = $walker.GetFirstChild($n)
      while ($child) {
        $stack.Push($child)
        $child = $walker.GetNextSibling($child)
      }
    } catch {}
  }
  return ($bits -join "`n")
}

function Find-ByName($hwnd, [string[]]$names) {
  $root = [System.Windows.Automation.AutomationElement]::FromHandle($hwnd)
  if (-not $root) { return $null }
  foreach ($nm in $names) {
    $cond = New-Object System.Windows.Automation.PropertyCondition(
      [System.Windows.Automation.AutomationElement]::NameProperty, $nm)
    $hit = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
    if ($hit) { return $hit }
  }
  return $null
}

function Invoke-El($el) {
  if (-not $el) { return $false }
  try {
    $p = $el.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
    if ($p) { $p.Invoke(); return $true }
  } catch {}
  try {
    $t = $el.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern)
    if ($t) { $t.Toggle(); return $true }
  } catch {}
  return $false
}

$pids = @(Get-CmPids)
if ($pids.Count -eq 0) {
  if ($Action -eq 'snapshot') { '{"pending":false,"authorized":false,"peer_name":"","peer_id":"","title":"","permissions":{"keyboard":true,"clipboard":true,"audio":true,"file":true,"restart":true,"recording":true,"block_input":true,"privacy_mode":true}}' }
  exit 0
}
$hwnds = @(Get-CmHwnds $pids)
if ($Action -eq 'hide') {
  foreach ($h in $hwnds) { [void][DeekxCmWin]::ShowWindow($h, 0) }
  exit 0
}
if ($Action -eq 'click') {
  $labels = @($Arg -split '\|')
  foreach ($h in $hwnds) {
    [void][DeekxCmWin]::ShowWindow($h, 4)
    $el = Find-ByName $h $labels
    if (Invoke-El $el) { [void][DeekxCmWin]::ShowWindow($h, 0); exit 0 }
    [void][DeekxCmWin]::ShowWindow($h, 0)
  }
  exit 2
}
if ($Action -eq 'toggle') {
  $map = @{
    keyboard = @('Enable keyboard/mouse','keyboard')
    clipboard = @('Enable clipboard','clipboard')
    audio = @('Enable audio','audio')
    file = @('Enable file copy and paste','file')
    restart = @('Enable remote restart','restart')
    recording = @('Enable recording session','recording')
    block_input = @('Enable blocking user input','block')
    privacy_mode = @('Enable privacy mode','privacy')
  }
  $needles = $map[$Arg]
  foreach ($h in $hwnds) {
    [void][DeekxCmWin]::ShowWindow($h, 4)
    $root = [System.Windows.Automation.AutomationElement]::FromHandle($h)
    $walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
    $stack = New-Object System.Collections.Stack
    if ($root) { $stack.Push($root) }
    $guard = 0
    while ($stack.Count -gt 0 -and $guard -lt 400) {
      $guard++
      $n = $stack.Pop()
      $name = ''
      try { $name = [string]$n.Current.Name } catch {}
      $help = ''
      try { $help = [string]$n.Current.HelpText } catch {}
      $blob = ($name + ' ' + $help).ToLower()
      $ok = $false
      foreach ($nd in $needles) { if ($blob -like ('*' + $nd.ToLower() + '*')) { $ok = $true } }
      if ($ok -and (Invoke-El $n)) { [void][DeekxCmWin]::ShowWindow($h, 0); exit 0 }
      try {
        $child = $walker.GetFirstChild($n)
        while ($child) { $stack.Push($child); $child = $walker.GetNextSibling($child) }
      } catch {}
    }
    [void][DeekxCmWin]::ShowWindow($h, 0)
  }
  exit 2
}

# snapshot
$title = ''
$blob = ''
foreach ($h in $hwnds) {
  $sb = New-Object System.Text.StringBuilder 512
  [void][DeekxCmWin]::GetWindowText($h, $sb, 512)
  if (-not $title) { $title = $sb.ToString() }
  $blob = $blob + "`n" + (Get-UiaText $h)
}
$all = $title + "`n" + $blob
$pending = $false
$authorized = $false
$low = $all.ToLower()
if ($low -match 'request access' -or ($low -match 'accept' -and $low -match 'cancel')) { $pending = $true }
if (($low -match 'connected' -or $low -match 'disconnect') -and -not ($low -match 'request access')) { $authorized = $true; $pending = $false }
if (-not $pending -and -not $authorized -and $hwnds.Count -gt 0) { $pending = $true }
$peerId = ''
[regex]::Matches($all, '\d{9,12}') | ForEach-Object { if ($_.Value.Length -ge $peerId.Length) { $peerId = $_.Value } }
$peerName = ''
if ($title -match '^(.*) - ') { $peerName = $Matches[1].Trim() }
if (-not $peerName) { $peerName = $title }
function Flag([string]$needle) {
  if ($low -match ($needle.ToLower() + '.*off')) { return $false }
  return $true
}
$obj = [ordered]@{
  pending = $pending
  authorized = $authorized
  peer_name = $peerName
  peer_id = $peerId
  title = $title
  permissions = [ordered]@{
    keyboard = (Flag 'keyboard')
    clipboard = (Flag 'clipboard')
    audio = (Flag 'audio')
    file = (Flag 'file')
    restart = (Flag 'restart')
    recording = (Flag 'recording')
    block_input = (Flag 'blocking')
    privacy_mode = (Flag 'privacy')
  }
}
($obj | ConvertTo-Json -Compress -Depth 5)
"#;

#[cfg(target_os = "macos")]
fn macos_cm_pids() -> Vec<u32> {
    let out = Command::new("pgrep")
        .args(["-lf", "--", "--cm"])
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .output();
    let Ok(o) = out else {
        return Vec::new();
    };
    let t = String::from_utf8_lossy(&o.stdout);
    let mut pids = Vec::new();
    for line in t.lines() {
        let ll = line.to_ascii_lowercase();
        let engine = ll.contains("rustdesk")
            || ll.contains("deekx")
            || ll.contains("deekxengine")
            || ll.contains("deekx-engine")
            || ll.contains("deekxsession");
        if !(ll.contains("--cm") && engine) {
            continue;
        }
        // --connect oturumu CM değildir; sağ tık / uzak masaüstü penceresine dokunma.
        if ll.contains("--connect") {
            continue;
        }
        if let Some(pid) = line.split_whitespace().next().and_then(|s| s.parse::<u32>().ok()) {
            pids.push(pid);
        }
    }
    pids
}

#[cfg(target_os = "macos")]
fn macos_cm_pids_exist() -> bool {
    !macos_cm_pids().is_empty()
}

#[cfg(target_os = "macos")]
fn macos_cm_pid_list() -> String {
    macos_cm_pids()
        .iter()
        .map(|p| p.to_string())
        .collect::<Vec<_>>()
        .join(", ")
}

#[cfg(target_os = "macos")]
fn macos_osascript(script: &str) -> Result<String, String> {
    let mut cmd = Command::new("osascript");
    cmd.args(["-e", script]);
    let out = run_hidden(&mut cmd)?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

#[cfg(target_os = "macos")]
fn macos_cm_snapshot() -> Result<EngineCmStatus, String> {
    if !macos_cm_pids_exist() {
        return Ok(EngineCmStatus::default());
    }
    let pid_list = macos_cm_pid_list();
    if pid_list.is_empty() {
        return Ok(EngineCmStatus::default());
    }
    let script = format!(
        r#"
tell application "System Events"
  set blob to ""
  set winTitle to ""
  repeat with pid in {{{pid_list}}}
    try
      tell (first process whose unix id is pid)
        repeat with w in windows
          try
            set wt to name of w
            if winTitle is "" then set winTitle to wt
            set blob to blob & wt & linefeed
            try
              set blob to blob & (value of static texts of w as string) & linefeed
            end try
            try
              repeat with b in (buttons of w)
                set blob to blob & (name of b) & linefeed
              end repeat
            end try
            try
              set position of w to {{-2400, -2400}}
            end try
          end try
        end repeat
      end tell
    end try
  end repeat
  return winTitle & "||" & blob
end tell
"#
    );
    let raw = macos_osascript(&script).unwrap_or_default();
    let (title, blob) = raw.split_once("||").unwrap_or((raw.as_str(), ""));
    let all = format!("{title}\n{blob}");
    if title.is_empty() && blob.trim().is_empty() {
        // CM süreci var ama AX okunamadı — yine de Deekx onayını göster
        return Ok(EngineCmStatus {
            pending: true,
            authorized: false,
            peer_name: "Deekx yetkili".into(),
            peer_id: String::new(),
            title: String::new(),
            permissions: EngineCmPermissions::all_on(),
        });
    }
    let authorized = blob_authorized(&all);
    let pending = !authorized && (blob_pending(&all) || macos_cm_pids_exist());
    Ok(EngineCmStatus {
        pending,
        authorized,
        peer_name: parse_peer_name(title, blob),
        peer_id: parse_peer_id(&all),
        title: title.to_string(),
        permissions: EngineCmPermissions::all_on(),
    })
}

#[cfg(target_os = "macos")]
fn macos_cm_hide() -> Result<(), String> {
    if !macos_cm_pids_exist() {
        return Ok(());
    }
    let pid_list = macos_cm_pid_list();
    if pid_list.is_empty() {
        return Ok(());
    }
    let script = format!(
        r#"
tell application "System Events"
  repeat with pid in {{{pid_list}}}
    try
      tell (first process whose unix id is pid)
        repeat with w in windows
          try
            set position of w to {{-2400, -2400}}
          end try
        end repeat
      end tell
    end try
  end repeat
end tell
"#
    );
    let _ = macos_osascript(&script);
    Ok(())
}

#[cfg(target_os = "macos")]
fn macos_cm_click(labels: &[&str]) -> Result<(), String> {
    let list = labels
        .iter()
        .map(|s| format!("\"{}\"", s.replace('"', "")))
        .collect::<Vec<_>>()
        .join(", ");
    let pid_list = macos_cm_pid_list();
    if pid_list.is_empty() {
        return Err("Deekx onay penceresi yok".into());
    }
    let script = format!(
        r#"
tell application "System Events"
  set labels to {{{list}}}
  repeat with pid in {{{pid_list}}}
    try
      tell (first process whose unix id is pid)
        repeat with w in windows
          try
            set position of w to {{80, 80}}
            repeat with lab in labels
              try
                click (first button of w whose name is lab)
                set position of w to {{-2400, -2400}}
                return "ok"
              end try
            end repeat
            try
              repeat with b in (buttons of w)
                set bn to name of b
                repeat with lab in labels
                  if bn is lab then
                    click b
                    set position of w to {{-2400, -2400}}
                    return "ok"
                  end if
                end repeat
              end repeat
            end try
            set position of w to {{-2400, -2400}}
          end try
        end repeat
      end tell
    end try
  end repeat
  return "miss"
end tell
"#
    );
    let r = macos_osascript(&script)?;
    if r.contains("ok") {
        Ok(())
    } else {
        Err("Deekx onay düğmesi motor penceresinde bulunamadı".into())
    }
}

#[cfg(target_os = "macos")]
fn macos_cm_toggle(name: &str) -> Result<(), String> {
    let needle = match name {
        "keyboard" => "keyboard",
        "clipboard" => "clipboard",
        "audio" => "audio",
        "file" => "file",
        "restart" => "restart",
        "recording" => "recording",
        "block_input" => "blocking",
        "privacy_mode" => "privacy",
        other => other,
    };
    let pid_list = macos_cm_pid_list();
    if pid_list.is_empty() {
        return Ok(());
    }
    let script = format!(
        r#"
tell application "System Events"
  repeat with pid in {{{pid_list}}}
    try
      tell (first process whose unix id is pid)
        repeat with w in windows
          try
            set position of w to {{80, 80}}
            repeat with b in (buttons of w)
              set bn to name of b
              if bn contains "{needle}" then
                click b
                set position of w to {{-2400, -2400}}
                return "ok"
              end if
            end repeat
            set position of w to {{-2400, -2400}}
          end try
        end repeat
      end tell
    end try
  end repeat
  return "miss"
end tell
"#
    );
    let _ = macos_osascript(&script);
    Ok(())
}
