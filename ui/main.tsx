import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCheck,
  ChevronRight,
  Circle,
  CircleCheck,
  CircleDot,
  ClipboardList,
  Clock3,
  Code2,
  Copy,
  Download,
  FileText,
  Folder,
  FolderOpen,
  History,
  Inbox,
  Kanban,
  Layers,
  LayoutGrid,
  List,
  MessageSquareText,
  PanelRight,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  SlidersHorizontal,
  TriangleAlert,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { call } from "./bridge";
import {
  readJSON,
  blank,
  base,
  initial,
  instructions,
  project,
  fileKey,
  section,
  title,
  type Event,
  type Scan,
  type State,
  type Answer,
  type Decision,
  type Project,
  type Agent,
  type Work,
  type Config,
  type FileRecord,
} from "./model";
import { EditForm, Review } from "./forms";
import { Reader } from "./reader";
import "./style.css";
import { Messages } from "./messages";

const nav: Record<string, LucideIcon> = {
  "My desk": LayoutGrid,
  Messages: MessageSquareText,
  Decisions: Inbox,
  Reports: FileText,
  Activity: Activity,
  Overview: LayoutGrid,
  Initiatives: Kanban,
  Agents: Users,
  Knowledge: BookOpen,
  Settings: Settings2,
};
const sections = [
  "Overview",
  "Initiatives",
  "Agents",
  "Reports",
  "Decisions",
  "Knowledge",
  "Messages",
  "Activity",
  "Settings",
];
const date = (time: number) =>
  new Date(time).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
const age = (time: number) => {
  const m = Math.floor((Date.now() - time) / 60000);
  return m < 1
    ? "Just now"
    : m < 60
      ? m + "m ago"
      : m < 1440
        ? Math.floor(m / 60) + "h ago"
        : date(time);
};
const color = (state: string) =>
  ["Blocked", "High", "Changes requested"].includes(state)
    ? "red"
    : ["Awaiting decision", "Medium", "Partial", "Deferred"].includes(state)
      ? "orange"
      : ["Done", "Answered", "Acknowledged"].includes(state)
        ? "green"
        : "";
function Tag({ text }: { text: string }) {
  return <span className={"tag " + color(text)}>{text}</span>;
}
function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="empty">
      <CircleCheck />
      {children}
    </div>
  );
}
function Landscape() {
  return (
    <svg
      className="landscape"
      viewBox="0 0 420 182"
      preserveAspectRatio="xMaxYMax slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sky" x1="0" y1="1" x2="1" y2="0">
          <stop stopColor="#e9eaff" />
          <stop offset="1" stopColor="#dfdeff" />
        </linearGradient>
        <linearGradient id="near" x1=".1" x2=".8" y1="0" y2="1">
          <stop stopColor="#9998ed" />
          <stop offset="1" stopColor="#675fc3" />
        </linearGradient>
        <linearGradient id="fade">
          <stop stopColor="#efefff" />
          <stop offset=".75" stopColor="#efefff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path fill="url(#sky)" d="M0 0H420V182H0Z" />
      <circle cx="294" cy="69" r="34" fill="#fff6de" />
      {[44, 57, 72].map((r) => (
        <circle
          key={r}
          cx="294"
          cy="69"
          r={r}
          fill="none"
          stroke="white"
          opacity=".5"
        />
      ))}
      <path fill="#c1bff9" d="M0 164Q84 160 166 107T299 85T420 52V182H0Z" />
      <path
        fill="#a5a3eb"
        d="M0 170Q92 103 202 120C316 148 344 78 420 72V182H0Z"
      />
      <path fill="#8681dc" d="M0 157C195 69 260 198 420 95V182H0Z" />
      <path fill="url(#near)" d="M0 179C212 190 270 118 420 120V182H0Z" />
      {Array.from({ length: 8 }, (_, i) => (
        <path
          key={i}
          d={`M132 ${199 + i * 5}Q305 ${113 + i * 4} 420 ${124 + i * 6}`}
          stroke="white"
          opacity=".26"
          fill="none"
        />
      ))}
      <path fill="url(#fade)" d="M0 0H420V182H0Z" />
      <path
        fill="none"
        stroke="#5755a7"
        strokeWidth="1.7"
        strokeLinecap="round"
        d="M357 43q6 -1 8 4q2 -6 8 -6m-33 17q4 0 6 3q2 -4 6 -4m20 5q4 0 6 3q2 -4 6 -4"
      />
    </svg>
  );
}
type Modal = {
  kind: string;
  p?: Project;
  agent?: Agent;
  w?: Work;
  d?: Decision;
  f?: FileRecord;
  a?: Answer;
};
function App() {
  const [roots, setRoots] = useState<string[]>([]),
    [scans, setScans] = useState<Record<string, Scan>>({});
  const [s, setState] = useState<State>(initial),
    state = useRef(s),
    cache = useRef(scans);
  const [root, setRoot] = useState(""),
    [page, setPage] = useState("My desk"),
    [ready, setReady] = useState(false);
  const [chatRole, setChatRole] = useState("");
  const [stack, push] = useState<Modal[]>([]),
    [msg, toast] = useState(""),
    [error, fail] = useState("");
  const [tab, setTab] = useState("Open"),
    [query, search] = useState(""),
    [filter, filterBy] = useState(""),
    [priority, rank] = useState(""),
    [agent, who] = useState(""),
    [board, layout] = useState(false),
    [archived, archive] = useState(false),
    [side, show] = useState(true);
  const [syncing, sync] = useState(false),
    [synced, stamp] = useState(0),
    [onlyNew, unread] = useState(false);
  const busy = useRef(false),
    previous = useRef(0),
    main = useRef<HTMLElement>(null);
  const projects = useMemo(
    () => roots.map((r) => project(r, scans[r] || blank, s.config[r] || {})),
    [roots, scans, s.config],
  );
  const selected = projects.find((p) => p.root === root);
  const list = projects.filter(
    (p) => !(root || filter) || p.root === (root || filter),
  );
  const all = projects.flatMap((p) => p.requests);
  const latest = (d: Decision) => s.history.find((a) => a.key === d.key);
  const status = (d: Decision) => latest(d)?.status || "Open";
  const active = (d: Decision) => ["Open", "Partial"].includes(status(d));
  const pending = all.filter(active);
  const total = (p: Project) => p.requests.filter(active).length;
  const seen = (p: Project, f: FileRecord) =>
    s.read[fileKey(p.root, f.path)] === (f.hash || String(f.time));
  const records = list
    .flatMap((p) => p.files.map((f) => ({ p, f })))
    .sort((a, b) => b.f.time - a.f.time);
  const matches = (...words: string[]) =>
    words.join(" ").toLowerCase().includes(query.trim().toLowerCase());
  const modal = stack.at(-1);
  function save(patch: Partial<State>, event?: Event) {
    const next = { ...state.current, ...patch };
    if (event) next.events = [event, ...next.events].slice(0, 600);
    state.current = next;
    setState(next);
    return call("save", { value: next }).catch((e) => {
      fail("Storage error · " + String(e));
      throw e;
    });
  }
  function configure(p: Project, patch: Config, label: string) {
    const config = {
      ...state.current.config,
      [p.root]: { ...state.current.config[p.root], ...patch },
    };
    save({ config }, { root: p.root, title: label, time: Date.now() });
  }
  async function refresh(force = false, quiet = false) {
    if (busy.current) {
      if (!force) return;
      await new Promise((resolve) => setTimeout(resolve, 120));
      await refresh(true, quiet);
      return;
    }
    busy.current = true;
    if (force) sync(true);
    try {
      const folders = Object.fromEntries(
        Object.entries(state.current.config)
          .filter(([, c]) => c.folder)
          .map(([id, c]) => [id, c.folder]),
      );
      const change = await call<Record<string, Scan>>("snapshot", {
        folders,
        force,
      });
      const entries = Object.entries(change);
      if (entries.length) {
        const events: Event[] = [];
        for (const [id, scan] of entries) {
          const old = cache.current[id];
          if (!old || quiet) continue;
          const before = project(id, old, state.current.config[id] || {});
          const now = project(id, scan, state.current.config[id] || {});
          const changed = scan.files.filter(
            (f) =>
              !old.files.some(
                (x) =>
                  x.path === f.path && x.time === f.time && x.size === f.size,
              ),
          );
          const decisions = now.requests.filter(
            (d) => !before.requests.some((a) => a.key === d.key),
          );
          for (const f of changed)
            events.push({
              time: Date.now(),
              root: id,
              title: "Updated " + base(f.path),
              path: f.path,
            });
          for (const f of old.files.filter(
            (x) => !scan.files.some((y) => y.path === x.path),
          ))
            events.push({
              time: Date.now(),
              root: id,
              title: "Removed " + base(f.path),
            });
          if (
            (decisions.length && state.current.notify !== "Off") ||
            (changed.length && state.current.notify === "All updates")
          )
            call("notify", {
              path:
                now.name +
                " · " +
                (decisions.length
                  ? decisions.length + " new decision requests"
                  : changed.length + " documents changed"),
            });
        }
        if (events.length)
          save({ events: [...events, ...state.current.events].slice(0, 600) });
        cache.current = { ...cache.current, ...change };
        setScans(cache.current);
      }
      stamp(Date.now());
    } finally {
      busy.current = false;
      sync(false);
    }
  }
  function close() {
    push((old) => old.slice(0, -1));
  }
  function open(m: Modal) {
    push((old) => [...old, m]);
  }
  function go(next: string, p?: Project, role = "") {
    setChatRole(role);
    setRoot(p?.root || "");
    setPage(next);
    push([]);
    search("");
    filterBy("");
    rank("");
    who("");
    archive(false);
    unread(false);
    setTab("Open");
    main.current?.scrollTo(0, 0);
    if (p) save({ visits: { ...state.current.visits, [p.root]: Date.now() } });
  }
  function mark(p: Project, f: FileRecord) {
    if (!seen(p, f))
      save({
        read: {
          ...state.current.read,
          [fileKey(p.root, f.path)]: f.hash || String(f.time),
        },
      });
  }
  function read(p: Project, f: FileRecord) {
    mark(p, f);
    open({ kind: "read", p, f });
  }
  function openFile(p: Project, path: string) {
    const d = p.requests.find((x) => x.file.path === path);
    const f = p.files.find((x) => x.path === path);
    if (d && modal?.kind !== "decision") open({ kind: "decision", p, d });
    else if (f) read(p, f);
    else toast("Document not found · " + path);
  }
  async function add() {
    const next = await call<string[] | false>("add");
    if (next) {
      setRoots(next);
      await refresh(true, true);
      go("My desk");
      toast(
        next.length === roots.length
          ? "Project already in sidebar"
          : "Project added",
      );
    }
  }
  useEffect(() => {
    const errors = (e: PromiseRejectionEvent) => fail(String(e.reason));
    const keys = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.metaKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        open({ kind: "search" });
      }
      if (e.metaKey && e.key.toLowerCase() === "r") {
        e.preventDefault();
        refresh(true);
      }
    };
    window.addEventListener("unhandledrejection", errors);
    window.addEventListener("keydown", keys);
    let timer = 0;
    (async () => {
      const start = await call<{ roots: string[]; state: Partial<State> }>(
        "start",
      );
      const saved = { ...initial, ...start.state };
      previous.current = saved.last || Date.now();
      state.current = saved;
      setState(saved);
      setRoots(start.roots);
      await refresh(true, true);
      await save({ last: Date.now() });
      setReady(true);
      timer = window.setInterval(() => refresh(), 5000);
    })();
    return () => {
      clearInterval(timer);
      window.removeEventListener("keydown", keys);
      window.removeEventListener("unhandledrejection", errors);
    };
  }, []);
  useEffect(() => {
    if (msg) {
      const t = setTimeout(() => toast(""), 3200);
      return () => clearTimeout(t);
    }
  }, [msg]);
  function icon(p: Project) {
    return (
      <span className={"projectIcon c" + (projects.indexOf(p) % 5)}>
        {p.name[0]?.toUpperCase()}
      </span>
    );
  }
  function button(label: string, p?: Project, count?: number) {
    const Icon = nav[label];
    return (
      <button
        key={label}
        className={
          "nav " + (page === label && root === (p?.root || "") ? "active" : "")
        }
        onClick={() => go(label, p)}
      >
        <Icon />
        {label}
        {!!count && <b>{count}</b>}
      </button>
    );
  }
  function fileRow(p: Project, f: FileRecord) {
    return (
      <button
        className="line"
        key={fileKey(p.root, f.path)}
        onClick={() => read(p, f)}
      >
        <span className={"file " + (/\.html?$/i.test(f.path) ? "web" : "")}>
          {/\.html?$/i.test(f.path) ? <Code2 /> : <FileText />}
        </span>
        <span className="grow">
          <strong>
            {title(f)}
            {!seen(p, f) && <i className="unread" />}
          </strong>
          <small>
            {p.name} · {f.path}
          </small>
        </span>
        <small>{age(f.time)}</small>
        <ChevronRight />
      </button>
    );
  }
  function requestRow(p: Project, d: Decision) {
    return (
      <button
        className="line"
        key={d.key}
        onClick={() => open({ kind: "decision", p, d })}
      >
        <span className="file decision">
          <MessageSquareText />
        </span>
        <span className="grow">
          <strong>{d.title}</strong>
          <small>
            {p.name} · {d.author} · {d.questions.length} question
            {d.questions.length === 1 ? "" : "s"}
          </small>
        </span>
        {d.sample && <Tag text="Practice" />}
        <Tag text={status(d) === "Open" ? d.priority : status(d)} />
        <ChevronRight />
      </button>
    );
  }
  function heading(name: string, link?: string) {
    return (
      <div className="heading">
        <h3>{name}</h3>
        {link && (
          <button className="link" onClick={() => go(link, selected)}>
            View all <ArrowRight />
          </button>
        )}
      </div>
    );
  }
  function filters(decisions = false, agents: string[] = []) {
    return (
      <div className="filters">
        <div className="search">
          <Search />
          <input
            type="search"
            placeholder="Filter…"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </div>
        {!selected && (
          <select
            aria-label="Project"
            value={filter}
            onChange={(e) => {
              filterBy(e.target.value);
              who("");
            }}
          >
            <option value="">All projects</option>
            {projects.map((p) => (
              <option key={p.root} value={p.root}>
                {p.name}
              </option>
            ))}
          </select>
        )}
        {agents.length > 0 && (
          <select
            aria-label="Agent"
            value={agent}
            onChange={(e) => who(e.target.value)}
          >
            <option value="">All agents</option>
            {[...new Set(agents)].map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        )}
        {decisions && (
          <select
            aria-label="Priority"
            value={priority}
            onChange={(e) => rank(e.target.value)}
          >
            <option value="">All priorities</option>
            <option>High</option>
            <option>Medium</option>
            <option>Low</option>
          </select>
        )}
      </div>
    );
  }
  const issues = list.flatMap((p) =>
    p.entries
      .filter((w) => !w.archived && (w.status === "Blocked" || w.dependencies))
      .map((w) => ({ p, w })),
  );
  const changes = records.filter(({ f }) => f.time > previous.current);
  function activityTitle(p: Project, f: FileRecord): string {
    if (!f.path.endsWith(".json")) return title(f);
    if (f.path.includes("/decisions/"))
      return (
        "Request · " + (p.requests.find((x) => x.file === f)?.title || title(f))
      );
    if (f.path.includes("/initiatives/"))
      return "Initiative · " + String(readJSON(f)?.title || title(f));
    if (f.path.includes("/teams/")) return "Team configuration";
    if (f.path.endsWith("profile.json")) return "Agent profile";
    return title(f);
  }
  function timeline(limit = 1000) {
    const events = list
      .flatMap((p) => [
        ...s.events.filter((e) => e.root === p.root).map((e) => ({ p, e })),
        ...p.files
          .filter(
            (f) =>
              f.size > 0 &&
              !f.path.endsWith("/project.json") &&
              !f.image &&
              !s.events.some(
                (e) =>
                  e.root === p.root &&
                  e.path === f.path &&
                  Math.abs(e.time - f.time) < 15000,
              ),
          )
          .map((f) => ({
            p,
            e: {
              time: f.time,
              root: p.root,
              path: f.path,
              title: activityTitle(p, f),
            },
          })),
      ])
      .filter(
        ({ p, e }) =>
          matches(e.title, p.name, e.path || "") &&
          (!onlyNew || e.time > previous.current) &&
          (!agent ||
            (e.path || "").toLowerCase().includes(agent.toLowerCase()) ||
            e.title.includes(agent)),
      )
      .sort((a, b) => b.e.time - a.e.time)
      .slice(0, limit);
    return events.length ? (
      <div className="timeline">
        {events.map(({ p, e }, i) => (
          <button
            key={i}
            onClick={() => (e.path ? openFile(p, e.path) : go("Overview", p))}
          >
            <span className="dot" />
            <span>
              <strong>{e.title}</strong>
              <small>
                {p.name} · {age(e.time)}
              </small>
            </span>
          </button>
        ))}
      </div>
    ) : (
      <Empty>No matching activity</Empty>
    );
  }
  function desk() {
    const count = pending.length;
    const reports = records.filter(({ p, f }) => p.reports.includes(f));
    return (
      <>
        <div className="hero">
          <Landscape />
          <div>
            <div className="eyebrow">
              {new Date().toLocaleDateString("en-US", {
                weekday: "long",
                month: "long",
                day: "numeric",
              })}
            </div>
            <h1>
              {count
                ? count + " decision" + (count === 1 ? "" : "s") + " to review"
                : projects.length
                  ? "You’re all caught up"
                  : "Welcome to Workflow"}
            </h1>
            <p>
              {projects.length
                ? projects.length +
                  " project" +
                  (projects.length === 1 ? "" : "s") +
                  " · " +
                  reports.filter(({ p, f }) => !seen(p, f)).length +
                  " unread reports · " +
                  changes.length +
                  " new files or updates"
                : "Choose a local project to get started."}
            </p>
            <button
              className="primary"
              onClick={() =>
                projects.length ? go(count ? "Decisions" : "Reports") : add()
              }
            >
              {projects.length
                ? count
                  ? "Open inbox"
                  : "Browse reports"
                : "Add project"}
              <ArrowRight />
            </button>
          </div>
        </div>
        {heading("Projects")}
        <div className="cards">
          {projects.map((p) => {
            const lead = p.team.find((a) => a.lead && !a.archived);
            return (
              <button
                key={p.root}
                className="card project"
                onClick={() => go("Overview", p)}
              >
                <span className="row">
                  {icon(p)}
                  <strong className="grow">{p.name}</strong>
                  <ArrowUpRight />
                </span>
                <span className="desc">{p.description || p.root}</span>
                <span className="row stats">
                  <Users />
                  {p.team.filter((a) => !a.archived).length}{" "}
                  {p.team.filter((a) => !a.archived).length === 1
                    ? "role"
                    : "roles"}{" "}
                  <span>·</span>
                  <FileText />
                  {p.reports.length}{" "}
                  {p.reports.length === 1 ? "report" : "reports"}
                </span>
                <span className="status">
                  {p.issues.length ? (
                    <>
                      <TriangleAlert />
                      Check import
                    </>
                  ) : total(p) ? (
                    <>
                      <CircleDot />
                      {total(p)} pending
                    </>
                  ) : (
                    <>
                      <Check />
                      No open decisions
                    </>
                  )}
                  <small>{lead?.name}</small>
                </span>
              </button>
            );
          })}
          <button onClick={add} className="addCard">
            <Plus />
            Add project
          </button>
        </div>
        {count > 0 && (
          <>
            {heading("Needs your attention", "Decisions")}
            <div className="box">
              {pending
                .slice(0, 4)
                .map((d) =>
                  requestRow(projects.find((p) => p.root === d.root)!, d),
                )}
            </div>
          </>
        )}
        {issues.length > 0 && (
          <>
            {heading("Risks and dependencies")}
            <div className="box">
              {issues.map(({ p, w }) => (
                <button
                  className="line"
                  key={p.root + w.id}
                  onClick={() => open({ kind: "work", p, w })}
                >
                  <TriangleAlert />
                  <span className="grow">
                    <strong>{w.title}</strong>
                    <small>
                      {p.name} · {w.dependencies || "Blocked"}
                    </small>
                  </span>
                  <ChevronRight />
                </button>
              ))}
            </div>
          </>
        )}
        {heading("Recent reports", "Reports")}
        <div className="box">
          {reports.slice(0, 5).map(({ p, f }) => fileRow(p, f))}
          {!reports.length && (
            <Empty>Reports appear here when agents share them.</Empty>
          )}
        </div>
      </>
    );
  }
  function saveWork(p: Project, w: Work) {
    configure(
      p,
      { work: [...(p.config.work || []).filter((i) => i.id !== w.id), w] },
      "Updated " + w.title,
    );
  }
  function initiative(p: Project, w: Work) {
    const tasks = w.tasks.split("\n").filter(Boolean),
      done = tasks.filter((t) => /^\[x\]/i.test(t)).length;
    return (
      <button
        className="card work"
        key={w.id}
        onClick={() => open({ kind: "work", p, w })}
      >
        <span className="row">
          <strong className="grow">{w.title}</strong>
          <Tag text={w.status} />
        </span>
        <small>
          {w.owner} · {w.priority} priority
        </small>
        <span className="desc">{w.notes}</span>
        {tasks.length > 0 && (
          <span className="row">
            <progress value={done} max={tasks.length} />
            <small>
              {done}/{tasks.length} tasks
            </small>
          </span>
        )}
      </button>
    );
  }
  function overview(p: Project) {
    const activeTeam = p.team.filter((a) => !a.archived),
      lead = activeTeam.find((a) => a.lead);
    const waiting = activeTeam.flatMap((a) =>
      section(a.status, "Waiting on").map((t) => a.name + " · " + t),
    );
    const brief = p.reports.find((f) => /brief/i.test(f.path));
    return (
      <>
        <div className="card overview">
          <div className="row">
            {icon(p)}
            <h2 className="grow">{p.name}</h2>
            <button
              className="primary"
              onClick={() => go("Messages", p, lead?.id)}
            >
              <MessageSquareText /> {lead ? "Chat with lead" : "Messages"}
            </button>
            <button onClick={() => go("Settings", p)}>
              <Settings2 />
              Manage
            </button>
          </div>
          <p>{p.description || p.root}</p>
          <div className="stats row">
            {[
              total(p),
              activeTeam.length,
              p.entries.filter((w) => !w.archived).length,
              p.reports.length,
            ].map((n, i) => (
              <button
                key={i}
                onClick={() =>
                  go(["Decisions", "Agents", "Initiatives", "Reports"][i], p)
                }
              >
                <b>{n}</b>
                {["Decisions", "Agents", "Initiatives", "Reports"][i]}
              </button>
            ))}
          </div>
        </div>
        {heading("Lead briefing", "Reports")}
        {brief ? (
          <div className="box">{fileRow(p, brief)}</div>
        ) : (
          <p className="notice">
            {lead?.name || "No lead assigned"} ·{" "}
            {section(lead?.status, "Now")[0] ||
              "No briefing submitted. Add a briefing.md file to the shared reports folder."}
          </p>
        )}
        {!!total(p) && (
          <>
            {heading("Decisions", "Decisions")}
            <div className="box">
              {p.requests.filter(active).map((d) => requestRow(p, d))}
            </div>
          </>
        )}
        {heading("Initiatives", "Initiatives")}
        {p.entries.some((w) => !w.archived) ? (
          p.entries.filter((w) => !w.archived).map((w) => initiative(p, w))
        ) : (
          <button onClick={() => open({ kind: "initiative", p })}>
            <Plus />
            New initiative
          </button>
        )}
        {heading("Dependencies and risks")}
        {[
          ...waiting,
          ...p.entries
            .filter(
              (w) => !w.archived && (w.dependencies || w.status === "Blocked"),
            )
            .map((w) => w.title + " · " + (w.dependencies || "Blocked")),
        ].map((text, i) => (
          <p className="notice" key={i}>
            {text}
          </p>
        ))}
        {!waiting.length &&
          !p.entries.some(
            (w) => !w.archived && (w.dependencies || w.status === "Blocked"),
          ) && <small>No dependencies reported.</small>}
        {heading("Team", "Agents")}
        <div className="box">
          {activeTeam.map((a) => agentRow(p, a))}
          {!activeTeam.length && <Empty>No agents yet</Empty>}
        </div>
        {heading("Recent decisions", "Decisions")}
        {s.history
          .filter((a) => a.root === p.root)
          .slice(0, 3)
          .map((a) => answerRow(p, a))}
        {!s.history.some((a) => a.root === p.root) && (
          <small>No responses recorded.</small>
        )}
      </>
    );
  }
  function agentRow(p: Project, a: Agent) {
    const outdated =
      a.status && Date.now() - a.status.time > s.stale * 86400000;
    return (
      <button
        key={a.id}
        className="line"
        onClick={() => open({ kind: "person", p, agent: a })}
      >
        <span className="avatar">{a.name[0]}</span>
        <span className="grow">
          <strong>
            {a.name} {a.lead && <Tag text="Lead" />}
          </strong>
          <small>
            {a.provider} · {a.role} ·{" "}
            {section(a.status, "Now")[0] ||
              (a.status ? "No current task" : "No status report")}
          </small>
        </span>
        {outdated ? (
          <Tag text="Stale" />
        ) : (
          <small>{a.status ? age(a.status.time) : "Configured"}</small>
        )}
        <ChevronRight />
      </button>
    );
  }
  function answerRow(p: Project, a: Answer) {
    return (
      <button
        className="line"
        key={a.time}
        onClick={() => open({ kind: "answer", a, p })}
      >
        <History />
        <span className="grow">
          <strong>{a.title}</strong>
          <small>
            {p.name} · {a.author} · {age(a.time)}
          </small>
        </span>
        <Tag
          text={
            s.verified?.[a.time]
              ? "Verified"
              : p.acks.includes(JSON.stringify([a.key, a.time]))
                ? "Acknowledged"
                : a.status
          }
        />
        <ChevronRight />
      </button>
    );
  }
  function content(p?: Project) {
    if (page === "Messages" && p)
      return (
        <Messages
          key={p.root + chatRole}
          p={p}
          role={chatRole}
          link={(id, dest) =>
            configure(
              p,
              { links: { ...p.config.links, [id]: dest } },
              dest ? "Linked conversation" : "Unlinked conversation",
            )
          }
        />
      );
    if (page === "My desk") return desk();
    if (page === "Overview" && p) return overview(p);
    if (page === "Decisions") {
      const rows = list.flatMap((p) =>
        p.requests
          .filter(
            (d) =>
              matches(d.title, d.author, d.summary) &&
              (!agent || d.author === agent) &&
              (!priority || d.priority === priority) &&
              (tab === "Open"
                ? active(d)
                : tab === "Deferred"
                  ? status(d) === "Deferred"
                  : true),
          )
          .map((d) => requestRow(p, d)),
      );
      const hist = s.history.flatMap((a) =>
        list
          .filter(
            (p) =>
              p.root === a.root &&
              matches(a.title, a.note, a.author) &&
              (!agent || a.author === agent),
          )
          .map((p) => answerRow(p, a)),
      );
      return (
        <>
          <div className="tabs">
            {["Open", "Deferred", "All requests", "History"].map((v) => (
              <button
                key={v}
                className={tab === v ? "on" : ""}
                onClick={() => setTab(v)}
              >
                {v}
              </button>
            ))}
          </div>
          {filters(
            tab !== "History",
            all.map((d) => d.author),
          )}
          <div className="box">
            {tab === "History" ? hist : rows}
            {!(tab === "History" ? hist : rows).length && (
              <Empty>No matching decisions</Empty>
            )}
          </div>
        </>
      );
    }
    if (page === "Reports" || page === "Knowledge") {
      const report = page === "Reports";
      const items = records.filter(
        ({ p, f }) =>
          (report ? p.reports.includes(f) : !p.reports.includes(f)) &&
          matches(f.path, f.text || "") &&
          (!onlyNew || !seen(p, f)) &&
          (!agent ||
            f.path.toLowerCase().includes(agent.toLowerCase()) ||
            f.text?.includes(agent)),
      );
      return (
        <>
          {filters(
            false,
            list.flatMap((p) => p.team.map((a) => a.name)),
          )}
          <div className="row tools">
            <label className="check grow">
              <input
                type="checkbox"
                checked={onlyNew}
                onChange={() => unread(!onlyNew)}
              />
              Unread only
            </label>
            <small>{items.length} documents</small>
            <button
              onClick={() =>
                save({
                  read: {
                    ...s.read,
                    ...Object.fromEntries(
                      items.map(({ p, f }) => [
                        fileKey(p.root, f.path),
                        f.hash || String(f.time),
                      ]),
                    ),
                  },
                })
              }
            >
              <CheckCheck />
              Mark listed as read
            </button>
          </div>
          <div className="box">
            {items.map(({ p, f }) => fileRow(p, f))}
            {!items.length && <Empty>No matching documents</Empty>}
          </div>
        </>
      );
    }
    if (page === "Activity")
      return (
        <>
          {filters(
            false,
            list.flatMap((p) => p.team.map((a) => a.name)),
          )}
          <label className="check">
            <input
              type="checkbox"
              checked={onlyNew}
              onChange={() => unread(!onlyNew)}
            />
            Since last visit
          </label>
          {timeline()}
        </>
      );
    if (page === "Settings")
      return (
        <>
          {p && (
            <>
              <div className="card">
                <div className="row">
                  {icon(p)}
                  <h3 className="grow">{p.name}</h3>
                  <button onClick={() => open({ kind: "info", p })}>
                    Edit project
                  </button>
                </div>
                <p>{p.root}</p>
                <button onClick={() => call("reveal", { root: p.root })}>
                  <FolderOpen />
                  Finder
                </button>{" "}
                <button onClick={() => call("edit", { root: p.root })}>
                  <Code2 />
                  VS Code
                </button>
                <h3>Shared information</h3>
                <p>
                  {p.config.folder ||
                    p.folders.join(", ") ||
                    "No shared folder yet. Documents in the project root are still visible."}
                </p>
                <div className="actions">
                  <button
                    onClick={async () => {
                      const folder = await call<string | false>("folder", {
                        root: p.root,
                      });
                      if (folder) {
                        configure(p, { folder }, "Changed shared folder");
                        refresh(true, true);
                      }
                    }}
                  >
                    Choose folder
                  </button>
                  <button
                    onClick={() => {
                      configure(
                        p,
                        { folder: "" },
                        "Auto-detect shared folders",
                      );
                      refresh(true, true);
                    }}
                  >
                    Auto-detect
                  </button>
                  <button
                    onClick={async () => {
                      if (
                        await call("init", {
                          root: p.root,
                          folder: p.config.folder || ".team",
                        })
                      ) {
                        toast("Shared folders ready");
                        refresh(true);
                      }
                    }}
                  >
                    Initialize {p.config.folder || ".team"}
                  </button>
                </div>
                <p className="muted">
                  Auto-detect reads .team and folders ending in -status. Changes
                  to imported profiles and initiatives stay on this Mac.
                </p>
              </div>
            </>
          )}
          <div className="card">
            <h3>Application preferences</h3>
            <label>
              Mac notifications
              <select
                value={s.notify}
                onChange={async (e) => {
                  const val = e.target.value;
                  if (val === "Off" || (await call("permission")))
                    save({ notify: val });
                  else toast("Allow notifications in System Settings.");
                }}
              >
                <option>Off</option>
                <option>Decisions only</option>
                <option>All updates</option>
              </select>
            </label>
            <label>
              Flag stale reports after
              <select
                value={s.stale}
                onChange={(e) => save({ stale: +e.target.value })}
              >
                {[1, 3, 7, 14, 30].map((n) => (
                  <option value={n} key={n}>
                    {n} days
                  </option>
                ))}
              </select>
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={s.compact}
                onChange={(e) => save({ compact: e.target.checked })}
              />
              Compact lists
            </label>
            <small>
              Local storage · ~/Library/Application Support/Agents Workflow
            </small>
          </div>
          {p && (
            <button
              className="danger"
              onClick={() => open({ kind: "remove", p })}
            >
              Remove project from sidebar
            </button>
          )}
        </>
      );
    if (!p) return null;
    const toggle = (
      <label className="check">
        <input
          type="checkbox"
          checked={archived}
          onChange={(e) => archive(e.target.checked)}
        />
        Show archived
      </label>
    );
    if (page === "Agents") {
      const agents = p.team.filter(
        (a) => !!a.archived === archived && matches(a.name, a.notes, a.role),
      );
      return (
        <>
          {filters()}
          <div className="row tools">
            <div className="grow">{toggle}</div>
            <button
              className="primary"
              onClick={() => open({ kind: "agent", p })}
            >
              <Plus />
              Add agent
            </button>
          </div>
          <div className="box">
            {agents.map((a) => agentRow(p, a))}
            {!agents.length && (
              <Empty>
                {!archived && !p.team.length
                  ? "Add an agent to define the first role in this project."
                  : "No matching roles"}
              </Empty>
            )}
          </div>
          <p className="muted">
            Create roles here or load them from profiles and status files in the
            shared folder. Select a role for setup instructions or link it to an
            existing Codex thread in Messages.
          </p>
        </>
      );
    }
    const work = p.entries.filter(
      (w) => !!w.archived === archived && matches(w.title, w.owner, w.notes),
    );
    return (
      <>
        {filters(true)}
        <div className="row tools">
          <div className="grow">{toggle}</div>
          <button onClick={() => layout(!board)}>
            {board ? <List /> : <Kanban />}
            {board ? "List" : "Board"}
          </button>
          <button
            className="primary"
            onClick={() => open({ kind: "initiative", p })}
          >
            <Plus />
            New initiative
          </button>
        </div>
        {board ? (
          <div className="board">
            {[
              "Planning",
              "In progress",
              "Awaiting decision",
              "Blocked",
              "Deferred",
              "Done",
            ].map((st) => (
              <div key={st}>
                <b>{st}</b>
                {work
                  .filter(
                    (w) =>
                      w.status === st && (!priority || w.priority === priority),
                  )
                  .map((w) => initiative(p, w))}
              </div>
            ))}
          </div>
        ) : (
          work
            .filter((w) => !priority || w.priority === priority)
            .map((w) => initiative(p, w))
        )}
        {!work.length && <Empty>No initiatives here yet</Empty>}
      </>
    );
  }
  function dialog(m: Modal) {
    const p = m.p!,
      a = m.agent!,
      w = m.w!,
      d = m.d!,
      r = m.a!;
    const live = projects.find((v) => v.root === p?.root) || p;
    switch (m.kind) {
      case "remove":
        return (
          <>
            <h2>Remove {p.name}?</h2>
            <p>
              Stops monitoring this project. Its files and local history stay
              intact.
            </p>
            <button
              className="danger"
              onClick={async () => {
                setRoots(await call<string[]>("forget", { root: p.root }));
                go("My desk");
              }}
            >
              Remove from sidebar
            </button>
          </>
        );
      case "read":
        return <Reader p={p} f={m.f!} open={(f) => read(p, f)} toast={toast} />;
      case "search":
        return (
          <SearchAll
            history={s.history}
            projects={projects}
            read={read}
            go={go}
            open={open}
          />
        );
      case "info":
      case "agent":
      case "initiative":
        return (
          <EditForm
            kind={m.kind}
            p={p}
            agent={a}
            work={w}
            save={(value) => {
              if (m.kind === "info")
                configure(p, value, "Updated project details");
              if (m.kind === "agent") {
                const lead =
                  value.lead && !value.archived
                    ? value.id
                    : p.team.find((x) => x.lead && x.id !== value.id)?.id || "";
                configure(
                  p,
                  {
                    agents: [
                      ...(p.config.agents || []).filter(
                        (x) => x.id !== value.id,
                      ),
                      value,
                    ],
                    lead,
                  },
                  "Updated role · " + value.name,
                );
              }
              if (m.kind === "initiative") saveWork(p, value);
              push([]);
              toast("Saved locally");
            }}
          />
        );
      case "person":
        return (
          <>
            <div className="eyebrow">
              {p.name} / {a.role}
            </div>
            <h2>{a.name}</h2>
            <p>{a.notes || "No role notes yet."}</p>
            <p>
              {a.provider} · {a.dirs} {a.branch && " · " + a.branch}
            </p>
            <small>{a.source || "Local profile"}</small>
            <div className="actions">
              {!a.archived && (
                <button
                  className="primary"
                  onClick={() => go("Messages", p, a.id)}
                >
                  <MessageSquareText />
                  Chat
                </button>
              )}
              <button onClick={() => open({ kind: "agent", p, agent: a })}>
                Edit agent
              </button>
              <button
                onClick={async () => {
                  await call("copy", { path: instructions(p, a) });
                  toast("Setup instructions copied");
                }}
              >
                <Copy />
                Copy setup
              </button>
            </div>
            {a.status ? (
              <>
                {[
                  "Now",
                  "Next",
                  "Waiting on",
                  "Needs your OK",
                  "Done recently",
                ].map((h) => (
                  <div key={h}>
                    <h3>{h}</h3>
                    {section(a.status, h).map((line, i) => (
                      <p key={i}>{line}</p>
                    ))}
                    {!section(a.status, h).length && <small>None</small>}
                  </div>
                ))}
                {fileRow(p, a.status)}
              </>
            ) : (
              <p className="notice">
                No status file. Paste the setup instructions into the agent’s
                session to start reporting.
              </p>
            )}
            {p.reports
              .filter(
                (f) =>
                  f.path.includes("/" + a.id + "/") || f.text?.includes(a.name),
              )
              .map((f) => fileRow(p, f))}
            <details>
              <summary>Setup instructions</summary>
              <pre>{instructions(p, a)}</pre>
            </details>
          </>
        );
      case "work": {
        const item = live.entries.find((t) => t.id === w.id) || w;
        const rows = item.tasks.split("\n");
        return (
          <>
            <div className="eyebrow">
              {p.name} / {w.priority} priority
            </div>
            <h2>{item.title}</h2>
            <Tag text={item.status} />
            <p>
              Owner · {w.owner} {w.participants && " / " + w.participants}
            </p>
            <p>{w.notes}</p>
            {w.dependencies && <p className="notice">{w.dependencies}</p>}
            {rows.map(
              (t, i) =>
                t && (
                  <label key={i} className="choice">
                    <input
                      type="checkbox"
                      checked={/^\[x\]/i.test(t)}
                      onChange={(e) => {
                        rows[i] =
                          (e.target.checked ? "[x] " : "[ ] ") +
                          t.replace(/^\[[ x]\]\s*/i, "");
                        saveWork(live, { ...item, tasks: rows.join("\n") });
                      }}
                    />
                    {t.replace(/^\[[ x]\]\s*/i, "")}
                  </label>
                ),
            )}
            {w.links
              .split("\n")
              .filter(Boolean)
              .map((path) => (
                <button
                  className="line"
                  key={path}
                  onClick={() => openFile(live, path)}
                >
                  <ArrowUpRight />
                  {path}
                </button>
              ))}
            <button
              onClick={() => open({ kind: "initiative", p: live, w: item })}
            >
              Edit initiative
            </button>
          </>
        );
      }
      case "decision":
        return live.requests.some((x) => x.key === d.key) ? (
          <Review
            p={p}
            d={d}
            prior={latest(d)}
            open={(path) => openFile(p, path)}
            answer={async (ans) => {
              await refresh(true);
              if (
                !project(p.root, cache.current[p.root], p.config).requests.some(
                  (x) => x.key === d.key,
                )
              ) {
                toast("The request changed. Reopen the latest version.");
                return;
              }
              await save(
                { history: [ans, ...state.current.history] },
                {
                  time: ans.time,
                  root: p.root,
                  title: ans.status + " · " + d.title,
                },
              );
              push([{ kind: "answer", a: ans, p }]);
            }}
          />
        ) : (
          <p>
            This request changed on disk. Close it and review the new version.
          </p>
        );
      case "answer": {
        const current = live.requests.find((x) => x.key === r.key);
        const verified = s.verified?.[r.time];
        return (
          <>
            <div className="eyebrow">{p.name} / Response history</div>
            <h2>{r.title}</h2>
            <Tag text={r.status} />
            <p>
              {new Date(r.time).toLocaleString()} · v{r.version} · {r.author}
            </p>
            {Object.entries(r.answers).map(([question, v]) => (
              <p key={question}>
                <b>{question}</b>
                <br />
                {v.join(", ") || "Unanswered"}
              </p>
            ))}
            <p>{r.note}</p>
            <p className="notice">
              {verified
                ? "Verified by owner · " + new Date(verified).toLocaleString()
                : live.acks.includes(JSON.stringify([r.key, r.time]))
                  ? "Acknowledged by agent"
                  : current?.sample
                    ? "Practice response saved locally."
                    : !current
                      ? "Source request changed or unavailable."
                      : "Saved locally · No acknowledgment yet."}
            </p>
            <div className="actions">
              {r.status === "Answered" && !current?.sample && (
                <button
                  onClick={() =>
                    save(
                      {
                        verified: {
                          ...s.verified,
                          [r.time]: verified ? 0 : Date.now(),
                        },
                      },
                      {
                        root: p.root,
                        time: Date.now(),
                        title:
                          (verified ? "Reopened · " : "Verified · ") + r.title,
                      },
                    )
                  }
                >
                  {verified
                    ? "Undo verification"
                    : "Mark implementation verified"}
                </button>
              )}
              {current && (
                <button
                  onClick={() =>
                    open({ kind: "decision", p: live, d: current })
                  }
                >
                  Revisit request
                </button>
              )}
              {current &&
                !current.sample &&
                latest(current)?.time === r.time && (
                  <button
                    className="primary"
                    onClick={async () => {
                      await refresh(true);
                      if (
                        !project(
                          p.root,
                          cache.current[p.root],
                          live.config,
                        ).requests.some((x) => x.key === r.key)
                      ) {
                        toast(
                          "The original request changed. Review the new version first.",
                        );
                        return;
                      }
                      const dest = await call<string | false>("export", {
                        root: p.root,
                        folder: live.folder,
                        response: r,
                      });
                      if (dest) {
                        save(
                          {},
                          {
                            time: Date.now(),
                            root: p.root,
                            title: "Exported · " + r.title,
                          },
                        );
                        toast("Exported · " + dest);
                      }
                    }}
                  >
                    <Download />
                    Export response
                  </button>
                )}
            </div>
          </>
        );
      }
    }
  }
  return (
    <div className={"shell " + (s.compact ? "compact" : "")}>
      <aside>
        <div className="brand">
          <span>
            <Layers />
          </span>
          Workflow
        </div>
        <button
          className="searchButton"
          onClick={() => open({ kind: "search" })}
        >
          <Search />
          Search<kbd>⌘ K</kbd>
        </button>
        {["My desk", "Decisions", "Reports", "Activity"].map((k) =>
          button(k, undefined, k === "Decisions" ? pending.length : undefined),
        )}
        <div className="eyebrow row">
          Projects
          <button title="Add project" className="icon" onClick={add}>
            <Plus />
          </button>
        </div>
        <div className="projects">
          {projects.map((p) => (
            <React.Fragment key={p.root}>
              <button
                className={"nav name " + (selected === p ? "chosen" : "")}
                onClick={() => go("Overview", p)}
              >
                {icon(p)}
                <span className="grow">{p.name}</span>
                {total(p) > 0 && <b>{total(p)}</b>}
              </button>
              {selected === p && (
                <div className="sub">{sections.map((k) => button(k, p))}</div>
              )}
            </React.Fragment>
          ))}
          <button className="nav muted" onClick={add}>
            <Plus />
            Add project
          </button>
        </div>
        <div className="bottom">
          {button("Settings")}
          <div className="local">
            <i /> Local workspace
          </div>
        </div>
      </aside>
      <div className="body">
        <header>
          <div className="grow row">
            {selected && (
              <>
                <button
                  className="link"
                  onClick={() => go("Overview", selected)}
                >
                  {selected.name}
                </button>
                <ChevronRight />
              </>
            )}
            {page}
          </div>
          <small>
            {syncing
              ? "Refreshing…"
              : synced
                ? "Updated " +
                  new Date(synced).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : "Opening…"}
          </small>
          <button
            className="icon"
            title="Refresh · ⌘R"
            onClick={() => refresh(true)}
          >
            <RefreshCw />
          </button>
          {page !== "Messages" && (
            <button
              className="icon"
              title="Toggle details"
              onClick={() => show(!side)}
            >
              <PanelRight />
            </button>
          )}
        </header>
        <div className="columns">
          <main
            ref={main}
            className={page === "Messages" ? "messagesMain" : ""}
          >
            {ready ? (
              <div className="inner">
                {list.flatMap((p) =>
                  p.issues.map((issue) => (
                    <p className="notice" key={p.root + issue}>
                      {p.name} · {issue}
                    </p>
                  )),
                )}
                {content(selected)}
              </div>
            ) : (
              <p>Loading workspace…</p>
            )}
          </main>
          {side && page !== "Messages" && (
            <aside className="right">
              <div className="row">
                <h3 className="grow">
                  {selected ? "Project details" : "At a glance"}
                </h3>
                <button
                  title="Preferences"
                  className="icon"
                  onClick={() => go("Settings", selected)}
                >
                  <SlidersHorizontal />
                </button>
              </div>
              {selected && (
                <button
                  className="path"
                  onClick={() => call("reveal", { root: selected.root })}
                >
                  <Folder />
                  {selected.root}
                </button>
              )}
              {[
                [
                  Users,
                  "Assigned roles",
                  list.flatMap((p) => p.team.filter((a) => !a.archived)).length,
                ],
                [
                  ClipboardList,
                  "Initiatives",
                  list.flatMap((p) => p.entries.filter((i) => !i.archived))
                    .length,
                ],
                [
                  TriangleAlert,
                  "Blocked",
                  list.flatMap((p) =>
                    p.entries.filter(
                      (i) => !i.archived && i.status === "Blocked",
                    ),
                  ).length,
                ],
              ].map(([Icon, label, n]: any) => (
                <div key={label} className="metric">
                  <Icon />
                  <span className="grow">{label}</span>
                  <b>{n}</b>
                </div>
              ))}
              <hr />
              <div className="row">
                <h3 className="grow">Recent activity</h3>
                <Clock3 />
              </div>
              {timeline(7)}
              <button className="link" onClick={() => go("Activity", selected)}>
                All activity <ArrowRight />
              </button>
            </aside>
          )}
        </div>
      </div>
      {stack.map((m, i) => (
        <div
          key={i}
          className={"overlay " + (m.kind === "read" ? "reading" : "")}
          style={{ display: modal === m ? "flex" : "none" }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <div className="dialog" role="dialog" aria-modal="true">
            <button className="icon close" title="Close" onClick={close}>
              <X />
            </button>
            {dialog(m)}
          </div>
        </div>
      ))}
      {(msg || error) && (
        <button
          className="toast"
          onClick={() => {
            fail("");
            toast("");
          }}
        >
          {error || msg}
          <X />
        </button>
      )}
    </div>
  );
}
function SearchAll({
  history,
  projects,
  read,
  go,
  open,
}: {
  history: Answer[];
  projects: Project[];
  read: (p: Project, f: FileRecord) => void;
  go: (n: string, p: Project) => void;
  open: (m: Modal) => void;
}) {
  const [query, set] = useState("");
  const match = (...s: string[]) =>
    s.join(" ").toLowerCase().includes(query.toLowerCase());
  return (
    <>
      <h2>Search workspace</h2>
      <input
        type="search"
        autoFocus
        placeholder="Projects, reports, people, decisions…"
        value={query}
        onChange={(e) => set(e.target.value)}
      />
      {projects.map((p) => (
        <div key={p.root}>
          <h3>{p.name}</h3>
          {match(p.name) && (
            <button className="line" onClick={() => go("Overview", p)}>
              <Folder />
              {p.name}
            </button>
          )}
          {p.team
            .filter((a) => match(a.name, a.role))
            .map((a) => (
              <button
                className="line"
                key={a.id}
                onClick={() => open({ kind: "person", p, agent: a })}
              >
                <Users />
                {a.name}
              </button>
            ))}
          {p.entries
            .filter((w) => match(w.title, w.notes))
            .map((w) => (
              <button
                className="line"
                key={w.id}
                onClick={() => open({ kind: "work", p, w })}
              >
                <Kanban />
                {w.title}
              </button>
            ))}
          {p.requests
            .filter((d) => match(d.title, d.summary))
            .map((d) => (
              <button
                className="line"
                key={d.key}
                onClick={() => open({ kind: "decision", p, d })}
              >
                <Inbox />
                {d.title}
              </button>
            ))}
          {history
            .filter(
              (a) =>
                a.root === p.root &&
                match(a.title, a.note, JSON.stringify(a.answers)),
            )
            .map((a) => (
              <button
                className="line"
                key={a.time}
                onClick={() => open({ kind: "answer", a, p })}
              >
                <History />
                {a.title} · {date(a.time)}
              </button>
            ))}
          {p.files
            .filter((f) => match(f.path, f.text || ""))
            .slice(0, 60)
            .map((f) => (
              <button className="line" key={f.path} onClick={() => read(p, f)}>
                <FileText />
                {f.path}
              </button>
            ))}
        </div>
      ))}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
