import { invoke } from "@tauri-apps/api/core";
import { pickFiles } from "./dialogs";
import { t } from "./i18n";

export type LocalAttachment = {
  name: string;
  mime: string;
  size: number;
  kind: "image" | "video" | "text" | "file";
  data: string;
  dataUrl: string;
  text: string;
  lines: number;
  truncated: boolean;
  path: string;
};

const MAX_PREVIEW_CHARS = 2_000_000;

const MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  svg: "image/svg+xml",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mkv: "video/x-matroska",
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  md: "text/markdown",
  markdown: "text/markdown",
  txt: "text/plain",
  json: "application/json",
  jsonl: "application/x-ndjson",
  yaml: "text/yaml",
  yml: "text/yaml",
  toml: "text/toml",
  csv: "text/csv",
  ts: "text/typescript",
  tsx: "text/typescript",
  js: "text/javascript",
  jsx: "text/javascript",
  mjs: "text/javascript",
  css: "text/css",
  html: "text/html",
  xml: "application/xml",
  py: "text/x-python",
  cs: "text/x-csharp",
  cpp: "text/x-c++",
  c: "text/x-c",
  h: "text/x-c",
  hpp: "text/x-c++",
  java: "text/x-java",
  kt: "text/x-kotlin",
  rs: "text/x-rust",
  go: "text/x-go",
  rb: "text/x-ruby",
  php: "text/x-php",
  swift: "text/x-swift",
  lua: "text/x-lua",
  luau: "text/x-luau",
  sql: "text/x-sql",
  sh: "text/x-shellscript",
  ps1: "text/x-powershell",
  bat: "text/x-batch",
  glsl: "text/x-glsl",
  hlsl: "text/x-hlsl",
  shader: "text/plain",
};

const TEXT_EXTENSIONS = new Set([
  "md", "markdown", "txt", "json", "jsonl", "yaml", "yml", "toml", "ini",
  "cfg", "csv", "tsv", "ts", "tsx", "js", "jsx", "mjs", "cjs", "css",
  "scss", "less", "html", "xml", "py", "cs", "cpp", "c", "h", "hpp",
  "java", "kt", "kts", "rs", "go", "rb", "php", "swift", "lua", "luau",
  "sql", "sh", "ps1", "bat", "glsl", "hlsl", "shader", "vue", "svelte",
  "dart",
]);

type RawAttachment = {
  name: string;
  path: string;
  size: number;
  data: string;
};

type RawAttachmentResult = {
  files: RawAttachment[];
  skipped: string[];
};

function extension(name: string): string {
  const index = name.lastIndexOf(".");
  return index >= 0 ? name.slice(index + 1).toLowerCase() : "";
}

export function mimeFor(name: string): string {
  return MIME[extension(name)] ?? "application/octet-stream";
}

export function attachmentKind(name: string, mime: string): LocalAttachment["kind"] {
  const suffix = extension(name);
  if (mime.startsWith("image/") || /^(png|jpe?g|gif|webp|bmp|svg)$/.test(suffix)) {
    return "image";
  }
  if (mime.startsWith("video/") || /^(mp4|webm|mov|mkv)$/.test(suffix)) {
    return "video";
  }
  if (mime.startsWith("text/") || TEXT_EXTENSIONS.has(suffix)) return "text";
  return "file";
}

function decodeText(base64: string, limit = MAX_PREVIEW_CHARS): {
  text: string;
  truncated: boolean;
} {
  try {
    const binary = atob(base64);
    const size = Math.min(binary.length, limit);
    const bytes = new Uint8Array(size);
    for (let index = 0; index < size; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return {
      text: new TextDecoder("utf-8", { fatal: false }).decode(bytes),
      truncated: binary.length > limit,
    };
  } catch {
    return { text: "", truncated: false };
  }
}

export function localAttachment(
  raw: RawAttachment & { mime?: string },
): LocalAttachment {
  const mime = raw.mime || mimeFor(raw.name);
  const kind = attachmentKind(raw.name, mime);
  const decoded = kind === "text" ? decodeText(raw.data) : { text: "", truncated: false };
  const lines = decoded.text ? decoded.text.split(/\r?\n/).length : 0;
  return {
    name: raw.name,
    mime,
    size: raw.size,
    kind,
    data: raw.data,
    dataUrl:
      kind === "image" || kind === "video"
        ? `data:${mime};base64,${raw.data}`
        : "",
    text: decoded.text,
    lines,
    truncated: decoded.truncated,
    path: raw.path,
  };
}

export async function pickLocalAttachments(
  limit = 20,
): Promise<{ items: LocalAttachment[]; errors: string[] }> {
  if (limit <= 0) {
    return {
      items: [],
      errors: ["Можно прикрепить не больше 20 файлов к одному сообщению."],
    };
  }
  if (!("__TAURI_INTERNALS__" in window)) {
    return { items: [], errors: ["Выбор файлов доступен в десктоп-приложении."] };
  }
  const paths = await pickFiles("Прикрепить файлы", []);
  if (!paths.length) return { items: [], errors: [] };
  const result = await invoke<RawAttachmentResult>("read_attachment_files", {
    paths: paths.slice(0, Math.min(20, limit)),
  });
  const items = result.files.map((file) => localAttachment(file));
  const errors = result.skipped.length
    ? [t("Пропущены файлы (больше 12 МБ или общий лимит 60 МБ): {files}", { files: result.skipped.join(", ") })]
    : [];
  return { items, errors };
}

export async function fileToLocalAttachment(file: File): Promise<LocalAttachment> {
  const dataUrl = await new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => resolve("");
    reader.readAsDataURL(file);
  });
  const data = dataUrl.includes(",") ? dataUrl.split(",", 2)[1] : "";
  return localAttachment({
    name: file.name || "clipboard.png",
    path: "",
    size: file.size,
    data,
    mime: file.type || mimeFor(file.name),
  });
}

function textToBase64(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

export function shouldAttachPastedText(value: string): boolean {
  const text = value.split(String.fromCharCode(13)).join("").trim();
  if (!text) return false;
  const lines = text.split(String.fromCharCode(10)).length;
  return text.length >= 300 || lines >= 4;
}

export function pastedTextAttachment(value: string): LocalAttachment {
  const text = value
    .split(String.fromCharCode(13))
    .join("")
    .replace(/\s+$/, "");
  const lines = text.split(String.fromCharCode(10)).length;
  const markdown = /(^#{1,6}\s|\*\*|```|^\s*[-*]\s)/m.test(text);
  const first =
    text
      .split(String.fromCharCode(10))
      .map((line) => line.trim())
      .find(Boolean) ?? "";
  const base =
    first
      .replace(/[^\p{L}\p{N}._ -]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/[. ]+$/, "")
      .slice(0, 36) || "Вставленный текст";
  const name = `${base}.${markdown ? "md" : "txt"}`;
  const mime = markdown ? "text/markdown" : "text/plain";
  const data = textToBase64(text);
  return {
    name,
    mime,
    size: new Blob([text]).size,
    kind: "text",
    data,
    dataUrl: "",
    text,
    lines,
    truncated: false,
    path: "",
  };
}
