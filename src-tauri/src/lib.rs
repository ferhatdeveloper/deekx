mod lan_discovery;

use std::collections::HashMap;
use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};

use tauri::Manager;

static CONFIG_APPLIED: AtomicBool = AtomicBool::new(false);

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

/// `rustdesk --get-id` — motorun ürettiği peer ID.
#[tauri::command]
fn rustdesk_get_id(app: tauri::AppHandle) -> Result<String, String> {
    let bin = resolve_rustdesk_bin(&app)?;
    let output = Command::new(&bin)
        .arg("--get-id")
        .env("RUSTDESK_GET_ID", "1")
        .output()
        .map_err(|e| format!("--get-id çalıştırılamadı: {e}"))?;
    let stdout = String::from_utf8_lossy(&output.stdout);
    // Önce yalnızca stdout — stderr Flutter gürültüsü içerir
    let from_stdout = stdout
        .lines()
        .map(str::trim)
        .find_map(|l| {
            let digits: String = l.chars().filter(|c| c.is_ascii_digit()).collect();
            if digits.len() >= 6 && digits.len() <= 12 {
                Some(digits)
            } else {
                None
            }
        });
    if let Some(id) = from_stdout {
        return Ok(id);
    }
    let stderr = String::from_utf8_lossy(&output.stderr);
    let text = format!("{stdout}\n{stderr}");
    let id = text
        .lines()
        .map(str::trim)
        .find_map(|l| {
            let digits: String = l.chars().filter(|c| c.is_ascii_digit()).collect();
            if digits.len() >= 6 && digits.len() <= 12 {
                Some(digits)
            } else {
                None
            }
        })
        .ok_or_else(|| {
            format!(
                "Deekx motor ID okunamadı. Çıktı: {}",
                text.chars().take(160).collect::<String>()
            )
        })?;
    Ok(id)
}

/// Kalıcı (unattended) parola — motor `--password`.
#[tauri::command]
fn rustdesk_set_password(app: tauri::AppHandle, password: String) -> Result<(), String> {
    let bin = resolve_rustdesk_bin(&app)?;
    let status = Command::new(&bin)
        .arg("--password")
        .arg(&password)
        .status()
        .map_err(|e| format!("--password çalıştırılamadı: {e}"))?;
    if !status.success() {
        return Err("Parola ayarlanamadı — Deekx motor ve yetki gerekli.".into());
    }
    Ok(())
}

/// Apply self-host config once (no GUI home window).
#[tauri::command]
fn rustdesk_apply_config(
    app: tauri::AppHandle,
    config_string: Option<String>,
) -> Result<(), String> {
    let bin = resolve_rustdesk_bin(&app)?;
    if let Some(cfg) = config_string.filter(|s| !s.is_empty()) {
        if !CONFIG_APPLIED.swap(true, Ordering::SeqCst) {
            let status = Command::new(&bin)
                .arg("--config")
                .arg(&cfg)
                .status()
                .map_err(|e| format!("--config: {e}"))?;
            if !status.success() {
                CONFIG_APPLIED.store(false, Ordering::SeqCst);
                return Err("Motor config uygulanamadı".into());
            }
        }
    }
    Ok(())
}

/// Spawn Deekx engine sidecar. Empty args rejected (avoids opening home UI).
#[tauri::command]
fn launch_rustdesk(
    app: tauri::AppHandle,
    args: Vec<String>,
    apply_config: Option<bool>,
    config_string: Option<String>,
) -> Result<(), String> {
    let bin = resolve_rustdesk_bin(&app)?;

    if apply_config.unwrap_or(true) {
        if let Some(cfg) = config_string.filter(|s| !s.is_empty()) {
            if !CONFIG_APPLIED.swap(true, Ordering::SeqCst) {
                let _ = Command::new(&bin).arg("--config").arg(&cfg).status();
            }
        }
    }

    if args.is_empty() {
        return Err("Motor boş argümanla başlatılmaz (ana pencere engellendi)".into());
    }

    let mut cmd = Command::new(&bin);
    cmd.args(&args);
    cmd.spawn()
        .map_err(|e| format!("Deekx motor başlatılamadı ({}): {e}", bin.display()))?;
    Ok(())
}
