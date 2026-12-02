/**
 * Static localization scan.
 *
 * Reports Russian string literals and JSX text that is not wrapped in t()/tp().
 * Data modules and locale dictionaries are skipped; output is reviewed manually.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";

const ROOT = "apps/desktop/src";
const SKIP_FILES = new Set([
  "lib/locales/en.ts",
  "lib/locales/uk.ts",
  "lib/i18n.ts",
  "home/docsEn.ts",
  "home/docsUk.ts",
  "home/docsVideos.ts",
  "home/mcpPresets.ts",
  "lib/labels.ts",
  "lib/taskMeta.ts",
  "lib/types.ts",
  "lib/editorExtensions.ts",
  "lib/runLog.ts",
  "lib/useSpeechRecognition.ts",
  "lib/format.ts",
  "lib/chatAttachments.ts",
]);
const CYRILLIC = /[А-Яа-яЁё]/;

const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const rel = relative(ROOT, full).replaceAll("\\", "/");
    if (statSync(full).isDirectory()) walk(full);
    else if (/\.(ts|tsx)$/.test(name) && !SKIP_FILES.has(rel)) files.push({ full, rel });
  }
};
walk(ROOT);

const results = [];
for (const { full, rel } of files) {
  const source = readFileSync(full, "utf8");
  const sf = ts.createSourceFile(full, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const lineOf = (node) =>
    sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;

  const wrapped = (node) => {
    let cur = node;
    while (cur && cur !== sf) {
      if (ts.isCallExpression(cur)) {
        const callee = cur.expression;
        const name = ts.isIdentifier(callee)
          ? callee.text
          : ts.isPropertyAccessExpression(callee)
            ? callee.name.text
            : "";
        if (["t", "tp", "tn"].includes(name)) return true;
      }
      cur = cur.parent;
    }
    return false;
  };

  const visit = (node) => {
    if (ts.isJsxText(node)) {
      const value = node.text.replace(/\s+/g, " ").trim();
      if (value.length >= 2 && CYRILLIC.test(value)) {
        results.push({ file: rel, line: lineOf(node), kind: "jsx-text", value: value.slice(0, 120) });
      }
    } else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const value = node.text.trim();
      if (value.length >= 2 && CYRILLIC.test(value) && !wrapped(node)) {
        const parent = node.parent;
        const kind = ts.isJsxAttribute(parent)
          ? `attr:${parent.name.getText(sf)}`
          : ts.isPropertyAssignment(parent)
            ? `prop:${parent.name.getText(sf)}`
            : ts.isCallExpression(parent)
              ? `arg:${parent.expression.getText(sf)}`
              : "string";
        results.push({ file: rel, line: lineOf(node), kind, value: value.slice(0, 120) });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

for (const row of results) {
  console.log(`${row.file}:${row.line}\t${row.kind}\t${row.value}`);
}
console.log(`\nВсего: ${results.length}`);
