mod engine_cm;
mod lan_discovery;

use std::collections::HashMap;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Output, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use tauri::Manager;

/// hbbs’e kayıtlı peer ID genelde ≥9 hane. Kısa değer = parse gürültüsü / kayıt yok.
const MIN_PEER_ID_LEN: usize = 9;
const MAX_PEER_ID_LEN: usize = 12;

static SERVER_SPAWNED: AtomicBool = AtomicBool::new(false);
static RUNTIME_PASSWORD: std::sync::Mutex<String> = std::sync::Mutex::new(String::new());

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .manage(lan_discovery::managed_state())
        .invoke_handler(tauri::generate_handler![
            launch_rustdesk,
            focus_engine_session,
            rustdesk_apply_config,
            rustdesk_engine_status,
            rustdesk_get_id,
            rustdesk_set_password,
            http_request,
            lan_discovery::lan_discovery_start,
            lan_discovery::lan_discovery_stop,
            lan_discovery::lan_discovery_peers,
            prepare_outgoing_session,
            macos_control_permission_hint,
            engine_cm::engine_cm_status,
            engine_cm::engine_cm_accept,
            engine_cm::engine_cm_reject,
            engine_cm::engine_cm_disconnect,
            engine_cm::engine_cm_toggle_permission,
        ])
        .setup(|app| {
            brand_macos_engine_best_effort(app.handle());
            brand_windows_engine_best_effort(app.handle());
            // Eski süreç Dock/görev çubuğunda RustDesk ikonu tutar; markadan sonra yeniden başlar.
            restart_engine_server_after_brand(app.handle());
            engine_cm::start_watcher();
            start_engine_window_guard();
            dump_ci_id_if_requested(app.handle());
            Ok(())
        })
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
            res.join("resources").join("rustdesk").join("RustDesk.exe"),
            res.join("rustdesk").join("RustDesk.exe"),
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
            // NSIS: $INSTDIR\deekx.exe + $INSTDIR\resources\rustdesk\deekx-engine.exe
            let nested_dirs = [
                dir.join("resources").join("rustdesk"),
                dir.join("rustdesk"),
                dir.to_path_buf(),
            ];
            for folder in nested_dirs {
                for name in [
                    "deekx-engine.exe",
                    "deekx-engine",
                    "RustDesk.exe",
                    "rustdesk.exe",
                    "rustdesk",
                ] {
                    let c = folder.join(name);
                    if c.is_file() {
                        return Ok(c);
                    }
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
        out.push(support.join("DeekxEngine.app/Contents/MacOS/deekx-engine"));
        out.push(support.join("DeekxEngine.app/Contents/MacOS/Deekx"));
        out.push(support.join("DeekxEngine.app/Contents/MacOS/RustDesk"));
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
        out.push(base.join("DeekxEngine.app/Contents/MacOS/deekx-engine"));
        out.push(base.join("DeekxEngine.app/Contents/MacOS/Deekx"));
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

fn engine_output(bin: &PathBuf, args: &[&str]) -> Result<Output, String> {
    let mut cmd = Command::new(bin);
    cmd.args(args).env("RUSTDESK_GET_ID", "1");
    if let Some(dir) = bin.parent() {
        cmd.current_dir(dir);
    }
    // output() için stdout/stderr gerekir — CREATE_NO_WINDOW yeterli
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd.stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut child = cmd
        .spawn()
        .map_err(|e| format!("motor komutu başarısız ({args:?}): {e}"))?;
    let started = Instant::now();
    let timeout = Duration::from_secs(12);
    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                let mut stdout = Vec::new();
                let mut stderr = Vec::new();
                if let Some(mut out) = child.stdout.take() {
                    let _ = out.read_to_end(&mut stdout);
                }
                if let Some(mut err) = child.stderr.take() {
                    let _ = err.read_to_end(&mut stderr);
                }
                return Ok(Output {
                    status,
                    stdout,
                    stderr,
                });
            }
            Ok(None) => {
                if started.elapsed() > timeout {
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err(format!("motor komutu zaman aşımı ({args:?})"));
                }
                std::thread::sleep(Duration::from_millis(40));
            }
            Err(e) => return Err(format!("motor komutu beklenemedi ({args:?}): {e}")),
        }
    }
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

fn parse_generated_id_line(line: &str) -> Option<String> {
    let idx = line.find("Generated id ")?;
    let digits: String = line[idx + "Generated id ".len()..]
        .chars()
        .take_while(|c| c.is_ascii_digit())
        .collect();
    if is_valid_peer_id(&digits) {
        Some(digits)
    } else {
        None
    }
}

fn parse_generated_id_file(path: &Path) -> Option<String> {
    let text = std::fs::read_to_string(path).ok()?;
    text.lines().rev().find_map(parse_generated_id_line)
}

/// 1.5.5 ID’yi enc_id olarak saklar; düz `id` prefs yedekleri boş kalır.
/// `--get-id` logundaki `Generated id #########` gerçek peer ID’dir.
fn read_id_from_engine_logs() -> Option<String> {
    let mut roots = Vec::new();
    #[cfg(windows)]
    if let Some(appdata) = std::env::var_os("APPDATA") {
        roots.push(PathBuf::from(appdata).join("RustDesk").join("log"));
    }
    #[cfg(target_os = "macos")]
    if let Some(home) = std::env::var_os("HOME") {
        let home = PathBuf::from(home);
        roots.push(home.join("Library/Logs/RustDesk"));
        roots.push(home.join("Library/Preferences/com.carriez.RustDesk"));
    }
    for root in roots {
        if let Some(id) = parse_generated_id_file(&root) {
            return Some(id);
        }
        let Ok(entries) = std::fs::read_dir(&root) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_file() {
                if let Some(id) = parse_generated_id_file(&path) {
                    return Some(id);
                }
            } else if path.is_dir() {
                let Ok(inner) = std::fs::read_dir(&path) else {
                    continue;
                };
                for file in inner.flatten() {
                    if let Some(id) = parse_generated_id_file(&file.path()) {
                        return Some(id);
                    }
                }
            }
        }
    }
    None
}

fn read_peer_id_from_engine(bin: &PathBuf) -> Option<String> {
    if let Ok(output) = engine_output(bin, &["--get-id"]) {
        let stdout = String::from_utf8_lossy(&output.stdout);
        if let Some(id) = parse_peer_id_from_text(&stdout) {
            return Some(id);
        }
        let stderr = String::from_utf8_lossy(&output.stderr);
        if let Some(id) = parse_peer_id_from_text(&stderr) {
            return Some(id);
        }
        if let Some(id) = stdout.lines().chain(stderr.lines()).find_map(parse_generated_id_line)
        {
            return Some(id);
        }
    }
    read_id_from_prefs().or_else(read_id_from_engine_logs)
}

/// Motor toml’unu tam şema ile oluştursun — yalnızca `password = ...` yazmak ID üretimini bozabilir.
fn ensure_engine_config_initialized(bin: &PathBuf) {
    let Some(path) = engine_prefs_id_path() else {
        let _ = engine_output(bin, &["--get-id"]);
        return;
    };
    let text = std::fs::read_to_string(&path).unwrap_or_default();
    if text.contains("enc_id") || text.contains("key_pair") {
        return;
    }
    let _ = engine_output(bin, &["--get-id"]);
}

/// `rustdesk --get-id` + prefs/log — yalnızca ≥9 haneli gerçek peer ID.
#[tauri::command]
fn rustdesk_get_id(app: tauri::AppHandle) -> Result<String, String> {
    let bin = resolve_rustdesk_bin(&app)?;
    ensure_engine_config_initialized(&bin);

    for attempt in 0..5 {
        if let Some(id) = read_peer_id_from_engine(&bin) {
            return Ok(id);
        }
        if attempt == 1 {
            let _ = spawn_engine_server(&bin);
        }
        std::thread::sleep(Duration::from_millis(280));
    }

    Err(
        "Motor kayıtlı değil — 9+ haneli Deekx ID yok. --server çalışıyor ve sunucu ayarlı olmalı."
            .into(),
    )
}

fn dump_ci_id_if_requested(app: &tauri::AppHandle) {
    let Ok(path) = std::env::var("DEEKX_CI_ID_FILE") else {
        return;
    };
    if path.trim().is_empty() {
        return;
    }
    let mut lines = Vec::new();
    match std::env::current_exe() {
        Ok(p) => lines.push(format!("current_exe={}", p.display())),
        Err(e) => lines.push(format!("current_exe_err={e}")),
    }
    match app.path().resource_dir() {
        Ok(p) => lines.push(format!("resource_dir={}", p.display())),
        Err(e) => lines.push(format!("resource_dir_err={e}")),
    }
    match resolve_rustdesk_bin(app) {
        Ok(bin) => {
            lines.push(format!("bin={}", bin.display()));
            match engine_output(&bin, &["--get-id"]) {
                Ok(output) => {
                    lines.push(format!(
                        "stdout={:?}",
                        String::from_utf8_lossy(&output.stdout)
                    ));
                    lines.push(format!(
                        "stderr={:?}",
                        String::from_utf8_lossy(&output.stderr)
                    ));
                    lines.push(format!("status={}", output.status));
                }
                Err(e) => lines.push(format!("engine_output_err={e}")),
            }
        }
        Err(e) => lines.push(format!("resolve_err={e}")),
    }
    match rustdesk_get_id(app.clone()) {
        Ok(id) => lines.push(format!("id={id}")),
        Err(e) => lines.push(format!("get_id_err={e}")),
    }
    let _ = std::fs::write(path, lines.join("\n"));
}

fn sanitize_id_server_host(raw: &str) -> String {
    let mut host = raw.trim().to_string();
    let lower = host.to_ascii_lowercase();
    for prefix in ["https://", "http://"] {
        if lower.starts_with(prefix) {
            host = host[prefix.len()..].to_string();
            break;
        }
    }
    if let Some((h, _)) = host.split_once('/') {
        host = h.to_string();
    }
    if let Some((h, port)) = host.rsplit_once(':') {
        if !h.is_empty() && port.chars().all(|c| c.is_ascii_digit()) {
            host = h.to_string();
        }
    }
    let host = host.trim().trim_matches('.').to_string();
    let lower = host.to_ascii_lowercase();
    if host.is_empty()
        || lower.contains("tauri.localhost")
        || lower == "localhost"
        || lower.starts_with("127.")
        || lower == "::1"
        || host.contains(' ')
    {
        return "id.exfinpdks.com".into();
    }
    host
}

fn toml_escape_single(val: &str) -> String {
    val.replace('\\', "\\\\").replace('\'', "\\'")
}

fn read_toml_quoted(text: &str, key: &str) -> Option<String> {
    for line in text.lines() {
        let t = line.trim();
        for quote in ['\'', '"'] {
            let prefix = format!("{key} = {quote}");
            if let Some(rest) = t.strip_prefix(&prefix) {
                if let Some(v) = rest.strip_suffix(quote) {
                    return Some(v.to_string());
                }
            }
        }
    }
    None
}

fn replace_toml_quoted(src: &str, key: &str, val: &str) -> String {
    let escaped = toml_escape_single(val);
    let mut out = String::with_capacity(src.len() + escaped.len() + 16);
    let mut found = false;
    for line in src.lines() {
        let trimmed = line.trim_start();
        let is_key = trimmed.starts_with(&format!("{key} = '"))
            || trimmed.starts_with(&format!("{key} = \""));
        if is_key {
            out.push_str(&format!("{key} = '{escaped}'"));
            out.push('\n');
            found = true;
        } else {
            out.push_str(line);
            out.push('\n');
        }
    }
    if !found {
        if !out.is_empty() && !out.ends_with('\n') {
            out.push('\n');
        }
        out.push_str(&format!("{key} = '{escaped}'\n"));
    }
    out
}

/// Taşınabilir motor `--password` kurulum+admin ister ve çoğu kez exit 0 döner.
/// 1.5.5 kalıcı parolayı RustDesk.toml içinden okur; `--server` ayaktayken
/// eski (hash’li) parolayı toml’a geri yazabilir — yazmadan önce süreç durmalı.
fn write_engine_permanent_password(password: &str) -> Result<bool, String> {
    let password = password.trim();
    if password.len() < 4 {
        return Err("Parola en az 4 karakter olmalı".into());
    }
    let path = engine_prefs_id_path().ok_or("Motor prefs yolu bulunamadı")?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("prefs dizin: {e}"))?;
    }
    let mut text = if path.is_file() {
        std::fs::read_to_string(&path).unwrap_or_default()
    } else {
        String::new()
    };
    let current = read_toml_quoted(&text, "password").unwrap_or_default();
    let salt = read_toml_quoted(&text, "salt").unwrap_or_default();
    let stamp_path = path.with_file_name("deekx-password.stamp");
    if engine_password_storage_matches(&current, &salt, password) {
        let _ = std::fs::write(&stamp_path, password);
        return Ok(false);
    }
    text = replace_toml_quoted(&text, "password", password);
    std::fs::write(&path, text).map_err(|e| format!("parola yazılamadı: {e}"))?;
    let _ = std::fs::write(&stamp_path, password);
    Ok(true)
}

fn read_engine_password_storage() -> (String, String, String) {
    let Some(path) = engine_prefs_id_path() else {
        return (String::new(), String::new(), String::new());
    };
    let text = std::fs::read_to_string(&path).unwrap_or_default();
    let current = read_toml_quoted(&text, "password").unwrap_or_default();
    let salt = read_toml_quoted(&text, "salt").unwrap_or_default();
    let stamp = std::fs::read_to_string(path.with_file_name("deekx-password.stamp")).unwrap_or_default();
    (current, salt, stamp)
}

fn engine_password_storage_matches(storage: &str, salt: &str, plain: &str) -> bool {
    if storage.is_empty() || plain.is_empty() {
        return false;
    }
    if storage == plain {
        return true;
    }
    // 1.5.5 disk biçimi: 01 + şifreli(00 + base64(h1)). Makine anahtarı olmadan
    // çözülmez; yalnızca düz 00+base64(h1) (ara/hash) doğrulanır.
    if let Some(h1) = decode_permanent_password_h1_unencrypted(storage) {
        if salt.is_empty() {
            return false;
        }
        return compute_permanent_password_h1(plain, salt) == h1;
    }
    false
}

/// 1.5.5 `01…` yerel şifreli kalıcı parola — UI rakam parolası değildir.
fn engine_password_storage_opaque(storage: &str) -> bool {
    if storage.is_empty() || storage.chars().all(|c| c.is_ascii_digit()) {
        return false;
    }
    storage.starts_with("00") || storage.starts_with("01")
}

fn compute_permanent_password_h1(password: &str, salt: &str) -> [u8; 32] {
    use sha2::{Digest, Sha256};
    let mut hasher = Sha256::new();
    hasher.update(password.as_bytes());
    hasher.update(salt.as_bytes());
    let out = hasher.finalize();
    let mut h1 = [0u8; 32];
    h1.copy_from_slice(&out);
    h1
}

fn decode_permanent_password_h1_unencrypted(storage: &str) -> Option<[u8; 32]> {
    use base64::Engine;
    let encoded = storage.strip_prefix("00")?;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(encoded.as_bytes())
        .ok()?;
    if bytes.len() != 32 {
        return None;
    }
    let mut h1 = [0u8; 32];
    h1.copy_from_slice(&bytes);
    Some(h1)
}

fn engine_server_running() -> bool {
    #[cfg(target_os = "macos")]
    {
        mac_engine_server_running()
    }
    #[cfg(target_os = "windows")]
    {
        let mut cmd = Command::new("powershell");
        cmd.args([
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-Command",
            "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match '--server' -and ($_.Name -match 'deekx-engine|rustdesk|RustDesk') } | Select-Object -First 1 | ForEach-Object { 'yes' }",
        ]);
        configure_engine_cmd(&mut cmd, false);
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }
        cmd.output()
            .ok()
            .map(|o| String::from_utf8_lossy(&o.stdout).contains("yes"))
            .unwrap_or(false)
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        Command::new("pgrep")
            .args(["-f", "--server"])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .map(|s| s.success())
            .unwrap_or(false)
    }
}

fn stop_engine_server() {
    #[cfg(target_os = "macos")]
    {
        // KeepAlive ajanı pkill sonrası hemen RustDesk adıyla geri açıyordu.
        bootout_macos_engine_launch_agent();
        for pat in ["RustDesk --server", "deekx-engine --server", "Deekx --server"] {
            let _ = Command::new("pkill").args(["-f", pat]).status();
        }
    }
    #[cfg(target_os = "windows")]
    {
        let mut cmd = Command::new("powershell");
        cmd.args([
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-Command",
            "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match '--server' -and ($_.Name -match 'deekx-engine|rustdesk|RustDesk') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }",
        ]);
        configure_engine_cmd(&mut cmd, true);
        let _ = cmd.status();
    }
    SERVER_SPAWNED.store(false, Ordering::SeqCst);
    for _ in 0..25 {
        if !engine_server_running() {
            break;
        }
        std::thread::sleep(Duration::from_millis(80));
    }
}

#[cfg(target_os = "macos")]
fn mac_engine_server_running() -> bool {
    ["RustDesk --server", "deekx-engine --server", "Deekx --server"]
        .iter()
        .any(|pat| {
            Command::new("pgrep")
                .args(["-f", pat])
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status()
                .map(|s| s.success())
                .unwrap_or(false)
        })
}

fn spawn_engine_server(bin: &PathBuf) -> Result<(), String> {
    if engine_server_running() {
        SERVER_SPAWNED.store(true, Ordering::SeqCst);
        return Ok(());
    }
    #[cfg(target_os = "macos")]
    {
        if bootstrap_macos_engine_launch_agent() {
            SERVER_SPAWNED.store(true, Ordering::SeqCst);
            std::thread::sleep(Duration::from_millis(500));
            hide_engine_ui_windows_best_effort();
            if engine_server_running() {
                return Ok(());
            }
        }
    }
    let mut cmd = Command::new(bin);
    cmd.arg("--server");
    if let Some(dir) = bin.parent() {
        cmd.current_dir(dir);
    }
    configure_engine_cmd(&mut cmd, true);
    cmd.spawn()
        .map_err(|e| format!("Deekx motor --server başlatılamadı ({}): {e}", bin.display()))?;
    SERVER_SPAWNED.store(true, Ordering::SeqCst);
    std::thread::sleep(Duration::from_millis(500));
    hide_engine_ui_windows_best_effort();
    Ok(())
}

fn apply_password_runtime_options() {
    if let Some(path) = engine_prefs2_path() {
        let mut text = if path.is_file() {
            std::fs::read_to_string(&path).unwrap_or_default()
        } else {
            String::new()
        };
        // UI parolası = kalıcı motor parolası. Geçici (OTP) parola kapalı — aksi halde
        // Deekx’te görünen şifre “yanlış” sayılır.
        text = upsert_toml_option(&text, "approve-mode", "password-click");
        text = upsert_toml_option(&text, "verification-method", "use-permanent-password");
        text = apply_full_control_options(text);
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let _ = std::fs::write(&path, text);
    }
}

/// Kalıcı (unattended) parola — prefs dosyasına yaz (CLI --password kurulum ister).
/// `--server` toml’u bellekte tutar; önce süreç durur, parola yazılır, sonra açılır.
#[tauri::command]
fn rustdesk_set_password(app: tauri::AppHandle, password: String) -> Result<(), String> {
    let password = password.trim().to_string();
    if password.len() < 4 {
        return Err("Parola en az 4 karakter olmalı".into());
    }
    if let Ok(bin) = resolve_rustdesk_bin(&app) {
        ensure_engine_config_initialized(&bin);
    }
    let already = RUNTIME_PASSWORD
        .lock()
        .map(|g| g.as_str() == password)
        .unwrap_or(false);
    let (current, salt, stamp) = read_engine_password_storage();
    let matches = engine_password_storage_matches(&current, &salt, &password);
    // Aynı oturumda motor parolayı 01… şifrelemiş olabilir; damga UI ile aynıysa dokunma.
    let keep_opaque =
        already && engine_password_storage_opaque(&current) && stamp.trim() == password;
    let need_write = !matches && !keep_opaque;
    let running = engine_server_running();
    let control_ready = host_full_control_on_disk();
    // İlk senkron: leftover --server eski parolayı / izleme-only izinleri bellekte tutuyor olabilir.
    let need_restart = running && (!already || need_write || !control_ready);

    if need_restart {
        stop_engine_server();
    }
    if need_write {
        let _ = write_engine_permanent_password(&password)?;
    } else if let Some(path) = engine_prefs_id_path() {
        let _ = std::fs::write(path.with_file_name("deekx-password.stamp"), &password);
    }
    apply_password_runtime_options();
    if need_restart {
        let bin = resolve_rustdesk_bin(&app)?;
        spawn_engine_server(&bin)?;
    }
    if let Ok(mut g) = RUNTIME_PASSWORD.lock() {
        *g = password;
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
    let host = sanitize_id_server_host(host);
    let key = key.trim();
    let relay = if relay.trim().is_empty() {
        host.clone()
    } else {
        sanitize_id_server_host(relay)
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

    text = upsert_toml_option(&text, "custom-rendezvous-server", &host);
    text = upsert_toml_option(&text, "relay-server", &relay);
    text = upsert_toml_option(&text, "key", key);
    // Parola doğruysa ekstra tık yok; parola yoksa Deekx onay UI gösterir.
    text = upsert_toml_option(&text, "approve-mode", "password-click");
    text = upsert_toml_option(&text, "verification-method", "use-permanent-password");
    text = apply_full_control_options(text);

    std::fs::write(&path, text).map_err(|e| format!("prefs yazılamadı: {e}"))?;
    Ok(())
}

/// Gelen bağlantıda izleme-only olmasın: klavye/fare, pano, dosya, ses açık.
fn apply_full_control_options(mut text: String) -> String {
    text = upsert_toml_option(&text, "access-mode", "full");
    text = upsert_toml_option(&text, "enable-keyboard", "Y");
    text = upsert_toml_option(&text, "enable-clipboard", "Y");
    text = upsert_toml_option(&text, "enable-file-transfer", "Y");
    text = upsert_toml_option(&text, "enable-audio", "Y");
    text = upsert_toml_option(&text, "enable-tunnel", "Y");
    text = upsert_toml_option(&text, "enable-remote-restart", "Y");
    text = upsert_toml_option(&text, "enable-record-session", "Y");
    text = upsert_toml_option(&text, "view-only", "N");
    text
}

fn host_full_control_on_disk() -> bool {
    let Some(path) = engine_prefs2_path() else {
        return false;
    };
    let Ok(text) = std::fs::read_to_string(path) else {
        return false;
    };
    text.contains("access-mode = 'full'")
        && text.contains("enable-keyboard = 'Y'")
        && text.contains("view-only = 'N'")
}

fn engine_peers_dir() -> Option<PathBuf> {
    engine_prefs_id_path().and_then(|p| p.parent().map(|d| d.join("peers")))
}

fn upsert_peer_bool(text: &str, key: &str, value: bool) -> String {
    let line = format!("{key} = {value}");
    let mut out = String::new();
    let mut found = false;
    for raw in text.lines() {
        let trimmed = raw.trim_start();
        if trimmed.starts_with(&format!("{key} ")) || trimmed.starts_with(&format!("{key}=")) {
            out.push_str(&line);
            out.push('\n');
            found = true;
        } else {
            out.push_str(raw);
            out.push('\n');
        }
    }
    if !found {
        if !out.is_empty() && !out.ends_with('\n') {
            out.push('\n');
        }
        out.push_str(&line);
        out.push('\n');
    }
    out
}

/// Giden kontrol oturumu view-only kalmasın. İzle modu ayrıca view_only açar.
fn write_peer_view_only(peer_id: &str, view_only: bool) {
    let id: String = peer_id.chars().filter(|c| c.is_ascii_digit()).collect();
    if id.len() < 9 {
        return;
    }
    let Some(dir) = engine_peers_dir() else {
        return;
    };
    let _ = std::fs::create_dir_all(&dir);
    let path = dir.join(format!("{id}.toml"));
    let mut text = if path.is_file() {
        std::fs::read_to_string(&path).unwrap_or_default()
    } else {
        String::new()
    };
    text = upsert_peer_bool(&text, "view_only", view_only);
    if !view_only {
        text = upsert_peer_bool(&text, "disable_clipboard", false);
        text = upsert_peer_bool(&text, "disable_audio", false);
        text = upsert_peer_bool(&text, "enable-file-copy-paste", true);
    }
    let _ = std::fs::write(path, text);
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
    let host = sanitize_id_server_host(&host.unwrap_or_else(|| "id.exfinpdks.com".into()));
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

fn args_are_session(args: &[String]) -> bool {
    args.first()
        .map(|a| {
            matches!(
                a.as_str(),
                "--connect"
                    | "--play"
                    | "--file-transfer"
                    | "--view-camera"
                    | "--port-forward"
                    | "--terminal"
                    | "--rdp"
            )
        })
        .unwrap_or(false)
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
    brand_macos_engine_best_effort(&app);
    brand_windows_engine_best_effort(&app);
    let bin = resolve_rustdesk_bin(&app)?;

    if apply_config.unwrap_or(true) {
        let host = sanitize_id_server_host(&host.unwrap_or_else(|| "id.exfinpdks.com".into()));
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

    if args_are_headless_server(&args) {
        return spawn_engine_server(&bin);
    }

    let bin = if args_are_session(&args) {
        prepare_session_engine_launch(&app).unwrap_or(bin)
    } else {
        bin
    };

    let mut cmd = Command::new(&bin);
    cmd.args(&args);
    // --connect vb.: oturum penceresi gerekli.
    configure_engine_cmd(&mut cmd, false);
    cmd.spawn()
        .map_err(|e| format!("Deekx motor başlatılamadı ({}): {e}", bin.display()))?;
    hide_engine_ui_windows_best_effort();
    if args_are_session(&args) {
        schedule_raise_engine_session();
    }
    Ok(())
}

#[tauri::command]
fn focus_engine_session() -> Result<(), String> {
    raise_engine_session_windows();
    Ok(())
}

#[tauri::command]
fn prepare_outgoing_session(peer_id: String, view_only: bool) -> Result<(), String> {
    write_peer_view_only(&peer_id, view_only);
    apply_password_runtime_options();
    Ok(())
}

/// Mac denetleyicide Accessibility yoksa görüntü gelir, fare/klavye gitmez.
#[tauri::command]
fn macos_control_permission_hint() -> String {
    #[cfg(target_os = "macos")]
    {
        let trusted = Command::new("osascript")
            .args([
                "-e",
                "tell application \"System Events\" to get UI elements enabled",
            ])
            .output()
            .ok()
            .map(|o| String::from_utf8_lossy(&o.stdout).to_lowercase().contains("true"))
            .unwrap_or(false);
        if trusted {
            String::new()
        } else {
            "Mac Erişilebilirlik izni kapalı — görüntü gelir, fare/klavye/sağ tık gitmez. Sistem Ayarları → Gizlilik → Erişilebilirlik: Deekx ve Deekx Session.".into()
        }
    }
    #[cfg(not(target_os = "macos"))]
    {
        String::new()
    }
}

fn start_engine_window_guard() {
    std::thread::Builder::new()
        .name("deekx-engine-win".into())
        .spawn(|| loop {
            hide_engine_ui_windows_best_effort();
            std::thread::sleep(Duration::from_millis(1800));
        })
        .ok();
}

/// Mac: --server ajan kalsın; --connect ayrı GUI oturumu olsun (sağ tık / menü / tam ekran).
fn prepare_session_engine_launch(app: &tauri::AppHandle) -> Option<PathBuf> {
    #[cfg(target_os = "macos")]
    {
        brand_macos_engine_best_effort(app);
        ensure_macos_session_app(app)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app;
        None
    }
}

#[cfg(target_os = "macos")]
fn ensure_macos_session_app(app: &tauri::AppHandle) -> Option<PathBuf> {
    let home = std::env::var_os("HOME").map(PathBuf::from)?;
    let engine_root = home.join("Library/Application Support/com.deekx.desktop/engine");
    let src = engine_root.join("DeekxEngine.app");
    let dst = engine_root.join("DeekxSession.app");
    if !src.is_dir() {
        return None;
    }
    let src_bin = src.join("Contents/MacOS/deekx-engine");
    let dst_bin = dst.join("Contents/MacOS/deekx-engine");
    let needs_copy = !dst_bin.is_file()
        || std::fs::metadata(&src_bin)
            .ok()
            .and_then(|m| m.modified().ok())
            .zip(std::fs::metadata(&dst_bin).ok().and_then(|m| m.modified().ok()))
            .map(|(a, b)| a > b)
            .unwrap_or(true);
    if needs_copy {
        let _ = std::fs::remove_dir_all(&dst);
        let _ = Command::new("ditto").arg(&src).arg(&dst).status();
    }
    let plist = dst.join("Contents/Info.plist");
    if plist.is_file() {
        let _ = Command::new("plutil")
            .args(["-replace", "CFBundleDisplayName", "-string", "Deekx"])
            .arg(&plist)
            .status();
        let _ = Command::new("plutil")
            .args(["-replace", "CFBundleName", "-string", "Deekx"])
            .arg(&plist)
            .status();
        let _ = Command::new("plutil")
            .args(["-replace", "CFBundleIdentifier", "-string", "com.deekx.session"])
            .arg(&plist)
            .status();
        // Normal GUI uygulaması: sağ tık, menü çubuğu, tam ekran.
        let _ = Command::new("plutil")
            .args(["-replace", "LSUIElement", "-bool", "NO"])
            .arg(&plist)
            .status();
        if dst.join("Contents/MacOS/deekx-engine").is_file() {
            let _ = Command::new("plutil")
                .args(["-replace", "CFBundleExecutable", "-string", "deekx-engine"])
                .arg(&plist)
                .status();
        }
    }
    if let Some(icns) = deekx_icns_path(app) {
        let dest = dst.join("Contents/Resources/AppIcon.icns");
        if dest.parent().map(|p| p.is_dir()).unwrap_or(false) {
            let _ = std::fs::copy(icns, dest);
        }
    }
    write_deekx_flutter_icon(&dst);
    refresh_macos_launch_services(&dst);
    let bin = dst.join("Contents/MacOS/deekx-engine");
    if bin.is_file() {
        Some(bin)
    } else {
        let fallback = dst.join("Contents/MacOS/RustDesk");
        fallback.is_file().then_some(fallback)
    }
}

fn schedule_raise_engine_session() {
    std::thread::Builder::new()
        .name("deekx-raise-session".into())
        .spawn(|| {
            for _ in 0..20 {
                raise_engine_session_windows();
                std::thread::sleep(Duration::from_millis(400));
            }
        })
        .ok();
}

fn raise_engine_session_windows() {
    #[cfg(windows)]
    {
        let script = r#"
$code = @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public class DeekxRaiseSession {
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool SetWindowText(IntPtr h, string t);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  public static uint[] Pids = new uint[0];
  static bool Has(uint pid) {
    if (Pids == null) return false;
    for (int i = 0; i < Pids.Length; i++) if (Pids[i] == pid) return true;
    return false;
  }
  public static void Run() {
    EnumWindows((h, l) => {
      uint pid;
      GetWindowThreadProcessId(h, out pid);
      if (!Has(pid)) return true;
      var sb = new StringBuilder(512);
      GetWindowText(h, sb, 512);
      var t = sb.ToString();
      ShowWindow(h, 9);
      if (!string.IsNullOrEmpty(t) && t.IndexOf("RustDesk") >= 0) {
        SetWindowText(h, t.Replace("RustDesk", "Deekx"));
      } else if (string.IsNullOrEmpty(t) || t == "Deekx Engine") {
        SetWindowText(h, "Deekx");
      }
      SetForegroundWindow(h);
      return true;
    }, IntPtr.Zero);
  }
}
'@
try { Add-Type -TypeDefinition $code -ErrorAction SilentlyContinue } catch {}
$pids = @()
Get-CimInstance Win32_Process | ForEach-Object {
  $cl = [string]$_.CommandLine
  if ($cl -match '--connect|--play|--file-transfer|--view-camera|--port-forward|--terminal|--rdp') {
    $pids += [uint32]$_.ProcessId
  }
}
try {
  [DeekxRaiseSession]::Pids = [uint32[]]$pids
  [DeekxRaiseSession]::Run()
} catch {}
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
    #[cfg(target_os = "macos")]
    {
        let out = Command::new("pgrep")
            .args(["-lf", "DeekxSession.app|DeekxEngine.app|deekx-engine|RustDesk"])
            .output();
        let Ok(out) = out else { return };
        let text = String::from_utf8_lossy(&out.stdout);
        let mut pids: Vec<u32> = Vec::new();
        for line in text.lines() {
            let session = line.contains("--connect")
                || line.contains("--file-transfer")
                || line.contains("--view-camera")
                || line.contains("--port-forward")
                || line.contains("--terminal")
                || line.contains("--rdp")
                || line.contains("--play");
            if !session {
                continue;
            }
            if let Some(pid) = line.split_whitespace().next().and_then(|s| s.parse::<u32>().ok()) {
                pids.push(pid);
            }
        }
        if pids.is_empty() {
            return;
        }
        let pid_list = pids
            .iter()
            .map(|p| p.to_string())
            .collect::<Vec<_>>()
            .join(", ");
        let script = format!(
            r#"
tell application "System Events"
  repeat with pid in {{{pid_list}}}
    try
      tell (first process whose unix id is pid)
        set frontmost to true
        repeat with w in windows
          try
            set visible of w to true
          end try
          try
            set wt to name of w
            if wt contains "RustDesk" then
              set AppleScript's text item delimiters to "RustDesk"
              set parts to text items of wt
              set AppleScript's text item delimiters to "Deekx"
              set name of w to parts as string
              set AppleScript's text item delimiters to ""
            end if
          end try
          try
            perform action "AXRaise" of w
          end try
        end repeat
      end tell
    end try
  end repeat
end tell
"#
        );
        let _ = Command::new("osascript").args(["-e", &script]).status();
    }
}

/// Motor süreçlerini görev çubuğundan düşür; ana ekran flaşını gizle.
/// --connect oturum penceresi görünür kalır ama başlık Deekx olur.
/// CM onay penceresi engine_cm izleyicisinde Deekx UI ile değiştirilir.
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
  [DllImport("user32.dll")] public static extern bool SetWindowText(IntPtr h, string t);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr h, int n, int v);
  public static uint[] HidePids = new uint[0];
  public static uint[] SessionPids = new uint[0];
  const int GWL_EXSTYLE = -20;
  const int WS_EX_APPWINDOW = 0x40000;
  const int WS_EX_TOOLWINDOW = 0x80;
  static bool Has(uint[] arr, uint pid) {
    if (arr == null) return false;
    for (int i = 0; i < arr.Length; i++) if (arr[i] == pid) return true;
    return false;
  }
  public static void Run() {
    EnumWindows((h, l) => {
      uint pid;
      GetWindowThreadProcessId(h, out pid);
      bool hide = Has(HidePids, pid);
      bool session = Has(SessionPids, pid);
      if (!hide && !session) return true;
      var sb = new StringBuilder(512);
      GetWindowText(h, sb, 512);
      var t = sb.ToString();
      if (hide) {
        ShowWindow(h, 0);
        int ex = GetWindowLong(h, GWL_EXSTYLE);
        SetWindowLong(h, GWL_EXSTYLE, (ex | WS_EX_TOOLWINDOW) & ~WS_EX_APPWINDOW);
      }
      if (!string.IsNullOrEmpty(t) && t.IndexOf("RustDesk") >= 0) {
        SetWindowText(h, t.Replace("RustDesk", "Deekx"));
      } else if (session && (string.IsNullOrEmpty(t) || t == "RustDesk" || t == "Deekx Engine")) {
        SetWindowText(h, "Deekx");
      }
      return true;
    }, IntPtr.Zero);
  }
}
'@
try { Add-Type -TypeDefinition $code -ErrorAction SilentlyContinue } catch {}
$hide = @()
$session = @()
Get-CimInstance Win32_Process | ForEach-Object {
  if ($_.Name -notmatch 'deekx-engine|rustdesk|RustDesk') { return }
  $cl = [string]$_.CommandLine
  if ($cl -match '--connect|--play|--file-transfer|--view-camera|--port-forward|--terminal|--rdp') {
    $session += [uint32]$_.ProcessId
  } elseif ($cl -match '--server|--cm') {
    $hide += [uint32]$_.ProcessId
  }
}
try {
  [DeekxHideEngine]::HidePids = [uint32[]]$hide
  [DeekxHideEngine]::SessionPids = [uint32[]]$session
  [DeekxHideEngine]::Run()
} catch {}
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
    #[cfg(target_os = "macos")]
    {
        hide_macos_engine_home_windows();
    }
}

fn brand_macos_engine_best_effort(app: &tauri::AppHandle) {
    #[cfg(target_os = "macos")]
    {
        let Some(home) = std::env::var_os("HOME").map(PathBuf::from) else {
            return;
        };
        let app_dir = home.join("Library/Application Support/com.deekx.desktop/engine/DeekxEngine.app");
        let macos = app_dir.join("Contents/MacOS");
        let rustdesk_bin = macos.join("RustDesk");
        let deekx_bin = macos.join("deekx-engine");
        if rustdesk_bin.is_file() {
            let _ = std::fs::copy(&rustdesk_bin, &deekx_bin);
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let _ = std::fs::set_permissions(&deekx_bin, std::fs::Permissions::from_mode(0o755));
            }
        }
        let plist = app_dir.join("Contents/Info.plist");
        if plist.is_file() {
            let _ = Command::new("plutil")
                .args(["-replace", "CFBundleDisplayName", "-string", "Deekx"])
                .arg(&plist)
                .status();
            // Dock/tooltip kullanıcıya Deekx gösterir. CM izleyici PID ile eşleşir.
            let _ = Command::new("plutil")
                .args(["-replace", "CFBundleName", "-string", "Deekx"])
                .arg(&plist)
                .status();
            if deekx_bin.is_file() {
                let _ = Command::new("plutil")
                    .args(["-replace", "CFBundleExecutable", "-string", "deekx-engine"])
                    .arg(&plist)
                    .status();
            }
            // --server Dock’ta durmasın; --connect ayrı DeekxSession.app ile GUI olur.
            let _ = Command::new("plutil")
                .args(["-replace", "LSUIElement", "-bool", "YES"])
                .arg(&plist)
                .status();
        }
        if let Some(icns) = deekx_icns_path(app) {
            let dest = app_dir.join("Contents/Resources/AppIcon.icns");
            if dest.parent().map(|p| p.is_dir()).unwrap_or(false) {
                let _ = std::fs::copy(icns, dest);
            }
        }
        write_deekx_flutter_icon(&app_dir);
        refresh_macos_launch_services(&app_dir);
        rewrite_macos_engine_launch_agent();
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app;
    }
}

fn deekx_icns_path(app: &tauri::AppHandle) -> Option<PathBuf> {
    let mut cands = Vec::new();
    if let Ok(res) = app.path().resource_dir() {
        cands.push(res.join("icon.icns"));
        cands.push(res.join("icons/icon.icns"));
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            cands.push(dir.join("../Resources/icon.icns"));
            cands.push(dir.join("icon.icns"));
        }
    }
    cands.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("icons/icon.icns"));
    cands.into_iter().find(|p| p.is_file())
}

const DEEKX_MARK_SVG: &str = include_str!("../resources/deekx-mark.svg");

fn write_deekx_flutter_icon(root: &std::path::Path) {
    let cands = [
        root.join("Contents/Frameworks/App.framework/Versions/A/Resources/flutter_assets/assets/icon.svg"),
        root.join("Contents/Frameworks/App.framework/Resources/flutter_assets/assets/icon.svg"),
        root.join("data/flutter_assets/assets/icon.svg"),
        root.join("flutter_assets/assets/icon.svg"),
        root.join("resources/flutter_assets/assets/icon.svg"),
    ];
    for dest in cands {
        if dest.parent().map(|p| p.is_dir()).unwrap_or(false) {
            let _ = std::fs::write(dest, DEEKX_MARK_SVG);
        }
    }
}

#[cfg(target_os = "macos")]
fn refresh_macos_launch_services(app_dir: &std::path::Path) {
    let _ = Command::new("/usr/bin/touch").arg(app_dir).status();
    let lsregister = "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister";
    let _ = Command::new(lsregister).args(["-f"]).arg(app_dir).status();
}

#[cfg(target_os = "macos")]
fn macos_engine_launch_agent_plist() -> Option<PathBuf> {
    let home = std::env::var_os("HOME").map(PathBuf::from)?;
    let plist = home.join("Library/LaunchAgents/com.deekx.engine.server.plist");
    plist.is_file().then_some(plist)
}

#[cfg(target_os = "macos")]
fn macos_gui_uid() -> Option<String> {
    let out = Command::new("id").arg("-u").output().ok()?;
    let uid = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if uid.is_empty() {
        None
    } else {
        Some(uid)
    }
}

#[cfg(target_os = "macos")]
fn rewrite_macos_engine_launch_agent() {
    let Some(plist) = macos_engine_launch_agent_plist() else {
        return;
    };
    let Some(home) = std::env::var_os("HOME").map(PathBuf::from) else {
        return;
    };
    let bin = home.join(
        "Library/Application Support/com.deekx.desktop/engine/DeekxEngine.app/Contents/MacOS/deekx-engine",
    );
    if !bin.is_file() {
        return;
    }
    let bin_xml = bin
        .display()
        .to_string()
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;");
    let body = format!(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.deekx.engine.server</string>
  <key>ProgramArguments</key>
  <array>
    <string>{bin_xml}</string>
    <string>--server</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>/tmp/deekx-engine-server.out.log</string>
  <key>StandardErrorPath</key>
  <string>/tmp/deekx-engine-server.err.log</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>RUSTDESK_HEADLESS</key>
    <string>1</string>
  </dict>
</dict>
</plist>
"#
    );
    let _ = std::fs::write(plist, body);
}

#[cfg(target_os = "macos")]
fn bootout_macos_engine_launch_agent() {
    let Some(uid) = macos_gui_uid() else {
        return;
    };
    if macos_engine_launch_agent_plist().is_none() {
        return;
    }
    let _ = Command::new("launchctl")
        .args(["bootout", &format!("gui/{uid}/com.deekx.engine.server")])
        .status();
}

#[cfg(target_os = "macos")]
fn bootstrap_macos_engine_launch_agent() -> bool {
    rewrite_macos_engine_launch_agent();
    let Some(plist) = macos_engine_launch_agent_plist() else {
        return false;
    };
    let Some(uid) = macos_gui_uid() else {
        return false;
    };
    let domain = format!("gui/{uid}");
    let _ = Command::new("launchctl")
        .args(["bootstrap", &domain, &plist.to_string_lossy()])
        .status();
    let _ = Command::new("launchctl")
        .args(["kickstart", "-k", &format!("{domain}/com.deekx.engine.server")])
        .status();
    true
}

fn brand_windows_engine_best_effort(app: &tauri::AppHandle) {
    #[cfg(target_os = "windows")]
    {
        if let Ok(bin) = resolve_rustdesk_bin(app) {
            if let Some(dir) = bin.parent() {
                write_deekx_flutter_icon(dir);
            }
        }
        if let Ok(res) = app.path().resource_dir() {
            write_deekx_flutter_icon(&res.join("rustdesk"));
            write_deekx_flutter_icon(&res.join("resources").join("rustdesk"));
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = app;
    }
}

fn restart_engine_server_after_brand(app: &tauri::AppHandle) {
    // Açılışta ajanı kapatıp bırakma: Listem ekranı --server'ı yeniden açmayabilir.
    if engine_server_running() {
        stop_engine_server();
    }
    if let Ok(bin) = resolve_rustdesk_bin(app) {
        let _ = spawn_engine_server(&bin);
    }
}

#[cfg(target_os = "macos")]
fn hide_macos_engine_home_windows() {
    let out = Command::new("pgrep").args(["-lf", "DeekxEngine.app"]).output();
    let Ok(out) = out else { return };
    let text = String::from_utf8_lossy(&out.stdout);
    let mut pids: Vec<u32> = Vec::new();
    for line in text.lines() {
        let session = line.contains("--connect")
            || line.contains("--file-transfer")
            || line.contains("--view-camera")
            || line.contains("--port-forward")
            || line.contains("--terminal")
            || line.contains("--rdp");
        if session {
            continue;
        }
        if !(line.contains("--server") || line.contains("--cm")) {
            continue;
        }
        if let Some(pid) = line.split_whitespace().next().and_then(|s| s.parse::<u32>().ok()) {
            pids.push(pid);
        }
    }
    if pids.is_empty() {
        return;
    }
    let pid_list = pids
        .iter()
        .map(|p| p.to_string())
        .collect::<Vec<_>>()
        .join(", ");
    let script = format!(
        r#"
tell application "System Events"
  repeat with pid in {{{pid_list}}}
    try
      tell (first process whose unix id is pid)
        repeat with w in windows
          try
            set visible of w to false
          end try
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
    let _ = Command::new("osascript").args(["-e", &script]).status();
}
