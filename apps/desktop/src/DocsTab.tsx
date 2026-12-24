// The documents the session wrote, set to be read: the audit, and the report once the rounds are over.
import { useEffect, useState, type ReactNode } from "react";
import { Markdown } from "@watch/md.tsx";
import { Doc } from "./icons.tsx";

export interface StudioDoc {
  id: string;
  title: string;
  path: string;
  /** Shown while it isn't written yet: when it will be. */
  pending: string;
  /** A document that is a page of its own, instead of text to load. */
  page?: ReactNode;
}

/** Markdown with real headings: the watch page's renderer sets every heading the same, a document needs its levels. */
export function Reader({ text }: { text: string }) {
  const out: ReactNode[] = [];
  let body: string[] = [];
  const flush = () => {
    if (body.join("").trim()) out.push(<Markdown key={out.length} text={body.join("\n")} />);
    body = [];
  };
  let fenced = false;
  for (const line of text.split("\n")) {
    if (line.startsWith("```")) fenced = !fenced;
    const h = !fenced && /^(#{1,3})\s+(.*)$/.exec(line);
    if (h) {
      flush();
      const Tag = (["h1", "h2", "h3"] as const)[h[1].length - 1];
      out.push(<Tag key={out.length}>{h[2]}</Tag>);
    } else body.push(line);
  }
  flush();
  return <article className="doc">{out}</article>;
}

/** load: a document's text, or undefined while it isn't written. Asked when a document is opened. */
export function DocsTab({ docs, load }: { docs: StudioDoc[]; load(id: string): Promise<string | undefined> }) {
  const [id, setId] = useState(docs[0]?.id);
  const [text, setText] = useState<Record<string, string | undefined>>({});
  const [loading, setLoading] = useState(true);
  const doc = docs.find((d) => d.id === id) ?? docs[0];
  useEffect(() => {
    if (doc.page) return;
    let gone = false;
    setLoading(true);
    void load(doc.id).then((t) => {
      if (gone) return;
      setText((all) => ({ ...all, [doc.id]: t }));
      setLoading(false);
    });
    return () => {
      gone = true;
    };
  }, [doc.id, doc.page === undefined, load]);
  const body = text[doc.id];
  return (
    <div className="docs">
      <nav>
        {docs.map((d) => (
          <button key={d.id} className={d.id === doc.id ? "on" : ""} onClick={() => setId(d.id)}>
            <Doc />
            <span>
              <b>{d.title}</b>
              <em>{d.path}</em>
            </span>
          </button>
        ))}
      </nav>
      <div className="doc-scroll" key={doc.id}>
        {doc.page ? (
          doc.page
        ) : body ? (
          <Reader text={body} />
        ) : (
          <div className="empty-note">
            <b>{loading ? `Opening ${doc.title.toLowerCase()}…` : `${doc.title} isn't written yet`}</b>
            {!loading && <span>{doc.pending}</span>}
          </div>
        )}
      </div>
    </div>
  );
}
