// Where the website keeps each audit, under its repo's name, so the page opens at once the next time and the desktop app can
// fetch it. On Vercel that is a private Blob store; anywhere else, a folder.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

/** One JSON file a key, in a folder. */
export const folderStore = (dir) => ({
  async read(key) {
    const file = join(dir, `${key}.json`);
    return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined;
  },
  async write(key, value) {
    const file = join(dir, `${key}.json`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(value));
  },
});

/** Vercel Blob, read past its cache: an audit read again a moment ago must be the one that opens. */
export const blobStore = () => {
  const blob = import("@vercel/blob");
  return {
    async read(key) {
      const found = await (await blob).get(`${key}.json`, { access: "private", useCache: false });
      return found?.statusCode === 200 ? await new Response(found.stream).json() : undefined;
    },
    async write(key, value) {
      await (await blob).put(`${key}.json`, JSON.stringify(value), { access: "private", allowOverwrite: true, contentType: "application/json" });
    },
  };
};

/** Vercel without a Blob store: nothing can be kept, so nothing new is read. The examples still open. */
const noStore = { missing: true, read: async () => undefined };

export function defaultStore(env = process.env) {
  if (env.BLOB_STORE_ID || env.BLOB_READ_WRITE_TOKEN) return blobStore();
  if (env.VERCEL) return noStore;
  return folderStore(env.AUDIT_DIR ?? join(tmpdir(), "open-mic-audits"));
}

export const auditKey = (slug) => `audits/${slug.toLowerCase()}`;
