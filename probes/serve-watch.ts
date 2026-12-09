// The watch page's server on this machine, for working on the page against real files (no Runta):
//   OPEN_MIC_TEST_TOKEN=<any 16+ characters> npx tsx probes/serve-watch.ts <repo> <playground> [port]
// then open http://127.0.0.1:<port>/?t=<the token>. It serves the page as last built (npm run build).
import { startProgressServer } from "../packages/runner/src/progress-server.ts";

const [repo, name, port = "8791"] = process.argv.slice(2);
const token = process.env.OPEN_MIC_TEST_TOKEN;
if (!repo || !name || !token) throw new Error("usage: OPEN_MIC_TEST_TOKEN=<token> serve-watch.ts <repo> <playground> [port]");
const server = await startProgressServer({ playground: { repo, name }, token, port: Number(port), host: "127.0.0.1" });
console.log(`watch page for ${name} on http://127.0.0.1:${server.port}`);
