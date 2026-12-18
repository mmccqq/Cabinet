export type FileRecord = {
  path: string;
  time: number;
  size: number;
  text?: string;
  image: boolean;
  error?: string;
  hash?: string;
};
export type Scan = { files: FileRecord[]; folders: string[]; issues: string[] };
export type Agent = {
  id: string;
  name: string;
  role: string;
  provider: string;
  dirs: string;
  notes: string;
  branch: string;
  lead?: boolean;
  archived?: boolean;
  status?: FileRecord;
  source?: string;
};
export type Work = {
  id: string;
  title: string;
  owner: string;
  participants: string;
  priority: string;
  status: string;
  dependencies: string;
  notes: string;
  tasks: string;
  links: string;
  archived?: boolean;
};
export type Question = {
  label: string;
  options?: string[];
  multiple?: boolean;
  images?: string[];
  recommendation?: string;
};
export type Decision = {
  key: string;
  id: string;
  root: string;
  author: string;
  title: string;
  priority: string;
  summary: string;
  version: string;
  questions: Question[];
  impact: string;
  evidence: string[];
  file: FileRecord;
  sample?: boolean;
};
export type Answer = {
  key: string;
  title: string;
  id: string;
  version: string;
  author: string;
  status: string;
  answers: Record<string, string[]>;
  note: string;
  time: number;
  root: string;
  hash?: string;
};
export type Config = {
  links?: Record<string, string>;
  name?: string;
  description?: string;
  folder?: string;
  agents?: Agent[];
  lead?: string;
  work?: Work[];
};
export type Event = {
  time: number;
  root: string;
  title: string;
  path?: string;
};
export type State = {
  verified?: Record<number, number>;
  config: Record<string, Config>;
  history: Answer[];
  read: Record<string, string>;
  events: Event[];
  notify: string;
  last: number;
  visits: Record<string, number>;
  stale: number;
  compact: boolean;
};
export const initial: State = {
  config: {},
  history: [],
  read: {},
  events: [],
  notify: "Off",
  last: 0,
  visits: {},
  stale: 7,
  compact: false,
};
export const blank: Scan = { files: [], folders: [], issues: [] };
export const base = (p: string) => p.split("/").at(-1) || p;
export const nice = (s: string) =>
  s
    .replace(/\.(markdown|md|html?|txt|json)$/i, "")
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
export function title(f: FileRecord) {
  return (
    f.text
      ?.match(/^#\s+(.+)/m)?.[1]
      ?.trim()
      .slice(0, 96) ||
    f.text?.match(/<title>([^<]+)<\/title>/i)?.[1]?.slice(0, 96) ||
    nice(base(f.path))
  );
}
export function resolvePath(source: string, path: string) {
  const stack = path.startsWith("/") ? [] : source.split("/").slice(0, -1);
  for (const segment of path.split(/[?#]/)[0].split("/")) {
    if (segment === "..") {
      if (!stack.length) return "";
      stack.pop();
    } else if (segment && segment !== ".") stack.push(segment);
  }
  return stack.join("/");
}
export function section(f: FileRecord | undefined, name: string) {
  const block = f?.text
    ?.split(/^##\s+/m)
    .find(
      (s) => s.split(/\r?\n/)[0].trim().toLowerCase() === name.toLowerCase(),
    );
  return (
    block
      ?.trim()
      .split(/\r?\n/)
      .slice(1)
      .map((x) => x.replace(/^\s*[-*]\s*/, "").trim())
      .filter((x) => x && !/^none\.?$/i.test(x)) || []
  );
}
export const fileKey = (root: string, path: string) =>
  JSON.stringify([root, path]);
export function readJSON(f: FileRecord) {
  try {
    return JSON.parse(f.text || "");
  } catch {
    return null;
  }
}
const str = (s: unknown, fallback = "") =>
  typeof s === "string" ? s : fallback;
const strings = (x: unknown) =>
  Array.isArray(x) ? x.filter((v): v is string => typeof v === "string") : [];
export function project(root: string, scan: Scan, c: Config) {
  const agents: Agent[] = [],
    requests: Decision[] = [],
    acks: string[] = [],
    work: Work[] = [];
  const issues = scan.issues.slice(),
    files = scan.files.slice().sort((a, b) => b.time - a.time);
  const reports: FileRecord[] = [],
    docs: FileRecord[] = [];
  const projectFile = files.find((f) => f.path.endsWith("/project.json"));
  const meta = projectFile ? readJSON(projectFile) : null;
  const folder =
    c.folder ||
    scan.folders.find((f) => f === ".team") ||
    scan.folders[0] ||
    ".team";
  function agent(id: string, role: string, o: any, source: string) {
    if (!o) return;
    agents.push({
      id,
      name: str(o.name, nice(id)),
      role: str(o.role, role),
      provider: str(o.provider, str(o.agent, "Manual")),
      dirs: strings(o.folders ?? o.dirs).join(", ") || str(o.dirs, "."),
      notes: str(o.notes, str(o.instructions)),
      branch: str(o.branch),
      source,
      lead: !!o.lead,
    });
  }
  function decision(f: FileRecord, o: any) {
    if (
      typeof o?.title !== "string" ||
      !Array.isArray(o.questions) ||
      !o.questions.length ||
      o.questions.some((q: any) => typeof q?.label !== "string")
    ) {
      issues.push("Invalid decision · " + f.path);
      return;
    }
    const id = str(o.id, f.path),
      version = String(o.version ?? 1);
    const evidence = strings(o.evidence);
    const linked = [
      ...evidence,
      ...o.questions.flatMap((q: any) => strings(q.images)),
    ]
      .filter((v) => v !== f.path)
      .map((path) => {
        const ref = files.find(
          (e) => e.path === path || e.path === resolvePath(f.path, path),
        );
        return ref?.hash || ref?.time || null;
      });
    requests.push({
      id,
      root,
      key: JSON.stringify([root, id, version, o.line || f.hash, ...linked]),
      version,
      file: f,
      author: str(o.author, "Team"),
      title: o.title,
      summary: str(o.summary),
      impact: str(o.impact),
      priority: str(o.priority, "Medium"),
      sample: o.sample === true,
      evidence: strings(o.evidence),
      questions: o.questions.map((q: any) => ({
        label: q.label,
        options: strings(q.options),
        multiple: q.multiple === true,
        images: strings(q.images),
        recommendation: str(q.recommendation),
      })),
    });
  }
  for (const f of files) {
    const p = f.path;
    if (f.error) issues.push(base(p) + " · " + f.error);
    if (f.image) continue;
    if (p.endsWith(".json")) {
      const o = readJSON(f);
      if (!o) {
        issues.push("Invalid JSON · " + p);
        continue;
      }
      if (p.endsWith("/profile.json"))
        agent(p.split("/").at(-2)!, "Member", o, p);
      else if (p.includes("/decisions/")) decision(f, o);
      else if (p.includes("/initiatives/") && typeof o.title === "string") {
        work.push({
          id: str(o.id, p),
          title: o.title,
          owner: str(o.owner),
          participants:
            strings(o.participants).join(", ") || str(o.participants),
          priority: str(o.priority, "Medium"),
          status: str(o.status, "Planning"),
          dependencies: str(o.dependencies),
          notes: str(o.notes),
          tasks: strings(o.tasks).join("\n") || str(o.tasks),
          links: strings(o.links).join("\n") || str(o.links),
        });
      } else if (
        /\/(acks|acknowledgments)\//.test(p) &&
        typeof o.key === "string" &&
        typeof o.time === "number"
      )
        acks.push(JSON.stringify([o.key, o.time]));
      else if (p.includes("/reports/")) reports.push(f);
      continue;
    }
    const isStatus =
      /\/agents\/[^/]+\/status\.md$/.test(p) ||
      (/^## +Needs your OK/im.test(f.text || "") &&
        /^## +Now/im.test(f.text || "") &&
        !/README\.md$/i.test(p));
    if (isStatus) {
      const id = p.endsWith("/status.md")
        ? p.split("/").at(-2)!
        : base(p).replace(/\.md$/, "");
      let person = agents.find((a) => a.id === id);
      if (!person) {
        agent(
          id,
          nice(id),
          { name: title(f).replace(/\s*\(updated.*$/i, "") },
          p,
        );
        person = agents.at(-1)!;
      }
      person.status = f;
      for (const row of new Set(section(f, "Needs your OK"))) {
        const t = row.replace(/^\[.*?\] */, "");
        decision(f, {
          id: p + "#" + row,
          line: row,
          title: t.split(":")[0].slice(0, 92),
          summary: t,
          author: person.name,
          questions: [{ label: "Your response" }],
          evidence: [
            p,
            ...files
              .filter(
                (x) => x.path.includes("/notes/") && row.includes(base(x.path)),
              )
              .map((x) => x.path),
          ],
        });
      }
    } else if (/\/(reports|notes|briefings)\//.test(p) || /\.html?$/i.test(p))
      reports.push(f);
    else docs.push(f);
  }
  const merged = new Map<string, Agent>();
  for (const a of [...agents, ...(c.agents || [])]) {
    const prev = merged.get(a.id);
    merged.set(a.id, {
      ...a,
      status: a.status || prev?.status,
      source: a.source || prev?.source,
    });
  }
  const people = [...merged.values()];
  const lead = c.lead ?? people.find((a) => a.lead && !a.archived)?.id;
  const priorities = ["High", "Medium", "Low"];
  requests.sort(
    (a, b) => priorities.indexOf(a.priority) - priorities.indexOf(b.priority),
  );
  const team = people.map((a) => ({
    ...a,
    lead: a.id === lead,
  }));
  const entries = [
    ...new Map([...work, ...(c.work || [])].map((w) => [w.id, w])).values(),
  ];
  const name = c.name || str(meta?.name) || nice(base(root));
  const description =
    c.description ??
    (str(meta?.description) ||
      files
        .find((f) => f.path === "README.md")
        ?.text?.split(/\n\n/)
        .find((s) => s.length > 30 && !s.startsWith("#"))
        ?.split(". ")[0] ||
      "");
  return {
    root,
    name,
    description,
    folder,
    files,
    team,
    requests,
    acks,
    entries,
    issues,
    reports,
    docs,
    config: c,
    folders: scan.folders,
  };
}
export type Project = ReturnType<typeof project>;
export function instructions(p: Project, a: Agent) {
  const dir = p.folder + "/agents/" + a.id;
  return [
    `You are ${a.name} (${a.role}) in ${p.name}.`,
    `Project: ${p.root}. Work directories: ${a.dirs}. ${a.branch ? "Branch: " + a.branch : ""}`,
    a.notes,
    `Follow the project and repository rules. Maintain only your own status in ${a.status?.path || dir + "/status.md"} with ## Needs your OK, ## Now, ## Next, ## Waiting on and ## Done recently. Use "- none" for empty sections and date new entries. Update after meaningful changes.`,
    `Write Markdown summaries, evidence and recommendations in ${p.folder}/reports/. For structured choices write ${p.folder}/decisions/<unique-id>.json, for example:`,
    JSON.stringify(
      {
        id: a.id + "-request",
        author: a.name,
        version: 1,
        title: "Choose an approach",
        priority: "Medium",
        summary: "Explain the trade-offs",
        impact: "What this unblocks",
        evidence: [],
        questions: [
          { label: "Which option?", options: ["A", "B"], recommendation: "A" },
        ],
      },
      null,
      2,
    ),
    `Increment the version when revising. Do not duplicate structured questions in status. Read ${p.folder}/responses/ when resumed. Acknowledge by copying the exact key and time fields into a unique JSON file in ${p.folder}/acks/. Responses record owner feedback only. Never infer authorization to publish, delete, push, merge or release. Keep secrets out of shared files.`,
  ].join("\n\n");
}
