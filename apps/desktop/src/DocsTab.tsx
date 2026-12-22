// The documents the session wrote, set to be read: the audit, and the report once the rounds are over.
import { useState, type ReactNode } from "react";
import { Markdown } from "@watch/md.tsx";
import { Doc } from "./icons.tsx";

export interface StudioDoc {
  id: string;
  title: string;
  path: string;
  /** Undefined: not written yet, with when it will be. */
  text?: string;
  pending?: string;
}

/** Markdown with real headings: the watch page's renderer sets every heading the same, a document needs its levels. */
function Reader({ text }: { text: string }) {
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

export function DocsTab({ docs }: { docs: StudioDoc[] }) {
  const [id, setId] = useState(docs[0]?.id);
  const doc = docs.find((d) => d.id === id) ?? docs[0];
  return (
    <div className="docs">
      <nav>
        {docs.map((d) => (
          <button key={d.id} className={d.id === doc.id ? "on" : ""} onClick={() => setId(d.id)}>
            <Doc />
            <span>
              <b>{d.title}</b>
              <em>{d.text ? d.path : d.pending}</em>
            </span>
          </button>
        ))}
      </nav>
      <div className="doc-scroll" key={doc.id}>
        {doc.text ? (
          <Reader text={doc.text} />
        ) : (
          <div className="empty-note">
            <b>{doc.title} isn't written yet</b>
            <span>{doc.pending}</span>
          </div>
        )}
      </div>
    </div>
  );
}
