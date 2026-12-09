// A tiny agent for testing the harness, speaking the adapter protocol directly.
// "bye" → done; "crash" → exits mid-turn; "slow" → takes 2 s; "env" → reports OPEN_MIC_TASK_ID and OPENAI_API_KEY;
// "order <id>" → looks the order up at ORDERS_API_URL (the fake service) and repeats the reply.
import { createInterface } from "node:readline";

const say = (message) => process.stdout.write(JSON.stringify(message) + "\n");
console.log("echo agent ready"); // not protocol: the harness keeps it as a log line

for await (const line of createInterface({ input: process.stdin })) {
  const { text } = JSON.parse(line);
  if (text === "crash") {
    say({ type: "agent", text: "about to crash" });
    process.stderr.write("boom: something broke\n");
    process.exit(3);
  }
  if (text === "slow") await new Promise((r) => setTimeout(r, 2000));
  if (text.startsWith("order ")) {
    const res = await fetch(`${process.env.ORDERS_API_URL}/orders/${text.slice(6)}`);
    say({ type: "agent", text: `orders said ${res.status}: ${await res.text()}` });
    say({ type: "waiting" });
    continue;
  }
  if (text === "env") say({ type: "agent", text: `task=${process.env.OPEN_MIC_TASK_ID} key=${process.env.OPENAI_API_KEY}` });
  else say({ type: "agent", text: `echo: ${text}` });
  say({ type: "step", name: "lookup", detail: { query: text } });
  say({ type: text === "bye" ? "done" : "waiting" });
}
