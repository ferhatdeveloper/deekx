mod lan_discovery;

use std::collections::HashMap;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use tauri::Manager;

/// hbbs’e kayıtlı peer ID genelde ≥9 hane. Kısa değer = parse gürültüsü / kayıt yok.
const MIN_PEER_ID_LEN: usize = 9;
const MAX_PEER_ID_LEN: usize = 12;

static SERVER_SPAWNED: AtomicBool = AtomicBool::new(false);

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .manage(lan_discovery::managed_state())
        .invoke_handler(tauri::generate_handler![
            launch_rustdesk,
            rustdesk_apply_config,
            rustdesk_engine_status,
            rustdesk_get_id,
            rustdesk_set_password,
            http_request,
            lan_discovery::lan_discovery_start,
            lan_discovery::lan_discovery_stop,
            lan_discovery::lan_discovery_peers,
        ])
        .run(tauri::generate_context!())
        .expect("Deekx başlatılamadı");
}

/// CORS’suz HTTP (webview engeli). Merkez/CRM login için.
#[tauri::command]
fn http_request(
    url: String,
    method: String,
    headers: Option<HashMap<String, String>>,
    body: Option<String>,
) -> Result<serde_json::Value, String> {
    let client = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .map_err(|e| format!("HTTP istemci: {e}"))?;

    let m = method.to_uppercase();
    let mut req = match m.as_str() {
        "GET" => client.get(&url),
        "POST" => client.post(&url),
        "PUT" => client.put(&url),
        "PATCH" => client.patch(&url),
        "DELETE" => client.delete(&url),
        _ => return Err(format!("Desteklenmeyen method: {method}")),
    };

    if let Some(hs) = headers {
        for (k, v) in hs {
            req = req.header(k, v);
        }
    }
    if let Some(b) = body {
        req = req.body(b);
    }

    let res = req.send().map_err(|e| format!("İstek başarısız: {e}"))?;
    let status = res.status().as_u16();
    let ok = res.status().is_success();
    let content_type = res
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("application/json")
        .to_string();
    let body = res.text().map_err(|e| format!("Yanıt okunamadı: {e}"))?;
    Ok(serde_json::json!({
        "status": status,
        "ok": ok,
        "body": body,
        "contentType": content_type,
    }))
}

/// Deekx engine binary: env → bundle deekx-engine → legacy names → PATH.
fn resolve_rustdesk_bin(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    for key in ["DEEKX_ENGINE_PATH", "DEEKX_RUSTDESK_PATH"] {
        if let Ok(p) = std::env::var(key) {
            let path = PathBuf::from(p.trim());
            if path.is_file() {
                return Ok(path);
            }
        }
    }

    if let Ok(res) = app.path().resource_dir() {
        let candidates = [
            res.join("rustdesk").join("deekx-engine.exe"),
            res.join("rustdesk").join("deekx-engine"),
            res.join("rustdesk").join("deekx-engine.sh"),
            res.join("resources").join("rustdesk").join("deekx-engine.exe"),
            res.join("resources").join("rustdesk").join("deekx-engine"),
            res.join("resources").join("rustdesk").join("deekx-engine.sh"),
            res.join("deekx-engine.exe"),
            res.join("deekx-engine"),
        ];
        for c in candidates {
            if c.is_file() {
                return Ok(c);
            }
        }
    }

    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            for name in [
                "deekx-engine.exe",
                "deekx-engine",
                "rustdesk.exe",
                "rustdesk",
            ] {
                let c = dir.join(name);
                if c.is_file() {
                    return Ok(c);
                }
                let nested = dir.join("rustdesk").join(name);
                if nested.is_file() {
                    return Ok(nested);
                }
            }
        }
    }

    for c in mac_app_candidates() {
        if c.is_file() {
            return Ok(c);
        }
    }

    // Sistem `rustdesk` bilinçli dışlandı — bağımsız ana ekran açıyor.
    which_bin("deekx-engine")
        .ok_or_else(|| "Deekx motor bulunamadı — deekx-engine paketini kurun".into())
}

fn mac_app_candidates() -> Vec<PathBuf> {
    let mut out = Vec::new();
    let home = std::env::var_os("HOME").map(PathBuf::from);
    // Başsız motor (LSUIElement) — Deekx host yalnızca CLI ile çağırır; ana ekran yok.
    if let Some(h) = home.as_ref() {
        let support = h.join("Library/Application Support/com.deekx.desktop/engine");
        out.push(support.join("DeekxEngine.app/Contents/MacOS/RustDesk"));
        out.push(support.join("DeekxEngine.app/Contents/MacOS/Deekx"));
        out.push(support.join("DeekxEngine.app/Contents/MacOS/deekx-engine"));
        // Kaynaklar altında sarmalayıcı script
        out.push(
            h.join("Library/Application Support/com.deekx.desktop/engine/deekx-engine"),
        );
    }
    let bases = [
        Some(PathBuf::from("/Applications")),
        home.as_ref().map(|h| h.join("Applications")),
    ];
    for base in bases.into_iter().flatten() {
        // Yalnızca Deekx motor paketleri — sistem RustDesk.app ana UI açar, kullanma.
        out.push(base.join("DeekxEngine.app/Contents/MacOS/RustDesk"));
        out.push(base.join("Deekx Engine.app/Contents/MacOS/deekx-engine"));
    }
    out
}

fn which_bin(name: &str) -> Option<PathBuf> {
    let path = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&path) {
        let candidate = dir.join(name);
        if candidate.is_file() {
            return Some(candidate);
        }
        #[cfg(windows)]
        {
            let with_exe = dir.join(format!("{name}.exe"));
            if with_exe.is_file() {
                return Some(with_exe);
            }
        }
    }
    None
}

#[tauri::command]
fn rustdesk_engine_status(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    match resolve_rustdesk_bin(&app) {
        Ok(path) => Ok(serde_json::json!({
            "ok": true,
            "path": path.to_string_lossy(),
        })),
        Err(e) => Ok(serde_json::json!({
            "ok": false,
            "error": e,
        })),
    }
}

fn is_valid_peer_id(id: &str) -> bool {
    let len = id.len();
    (MIN_PEER_ID_LEN..=MAX_PEER_ID_LEN).contains(&len) && id.chars().all(|c| c.is_ascii_digit())
}

/// Yalnızca satırın tamamı 9–12 haneli rakam ise kabul et.
/// Karışık Flutter/stderr satırlarından digit toplamak sahte 7 haneli ID üretir — YASAK.
fn parse_peer_id_line(line: &str) -> Option<String> {
    let t = line.trim();
    if is_valid_peer_id(t) {
        return Some(t.to_string());
    }
    None
}

fn parse_peer_id_from_text(text: &str) -> Option<String> {
    text.lines().find_map(parse_peer_id_line)
}

/// Windows’ta konsol/Flutter yan penceresini bastır (özellikle --server / --get-id).
fn configure_engine_cmd(cmd: &mut Command, hide_window: bool) {
    cmd.stdin(Stdio::null());
    if hide_window {
        cmd.stdout(Stdio::null()).stderr(Stdio::null());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }
    }
}

fn engine_output(bin: &PathBuf, args: &[&str]) -> Result<std::process::Output, String> {
    let mut cmd = Command::new(bin);
    cmd.args(args).env("RUSTDESK_GET_ID", "1");
    // output() için stdout/stderr gerekir — CREATE_NO_WINDOW yeterli
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd.stdin(Stdio::null())
        .output()
        .map_err(|e| format!("motor komutu başarısız ({args:?}): {e}"))
}

fn engine_prefs_id_path() -> Option<PathBuf> {
    engine_prefs2_path().map(|p| p.with_file_name("RustDesk.toml"))
}

fn read_id_from_prefs() -> Option<String> {
    let path = engine_prefs_id_path()?;
    let text = std::fs::read_to_string(path).ok()?;
    for line in text.lines() {
        let t = line.trim();
        for (prefix, quote) in [("id = '", '\''), ("id = \"", '"')] {
            if let Some(rest) = t.strip_prefix(prefix) {
                if let Some(id) = rest.strip_suffix(quote) {
                    let digits: String = id.chars().filter(|c| c.is_ascii_digit()).collect();
                    if is_valid_peer_id(&digits) {
                        return Some(digits);
                    }
                }
            }
        }
    }
    None
}

/// `rustdesk --get-id` + prefs — yalnızca ≥9 haneli gerçek peer ID.
#[tauri::command]
fn rustdesk_get_id(app: tauri::AppHandle) -> Result<String, String> {
    let bin = resolve_rustdesk_bin(&app)?;

    // 1) CLI stdout (gizli pencere)
    if let Ok(output) = engine_output(&bin, &["--get-id"]) {
        let stdout = String::from_utf8_lossy(&output.stdout);
        if let Some(id) = parse_peer_id_from_text(&stdout) {
            return Ok(id);
        }
        // stderr’e düşme — Flutter gürültüsü sahte ID üretir
    }

    // 2) RustDesk.toml içindeki id
    if let Some(id) = read_id_from_prefs() {
        return Ok(id);
    }

    Err(
        "Motor kayıtlı değil — 9+ haneli Deekx ID yok. --server çalışıyor ve sunucu ayarlı olmalı."
            .into(),
    )
}

/// Kalıcı (unattended) parola — motor `--password` (gizli).
#[tauri::command]
fn rustdesk_set_password(app: tauri::AppHandle, password: String) -> Result<(), String> {
    let bin = resolve_rustdesk_bin(&app)?;
    let mut cmd = Command::new(&bin);
    cmd.arg("--password").arg(&password);
    configure_engine_cmd(&mut cmd, true);
    let status = cmd
        .status()
        .map_err(|e| format!("--password çalıştırılamadı: {e}"))?;
    if !status.success() {
        return Err(
            "Parola ayarlanamadı — taşınabilir motorda yönetici kurulumu gerekebilir.".into(),
        );
    }
    Ok(())
}

/// Motor tercih dosyası (macOS: ~/Library/Preferences/com.carriez.RustDesk/).
/// `--config` yönetici istediği için self-host ayarını doğrudan yazar.
fn engine_prefs2_path() -> Option<PathBuf> {
    #[cfg(target_os = "macos")]
    {
        let home = std::env::var_os("HOME")?;
        Some(
            PathBuf::from(home)
                .join("Library/Preferences/com.carriez.RustDesk/RustDesk2.toml"),
        )
    }
    #[cfg(target_os = "windows")]
    {
        let appdata = std::env::var_os("APPDATA")?;
        Some(
            PathBuf::from(appdata)
                .join("RustDesk")
                .join("config")
                .join("RustDesk2.toml"),
        )
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let home = std::env::var_os("HOME")?;
        Some(
            PathBuf::from(home)
                .join(".config/rustdesk/RustDesk2.toml"),
        )
    }
}

fn replace_quoted_assignment(src: &str, key: &str, val: &str) -> Option<String> {
    let prefix = format!("{key} = '");
    let mut out = String::with_capacity(src.len() + val.len() + 16);
    let mut found = false;
    for line in src.lines() {
        let trimmed = line.trim_start();
        if trimmed.starts_with(&prefix) && trimmed.ends_with('\'') {
            out.push_str(&format!("{key} = '{val}'"));
            out.push('\n');
            found = true;
        } else {
            out.push_str(line);
            out.push('\n');
        }
    }
    if found {
        Some(out)
    } else {
        None
    }
}

fn upsert_toml_option(src: &str, key: &str, val: &str) -> String {
    if let Some(replaced) = replace_quoted_assignment(src, key, val) {
        return replaced;
    }
    let line = format!("{key} = '{val}'");
    if let Some(idx) = src.find("[options]") {
        let insert_at = idx + "[options]".len();
        let mut out = String::with_capacity(src.len() + line.len() + 2);
        out.push_str(&src[..insert_at]);
        out.push('\n');
        out.push_str(&line);
        out.push_str(&src[insert_at..]);
        return out;
    }
    format!("{src}\n[options]\n{line}\n")
}

/// Self-host ID/relay/key — prefs dosyasına yaz (rs-ny public sunucusunu ez).
fn write_engine_server_prefs(host: &str, key: &str, relay: &str) -> Result<(), String> {
    let host = host.trim();
    let key = key.trim();
    let relay = if relay.trim().is_empty() {
        host
    } else {
        relay.trim()
    };
    if host.is_empty() || key.is_empty() {
        return Err("Sunucu host/key boş".into());
    }

    let path = engine_prefs2_path().ok_or("Motor prefs yolu bulunamadı")?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("prefs dizin: {e}"))?;
    }

    let mut text = if path.is_file() {
        std::fs::read_to_string(&path).unwrap_or_default()
    } else {
        String::new()
    };

    let rendezvous = format!("{host}:21116");
    if let Some(replaced) = replace_quoted_assignment(&text, "rendezvous_server", &rendezvous) {
        text = replaced;
    } else {
        text = format!("rendezvous_server = '{rendezvous}'\nnat_type = 1\nserial = 0\n\n{text}");
    }

    text = upsert_toml_option(&text, "custom-rendezvous-server", host);
    text = upsert_toml_option(&text, "relay-server", relay);
    text = upsert_toml_option(&text, "key", key);

    std::fs::write(&path, text).map_err(|e| format!("prefs yazılamadı: {e}"))?;
    Ok(())
}

/// Apply self-host config — yalnızca prefs dosyası.
/// `--config` CLI yönetici ister ve Windows’ta RustDesk ana penceresini tetikleyebilir; kullanılmaz.
#[tauri::command]
fn rustdesk_apply_config(
    _app: tauri::AppHandle,
    _config_string: Option<String>,
    host: Option<String>,
    key: Option<String>,
    relay: Option<String>,
) -> Result<(), String> {
    let host = host.unwrap_or_else(|| "id.exfinpdks.com".into());
    let key = key.unwrap_or_else(|| {
        "HROZ0LJA3iFUR7BfH3Yo5fDZWbJ0sUR4hjjVZT2GPW4=".into()
    });
    let relay = relay.unwrap_or_else(|| host.clone());
    write_engine_server_prefs(&host, &key, &relay)?;
    Ok(())
}

fn args_are_headless_server(args: &[String]) -> bool {
    args.first().map(|a| a == "--server").unwrap_or(false)
}

fn args_open_home_ui(args: &[String]) -> bool {
    args.is_empty()
        || args.iter().any(|a| a.is_empty())
        || args.first().map(|a| !a.starts_with("--")).unwrap_or(true)
}

/// Spawn Deekx engine sidecar.
/// `--server` gizlenir (ayrı RustDesk ana penceresi yok). Boş argüman reddedilir.
#[tauri::command]
fn launch_rustdesk(
    app: tauri::AppHandle,
    args: Vec<String>,
    apply_config: Option<bool>,
    _config_string: Option<String>,
    host: Option<String>,
    key: Option<String>,
    relay: Option<String>,
) -> Result<(), String> {
    let bin = resolve_rustdesk_bin(&app)?;

    if apply_config.unwrap_or(true) {
        let host = host.unwrap_or_else(|| "id.exfinpdks.com".into());
        let key = key.unwrap_or_else(|| {
            "HROZ0LJA3iFUR7BfH3Yo5fDZWbJ0sUR4hjjVZT2GPW4=".into()
        });
        let relay = relay.unwrap_or_else(|| host.clone());
        let _ = write_engine_server_prefs(&host, &key, &relay);
        // --config CLI kasıtlı yok: admin ister + ana pencere açabilir
    }

    if args_open_home_ui(&args) {
        return Err("Motor boş/geçersiz argümanla başlatılmaz (RustDesk ana pencere engellendi)".into());
    }

    let headless = args_are_headless_server(&args);

    let mut cmd = Command::new(&bin);
    cmd.args(&args);
    // --server: penceresiz. --connect vb.: oturum penceresi gerekli.
    configure_engine_cmd(&mut cmd, headless);
    cmd.spawn()
        .map_err(|e| format!("Deekx motor başlatılamadı ({}): {e}", bin.display()))?;

    if headless {
        SERVER_SPAWNED.store(true, Ordering::SeqCst);
        // Portable ilk extract / Flutter flaş — ID ve hide için kısa bekle
        std::thread::sleep(Duration::from_millis(500));
        hide_engine_ui_windows_best_effort();
    }
    Ok(())
}

/// Deekx host açıkken motorun RustDesk ana penceresini gizle (best-effort).
/// Dikkat: başlık tam "Deekx" olan Tauri host penceresine dokunma.
fn hide_engine_ui_windows_best_effort() {
    #[cfg(windows)]
    {
        let script = r#"
$code = @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public class DeekxHideEngine {
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  public static void Run() {
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      var sb = new StringBuilder(256);
      GetWindowText(h, sb, 256);
      var t = sb.ToString();
      // Yalnızca motor UI — Deekx host (başlık "Deekx") gizlenmez
      if (t == "RustDesk" || t.StartsWith("RustDesk ") || t == "Deekx Engine" || t.StartsWith("Deekx Engine"))
        ShowWindow(h, 0);
      return true;
    }, IntPtr.Zero);
  }
}
'@
try { Add-Type -TypeDefinition $code -ErrorAction SilentlyContinue } catch {}
try { [DeekxHideEngine]::Run() } catch {}
"#;
        let mut cmd = Command::new("powershell");
        cmd.args([
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-Command",
            script,
        ]);
        configure_engine_cmd(&mut cmd, true);
        let _ = cmd.status();
    }
}
