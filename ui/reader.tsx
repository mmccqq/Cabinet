import { useEffect, useMemo, useState } from "react";
import { marked } from "marked";
import purify from "dompurify";
import { type Project, type FileRecord, resolvePath, title } from "./model";
import { call } from "./bridge";
import { History, Code2, FolderOpen, Maximize2, Minimize2 } from "lucide-react";
export function ImageView({ root, path }: { root: string; path: string }) {
  const [src, set] = useState("");
  const [big, zoom] = useState(false);
  useEffect(() => {
    let mounted = true;
    call<string>("image", { root, path })
      .then((u) => mounted && set(u))
      .catch(() => mounted && set("error"));
    return () => {
      mounted = false;
    };
  }, [root, path]);
  return src === "error" ? (
    <small>Preview unavailable · {path}</small>
  ) : (
    <button
      type="button"
      className={big ? "zoom" : "preview"}
      onClick={() => zoom(!big)}
    >
      {src ? <img src={src} alt={path} /> : path}
    </button>
  );
}
export function Reader({
  p,
  f: current,
  open,
  toast,
}: {
  p: Project;
  f: FileRecord;
  open: (f: FileRecord) => void;
  toast: (s: string) => void;
}) {
  const [versions, load] = useState<FileRecord[]>([]);
  const [index, pick] = useState(0);
  const f = index ? versions[index - 1] : current;
  useEffect(() => {
    call<FileRecord[]>("versions", { root: p.root, path: current.path })
      .then(load)
      .catch(() => load([]));
  }, [current, p.root]);
  const [wide, toggle] = useState(false);
  const html = useMemo(() => {
    const raw = f.text || "";
    const input = /\.html?$/i.test(f.path)
      ? raw
      : /\.json$|\.txt$/i.test(f.path)
        ? "<pre>" +
          raw.replaceAll("&", "&amp;").replaceAll("<", "&lt;") +
          "</pre>"
        : marked.parse(raw, { async: false });
    const clean = purify.sanitize(input, {
      ALLOWED_TAGS: [
        "article",
        "main",
        "p",
        "div",
        "br",
        "table",
        "thead",
        "tbody",
        "tr",
        "td",
        "th",
        "em",
        "b",
        "strong",
        "s",
        "i",
        "ul",
        "ol",
        "li",
        "img",
        "a",
        "details",
        "summary",
        "code",
        "pre",
        "h1",
        "h2",
        "h3",
        "h4",
        "h5",
        "h6",
        "hr",
        "blockquote",
        "figure",
        "figcaption",
        "span",
        "del",
        "kbd",
      ],
      ALLOWED_ATTR: ["alt", "src", "href", "colspan", "rowspan"],
      ALLOW_DATA_ATTR: false,
    });
    const doc = new DOMParser().parseFromString(clean, "text/html");
    for (const img of doc.querySelectorAll("img")) {
      const src = img.getAttribute("src") || "";
      if (/^data:image\/(png|jpeg|webp|gif);base64,/i.test(src)) continue;
      img.removeAttribute("src");
      const local = resolvePath(f.path, decode(src));
      if (p.files.some((e) => e.path === local && e.image))
        img.dataset.file = local;
      else img.replaceWith(img.alt || "External image omitted");
    }
    return doc.body.innerHTML;
  }, [p, f]);
  useEffect(() => {
    let mounted = true;
    document
      .querySelectorAll<HTMLImageElement>(".document img[data-file]")
      .forEach((el) => {
        call<string>("image", { root: p.root, path: el.dataset.file })
          .then((url) => {
            if (mounted) el.src = url;
          })
          .catch(() => {
            el.alt = "Image unavailable";
          });
      });
    return () => {
      mounted = false;
    };
  }, [html, p.root, wide]);
  function decode(s: string) {
    try {
      return decodeURIComponent(s);
    } catch {
      return "";
    }
  }
  return (
    <div className={wide ? "reader wide" : "reader"}>
      <div className="row">
        <div className="grow">
          <h2>{title(f)}</h2>
          <small>
            {f.path} · {new Date(f.time).toLocaleString()}
          </small>
        </div>
        {versions.length > 0 && (
          <>
            <History />
            <select
              aria-label="Report version"
              value={index}
              onChange={(e) => pick(+e.target.value)}
            >
              <option value="0">Current</option>
              {versions.map((v, i) => (
                <option value={i + 1} key={i}>
                  {new Date(v.time).toLocaleString()}
                </option>
              ))}
            </select>
          </>
        )}
        <button
          className="icon"
          title="Show in Finder"
          onClick={() => call("reveal", { root: p.root, path: f.path })}
        >
          <FolderOpen />
        </button>
        <button
          className="icon"
          title="Open in VS Code"
          onClick={() => call("edit", { root: p.root, path: f.path })}
        >
          <Code2 />
        </button>
        <button
          className="icon"
          title="Toggle reading width"
          onClick={() => toggle(!wide)}
        >
          {wide ? <Minimize2 /> : <Maximize2 />}
        </button>
      </div>
      {f.image ? (
        <ImageView root={p.root} path={f.path} />
      ) : (
        <>
          {!html && <p>{f.error || "Empty file"}</p>}
          <div
            className="document"
            onClick={(e) => {
              const target = e.target as HTMLElement;
              if (target.tagName === "IMG") {
                target.classList.toggle("expanded");
                return;
              }
              const a = target.closest("a");
              if (!a) return;
              e.preventDefault();
              const href = a.getAttribute("href") || "";
              if (/^https?:\/\//i.test(href)) {
                call("link", { path: href });
                return;
              }
              const item = p.files.find(
                (x) => x.path === resolvePath(f.path, decode(href)),
              );
              if (item) open(item);
              else toast("Link is outside the indexed documents.");
            }}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </>
      )}
    </div>
  );
}
