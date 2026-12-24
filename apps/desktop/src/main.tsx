import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "@xterm/xterm/css/xterm.css";
import "./styles/tokens.css";
import "./styles/shell.css";
import "./styles/home.css";
import "./styles/audit.css";
import "./styles/conversation.css";
import "./styles/stage.css";
import "./styles/score.css";
import "./styles/github.css";
import "@watch/styles/ready.css";
import "@watch/styles/report.css";
import "./styles/leave.css";
import "./styles/setup.css";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { linksOpenOutside } from "./live.ts";
import { Trouble } from "./Trouble.tsx";

linksOpenOutside();
// No StrictMode: opening a session starts real things (a terminal, a computer waking), and its double run in
// development would start each twice.
createRoot(document.getElementById("root")!).render(
  <Trouble>
    <App />
  </Trouble>,
);
