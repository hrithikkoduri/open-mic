// The link open-mic.dev opens the app with. Any page or message can send one, so only this exact shape counts.

/** owner/name from the link open-mic.dev opens the app with; undefined for anything else. */
export function repoOfLink(link: string): string | undefined {
  try {
    const url = new URL(link);
    const repo = url.searchParams.get("repo") ?? "";
    return url.protocol === "openmic:" && url.host === "audit" && /^[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+$/.test(repo) && !/\/\.+$/.test(repo) ? repo : undefined;
  } catch {
    return undefined;
  }
}
