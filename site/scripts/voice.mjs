// Records the voice of the "Why Runta" page with ElevenLabs: one clip a scene, into public/voice/why/, with a manifest
// of what each says. Only scenes whose words changed are made again. The key is read from the environment only:
//   ELEVENLABS_API_KEY=… node scripts/voice.mjs
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SCENES } from "../src/why/scenes.mjs";

const VOICE = "iP95p4xoKVk53GoZ742B"; // Chris, one of ElevenLabs' own voices
const MODEL = "eleven_v4_turbo";
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "voice", "why");
const file = join(out, "manifest.json");
const manifest = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
const key = process.env.ELEVENLABS_API_KEY;
if (!key) throw new Error("ELEVENLABS_API_KEY is not set");
mkdirSync(out, { recursive: true });

for (const { id, say } of SCENES) {
  if (manifest[id]?.text === say && existsSync(join(out, `${id}.mp3`))) continue;
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE}/with-timestamps?output_format=mp3_44100_64`, {
    method: "POST",
    headers: { "xi-api-key": key, "content-type": "application/json" },
    body: JSON.stringify({ text: say, model_id: MODEL, voice_settings: { stability: 0.5, similarity_boost: 0.8 } }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`${id}: ElevenLabs answered ${res.status} ${(await res.text()).slice(0, 200)}`);
  const { audio_base64, alignment } = await res.json();
  writeFileSync(join(out, `${id}.mp3`), Buffer.from(audio_base64, "base64"));
  manifest[id] = { text: say, seconds: Math.round(alignment.character_end_times_seconds.at(-1) * 10) / 10, version: createHash("sha1").update(audio_base64).digest("hex").slice(0, 8) };
  writeFileSync(file, `${JSON.stringify(manifest, null, 1)}\n`);
  console.log(`${id}: ${manifest[id].seconds} s`);
}
for (const id of Object.keys(manifest))
  if (!SCENES.some((s) => s.id === id)) {
    delete manifest[id];
    rmSync(join(out, `${id}.mp3`), { force: true });
    writeFileSync(file, `${JSON.stringify(manifest, null, 1)}\n`);
  }
