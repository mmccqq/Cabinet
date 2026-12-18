import { useEffect, useRef, useState } from "react";
import { MessagesSquare, Send, RefreshCw, Link2, Unlink } from "lucide-react";
import { call } from "./bridge";
import type { Project } from "./model";
import "./messages.css";

type Session = {
  kind: string;
  id: string;
  title: string;
  state: string;
};
type Message = { role: "user" | "assistant"; text: string };
const key = (s: Session) => "codex:" + s.id;
const provider = (s: Session) =>
  s.kind === "codex"
    ? "Codex"
    : "Codex · " + (s.kind === "vscode" ? "VS Code" : s.kind);
const drafts = new Map<string, string>();

function Thread({ p, s }: { p: Project; s: Session }) {
  const address = { root: p.root, host: "codex", id: s.id };
  const draftKey = JSON.stringify(address);
  const [history, setHistory] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [error, fail] = useState("");
  const [receipt, status] = useState(""),
    [text, write] = useState(drafts.get(draftKey) || "");
  const feed = useRef<HTMLDivElement>(null);
  const running = useRef(false),
    scroll = useRef(true),
    sending = useRef(false);
  async function read() {
    if (running.current) return;
    running.current = true;
    try {
      const data = await call<Message[]>("transcript", address);
      const view = feed.current;
      scroll.current =
        !view || view.scrollHeight - view.scrollTop - view.clientHeight < 90;
      setHistory(data);
      fail("");
    } catch (e) {
      fail(String(e));
    } finally {
      setLoading(false);
      running.current = false;
    }
  }
  useEffect(() => {
    read();
    const timer = window.setInterval(() => {
      if (!document.hidden) read();
    }, 9000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (scroll.current && feed.current)
      feed.current.scrollTop = feed.current.scrollHeight;
  }, [history]);
  function draft(v: string) {
    write(v);
    drafts.set(draftKey, v);
  }
  async function send() {
    if (!text.trim() || sending.current || loading || error) return;
    sending.current = true;
    setBusy(true);
    status("");
    try {
      const result = await call<string>("send", { ...address, text });
      status(result);
      draft("");
      await read();
    } catch (e) {
      status(
        "Delivery unconfirmed · " +
          String(e) +
          " Check the original conversation before sending again.",
      );
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="thread">
      <div className="row threadTitle">
        <div className="grow">
          <strong>{provider(s)}</strong>
          <small title={s.id}>{s.id}</small>
        </div>
        <button className="icon" title="Refresh conversation" onClick={read}>
          <RefreshCw />
        </button>
      </div>
      <div className="feed" ref={feed}>
        {loading ? (
          <p>Reading conversation…</p>
        ) : !history.length && !error ? (
          <p>No recent messages in the returned history.</p>
        ) : null}
        {history.map((m, i) => (
          <div className={"bubble " + m.role} key={i}>
            <small>{m.role === "user" ? "You" : "Codex"}</small>
            <div>{m.text}</div>
          </div>
        ))}
      </div>
      {error && <div className="warn">{error}</div>}
      {receipt && (
        <div className="delivery" role="status">
          {receipt}
        </div>
      )}
      <div className="composer">
        <textarea
          disabled={busy}
          maxLength={16000}
          aria-label="Message"
          placeholder="Message Codex…"
          value={text}
          onChange={(e) => draft(e.target.value)}
          onKeyDown={(e) => {
            if (e.metaKey && e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
        />
        <div className="row">
          <small className="grow">Queues in this exact thread · ⌘↵</small>
          <button
            disabled={busy || loading || !!error || !text.trim()}
            className="primary"
            onClick={send}
          >
            <Send />
            {busy ? "Queuing…" : "Queue message"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Messages({
  p,
  role,
  link,
}: {
  p: Project;
  role: string;
  link: (role: string, dest: string) => void;
}) {
  const [sessions, set] = useState<Session[]>([]),
    [issue, setIssue] = useState(""),
    [loading, wait] = useState(true);
  function linkedThread(roleId: string) {
    const dest = roleId && p.config.links?.[roleId];
    return dest?.startsWith("codex:") ? dest : "";
  }
  const [selected, select] = useState(linkedThread(role)),
    [agent, choose] = useState(role);
  const current = sessions.find((s) => key(s) === selected);
  const linked = linkedThread(agent);
  async function refresh() {
    wait(true);
    try {
      set(await call<Session[]>("sessions", { root: p.root }));
      setIssue("");
    } catch (e) {
      setIssue(String(e));
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    refresh();
  }, []);
  return (
    <div className="messages">
      <div className="sessionList">
        <div className="row">
          <h3 className="grow">Conversations</h3>
          <button
            title="Find sessions"
            className="icon"
            disabled={loading}
            onClick={refresh}
          >
            <RefreshCw />
          </button>
        </div>
        <small>{p.name} · Codex threads</small>
        <label>
          Project role
          <select
            value={agent}
            onChange={(e) => {
              choose(e.target.value);
              select(linkedThread(e.target.value));
            }}
          >
            <option value="">Browse sessions</option>
            {p.team
              .filter((a) => !a.archived)
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                  {a.lead ? " · Lead" : ""}
                </option>
              ))}
          </select>
        </label>
        {agent && current && (
          <button
            className="bind"
            onClick={() => link(agent, linked === selected ? "" : selected)}
          >
            {linked === selected ? <Unlink /> : <Link2 />}
            {linked === selected
              ? "Unlink role"
              : linked
                ? "Replace role link"
                : "Link role to session"}
          </button>
        )}
        {loading && <p>Checking Codex…</p>}
        {sessions.map((s) => (
          <button
            key={key(s)}
            className={"session " + (selected === key(s) ? "selected" : "")}
            onClick={() => select(key(s))}
          >
            <b>{provider(s)}</b>
            <span>{s.title}</span>
            <small>
              {s.id.slice(0, 8)} · {s.state}
              {key(s) === linked ? " · Linked" : ""}
            </small>
          </button>
        ))}
        {issue && <p className="muted">{issue}</p>}
      </div>
      {current ? (
        <Thread key={key(current)} p={p} s={current} />
      ) : (
        <div className="chatBlank">
          <MessagesSquare />
          <h3>
            {loading
              ? "Finding conversations…"
              : sessions.length
                ? "Choose a conversation"
                : "No matching sessions"}
          </h3>
          <p>
            {sessions.length
              ? "Select the original thread to read its recent messages. Link a role to return to that thread from its profile."
              : "Start a Codex thread in this project folder, then refresh the conversation list."}
          </p>
          <small>{p.root}</small>
        </div>
      )}
    </div>
  );
}
