import type { ReactNode } from "react";

const KEYWORDS = new Set(
  (
    "abstract as async await break case catch class const constructor continue " +
    "debugger def default delete do elif else enum except export extends false " +
    "finally fn for from function if impl implements import in interface is let " +
    "match mod new nil none null of or private protected pub public readonly " +
    "return self static struct super switch this throw true try type typeof " +
    "undefined use var void while with yield"
  ).split(" "),
);

const HASH_COMMENT_LANGS = new Set([
  "py",
  "gd",
  "sh",
  "bash",
  "ps1",
  "rb",
  "yaml",
  "yml",
  "toml",
  "ini",
]);

const PLAIN_LANGS = new Set(["md", "markdown", "txt", "pdf", "log"]);

export function extensionOf(path: string): string {
  return path.split(".").pop()?.toLowerCase() || "";
}

export function highlightLine(line: string, language: string): ReactNode {
  if (!language || PLAIN_LANGS.has(language)) return line;
  const comment = HASH_COMMENT_LANGS.has(language) ? "#" : "//";
  const pattern = new RegExp(
    `(${comment}.*$|"(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*'|\\\`(?:\\\\.|[^\\\`\\\\])*\\\`|\\b\\d+(?:\\.\\d+)?\\b|\\b[A-Za-z_][A-Za-z0-9_]*\\b)`,
    "g",
  );
  const parts: ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(line))) {
    if (match.index > last) parts.push(line.slice(last, match.index));
    const token = match[0];
    let className = "";
    if (token.startsWith(comment)) className = "is-comment";
    else if (
      token.startsWith('"') ||
      token.startsWith("'") ||
      token.startsWith("`")
    ) {
      className = "is-string";
    } else if (/^\d/.test(token)) className = "is-number";
    else if (KEYWORDS.has(token)) className = "is-keyword";
    if (className) {
      parts.push(
        <span
          className={`kh-code-token ${className}`}
          key={`${match.index}:${token}`}
        >
          {token}
        </span>,
      );
    } else {
      parts.push(token);
    }
    last = match.index + token.length;
  }
  if (last < line.length) parts.push(line.slice(last));
  return parts.length ? parts : line;
}
