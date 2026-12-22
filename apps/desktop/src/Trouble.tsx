// If the page itself breaks, say so in words, with a way back, instead of leaving an empty window.
import { Component, type ReactNode } from "react";
import { TopBar } from "./TopBar.tsx";

export class Trouble extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {};
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="window">
        <TopBar />
        <div className="opening">
          <b>Something in the app broke</b>
          <span>{this.state.error.message}</span>
          <pre className="trouble-stack">{this.state.error.stack?.split("\n").slice(0, 6).join("\n")}</pre>
          <button className="btn" onClick={() => window.location.reload()}>
            Start again
          </button>
        </div>
      </div>
    );
  }
}
