import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Box,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileCode2,
  FileImage,
  FileText,
  Loader2,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
  Music2,
  Trash2,
  Video,
  X,
} from "lucide-react";
import {
  addReviewComment,
  deleteReviewComment,
  getGodotSceneDiff,
  getRunChangeContent,
  getRunChangePatch,
  listReviewComments,
  runChangeFileUrl,
  updateReviewComment,
  type RunChangeContent,
} from "../../lib/coreClient";
import { renderMarkdown } from "../../lib/markdown";
import { t } from "../../lib/i18n";
import type { AiRun, GodotSceneDiff, ReviewComment } from "../../lib/types";

const AssetViewer3D = lazy(() => import("../assets/AssetViewer3D"));

type Change = AiRun["changes"][number];
type DiffMode = "split" | "unified" | "files";
type PreviewMode = "preview" | "diff";
type PreviewKind =
  | "image"
  | "model"
  | "video"
  | "audio"
  | "document"
  | "scene"
  | "code";

type TreeItem = {
  name: string;
  path: string;
  children: Map<string, TreeItem>;
  change?: Change;
};

type DiffRow = {
  kind: "context" | "add" | "del" | "hunk";
  oldNo?: number;
  newNo?: number;
  text: string;
};

type SplitRow = {
  hunk?: string;
  oldNo?: number;
  newNo?: number;
  oldText?: string;
  newText?: string;
  oldKind?: "context" | "del";
  newKind?: "context" | "add";
};

type Draft = {
  side: "before" | "after" | "";
  line: number | null;
};

type CachedChange = {
  content: RunChangeContent;
  patch: string;
};

const IMAGE_EXT = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "ico"]);
const MODEL_EXT = new Set(["glb", "gltf", "fbx", "obj", "stl", "blend"]);
const VIDEO_EXT = new Set(["mp4", "webm", "mov", "mkv"]);
const AUDIO_EXT = new Set(["mp3", "wav", "ogg", "flac", "m4a"]);
const DOC_EXT = new Set(["md", "markdown", "pdf", "doc", "docx", "rtf", "odt"]);
const SCENE_EXT = new Set(["tscn", "scn", "unity", "prefab"]);
const CODE_EXT = new Set([
  "ts", "tsx", "js", "jsx", "py", "cs", "rs", "go", "json", "css", "html",
  "c", "cc", "cpp", "h", "hpp", "java", "kt", "lua", "php", "rb", "sh",
  "ps1", "sql", "toml", "yaml", "yml", "xml", "ini", "txt", "csv", "gd",
  "tres", "shader", "gdshader",
]);

function extension(path: string): string {
  return path.split(".").pop()?.toLowerCase() || "";
}

function kindFor(path: string): PreviewKind {
  const ext = extension(path);
  if (IMAGE_EXT.has(ext)) return "image";
  if (MODEL_EXT.has(ext)) return "model";
  if (VIDEO_EXT.has(ext)) return "video";
  if (AUDIO_EXT.has(ext)) return "audio";
  if (DOC_EXT.has(ext)) return "document";
  if (SCENE_EXT.has(ext)) return "scene";
  if (CODE_EXT.has(ext)) return "code";
  return "code";
}

function buildTree(changes: Change[]): TreeItem {
  const root: TreeItem = { name: "", path: "", children: new Map() };
  changes.forEach((change) => {
    const parts = change.path.split(/[\\/]/).filter(Boolean);
    let node = root;
    parts.forEach((part, index) => {
      const path = parts.slice(0, index + 1).join("/");
      let child = node.children.get(part);
      if (!child) {
        child = { name: part, path, children: new Map() };
        node.children.set(part, child);
      }
      if (index === parts.length - 1) child.change = change;
      node = child;
    });
  });
  return root;
}

function statusLabel(status: string): string {
  if (status === "added") return "A";
  if (status === "deleted") return "D";
  return "M";
}

function statusTitle(status: string): string {
  if (status === "added") return t("Добавлен");
  if (status === "deleted") return t("Удалён");
  return t("Изменён");
}

function FileGlyph({ name, size = 13 }: { name: string; size?: number }) {
  const ext = extension(name);
  if (IMAGE_EXT.has(ext)) return <FileImage size={size} />;
  if (MODEL_EXT.has(ext)) return <Box size={size} />;
  if (VIDEO_EXT.has(ext)) return <Video size={size} />;
  if (AUDIO_EXT.has(ext)) return <Music2 size={size} />;
  if (CODE_EXT.has(ext) || SCENE_EXT.has(ext)) return <FileCode2 size={size} />;
  return <FileText size={size} />;
}

function FileTree({
  node,
  depth,
  activePath,
  onSelect,
  indexByPath,
  collapsed,
  onToggleFolder,
}: {
  node: TreeItem;
  depth: number;
  activePath: string;
  onSelect: (index: number) => void;
  indexByPath: Map<string, number>;
  collapsed: Set<string>;
  onToggleFolder: (path: string) => void;
}) {
  const rows: ReactNode[] = [];
  const entries = [...node.children.values()].sort((left, right) => {
    const leftDir = left.children.size > 0 && !left.change;
    const rightDir = right.children.size > 0 && !right.change;
    if (leftDir !== rightDir) return leftDir ? -1 : 1;
    return left.name.localeCompare(right.name);
  });

  entries.forEach((entry) => {
    const folder = entry.children.size > 0;
    const isCollapsed = collapsed.has(entry.path);
    if (entry.change) {
      rows.push(
        <button
          type="button"
          key={`${entry.path}:file`}
          className={`run-diff-file is-${entry.change.status}${
            entry.path === activePath ? " is-active" : ""
          }`}
          style={{ paddingLeft: `${10 + depth * 13}px` }}
          onClick={() => onSelect(indexByPath.get(entry.path) ?? 0)}
          title={entry.change.path}
        >
          <FileGlyph name={entry.name} />
          <span>{entry.name}</span>
          <i>{statusLabel(entry.change.status)}</i>
        </button>,
      );
    }
    if (folder) {
      rows.push(
        <div className="run-diff-folder" key={`${entry.path}:folder`}>
          <button
            type="button"
            className="run-diff-folder-name"
            style={{ paddingLeft: `${10 + depth * 13}px` }}
            onClick={() => onToggleFolder(entry.path)}
          >
            {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
            <span>{entry.name}</span>
          </button>
          {isCollapsed ? null : (
            <FileTree
              node={entry}
              depth={depth + 1}
              activePath={activePath}
              onSelect={onSelect}
              indexByPath={indexByPath}
              collapsed={collapsed}
              onToggleFolder={onToggleFolder}
            />
          )}
        </div>,
      );
    }
  });
  return <>{rows}</>;
}

function parseUnified(patch: string): DiffRow[] {
  const rows: DiffRow[] = [];
  let oldNo = 0;
  let newNo = 0;
  const normalized = patch.replace(/\r\n?/g, "\n");
  const body = normalized.endsWith("\n") ? normalized.slice(0, -1) : normalized;
  for (const line of body.split("\n")) {
    if (
      line.startsWith("---") ||
      line.startsWith("+++") ||
      line.startsWith("\\ No newline")
    ) {
      continue;
    }
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (hunk) {
      oldNo = Number(hunk[1]);
      newNo = Number(hunk[2]);
      rows.push({ kind: "hunk", text: line });
      continue;
    }
    if (line.startsWith("+")) {
      rows.push({ kind: "add", newNo, text: line.slice(1) });
      newNo += 1;
      continue;
    }
    if (line.startsWith("-")) {
      rows.push({ kind: "del", oldNo, text: line.slice(1) });
      oldNo += 1;
      continue;
    }
    rows.push({
      kind: "context",
      oldNo,
      newNo,
      text: line.startsWith(" ") ? line.slice(1) : line,
    });
    oldNo += 1;
    newNo += 1;
  }
  return rows;
}

function toSplit(rows: DiffRow[]): SplitRow[] {
  const result: SplitRow[] = [];
  let deletions: DiffRow[] = [];
  let additions: DiffRow[] = [];
  const flush = () => {
    const count = Math.max(deletions.length, additions.length);
    for (let index = 0; index < count; index += 1) {
      const del = deletions[index];
      const add = additions[index];
      result.push({
        oldNo: del?.oldNo,
        newNo: add?.newNo,
        oldText: del?.text,
        newText: add?.text,
        oldKind: del ? "del" : undefined,
        newKind: add ? "add" : undefined,
      });
    }
    deletions = [];
    additions = [];
  };
  rows.forEach((row) => {
    if (row.kind === "hunk" || row.kind === "context") {
      flush();
      if (row.kind === "hunk") {
        result.push({ hunk: row.text });
      } else {
        result.push({
          oldNo: row.oldNo,
          newNo: row.newNo,
          oldText: row.text,
          newText: row.text,
          oldKind: "context",
          newKind: "context",
        });
      }
      return;
    }
    if (row.kind === "del") deletions.push(row);
    else additions.push(row);
  });
  flush();
  return result;
}

const KEYWORDS = new Set(
  (
    "async await break case catch class const continue def default delete do else elif except " +
    "export extends false finally fn for from function if impl import in interface let match " +
    "mod new nil none null or private pub public return self static struct switch this throw " +
    "true try type typeof use var void while with yield"
  ).split(" "),
);

const HASH_COMMENT_LANGS = new Set([
  "py", "gd", "sh", "bash", "ps1", "rb", "yaml", "yml", "toml", "ini",
]);

function highlightLine(line: string, language: string): ReactNode {
  if (!language || ["md", "markdown", "txt", "pdf"].includes(language)) return line;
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
    else if (token.startsWith('"') || token.startsWith("'") || token.startsWith("`")) {
      className = "is-string";
    } else if (/^\d/.test(token)) className = "is-number";
    else if (KEYWORDS.has(token)) className = "is-keyword";
    if (className) {
      parts.push(
        <span className={`run-diff-token ${className}`} key={`${match.index}:${token}`}>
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

function CommentThread({
  rows,
  onResolve,
  onDelete,
  busy,
}: {
  rows: ReviewComment[];
  onResolve: (row: ReviewComment) => void;
  onDelete: (row: ReviewComment) => void;
  busy: boolean;
}) {
  if (!rows.length) return null;
  return (
    <div className="run-diff-comment-thread">
      {rows.map((row) => (
        <div className={`run-diff-comment${row.resolved ? " is-resolved" : ""}`} key={row.id}>
          <div className="run-diff-comment-head">
            <b>{row.author || "Kova"}</b>
            {row.line !== null ? (
              <span>
                {row.side === "before" ? t("до") : t("после")} {row.line}
              </span>
            ) : (
              <span>{t("файл")}</span>
            )}
            <div>
              <button
                type="button"
                title={row.resolved ? t("Вернуть в работу") : t("Решено")}
                onClick={() => onResolve(row)}
                disabled={busy}
              >
                {row.resolved ? <CheckCircle2 size={12} /> : <Check size={12} />}
              </button>
              <button
                type="button"
                title={t("Удалить комментарий")}
                onClick={() => onDelete(row)}
                disabled={busy}
              >
                <Trash2 size={12} />
              </button>
            </div>
          </div>
          <p>{row.body}</p>
        </div>
      ))}
    </div>
  );
}

function CommentComposer({
  draft,
  text,
  busy,
  path,
  onChange,
  onCancel,
  onSubmit,
}: {
  draft: Draft;
  text: string;
  busy: boolean;
  path: string;
  onChange: (value: string) => void;
  onCancel: () => void;
  onSubmit: () => void;
}) {
  return (
    <div className="run-diff-composer">
      <span className="run-diff-composer-anchor">
        <MessageSquarePlus size={12} />
        {path}
        {draft.line !== null
          ? ` · ${draft.side === "before" ? t("до") : t("после")} ${draft.line}`
          : ` · ${t("весь файл")}`}
      </span>
      <textarea
        value={text}
        onChange={(event) => onChange(event.target.value)}
        placeholder={t("Что поправить в этом месте?")}
        rows={2}
        autoFocus
        disabled={busy}
      />
      <div className="run-diff-composer-actions">
        <button type="button" onClick={onCancel} disabled={busy}>
          {t("Отмена")}
        </button>
        <button
          type="button"
          className="is-primary"
          onClick={onSubmit}
          disabled={busy || !text.trim()}
        >
          {busy ? <Loader2 size={12} className="kh-spin" /> : null}
          {t("Отправить")}
        </button>
      </div>
    </div>
  );
}

function CodeLines({
  rows,
  mode,
  language,
  path,
  comments,
  draft,
  onDraft,
  composer,
  onResolve,
  onDelete,
  commentBusy,
  canComment,
}: {
  rows: DiffRow[];
  mode: DiffMode;
  language: string;
  path: string;
  comments: ReviewComment[];
  draft: Draft | null;
  onDraft: (draft: Draft) => void;
  composer: ReactNode;
  onResolve: (row: ReviewComment) => void;
  onDelete: (row: ReviewComment) => void;
  commentBusy: boolean;
  canComment: boolean;
}) {
  const byAnchor = (side: "before" | "after", line?: number) =>
    comments.filter(
      (row) => row.path === path && row.side === side && row.line === line,
    );
  const lineButton = (side: "before" | "after", line?: number) =>
    canComment && line !== undefined ? (
      <button
        type="button"
        className="run-diff-line-comment"
        title={t("Комментировать строку")}
        onClick={() => onDraft({ side, line })}
      >
        <MessageSquarePlus size={11} />
      </button>
    ) : null;

  if (!rows.length) {
    return <div className="run-diff-empty">{t("Для этого файла нет текстового патча.")}</div>;
  }

  if (mode === "unified") {
    return (
      <div className="run-diff-code is-unified">
        {rows.map((row, index) => {
          const side = row.kind === "del" ? "before" : "after";
          const line = row.kind === "del" ? row.oldNo : row.newNo;
          const anchored = row.kind === "hunk" ? [] : byAnchor(side, line);
          return (
            <div key={`${index}:${row.text}`}>
              <div className={`run-diff-code-row is-${row.kind}`}>
                <span className="run-diff-gutter">{row.oldNo ?? ""}</span>
                <span className="run-diff-gutter">{row.newNo ?? ""}</span>
                <span className="run-diff-sign">
                  {row.kind === "add" ? "+" : row.kind === "del" ? "−" : " "}
                </span>
                <code>
                  {row.kind === "hunk"
                    ? row.text
                    : highlightLine(row.text, language)}
                </code>
                {lineButton(side, line)}
              </div>
              <CommentThread
                rows={anchored}
                onResolve={onResolve}
                onDelete={onDelete}
                busy={commentBusy}
              />
              {draft &&
              draft.line !== null &&
              draft.side === side &&
              draft.line === line
                ? composer
                : null}
            </div>
          );
        })}
        {composer}
      </div>
    );
  }

  const split = toSplit(rows);
  return (
    <div className="run-diff-code is-split">
      {split.map((row, index) => {
        const oldComments = byAnchor("before", row.oldNo);
        const newComments = byAnchor("after", row.newNo);
        return (
          <div key={`${index}:${row.oldNo}:${row.newNo}`}>
            {row.hunk ? (
              <div className="run-diff-hunk">{row.hunk}</div>
            ) : (
              <div className="run-diff-split-row">
                <div
                  className={`run-diff-half${row.oldText === undefined ? " is-empty" : ""}${
                    row.oldKind && row.oldKind !== "context" ? ` is-${row.oldKind}` : ""
                  }`}
                >
                  <span className="run-diff-gutter">{row.oldNo ?? ""}</span>
                  <code>{highlightLine(row.oldText ?? "", language)}</code>
                  {lineButton("before", row.oldNo)}
                </div>
                <div
                  className={`run-diff-half${row.newText === undefined ? " is-empty" : ""}${
                    row.newKind && row.newKind !== "context" ? ` is-${row.newKind}` : ""
                  }`}
                >
                  <span className="run-diff-gutter">{row.newNo ?? ""}</span>
                  <code>{highlightLine(row.newText ?? "", language)}</code>
                  {lineButton("after", row.newNo)}
                </div>
              </div>
            )}
            <CommentThread
              rows={[...oldComments, ...newComments]}
              onResolve={onResolve}
              onDelete={onDelete}
              busy={commentBusy}
            />
            {draft &&
            draft.line !== null &&
            ((draft.side === "before" && draft.line === row.oldNo) ||
              (draft.side === "after" && draft.line === row.newNo))
              ? composer
              : null}
          </div>
        );
      })}
    </div>
  );
}

function FullFileLines({
  text,
  side,
  language,
  path,
  comments,
  draft,
  changedLines,
  onDraft,
  composer,
  onResolve,
  onDelete,
  commentBusy,
  canComment,
}: {
  text: string;
  side: "before" | "after";
  language: string;
  path: string;
  comments: ReviewComment[];
  draft: Draft | null;
  changedLines: Set<number>;
  onDraft: (draft: Draft) => void;
  composer: ReactNode;
  onResolve: (row: ReviewComment) => void;
  onDelete: (row: ReviewComment) => void;
  commentBusy: boolean;
  canComment: boolean;
}) {
  const lines = text ? text.replace(/\r\n/g, "\n").split("\n") : [];
  if (!lines.length) {
    return <div className="run-diff-empty">{t("Файла не было.")}</div>;
  }
  return (
    <div className="run-diff-code is-full">
      {lines.map((line, index) => {
        const lineNo = index + 1;
        const anchored = comments.filter(
          (row) => row.path === path && row.side === side && row.line === lineNo,
        );
        const changed = changedLines.has(lineNo);
        return (
          <div key={`${side}:${lineNo}`}>
            <div
              className={`run-diff-full-row${changed ? ` is-${side === "before" ? "del" : "add"}` : ""}`}
            >
              <span className="run-diff-gutter">{lineNo}</span>
              <span className="run-diff-full-sign">
                {changed ? (side === "before" ? "−" : "+") : " "}
              </span>
              <code>{highlightLine(line, language)}</code>
              {canComment ? (
                <button
                  type="button"
                  className="run-diff-line-comment"
                  title={t("Комментировать строку")}
                  onClick={() => onDraft({ side, line: lineNo })}
                >
                  <MessageSquarePlus size={11} />
                </button>
              ) : null}
            </div>
            <CommentThread
              rows={anchored}
              onResolve={onResolve}
              onDelete={onDelete}
              busy={commentBusy}
            />
            {draft &&
            draft.line === lineNo &&
            draft.side === side &&
            draft.line !== null
              ? composer
              : null}
          </div>
        );
      })}
    </div>
  );
}

function FilePreviewSide({
  runId,
  index,
  side,
  content,
  kind,
}: {
  runId: string;
  index: number;
  side: "before" | "after";
  content: RunChangeContent;
  kind: PreviewKind;
}) {
  const size = side === "before" ? content.before_size : content.after_size;
  const url = runChangeFileUrl(runId, index, side);
  const ext = extension(content.path);
  const label = side === "before" ? t("До") : t("После");
  return (
    <div className={`run-diff-binary-side${size === 0 ? " is-empty" : ""}`}>
      <div className="run-diff-binary-head">
        <span>{label}</span>
        <small>{size ? `${size.toLocaleString()} B` : t("нет файла")}</small>
      </div>
      {size === 0 ? (
        <div className="run-diff-binary-empty">{t("Файла не было")}</div>
      ) : kind === "image" ? (
        <a href={url} target="_blank" rel="noreferrer" title={content.path}>
          <img src={url} alt={`${label}: ${content.path}`} />
        </a>
      ) : kind === "model" ? (
        ["glb", "gltf"].includes(ext) ? (
          <Suspense
            fallback={
              <div className="run-diff-binary-empty">
                <Loader2 size={16} className="kh-spin" />
              </div>
            }
          >
            <AssetViewer3D url={url} />
          </Suspense>
        ) : (
          <div className="run-diff-binary-empty">
            {t("Просмотр .{ext} недоступен. Открой файл в редакторе.", { ext })}
          </div>
        )
      ) : kind === "video" ? (
        <video src={url} controls />
      ) : kind === "audio" ? (
        <audio src={url} controls />
      ) : kind === "document" ? (
        ext === "pdf" ? (
          <iframe src={url} title={`${label}: ${content.path}`} />
        ) : ["md", "markdown"].includes(ext) ? (
          <div
            className="run-diff-doc"
            dangerouslySetInnerHTML={{
              __html: renderMarkdown(
                side === "before" ? content.before : content.after,
              ),
            }}
          />
        ) : (
          <div className="run-diff-binary-empty">
            {t("Встроенный просмотр .{ext} недоступен. Открой файл в редакторе.", {
              ext,
            })}
          </div>
        )
      ) : (
        <div className="run-diff-binary-empty">
          {t("Бинарный файл. Превью недоступно.")}
        </div>
      )}
    </div>
  );
}

function SceneSummary({ diff }: { diff: GodotSceneDiff }) {
  const summary = diff.summary;
  const rows: Array<{ label: string; value: number }> = [
    { label: t("узлов добавлено"), value: summary.added },
    { label: t("узлов удалено"), value: summary.removed },
    { label: t("узлов изменено"), value: summary.changed },
    { label: t("связей добавлено"), value: summary.connections_added },
    { label: t("связей удалено"), value: summary.connections_removed },
    { label: t("ресурсов добавлено"), value: summary.resources_added },
    { label: t("ресурсов удалено"), value: summary.resources_removed },
  ];
  const changed = diff.nodes.changed.slice(0, 6);
  return (
    <div className="run-diff-scene">
      <div className="run-diff-scene-head">
        <b>{t("Структура сцены")}</b>
        <span>{diff.path}</span>
      </div>
      <div className="run-diff-scene-counts">
        {rows.map((row) => (
          <span key={row.label} className={row.value ? "is-set" : ""}>
            {row.value} <i>{row.label}</i>
          </span>
        ))}
      </div>
      {changed.length ? (
        <div className="run-diff-scene-list">
          {changed.map((node) => (
            <div key={node.path}>
              <code>{node.path}</code>
              <span>
                {[...node.fields.map((field) => field.field), ...node.properties.map((property) => property.name)]
                  .slice(0, 5)
                  .join(", ")}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export default function RunDiffViewer({
  runId,
  changes,
  initialIndex = 0,
  initialToken = 0,
  reviewId = "",
  canReview = false,
  appliedPaths = [],
  rejectedPaths = [],
  onApplyChange,
  onDiscardChange,
  onCommentsChanged,
  reviewBusy = false,
}: {
  runId: string;
  changes: Change[];
  initialIndex?: number;
  initialToken?: number;
  reviewId?: string;
  canReview?: boolean;
  appliedPaths?: string[];
  rejectedPaths?: string[];
  onApplyChange?: (path: string) => void;
  onDiscardChange?: (path: string) => void;
  onCommentsChanged?: () => void;
  reviewBusy?: boolean;
}) {
  const [selected, setSelected] = useState(() =>
    Math.min(initialIndex, Math.max(0, changes.length - 1)),
  );
  const changesKey = useMemo(
    () =>
      changes
        .map(
          (item) =>
            `${item.path}:${item.status}:${item.size}:${item.previous_size}:${item.additions}:${item.deletions}:${item.binary}`,
        )
        .join("|"),
    [changes],
  );
  const [mode, setMode] = useState<DiffMode>("split");
  const [previewMode, setPreviewMode] = useState<PreviewMode>("preview");
  const [content, setContent] = useState<RunChangeContent | null>(null);
  const [patch, setPatch] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [comments, setComments] = useState<ReviewComment[]>([]);
  const [commentBusy, setCommentBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [draftText, setDraftText] = useState("");
  const [sceneDiff, setSceneDiff] = useState<GodotSceneDiff | null>(null);
  const [sceneError, setSceneError] = useState("");
  const [expanded, setExpanded] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const autoExpanded = useRef(false);
  const contentCache = useRef(new Map<string, CachedChange>());

  const tree = useMemo(() => buildTree(changes), [changes]);
  const indexByPath = useMemo(
    () => new Map(changes.map((item, index) => [item.path, index])),
    [changes],
  );
  const change = changes[selected];
  const path = change?.path || "";
  const kind = kindFor(path);
  const language = content?.language || extension(path);
  const applied = new Set(appliedPaths);
  const rejected = new Set(rejectedPaths);
  const counts = useMemo(
    () => ({
      added: changes.filter((item) => item.status === "added").length,
      modified: changes.filter((item) => item.status === "modified").length,
      deleted: changes.filter((item) => item.status === "deleted").length,
    }),
    [changes],
  );
  const rows = useMemo(() => parseUnified(patch), [patch]);
  const oldChangedLines = useMemo(
    () =>
      new Set(
        rows
          .filter((row) => row.kind === "del" && row.oldNo !== undefined)
          .map((row) => row.oldNo as number),
      ),
    [rows],
  );
  const newChangedLines = useMemo(
    () =>
      new Set(
        rows
          .filter((row) => row.kind === "add" && row.newNo !== undefined)
          .map((row) => row.newNo as number),
      ),
    [rows],
  );
  const fileComments = comments.filter(
    (row) => row.path === path && row.line === null,
  );
  const canComment = Boolean(reviewId && change);
  const hasVisualPreview =
    kind === "image" || kind === "model" || kind === "video" || kind === "audio";
  const canPreviewDocument = kind === "document";
  const previewAvailable = hasVisualPreview || canPreviewDocument;
  const showPreview = previewAvailable && previewMode === "preview";
  const statusKey = `${appliedPaths.join("|")}::${rejectedPaths.join("|")}`;
  const cacheKey = `${runId}:${selected}`;

  useEffect(() => {
    if (!changes.length) {
      setSelected(0);
      return;
    }
    setSelected((value) => Math.min(value, changes.length - 1));
  }, [changes.length]);

  useEffect(() => {
    if (!changes.length) return;
    setSelected(Math.min(initialIndex, changes.length - 1));
  }, [initialIndex, initialToken, changes.length]);

  useEffect(() => {
    contentCache.current.clear();
  }, [runId, statusKey, changesKey]);

  useEffect(() => {
    setDraft(null);
    setDraftText("");
    setSceneDiff(null);
    setSceneError("");
  }, [path]);

  useLayoutEffect(() => {
    const element = rootRef.current;
    if (!element || autoExpanded.current) return;
    if (element.clientWidth > 0 && element.clientWidth < 720) {
      autoExpanded.current = true;
      setExpanded(true);
    }
  }, []);

  useEffect(() => {
    const element = rootRef.current;
    if (!element) return;
    const measure = () => {
      if (
        !autoExpanded.current &&
        element.clientWidth > 0 &&
        element.clientWidth < 720
      ) {
        autoExpanded.current = true;
        setExpanded(true);
      }
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!expanded) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [expanded]);

  useEffect(() => {
    if (!previewAvailable) {
      setPreviewMode("diff");
      return;
    }
    setPreviewMode("preview");
  }, [path, previewAvailable]);

  const loadComments = useCallback(async () => {
    if (!reviewId) {
      setComments([]);
      return;
    }
    try {
      setComments(await listReviewComments(reviewId));
    } catch {
      setComments([]);
    }
  }, [reviewId]);

  useEffect(() => {
    void loadComments();
  }, [loadComments]);

  useEffect(() => {
    if (!changes[selected]) return;
    const cached = contentCache.current.get(cacheKey);
    if (cached) {
      setContent(cached.content);
      setPatch(cached.patch);
      setError("");
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    setError("");
    setContent(null);
    setPatch("");
    void getRunChangeContent(runId, selected)
      .then(async (value) => {
        let text = "";
        if (!value.binary) {
          try {
            text = await getRunChangePatch(runId, selected);
          } catch {
            text = "";
          }
        }
        if (!alive) return;
        contentCache.current.set(cacheKey, { content: value, patch: text });
        setContent(value);
        setPatch(text);
      })
      .catch((err) => {
        if (alive) {
          setError(err instanceof Error ? err.message : t("Не удалось загрузить файл"));
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [runId, selected, cacheKey, changesKey]);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const limit = Math.min(changes.length, 12);
      const run = async () => {
        for (let index = 0; index < limit; index += 1) {
          if (cancelled) return;
          const key = `${runId}:${index}`;
          if (contentCache.current.has(key)) continue;
          try {
            const value = await getRunChangeContent(runId, index);
            let text = "";
            if (!value.binary) {
              try {
                text = await getRunChangePatch(runId, index);
              } catch {
                text = "";
              }
            }
            if (cancelled) return;
            contentCache.current.set(key, { content: value, patch: text });
          } catch {
            // A preview failure should not interrupt file navigation.
          }
        }
      };
      void run();
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [runId, changesKey]);

  useEffect(() => {
    if (kind !== "scene" || !/\.tscn$/i.test(path)) return;
    let alive = true;
    setSceneDiff(null);
    setSceneError("");
    void getGodotSceneDiff(runId, path)
      .then((value) => {
        if (alive) setSceneDiff(value);
      })
      .catch((err) => {
        if (alive) {
          setSceneError(
            err instanceof Error ? err.message : t("Не удалось сравнить сцену"),
          );
        }
      });
    return () => {
      alive = false;
    };
  }, [kind, path, runId, changesKey]);

  const toggleFolder = (folder: string) => {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(folder)) next.delete(folder);
      else next.add(folder);
      return next;
    });
  };

  const submitComment = async () => {
    if (!reviewId || !change || !draft || !draftText.trim() || commentBusy) return;
    setCommentBusy(true);
    try {
      const created = await addReviewComment(reviewId, {
        body: draftText.trim(),
        path: change.path,
        side: draft.side,
        line: draft.line ?? undefined,
      });
      setComments((current) => [...current, created]);
      setDraft(null);
      setDraftText("");
      onCommentsChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось добавить комментарий"));
    } finally {
      setCommentBusy(false);
    }
  };

  const resolveComment = async (row: ReviewComment) => {
    if (!reviewId || commentBusy) return;
    setCommentBusy(true);
    try {
      const updated = await updateReviewComment(reviewId, row.id, {
        resolved: !row.resolved,
      });
      setComments((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      onCommentsChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось обновить комментарий"));
    } finally {
      setCommentBusy(false);
    }
  };

  const deleteComment = async (row: ReviewComment) => {
    if (!reviewId || commentBusy) return;
    if (!window.confirm(t("Удалить комментарий?"))) return;
    setCommentBusy(true);
    try {
      await deleteReviewComment(reviewId, row.id);
      setComments((current) => current.filter((item) => item.id !== row.id));
      onCommentsChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось удалить комментарий"));
    } finally {
      setCommentBusy(false);
    }
  };

  const composer =
    draft && change ? (
      <CommentComposer
        draft={draft}
        text={draftText}
        busy={commentBusy}
        path={change.path}
        onChange={setDraftText}
        onCancel={() => {
          setDraft(null);
          setDraftText("");
        }}
        onSubmit={() => void submitComment()}
      />
    ) : null;

  if (!changes.length) {
    return <div className="run-diff-empty">{t("В этом запуске нет изменённых файлов.")}</div>;
  }

  const isApplied = applied.has(path);
  const isRejected = rejected.has(path);
  const pending = !isApplied && !isRejected;

  return (
    <>
      {expanded ? (
        <div
          className="run-diff-backdrop"
          onClick={() => setExpanded(false)}
        />
      ) : null}
      <div className={`run-diff${expanded ? " is-expanded" : ""}`} ref={rootRef}>
      <div className="run-diff-head">
        <div>
          <b>{t("Изменённые файлы")}</b>
          <small>
            {changes.length} {t("файлов")} ·{" "}
            {changes.reduce((sum, item) => sum + item.additions, 0)} + ·{" "}
            {changes.reduce((sum, item) => sum + item.deletions, 0)} −
          </small>
        </div>
        <div className="run-diff-head-actions">
          <div className="run-diff-counts">
            <span className="is-added">A {counts.added}</span>
            <span className="is-modified">M {counts.modified}</span>
            <span className="is-deleted">D {counts.deleted}</span>
          </div>
          <button
            type="button"
            className="run-diff-expand"
            aria-label={expanded ? t("Свернуть") : t("Развернуть")}
            title={expanded ? t("Свернуть") : t("Развернуть")}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          </button>
        </div>
      </div>
      <div className="run-diff-body">
        <aside className="run-diff-tree">
          <div className="run-diff-tree-head">
            <span>{t("Все файлы")}</span>
            <b>{changes.length}</b>
          </div>
          <FileTree
            node={tree}
            depth={0}
            activePath={path}
            onSelect={setSelected}
            indexByPath={indexByPath}
            collapsed={collapsed}
            onToggleFolder={toggleFolder}
          />
        </aside>
        <section className="run-diff-main">
          {change ? (
            <div className="run-diff-file-head">
              <div className="run-diff-file-title">
                <span className={`run-diff-status is-${change.status}`}>
                  {statusLabel(change.status)}
                </span>
                <b title={change.path}>{change.path}</b>
                <span className="run-diff-file-state">
                  {statusTitle(change.status)}
                </span>
                {isApplied ? (
                  <span className="run-diff-applied">
                    <CheckCircle2 size={11} />
                    {t("применён")}
                  </span>
                ) : null}
                {isRejected ? (
                  <span className="run-diff-rejected">
                    <X size={11} />
                    {t("выброшен")}
                  </span>
                ) : null}
              </div>
              <div className="run-diff-file-actions">
                <span className="run-diff-stats">
                  <i>+{change.additions}</i>
                  <em>−{change.deletions}</em>
                </span>
                {canComment ? (
                  <button
                    type="button"
                    className="run-diff-action"
                    onClick={() => {
                      setDraft({ side: "", line: null });
                      setDraftText("");
                    }}
                  >
                    <MessageSquarePlus size={12} />
                    {t("Комментарий")}
                  </button>
                ) : null}
                {canReview && pending && onApplyChange ? (
                  <button
                    type="button"
                    className="run-diff-action is-accept"
                    onClick={() => onApplyChange(change.path)}
                    disabled={reviewBusy}
                  >
                    <Check size={12} />
                    {t("Принять файл")}
                  </button>
                ) : null}
                {canReview && pending && onDiscardChange ? (
                  <button
                    type="button"
                    className="run-diff-action is-discard"
                    onClick={() => onDiscardChange(change.path)}
                    disabled={reviewBusy}
                  >
                    <X size={12} />
                    {t("Выбросить")}
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
          {change ? (
            <div className="run-diff-toolbar">
              <span className="run-diff-kind">
                <FileGlyph name={change.path} size={12} />
                {kind === "code"
                  ? t("Код")
                  : kind === "image"
                    ? t("Изображение")
                    : kind === "model"
                      ? t("3D-модель")
                      : kind === "scene"
                        ? t("Сцена")
                        : kind === "document"
                          ? t("Документ")
                          : kind === "video"
                            ? t("Видео")
                            : t("Аудио")}
              </span>
              <div className="run-diff-modes">
                {previewAvailable ? (
                  <>
                    <button
                      type="button"
                      className={previewMode === "preview" ? "is-active" : ""}
                      onClick={() => setPreviewMode("preview")}
                    >
                      {canPreviewDocument ? t("Документ") : t("Превью")}
                    </button>
                    <button
                      type="button"
                      className={previewMode === "diff" ? "is-active" : ""}
                      onClick={() => setPreviewMode("diff")}
                    >
                      {t("Diff")}
                    </button>
                  </>
                ) : null}
                {!showPreview ? (
                  <>
                    <button
                      type="button"
                      className={mode === "split" ? "is-active" : ""}
                      onClick={() => setMode("split")}
                    >
                      {t("Split")}
                    </button>
                    <button
                      type="button"
                      className={mode === "unified" ? "is-active" : ""}
                      onClick={() => setMode("unified")}
                    >
                      {t("Unified")}
                    </button>
                    <button
                      type="button"
                      className={mode === "files" ? "is-active" : ""}
                      onClick={() => setMode("files")}
                    >
                      {t("Файлы")}
                    </button>
                  </>
                ) : null}
              </div>
            </div>
          ) : null}
          {fileComments.length ? (
            <div className="run-diff-file-comments">
              <CommentThread
                rows={fileComments}
                onResolve={(row) => void resolveComment(row)}
                onDelete={(row) => void deleteComment(row)}
                busy={commentBusy}
              />
            </div>
          ) : null}
          {draft && draft.line === null ? composer : null}
          {kind === "scene" ? (
            sceneDiff ? (
              <SceneSummary diff={sceneDiff} />
            ) : sceneError ? (
              <div className="run-diff-scene is-error">{sceneError}</div>
            ) : (
              <div className="run-diff-scene is-placeholder">
                <Loader2 size={14} className="kh-spin" />
                <span>{t("Сравниваю сцену…")}</span>
              </div>
            )
          ) : null}
          {loading ? (
            <div className="run-diff-empty">
              <Loader2 size={16} className="kh-spin" />
              {t("Загружаю файл…")}
            </div>
          ) : error ? (
            <div className="run-diff-empty is-error">{error}</div>
          ) : content ? (
            showPreview ? (
              <div className="run-diff-binary">
                <FilePreviewSide
                  runId={runId}
                  index={selected}
                  side="before"
                  content={content}
                  kind={kind}
                />
                <FilePreviewSide
                  runId={runId}
                  index={selected}
                  side="after"
                  content={content}
                  kind={kind}
                />
              </div>
            ) : content.binary ? (
              <div className="run-diff-empty">
                {t("Бинарный файл: текстовый diff недоступен.")}
              </div>
            ) : mode === "files" ? (
              <div className="run-diff-files">
                <div className="run-diff-full-pane">
                  <div className="run-diff-full-head">
                    <span>{t("До")}</span>
                    <small>{content.before_size.toLocaleString()} B</small>
                  </div>
                  <FullFileLines
                    text={content.before}
                    side="before"
                    language={language}
                    path={path}
                    comments={comments}
                    draft={draft}
                    changedLines={oldChangedLines}
                    composer={composer}
                    onDraft={(next) => {
                      setDraft(next);
                      setDraftText("");
                    }}
                    onResolve={(row) => void resolveComment(row)}
                    onDelete={(row) => void deleteComment(row)}
                    commentBusy={commentBusy}
                    canComment={canComment}
                  />
                </div>
                <div className="run-diff-full-pane">
                  <div className="run-diff-full-head">
                    <span>{t("После")}</span>
                    <small>{content.after_size.toLocaleString()} B</small>
                  </div>
                  <FullFileLines
                    text={content.after}
                    side="after"
                    language={language}
                    path={path}
                    comments={comments}
                    draft={draft}
                    changedLines={newChangedLines}
                    composer={composer}
                    onDraft={(next) => {
                      setDraft(next);
                      setDraftText("");
                    }}
                    onResolve={(row) => void resolveComment(row)}
                    onDelete={(row) => void deleteComment(row)}
                    commentBusy={commentBusy}
                    canComment={canComment}
                  />
                </div>
              </div>
            ) : patch ? (
              <CodeLines
                rows={rows}
                mode={mode}
                language={language}
                path={path}
                comments={comments}
                draft={draft}
                onDraft={(next) => {
                  setDraft(next);
                  setDraftText("");
                }}
                composer={composer}
                onResolve={(row) => void resolveComment(row)}
                onDelete={(row) => void deleteComment(row)}
                commentBusy={commentBusy}
                canComment={canComment}
              />
            ) : (
              <div className="run-diff-empty">
                {t("Для этого файла нет текстового патча.")}
              </div>
            )
          ) : null}
        </section>
      </div>
      </div>
    </>
  );
}
