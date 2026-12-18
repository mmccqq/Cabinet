mod sessions;
mod workspace;
use anyhow::{Context, Result, bail, ensure};
use serde_json::{Value as V, json};
use std::{
    io::Write,
    path::PathBuf,
    process::{Command, Stdio},
    sync::{Mutex, MutexGuard},
};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
use tauri_plugin_notification::NotificationExt;
use workspace::Desk;

fn desk(app: &AppHandle) -> Result<MutexGuard<'_, Desk>> {
    app.state::<Mutex<Desk>>()
        .inner()
        .lock()
        .map_err(|_| anyhow::anyhow!("Workspace unavailable"))
}
fn confirm(app: &AppHandle, title: &str, text: &str) -> bool {
    app.dialog()
        .message(text)
        .title(title)
        .buttons(MessageDialogButtons::OkCancel)
        .blocking_show()
}

fn dispatch(app: &AppHandle, request: V) -> Result<V> {
    let field = |k: &str| request[k].as_str().unwrap_or("");
    let (method, root, path) = (field("method"), field("root"), field("path"));
    let folder = request["folder"].as_str().unwrap_or(".team");
    #[cfg(feature = "smoke")]
    eprintln!("UI action: {method}");
    match method {
        "start" => {
            let db = desk(app)?;
            Ok(json!({"roots":db.roots,"state":db.read("state")?}))
        }
        "save" => {
            ensure!(request["value"].is_object(), "Invalid workspace data");
            desk(app)?.write("state", &request["value"])?;
            Ok(json!(true))
        }
        "snapshot" => Ok(desk(app)?.snapshot(&request["folders"], request["force"] == true)),
        "add" | "folder" => {
            let mut picker = app.dialog().file();
            if method == "folder" {
                desk(app)?.registered(root)?;
                picker = picker.set_directory(root)
            }
            let Some(file) = picker.blocking_pick_folder() else {
                return Ok(json!(false));
            };
            let path = file.into_path()?;
            if method == "add" {
                let mut db = desk(app)?;
                db.remember(&path)?;
                Ok(json!(db.roots))
            } else {
                let sub = path
                    .strip_prefix(root)
                    .context("Choose a folder within this project")?
                    .to_str()
                    .context("Invalid folder name")?;
                desk(app)?.shared(root, sub)?;
                Ok(json!(sub))
            }
        }
        "forget" => {
            let mut db = desk(app)?;
            db.forget(root)?;
            Ok(json!(db.roots))
        }
        "init" | "export" => {
            let target = desk(app)?.shared(root, folder)?;
            let (title, details) = if method == "init" {
                (
                    "Initialize shared folders?",
                    "Creates missing folders and rules.md without replacing existing files.",
                )
            } else {
                (
                    "Export decision?",
                    "Creates a JSON file in responses/. The folder may be tracked by Git. This is feedback only.",
                )
            };
            if !confirm(app, title, &format!("{}\n{details}", target.display())) {
                return Ok(json!(false));
            }
            let db = desk(app)?;
            if method == "init" {
                db.initialize(root, folder)?;
                Ok(json!(true))
            } else {
                db.export(root, folder, &request["response"])
            }
        }
        "versions" | "image" => desk(app)?.preview(root, path, method == "versions"),
        "link" | "reveal" | "edit" => {
            let mut cmd = Command::new("/usr/bin/open");
            if method == "link" {
                let url = tauri::Url::parse(path)?;
                ensure!(
                    matches!(url.scheme(), "https" | "http"),
                    "Only web links are supported"
                );
                if !confirm(app, "Open in browser?", url.as_str()) {
                    return Ok(json!(false));
                }
                cmd.arg(url.as_str());
            } else {
                let doc = desk(app)?.document(root, path)?;
                if method == "reveal" {
                    cmd.arg("-R");
                } else {
                    cmd.args(["-b", "com.microsoft.VSCode"]);
                }
                cmd.arg(doc);
            }
            ensure!(cmd.status()?.success(), "Could not open the requested item");
            Ok(json!(true))
        }
        "copy" => {
            let mut child = Command::new("/usr/bin/pbcopy")
                .env("LC_CTYPE", "UTF-8")
                .stdin(Stdio::piped())
                .spawn()?;
            child
                .stdin
                .take()
                .context("Clipboard unavailable")?
                .write_all(path.as_bytes())?;
            ensure!(child.wait()?.success(), "Could not copy");
            Ok(json!(true))
        }
        "permission" => {
            app.notification().request_permission()?;
            Ok(json!(true))
        }
        "notify" => {
            app.notification()
                .builder()
                .title("Agents Workflow")
                .body(path.chars().take(140).collect::<String>())
                .show()?;
            Ok(json!(true))
        }
        "sessions" | "transcript" | "send" => {
            desk(app)?.registered(root)?;
            sessions::dispatch(method, root, &request)
        }
        #[cfg(feature = "smoke")]
        "smokeWait" => {
            std::thread::sleep(std::time::Duration::from_millis(
                request["ms"].as_u64().unwrap_or(150).min(500),
            ));
            Ok(json!(true))
        }
        #[cfg(feature = "smoke")]
        "smokeResult" => {
            eprintln!("{}", field("result"));
            std::process::exit(if field("result").starts_with("PASS") {
                0
            } else {
                1
            })
        }
        _ => bail!("Unknown desktop action"),
    }
}

#[tauri::command]
async fn workspace(app: AppHandle, request: V) -> Result<V, String> {
    tauri::async_runtime::spawn_blocking(move || {
        dispatch(&app, request).map_err(|e| format!("{e:#}"))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(not(feature = "smoke"))]
fn storage(app: &AppHandle) -> Result<PathBuf> {
    Ok(app.path().data_dir()?.join("Agents Workflow"))
}
#[cfg(feature = "smoke")]
fn storage(_app: &AppHandle) -> Result<PathBuf> {
    Ok(std::env::temp_dir().join(format!("workflow-test-{}", uuid::Uuid::new_v4())))
}
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app|{
            let dir=storage(app.handle())?;
            let mut db=Desk::open(&dir)?;
            for arg in std::env::args().skip(1){
                if let Some(path)=arg.strip_prefix("--project="){db.remember(std::path::Path::new(path))?}
            }
            app.manage(Mutex::new(db));
            let window=app.get_webview_window("main").context("Main window unavailable")?;
            #[cfg(not(feature="smoke"))]
            {window.show()?;window.set_focus()?;}
            #[cfg(feature="smoke")]
            std::thread::spawn(move||{
                std::thread::sleep(std::time::Duration::from_millis(1800));
                let js=format!("(async()=>{{const invoke=window.__TAURI__.core.invoke;const result=await (async()=>{{ {} }})(); await invoke('workspace',{{request:{{method:'smokeResult',result}}}});}})()",include_str!("../../tests/smoke.js"));
                window.eval(&js).expect("Smoke test setup failed");
                std::thread::sleep(std::time::Duration::from_secs(65));
                eprintln!("UI timeout");
                std::process::exit(1);
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![workspace])
        .run(tauri::generate_context!()).expect("Could not start Agents Workflow");
}
