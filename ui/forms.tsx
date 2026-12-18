import { useState } from "react";
import {
  type Agent,
  type Project,
  type Work,
  type Decision,
  type Answer,
  resolvePath,
  base,
} from "./model";
import { ImageView } from "./reader";
import { Archive, Save, ArrowUpRight, CheckCircle2 } from "lucide-react";
export function Field({
  label,
  name,
  value,
  required = false,
  choices,
  area = false,
  placeholder,
}: {
  label: string;
  name: string;
  value?: string;
  required?: boolean;
  choices?: string[];
  area?: boolean;
  placeholder?: string;
}) {
  const props = { name, defaultValue: value || "", required, placeholder };
  return (
    <label>
      {label}
      {choices ? (
        <select {...props}>
          {choices.map((i) => (
            <option key={i}>{i}</option>
          ))}
        </select>
      ) : area ? (
        <textarea {...props} />
      ) : (
        <input {...props} pattern={required ? ".*\\S.*" : undefined} />
      )}
    </label>
  );
}
export function EditForm({
  p,
  agent,
  work,
  kind,
  save,
}: {
  p: Project;
  agent?: Agent;
  work?: Work;
  kind: string;
  save: (value: any) => void;
}) {
  const a = kind === "agent",
    info = kind === "info";
  const item = agent || work;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = Object.fromEntries(
          [...new FormData(e.currentTarget)].map(([k, v]) => [
            k,
            String(v).trim(),
          ]),
        );
        if (info) {
          save(data);
          return;
        }
        save({
          ...item,
          ...data,
          id: item?.id || crypto.randomUUID(),
          lead: data.lead === "on",
          archived: false,
          status: a ? undefined : data.status,
          source: undefined,
        });
      }}
    >
      <h2>
        {info
          ? "Project settings"
          : (item ? "Edit " : "New ") + (a ? "agent" : "initiative")}
      </h2>
      {info ? (
        <>
          <Field label="Display name" name="name" required value={p.name} />
          <Field
            label="Project objective"
            name="description"
            area
            value={p.description}
          />
        </>
      ) : a ? (
        <>
          <div className="two">
            <Field label="Name" name="name" value={agent?.name} required />
            <Field
              label="Role"
              name="role"
              value={agent?.role}
              required
              placeholder="Architecture"
            />
            <Field
              label="Provider"
              name="provider"
              value={agent?.provider || "Claude Code"}
            />
            <Field
              label="Branch"
              name="branch"
              value={agent?.branch}
              placeholder="Optional"
            />
          </div>
          <Field
            label="Working directories · comma separated"
            name="dirs"
            value={agent?.dirs || "."}
            required
          />
          <Field
            label="Responsibilities and instructions"
            name="notes"
            area
            value={agent?.notes}
          />
          <label className="check">
            <input type="checkbox" name="lead" defaultChecked={agent?.lead} />
            Designate as project lead
          </label>
        </>
      ) : (
        <>
          <Field
            label="Initiative title"
            name="title"
            required
            value={work?.title}
          />
          <div className="two">
            <Field label="Owner" name="owner" value={work?.owner} required />
            <Field
              label="Participants"
              name="participants"
              value={work?.participants}
            />
            <Field
              label="Priority"
              name="priority"
              choices={["High", "Medium", "Low"]}
              value={work?.priority || "Medium"}
            />
            <Field
              label="Status"
              name="status"
              choices={[
                "Planning",
                "In progress",
                "Awaiting decision",
                "Blocked",
                "Deferred",
                "Done",
              ]}
              value={work?.status}
            />
          </div>
          <Field
            label="Objective or milestone"
            name="notes"
            value={work?.notes}
          />
          <Field
            label="Dependencies and risks"
            name="dependencies"
            value={work?.dependencies}
          />
          <Field
            area
            label="Tasks · one per line, [x] for completed"
            name="tasks"
            value={work?.tasks}
          />
          <Field
            area
            label="Related documents and decisions · one file path per line"
            name="links"
            value={work?.links}
            placeholder={p.folder + "/reports/brief.md"}
          />
        </>
      )}
      <div className="actions">
        {item && (
          <button
            type="button"
            onClick={() =>
              save({
                ...item,
                status: a ? undefined : work?.status,
                archived: !item.archived,
              })
            }
          >
            <Archive />
            {item.archived ? "Restore" : "Archive"}
          </button>
        )}
        <button className="primary">
          <Save />
          Save changes
        </button>
      </div>
    </form>
  );
}

export function Review({
  p,
  d,
  prior,
  answer,
  open,
}: {
  p: Project;
  d: Decision;
  prior?: Answer;
  answer: (a: Answer) => void;
  open: (path: string) => void;
}) {
  const [answers, set] = useState<Record<string, string[]>>(
    Object.fromEntries(
      Object.values(prior?.answers || {}).map((v, i) => [i, v]),
    ),
  );
  const [note, write] = useState(prior?.note || "");
  const [error, alert] = useState("");
  const path = (name: string) =>
    p.files.find((x) => x.path === name)?.path ||
    resolvePath(d.file.path, name);
  function submit(status: string) {
    const picked = d.questions.filter((_, i) =>
      answers[i]?.some((x) => x.trim()),
    ).length;
    if (status === "Answered" && !picked) {
      alert("Answer at least one question.");
      return;
    }
    if (status === "Changes requested" && !note.trim()) {
      alert("Describe the requested changes.");
      return;
    }
    answer({
      id: d.id,
      title: d.title,
      author: d.author,
      key: d.key,
      root: p.root,
      time: Date.now(),
      version: d.version,
      hash: d.file.hash,
      status:
        status === "Answered" && picked < d.questions.length
          ? "Partial"
          : status,
      answers: Object.fromEntries(
        d.questions.map((q, i) => [
          String(i + 1) + ". " + q.label,
          answers[i] || [],
        ]),
      ),
      note,
    });
  }
  return (
    <div>
      <div className="eyebrow">
        {p.name} / {d.author} · v{d.version}
      </div>
      <h2>{d.title}</h2>
      {d.sample && (
        <div className="notice">
          Practice request. Responses stay on this Mac.
        </div>
      )}
      <p>{d.summary}</p>
      {d.impact && (
        <p className="notice">
          <b>Impact</b> · {d.impact}
        </p>
      )}
      {d.evidence.map((s, i) => (
        <button key={i} onClick={() => open(path(s))}>
          <ArrowUpRight />
          {base(s)}
        </button>
      ))}
      {d.questions.map((q, i) => (
        <fieldset key={i}>
          <legend>
            {i + 1}. {q.label}
          </legend>
          {q.images?.length ? (
            <div className="two">
              {q.images.map((s) => (
                <ImageView key={s} path={path(s)} root={p.root} />
              ))}
            </div>
          ) : null}
          {q.recommendation && <p>Recommendation · {q.recommendation}</p>}
          {q.options?.length ? (
            q.options.map((v, n) => (
              <label className="choice" key={n}>
                <input
                  name={"option" + i}
                  checked={answers[i]?.includes(v) || false}
                  type={q.multiple ? "checkbox" : "radio"}
                  onChange={(e) =>
                    set({
                      ...answers,
                      [i]: q.multiple
                        ? e.target.checked
                          ? [...(answers[i] || []), v]
                          : (answers[i] || []).filter((x) => x !== v)
                        : [v],
                    })
                  }
                />
                {v}
              </label>
            ))
          ) : (
            <textarea
              value={answers[i]?.[0] || ""}
              onChange={(e) => set({ ...answers, [i]: [e.target.value] })}
            />
          )}
          {answers[i]?.length ? (
            <button
              className="link"
              onClick={() => set({ ...answers, [i]: [] })}
            >
              Clear answer
            </button>
          ) : null}
        </fieldset>
      ))}
      <label>
        Notes or requested changes
        <textarea value={note} onChange={(e) => write(e.target.value)} />
      </label>
      <p className="muted">
        Unanswered questions remain open. Saving records feedback locally.
        Export separately from History.
      </p>
      {error && <p className="warn">{error}</p>}
      <div className="actions">
        <button onClick={() => submit("Deferred")}>Defer</button>
        <button onClick={() => submit("Changes requested")}>
          Request changes
        </button>
        <button className="primary" onClick={() => submit("Answered")}>
          <CheckCircle2 />
          Save response
        </button>
      </div>
    </div>
  );
}
