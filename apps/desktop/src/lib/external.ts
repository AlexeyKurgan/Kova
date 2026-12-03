const URL_RE = /https?:\/\/[^\s<>()\[\]{}"']+/gi;

export function httpUrls(text: string, limit = 2): string[] {
  const urls: string[] = [];
  for (const match of text.matchAll(URL_RE)) {
    const value = match[0].replace(/[.,;:!?]+$/, "");
    if (!urls.includes(value)) urls.push(value);
    if (urls.length >= limit) break;
  }
  return urls;
}

export async function openExternalUrl(url: string): Promise<void> {
  if (!/^https?:\/\//i.test(url)) return;
  try {
    const { open } = await import("@tauri-apps/plugin-shell");
    await open(url);
  } catch {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}
