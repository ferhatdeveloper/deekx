//! GUI subsystem parent — Deekx.exe gibi konsolsuz süreçten --get-id.
#![windows_subsystem = "windows"]

use std::fs;
use std::io::Write;
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::{Command, Stdio};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn main() {
    let mut args = std::env::args().skip(1);
    let engine = PathBuf::from(args.next().expect("engine path"));
    let out_path = PathBuf::from(args.next().expect("result path"));
    let mut log = String::new();

    let mut cmd = Command::new(&engine);
    cmd.args(["--get-id"])
        .env("RUSTDESK_GET_ID", "1")
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    match cmd.output() {
        Ok(o) => {
            log.push_str(&format!(
                "direct_status={:?}\ndirect_stdout=[{}]\ndirect_stderr=[{}]\n",
                o.status.code(),
                String::from_utf8_lossy(&o.stdout).replace('\n', " | "),
                String::from_utf8_lossy(&o.stderr).replace('\n', " | ")
            ));
        }
        Err(e) => log.push_str(&format!("direct_err={e}\n")),
    }

    let line = format!("\"{}\" --get-id", engine.display());
    let mut cmd2 = Command::new("cmd");
    cmd2.args(["/C", &line])
        .creation_flags(CREATE_NO_WINDOW)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    match cmd2.output() {
        Ok(o) => {
            log.push_str(&format!(
                "cmd_status={:?}\ncmd_stdout=[{}]\ncmd_stderr=[{}]\n",
                o.status.code(),
                String::from_utf8_lossy(&o.stdout).replace('\n', " | "),
                String::from_utf8_lossy(&o.stderr).replace('\n', " | ")
            ));
        }
        Err(e) => log.push_str(&format!("cmd_err={e}\n")),
    }

    let mut f = fs::File::create(out_path).expect("write result");
    let _ = f.write_all(log.as_bytes());
}
