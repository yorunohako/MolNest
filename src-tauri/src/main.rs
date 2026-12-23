#![windows_subsystem = "windows"]
#![allow(non_snake_case)] // Windows binary name is MolNest.

use rfd::{AsyncFileDialog, FileHandle};
use serde_json::{json, Value};
use std::io::Write;
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use tauri::{Manager, WebviewWindow};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const IDLE_PRIORITY_CLASS: u32 = 0x40;

fn runtime_dir() -> Result<PathBuf, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let base = exe.parent().ok_or("无法确定 MolNest 所在目录")?;
    let mut runtime = base.join("runtime");
    if !runtime.try_exists().map_err(|e| e.to_string())? {
        // Cargo puts binaries in src-tauri/target/<profile> and test runners in its deps folder.
        if let Some(root) = base
            .ancestors()
            .skip(1)
            .take(2)
            .find(|dir| dir.ends_with("src-tauri/target"))
            .and_then(|target| target.parent()?.parent())
        {
            runtime = root.join("runtime");
        }
    }
    for name in ["node.exe", "server.mjs"] {
        if !runtime.join(name).is_file() {
            return Err(format!("缺少运行文件 {}", runtime.join(name).display()));
        }
    }
    Ok(runtime)
}

fn decode_reply(stdout: &[u8], stderr: &[u8], success: bool) -> Result<Value, String> {
    let mut reply: Value = serde_json::from_slice(stdout).unwrap_or(Value::Null);
    match reply["ok"].as_bool() {
        Some(true) if success && reply.get("data").is_some() => Ok(reply["data"].take()),
        Some(false) => Err(reply["error"]
            .as_str()
            .unwrap_or("本地服务没有返回错误详情")
            .to_owned()),
        _ => {
            let detail = String::from_utf8_lossy(stderr);
            let message: String = detail.trim().chars().take(512).collect();
            Err(format!("本地服务退出异常或响应格式错误。{message}"))
        }
    }
}

fn run_helper(method: String, params: Value) -> Result<Value, String> {
    let runtime = runtime_dir()?;
    let mut child = Command::new(runtime.join("node.exe"))
        .current_dir(&runtime)
        .arg(runtime.join("server.mjs"))
        .env_remove("NODE_OPTIONS")
        .env_remove("NODE_PATH")
        .creation_flags(CREATE_NO_WINDOW | IDLE_PRIORITY_CLASS)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("无法启动本地服务。{e}"))?;

    // The helper accepts exactly one request. Drop stdin before waiting for its reply.
    let request = json!({ "method": method, "params": params });
    let write_result = child
        .stdin
        .take()
        .unwrap()
        .write_all(request.to_string().as_bytes());
    let output = child
        .wait_with_output()
        .map_err(|e| format!("读取本地响应失败。{e}"))?;
    write_result.map_err(|e| format!("发送本地请求失败。{e}"))?;
    decode_reply(&output.stdout, &output.stderr, output.status.success())
}

#[tauri::command]
async fn rpc(method: String, params: Option<Value>) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        run_helper(method, params.unwrap_or_else(|| json!({})))
    })
    .await
    .map_err(|e| e.to_string())?
}

fn path_string(file: Option<FileHandle>) -> Result<Option<String>, String> {
    file.map(|handle| {
        handle
            .path()
            .to_str()
            .map(str::to_owned)
            .ok_or_else(|| "文件路径不是有效的 Unicode 文本".to_owned())
    })
    .transpose()
}

#[tauri::command]
async fn pick_file(window: WebviewWindow, kind: String) -> Result<Option<String>, String> {
    let dialog = AsyncFileDialog::new().set_parent(&window);
    let dialog = match kind.as_str() {
        "project" => dialog
            .set_title("打开项目")
            .add_filter("MolNest 项目", &["molp"]),
        "archive" => dialog.set_title("选择外部记录或模型").add_filter("外部 MS 文件", &["xsd", "xtd", "stp", "log", "txt", "json", "csv", "out", "std", "castep", "outmol"]),
        "official" => dialog.set_title("选择结构或轨迹").add_filter("MS 结构与轨迹", &["xsd","xtd"]),
        "trajectory" => dialog.set_title("选择轨迹（同目录需有同名 TRJ）").add_filter("MS 轨迹", &["xtd"]),
        "xsd" => dialog.set_title("选择 MS 结构").add_filter("MS 结构", &["xsd"]),
        "structure" => dialog
            .set_title("选择结构文件")
            .add_filter("分子结构", &["xsd", "pdb"]),
        _ => return Err("不支持的文件类型".into()),
    };
    path_string(dialog.pick_file().await)
}

#[tauri::command]
async fn save_file(window: WebviewWindow, suggested: String) -> Result<Option<String>, String> {
    let dialog = AsyncFileDialog::new()
        .set_parent(&window)
        .set_title("保存项目")
        .set_file_name(suggested)
        .add_filter("MolNest 项目", &["molp"]);
    path_string(dialog.save_file().await)
}

#[tauri::command]
async fn select_folder(window: WebviewWindow) -> Result<Option<String>, String> {
    let dialog = AsyncFileDialog::new()
        .set_parent(&window)
        .set_title("选择文件夹");
    path_string(dialog.pick_folder().await)
}

#[tauri::command]
fn window_action(window: WebviewWindow, action: String) -> Result<bool, String> {
    if window.label() != "main" {
        return Err("仅主窗口支持此操作".into());
    }
    match action.as_str() {
        "drag" => window.start_dragging(),
        "toggle_fullscreen" => {
            let next = !window.is_fullscreen().map_err(|e| e.to_string())?;
            window.set_fullscreen(next).map_err(|e| e.to_string())?;
            return Ok(next);
        }
        "leave_fullscreen" => window.set_fullscreen(false),
        "is_fullscreen" => return window.is_fullscreen().map_err(|e| e.to_string()),
        "toggle_maximize" => {
            if window.is_maximized().map_err(|e| e.to_string())? {
                window.unmaximize()
            } else {
                window.maximize()
            }
        }
        "minimize" => window.minimize(),
        "is_maximized" => Ok(()),
        // Keep the same CloseRequested event and save prompt as Alt+F4.
        "close" => window.close(),
        _ => return Err("不支持的窗口操作".into()),
    }
    .map_err(|e| e.to_string())?;
    window.is_maximized().map_err(|e| e.to_string())
}

#[tauri::command]
fn close_confirmed(window: WebviewWindow) -> Result<(), String> {
    window.destroy().map_err(|e| e.to_string())
}

fn main() {
    tauri::Builder::default()
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if let Some(view) = window.get_webview_window(window.label()) {
                    // Allow closing even when the front-end failed to initialize.
                    let request = "typeof window.requestClose === 'function' ? window.requestClose() : window.__TAURI__.core.invoke('close_confirmed')";
                    if view.eval(request).is_ok() {
                        api.prevent_close();
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            window_action,
            close_confirmed,
            rpc,
            pick_file,
            save_file,
            select_folder
        ])
        .run(tauri::generate_context!())
        .expect("MolNest 无法启动");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_explicit_null_and_preserves_data() {
        for data in [Value::Null, json!({"name": "水盒", "count": 1000})] {
            let reply = json!({"ok": true, "data": data}).to_string();
            assert_eq!(decode_reply(reply.as_bytes(), b"", true), Ok(data));
        }
    }

    #[test]
    fn surfaces_helper_errors_and_rejects_incomplete_responses() {
        let failure = br#"{"ok":false,"error":"unavailable"}"#;
        assert_eq!(
            decode_reply(failure, b"", false).unwrap_err(),
            "unavailable"
        );
        assert!(decode_reply(b"invalid", b"exit", true)
            .unwrap_err()
            .contains("exit"));
        assert!(decode_reply(br#"{"ok":true}"#, b"", true).is_err());
        assert!(decode_reply(br#"{"ok":true,"data":1}"#, b"", false).is_err());
    }
    #[test]
    #[ignore = "requires packaged runtime and built-in structures"]
    fn checks_bundled_helper_round_trip() {
        let info = run_helper("inspect".into(), json!({"keys": ["builtin/HOH.xsd"]})).unwrap();
        assert_eq!(info[0]["atoms"], 3, "{info}");
        assert!(run_helper("unknown".into(), json!({})).is_err());
    }
}
