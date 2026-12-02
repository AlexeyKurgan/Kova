/**
 * List t() keys that have no English or Ukrainian translation.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";

const ROOT = "apps/desktop/src";

function localeKeys(file) {
  const source = readFileSync(file, "utf8");
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const keys = new Set();
  let object = null;
  const findObject = (node) => {
    if (!object && ts.isObjectLiteralExpression(node)) object = node;
    else ts.forEachChild(node, findObject);
  };
  findObject(sf);
  if (object) {
    for (const prop of object.properties) {
      if (ts.isPropertyAssignment(prop)) {
        const name = prop.name;
        if (ts.isStringLiteral(name) || ts.isIdentifier(name)) keys.add(name.text);
      }
    }
  }
  return keys;
}

const EN = localeKeys("apps/desktop/src/lib/locales/en.ts");
const UK = localeKeys("apps/desktop/src/lib/locales/uk.ts");

const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full);
    else if (/\.(ts|tsx)$/.test(name)) files.push(full);
  }
};
walk(ROOT);

const keys = new Map();
for (const full of files) {
  const rel = relative(ROOT, full).replaceAll("\\", "/");
  if (rel.startsWith("lib/locales/") || rel === "lib/i18n.ts") continue;
  const source = readFileSync(full, "utf8");
  const sf = ts.createSourceFile(full, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const visit = (node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      ["t", "tp"].includes(node.expression.text)
    ) {
      const arg = node.arguments[0];
      if (arg && (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg))) {
        const key = arg.text;
        if (!keys.has(key)) keys.set(key, new Set());
        keys.get(key).add(`${rel}:${sf.getLineAndCharacterOfPosition(arg.getStart(sf)).line + 1}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

const missingEn = [];
const missingUk = [];
for (const [key, places] of keys) {
  if (!EN.has(key)) missingEn.push({ key, places: [...places] });
  if (!UK.has(key)) missingUk.push({ key, places: [...places] });
}
console.log(`Ключей всего: ${keys.size}`);
console.log(`Нет EN: ${missingEn.length}`);
for (const row of missingEn) console.log(`EN\t${JSON.stringify(row.key)}\t${row.places[0]}`);
console.log(`\nНет UK: ${missingUk.length}`);
for (const row of missingUk) console.log(`UK\t${JSON.stringify(row.key)}\t${row.places[0]}`);
