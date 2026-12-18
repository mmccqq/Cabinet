// The desktop never starts a new model conversation. Only a provider-issued
// session ID verified against the selected project can be read or addressed.
use anyhow::{Context, Result, bail, ensure};
use serde_json::{Value as V, json};
use std::{
    fs,
    io::{BufRead, BufReader, Read, Write},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    thread,
    time::Duration,
};
use uuid::Uuid;
#[cfg(not(feature = "smoke"))]
use wait_timeout::ChildExt;

fn binary() -> Result<PathBuf> {
    let home = std::env::var_os("HOME")
        .map(PathBuf::from)
        .context("Home folder unavailable")?;
    let mut choices = vec![
        home.join(".local/bin/codex"),
        "/opt/homebrew/bin/codex".into(),
        "/usr/local/bin/codex".into(),
        "/Applications/Codex.app/Contents/Resources/codex".into(),
    ];
    if let Ok(entries) = fs::read_dir(home.join(".vscode/extensions")) {
        let mut names: Vec<_> = entries
            .flatten()
            .filter(|e| {
                e.file_name()
                    .to_string_lossy()
                    .starts_with("openai.chatgpt-")
            })
            .collect();
        names.sort_by_key(|e| e.metadata().and_then(|m| m.modified()).ok());
        for entry in names.into_iter().rev() {
            let arch = if cfg!(target_arch = "aarch64") {
                "aarch64"
            } else {
                "x86_64"
            };
            choices.push(entry.path().join(format!("bin/macos-{arch}/codex")));
        }
    }
    choices
        .into_iter()
        .find(|p| p.is_file())
        .context("Could not find the Codex CLI. Install Codex to use Messages.")
}

fn command(args: &[&str]) -> Result<Command> {
    let mut cmd = Command::new(binary()?);
    cmd.args(args)
        .current_dir("/")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    cmd.env("PATH", "/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin");
    Ok(cmd)
}

#[cfg(not(feature = "smoke"))]
fn queue(args: &[String]) -> Result<()> {
    let args: Vec<_> = args.iter().map(String::as_str).collect();
    let mut child = command(&args)?.stdout(Stdio::null()).spawn()?;
    let Some(status) = child.wait_timeout(Duration::from_secs(14))? else {
        let _ = child.kill();
        let _ = child.wait();
        bail!("Codex timed out.")
    };
    ensure!(status.success(), "Codex did not confirm the message.");
    Ok(())
}

fn codex_rpc(method: &str, params: V) -> Result<V> {
    let mut child = command(&["app-server", "--stdio"])?
        .stdin(Stdio::piped())
        .spawn()?;
    let mut input = child.stdin.take().context("No Codex input")?;
    let output = child.stdout.take().context("No Codex output")?;
    let request = json!({"id":2,"method":method,"params":params});
    let (tx, rx) = std::sync::mpsc::channel();
    thread::spawn(move || {
        let result = (|| -> Result<V> {
            let init = json!({"method":"initialize","id":1,"params":{"clientInfo":{"name":"workflow","version":env!("CARGO_PKG_VERSION")},"capabilities":{"experimentalApi":true}}});
            let mut lines = BufReader::new(output.take(32 * 1024 * 1024)).lines();
            for msg in [init, request] {
                writeln!(input, "{msg}")?;
                loop {
                    let line = lines.next().context("Codex stopped responding")??;
                    let response: V = serde_json::from_str(&line)?;
                    if response["id"] != msg["id"] {
                        continue;
                    }
                    ensure!(
                        response.get("error").is_none(),
                        "This Codex installation could not read the session."
                    );
                    if msg["id"] == 2 {
                        return Ok(response["result"].clone());
                    }
                    writeln!(input, "{}", json!({"method":"initialized"}))?;
                    break;
                }
            }
            bail!("No response from Codex")
        })();
        let _ = tx.send(result);
    });
    let result = rx.recv_timeout(Duration::from_secs(12));
    let _ = child.kill();
    let _ = child.wait();
    result.context("Codex connection timed out")?
}

fn list(root: &str) -> Result<Vec<V>> {
    let result = codex_rpc(
        "thread/list",
        json!({"cwd":root,"limit":100,"sortKey":"updated_at","useStateDbOnly":true}),
    )?;
    let rows = result["data"]
        .as_array()
        .context("Unknown Codex session list format")?;
    Ok(rows.iter().filter_map(|row| session(root, row)).collect())
}

fn session(root: &str, row: &V) -> Option<V> {
    if Path::new(row["cwd"].as_str()?) != Path::new(root) {
        return None;
    }
    let id = row["id"].as_str()?;
    Uuid::parse_str(id).ok()?;
    let name = row["name"]
        .as_str()
        .or_else(|| row["preview"].as_str())
        .unwrap_or("Codex");
    Some(json!({
        "id": id,
        "kind": row["source"].as_str().unwrap_or("codex"),
        "title": name.chars().take(112).collect::<String>(),
        "state": row["state"].as_str().unwrap_or("saved")
    }))
}

fn transcript(id: &str) -> Result<Vec<V>> {
    let mut rows = vec![];
    let response = codex_rpc(
        "thread/turns/list",
        json!({"threadId":id,"limit":10,"sortDirection":"desc","itemsView":"full"}),
    )?;
    for turn in response["data"]
        .as_array()
        .context("Unknown Codex history format")?
        .iter()
        .rev()
    {
        for item in turn["items"].as_array().into_iter().flatten() {
            match item["type"].as_str() {
                Some("userMessage") => {
                    let text = item["content"]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .filter(|c| c["type"] == "text")
                        .filter_map(|c| c["text"].as_str())
                        .collect::<Vec<_>>()
                        .join("\n");
                    if !text.is_empty() {
                        rows.push(json!({"role":"user","text":text}))
                    }
                }
                Some("agentMessage") if item["text"].is_string() => {
                    rows.push(json!({"role":"assistant","text":item["text"]}))
                }
                _ => {}
            }
        }
    }
    Ok(rows)
}

fn send_args(id: &str, text: &str) -> Result<Vec<String>> {
    ensure!(
        Uuid::parse_str(id).is_ok(),
        "Select an existing Codex thread"
    );
    ensure!(
        !text.trim().is_empty() && text.len() <= 16000 && !text.contains('\0'),
        "Enter a message of up to 16 KB"
    );
    Ok(vec![
        "queue".into(),
        "--thread".into(),
        id.into(),
        format!("--message={text}"),
    ])
}

pub fn dispatch(method: &str, root: &str, request: &V) -> Result<V> {
    if method == "sessions" {
        return Ok(json!(list(root)?));
    }
    // Reject stale links before looking up a thread, even if the ID happens to match.
    let id = request["id"].as_str().unwrap_or("");
    ensure!(
        request["host"] == "codex" && Uuid::parse_str(id).is_ok(),
        "Select an existing Codex thread"
    );
    ensure!(
        list(root)?.iter().any(|s| s["id"] == id),
        "Thread no longer listed for this project. Refresh the list."
    );
    if method == "transcript" {
        return Ok(json!(transcript(id)?));
    }
    ensure!(method == "send", "Unsupported session action");
    let args = send_args(id, request["text"].as_str().context("Missing message")?)?;
    #[cfg(feature = "smoke")]
    bail!("Test builds cannot send messages ({})", args.len());
    #[cfg(not(feature = "smoke"))]
    {
        queue(&args)?;
        Ok(json!(
            "Queued in Codex. You may need to resume a paused thread in its original window."
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exact_session_only() {
        let id = Uuid::new_v4().to_string();
        let data = json!({"cwd":"/tmp/desk","id":id,"source":"vscode"});
        assert!(session("/tmp/desk2", &data).is_none());
        assert!(session("/tmp", &data).is_none());
        assert_eq!(session("/tmp/desk", &data).unwrap()["id"], id);
        assert!(session("/tmp/desk", &json!({"cwd":"/tmp/desk","id":"--last"})).is_none());
    }

    #[test]
    fn stale_links_are_rejected() {
        let request = json!({"host":"other","id":Uuid::new_v4().to_string(),"text":"test"});
        for method in ["transcript", "send"] {
            assert_eq!(
                dispatch(method, "/tmp/desk", &request)
                    .unwrap_err()
                    .to_string(),
                "Select an existing Codex thread"
            );
        }
    }

    #[test]
    fn queue_exact_thread() {
        let id = Uuid::new_v4().to_string();
        assert!(send_args("--last", "test").is_err());
        assert!(send_args(&id, "  ").is_err());
        assert!(send_args(&id, "x\0").is_err());
        assert!(send_args(&id, &"a".repeat(16001)).is_err());
        let text = "--review 'x'\nwith $HOME";
        assert_eq!(
            send_args(&id, text).unwrap(),
            ["queue", "--thread", &id, &format!("--message={text}")]
        );
    }

    #[test]
    #[ignore = "Reads local Codex threads. No messages sent."]
    fn local_reads() -> Result<()> {
        let cwd = std::env::current_dir()?;
        let root = cwd.parent().unwrap().to_str().unwrap();
        let rows = list(root)?;
        println!("Codex · {} matching sessions", rows.len());
        let id = rows.first().context("No matching session")?["id"]
            .as_str()
            .unwrap();
        let data = transcript(id)?;
        assert!(!data.is_empty());
        println!("{} visible messages", data.len());
        Ok(())
    }
}
