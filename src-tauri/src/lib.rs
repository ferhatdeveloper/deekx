use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};

use tauri::Manager;

static CONFIG_APPLIED: AtomicBool = AtomicBool::new(false);

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(tauri::generate_handler![
            launch_rustdesk,
            rustdesk_engine_status,
            rustdesk_get_id,
            rustdesk_set_password
        ])
        .run(tauri::generate_context!())
        .expect("Deekx başlatılamadı");
}

/// Resolve RustDesk binary: DEEKX_RUSTDESK_PATH → bundled resource → PATH.
fn resolve_rustdesk_bin(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    if let Ok(p) = std::env::var("DEEKX_RUSTDESK_PATH") {
        let path = PathBuf::from(p.trim());
        if path.is_file() {
            return Ok(path);
        }
    }

    if let Ok(res) = app.path().resource_dir() {
        let candidates = [
            res.join("rustdesk").join("rustdesk.exe"),
            res.join("rustdesk").join("rustdesk"),
            res.join("resources").join("rustdesk").join("rustdesk.exe"),
            res.join("resources").join("rustdesk").join("rustdesk"),
            res.join("rustdesk.exe"),
            res.join("rustdesk"),
        ];
        for c in candidates {
            if c.is_file() {
                return Ok(c);
            }
        }
    }

    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            for name in ["rustdesk.exe", "rustdesk", "RustDesk.exe"] {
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

    which_bin("rustdesk")
        .or_else(|| which_bin("RustDesk"))
        .ok_or_else(|| {
            "RustDesk motoru bulunamadı. Kurun, PATH’e ekleyin veya DEEKX_RUSTDESK_PATH ayarlayın."
                .into()
        })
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
        .output()
        .map_err(|e| format!("--get-id çalıştırılamadı: {e}"))?;
    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    let text = format!("{stdout}{stderr}");
    let id = text
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty() && l.chars().any(|c| c.is_ascii_digit()))
        .map(|l| l.chars().filter(|c| c.is_ascii_digit()).collect::<String>())
        .filter(|s| s.len() >= 6)
        .ok_or_else(|| {
            format!(
                "RustDesk ID okunamadı (stdout boş). Motor çalışıyor mu? Çıktı: {}",
                text.chars().take(120).collect::<String>()
            )
        })?;
    Ok(id)
}

/// Kalıcı (unattended) parola — `rustdesk --password <pw>` (yönetici gerekebilir).
#[tauri::command]
fn rustdesk_set_password(app: tauri::AppHandle, password: String) -> Result<(), String> {
    let bin = resolve_rustdesk_bin(&app)?;
    let status = Command::new(&bin)
        .arg("--password")
        .arg(&password)
        .status()
        .map_err(|e| format!("--password çalıştırılamadı: {e}"))?;
    if !status.success() {
        return Err(
            "Parola ayarlanamadı — RustDesk kurulu ve yönetici yetkisi gerekebilir.".into(),
        );
    }
    Ok(())
}

/// Spawn RustDesk sidecar with CLI args. Optionally apply self-host --config once.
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
                let _ = Command::new(&bin).arg("--config").arg(&cfg).spawn();
            }
        }
    }

    let mut cmd = Command::new(&bin);
    cmd.args(&args);
    cmd.spawn()
        .map_err(|e| format!("RustDesk başlatılamadı ({}): {e}", bin.display()))?;
    Ok(())
}
