// The watch page (SPEC §5.6). Served by the progress server it shows the live run; built with VITE_DEMO=1 it replays
// one recorded run instead (the hosted demo), and only that build carries the recording.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import type { WatchRun } from "@open-mic/core";
import { App } from "./App.tsx";
import { Live } from "./live.tsx";
import "./styles/tokens.css";
import "./styles/shell.css";
import "./styles/panes.css";
import "./styles/rails.css";
import "./styles/ready.css";
import "./styles/report.css";
import "./styles/results.css";

const root = createRoot(document.getElementById("root")!);
if (import.meta.env.VITE_DEMO)
  void import("./recordings/booking-safety.json?raw").then(({ default: recording }) =>
    root.render(
      <StrictMode>
        <App run={JSON.parse(recording) as WatchRun} />
      </StrictMode>,
    ),
  );
else
  root.render(
    <StrictMode>
      <Live />
    </StrictMode>,
  );
