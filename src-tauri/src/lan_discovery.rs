//! Yerel ağda Deekx cihaz keşfi (UDP broadcast).

use std::collections::HashMap;
use std::net::{Ipv4Addr, SocketAddr, UdpSocket};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

pub const LAN_PORT: u16 = 21129;
const PEER_TTL_SECS: u64 = 12;
const ANNOUNCE_EVERY: Duration = Duration::from_secs(3);

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LanPeer {
    pub id: String,
    pub name: String,
    pub host: String,
    pub ip: String,
    pub last_seen_ms: u64,
}

struct PeerLive {
    peer: LanPeer,
    seen: Instant,
}

pub struct LanDiscovery {
    running: AtomicBool,
    my_id: Mutex<String>,
    my_name: Mutex<String>,
    peers: Mutex<HashMap<String, PeerLive>>,
}

impl Default for LanDiscovery {
    fn default() -> Self {
        Self {
            running: AtomicBool::new(false),
            my_id: Mutex::new(String::new()),
            my_name: Mutex::new(String::new()),
            peers: Mutex::new(HashMap::new()),
        }
    }
}

fn local_hostname() -> String {
    if let Ok(h) = std::env::var("COMPUTERNAME") {
        let t = h.trim();
        if !t.is_empty() {
            return t.to_string();
        }
    }
    if let Ok(h) = std::env::var("HOSTNAME") {
        let t = h.trim();
        if !t.is_empty() {
            return t.to_string();
        }
    }
    if let Ok(out) = std::process::Command::new("hostname").output() {
        if let Ok(s) = String::from_utf8(out.stdout) {
            let t = s.trim();
            if !t.is_empty() {
                return t.to_string();
            }
        }
    }
    "deekx".into()
}

fn encode_hello(id: &str, name: &str, host: &str) -> Vec<u8> {
    // DEEKX1|hello|<id>|<name>|<host>
    format!(
        "DEEKX1|hello|{}|{}|{}",
        sanitize(id),
        sanitize(name),
        sanitize(host)
    )
    .into_bytes()
}

fn encode_query() -> Vec<u8> {
    b"DEEKX1|query".to_vec()
}

fn sanitize(s: &str) -> String {
    s.chars()
        .map(|c| if c == '|' || c == '\n' || c == '\r' { '_' } else { c })
        .take(64)
        .collect()
}

fn parse_packet(buf: &[u8]) -> Option<(String, Option<(String, String, String)>)> {
    let text = std::str::from_utf8(buf).ok()?.trim();
    let parts: Vec<&str> = text.split('|').collect();
    if parts.len() < 2 || parts[0] != "DEEKX1" {
        return None;
    }
    match parts[1] {
        "query" => Some(("query".into(), None)),
        "hello" if parts.len() >= 5 => {
            let id = parts[2].trim().to_string();
            if id.is_empty() {
                return None;
            }
            Some((
                "hello".into(),
                Some((
                    id,
                    parts[3].trim().to_string(),
                    parts[4].trim().to_string(),
                )),
            ))
        }
        _ => None,
    }
}

fn bind_socket() -> Result<UdpSocket, String> {
    let sock = UdpSocket::bind(SocketAddr::from((Ipv4Addr::UNSPECIFIED, LAN_PORT)))
        .map_err(|e| format!("LAN bind :{LAN_PORT}: {e}"))?;
    sock.set_broadcast(true)
        .map_err(|e| format!("broadcast: {e}"))?;
    sock.set_read_timeout(Some(Duration::from_millis(800)))
        .map_err(|e| format!("timeout: {e}"))?;
    sock.set_nonblocking(false)
        .map_err(|e| format!("blocking: {e}"))?;
    Ok(sock)
}

fn broadcast_addr() -> SocketAddr {
    SocketAddr::from((Ipv4Addr::BROADCAST, LAN_PORT))
}

fn emit_peers(app: &AppHandle, state: &LanDiscovery) {
    let now = Instant::now();
    let mut list = Vec::new();
    if let Ok(mut map) = state.peers.lock() {
        map.retain(|_, live| now.duration_since(live.seen).as_secs() < PEER_TTL_SECS);
        for live in map.values() {
            let mut p = live.peer.clone();
            p.last_seen_ms = now.duration_since(live.seen).as_millis() as u64;
            list.push(p);
        }
    }
    list.sort_by(|a, b| a.name.cmp(&b.name).then(a.id.cmp(&b.id)));
    let _ = app.emit("deekx-lan-peers", &list);
}

fn upsert_peer(state: &LanDiscovery, id: String, name: String, host: String, ip: String) {
    let my = state.my_id.lock().ok().map(|g| g.clone()).unwrap_or_default();
    if !my.is_empty() && id == my {
        return; // kendini listeleme
    }
    if let Ok(mut map) = state.peers.lock() {
        map.insert(
            id.clone(),
            PeerLive {
                peer: LanPeer {
                    id,
                    name: if name.is_empty() { host.clone() } else { name },
                    host,
                    ip,
                    last_seen_ms: 0,
                },
                seen: Instant::now(),
            },
        );
    }
}

fn spawn_worker(app: AppHandle, state: Arc<LanDiscovery>) {
    thread::spawn(move || {
        let sock = match bind_socket() {
            Ok(s) => s,
            Err(e) => {
                let _ = app.emit("deekx-lan-error", e);
                state.running.store(false, Ordering::SeqCst);
                return;
            }
        };

        let host = local_hostname();
        let mut buf = [0u8; 512];
        let mut last_announce = Instant::now()
            .checked_sub(ANNOUNCE_EVERY)
            .unwrap_or_else(Instant::now);

        // İlk sorgu
        let _ = sock.send_to(&encode_query(), broadcast_addr());

        while state.running.load(Ordering::SeqCst) {
            if last_announce.elapsed() >= ANNOUNCE_EVERY {
                let id = state.my_id.lock().ok().map(|g| g.clone()).unwrap_or_default();
                let name = state.my_name.lock().ok().map(|g| g.clone()).unwrap_or_default();
                if !id.is_empty() {
                    let pkt = encode_hello(&id, &name, &host);
                    let _ = sock.send_to(&pkt, broadcast_addr());
                }
                let _ = sock.send_to(&encode_query(), broadcast_addr());
                emit_peers(&app, &state);
                last_announce = Instant::now();
            }

            match sock.recv_from(&mut buf) {
                Ok((n, from)) => {
                    if let Some((op, hello)) = parse_packet(&buf[..n]) {
                        if op == "query" {
                            let id = state
                                .my_id
                                .lock()
                                .ok()
                                .map(|g| g.clone())
                                .unwrap_or_default();
                            let name = state
                                .my_name
                                .lock()
                                .ok()
                                .map(|g| g.clone())
                                .unwrap_or_default();
                            if !id.is_empty() {
                                let pkt = encode_hello(&id, &name, &host);
                                let _ = sock.send_to(&pkt, from);
                            }
                        } else if let Some((id, name, peer_host)) = hello {
                            upsert_peer(
                                &state,
                                id,
                                name,
                                peer_host,
                                from.ip().to_string(),
                            );
                            emit_peers(&app, &state);
                        }
                    }
                }
                Err(ref e)
                    if e.kind() == std::io::ErrorKind::WouldBlock
                        || e.kind() == std::io::ErrorKind::TimedOut => {}
                Err(_) => {
                    thread::sleep(Duration::from_millis(200));
                }
            }
        }
    });
}

#[tauri::command]
pub fn lan_discovery_start(
    app: AppHandle,
    state: State<'_, Arc<LanDiscovery>>,
    my_id: String,
    display_name: Option<String>,
) -> Result<serde_json::Value, String> {
    let id = my_id.replace(|c: char| !c.is_ascii_digit(), "");
    if id.len() < 6 {
        return Err("Geçersiz Deekx ID".into());
    }
    if let Ok(mut g) = state.my_id.lock() {
        *g = id;
    }
    if let Ok(mut g) = state.my_name.lock() {
        *g = display_name
            .unwrap_or_default()
            .trim()
            .chars()
            .take(48)
            .collect();
        if g.is_empty() {
            *g = local_hostname();
        }
    }

    if state
        .running
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_ok()
    {
        spawn_worker(app.clone(), state.inner().clone());
    }

    Ok(serde_json::json!({
        "ok": true,
        "port": LAN_PORT,
        "host": local_hostname(),
    }))
}

#[tauri::command]
pub fn lan_discovery_stop(state: State<'_, Arc<LanDiscovery>>) -> Result<(), String> {
    state.running.store(false, Ordering::SeqCst);
    if let Ok(mut map) = state.peers.lock() {
        map.clear();
    }
    Ok(())
}

#[tauri::command]
pub fn lan_discovery_peers(state: State<'_, Arc<LanDiscovery>>) -> Result<Vec<LanPeer>, String> {
    let now = Instant::now();
    let mut list = Vec::new();
    if let Ok(mut map) = state.peers.lock() {
        map.retain(|_, live| now.duration_since(live.seen).as_secs() < PEER_TTL_SECS);
        for live in map.values() {
            let mut p = live.peer.clone();
            p.last_seen_ms = now.duration_since(live.seen).as_millis() as u64;
            list.push(p);
        }
    }
    list.sort_by(|a, b| a.name.cmp(&b.name).then(a.id.cmp(&b.id)));
    Ok(list)
}

/// App setup helper
pub fn managed_state() -> Arc<LanDiscovery> {
    Arc::new(LanDiscovery::default())
}

#[allow(dead_code)]
pub fn ensure_registered(app: &AppHandle) {
    let _ = app;
}
