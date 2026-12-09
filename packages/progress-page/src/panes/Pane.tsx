// One box of the workspace: a title bar that says whose it is, a line of status beside it, and the content.
import type { ReactNode } from "react";

export function Pane(props: { area: string; icon: ReactNode; title: ReactNode; meta?: ReactNode; children: ReactNode }) {
  return (
    <section className="pane" data-area={props.area}>
      <header className="pane-bar">
        <div className="pane-tab">
          {props.icon}
          {props.title}
        </div>
        <div className="pane-meta">{props.meta}</div>
      </header>
      {props.children}
    </section>
  );
}

export const Dots = () => (
  <span className="dots" aria-hidden="true">
    <i />
    <i />
    <i />
  </span>
);
