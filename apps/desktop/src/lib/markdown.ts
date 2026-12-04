export function renderMarkdown(value: string): string {
  const NL = String.fromCharCode(10);
  const TICK = String.fromCharCode(96);
  const escape = (line: string) =>
    line
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  const inline = (line: string): string => {
    let html = escape(line);
    html = html
      .split(TICK)
      .map((part, index) =>
        index % 2 === 1 ? `<code class="chat-inline">${part}</code>` : part,
      )
      .join("");
    html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    html = html.replace(
      /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
      '<a href="$2" target="_blank" rel="noreferrer">$1</a>',
    );
    html = html.replace(
      /\[([^\]]+)\]\((kova:\/\/[^)\s]+)\)/g,
      '<a href="$2" class="chat-internal-link" data-kova-link="$2">$1</a>',
    );
    return html;
  };
  const isSeparator = (line: string): boolean =>
    line.includes("-") && /^\s*\|?[\s:|-]+\|?\s*$/.test(line);
  const cells = (line: string): string[] =>
    line
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((cell) => cell.trim());

  const lines = value.replace(/\r\n?/g, NL).split(NL);
  const out: string[] = [];
  let paragraph: string[] = [];
  let code: string[] = [];
  let inCode = false;
  let index = 0;

  const flushParagraph = () => {
    if (!paragraph.length) return;
    out.push(`<p>${paragraph.join("<br/>")}</p>`);
    paragraph = [];
  };

  while (index < lines.length) {
    const raw = lines[index];
    const line = raw.trimEnd();
    if (line.trimStart().startsWith(TICK.repeat(3))) {
      flushParagraph();
      if (inCode) {
        out.push(`<pre class="chat-code"><code>${escape(code.join(NL))}</code></pre>`);
        code = [];
        inCode = false;
      } else {
        inCode = true;
      }
      index += 1;
      continue;
    }
    if (inCode) {
      code.push(raw);
      index += 1;
      continue;
    }
    if (!line.trim()) {
      flushParagraph();
      index += 1;
      continue;
    }
    if (/^\s*(---+|\*\*\*+|___+)\s*$/.test(line)) {
      flushParagraph();
      out.push("<hr/>");
      index += 1;
      continue;
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      flushParagraph();
      const level = heading[1].length;
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      index += 1;
      continue;
    }
    if (
      line.includes("|") &&
      index + 1 < lines.length &&
      isSeparator(lines[index + 1])
    ) {
      flushParagraph();
      const header = cells(line);
      const rows: string[][] = [];
      index += 2;
      while (index < lines.length && lines[index].includes("|") && lines[index].trim()) {
        rows.push(cells(lines[index]));
        index += 1;
      }
      out.push(
        `<table class="chat-table"><thead><tr>${header
          .map((cell) => `<th>${inline(cell)}</th>`)
          .join("")}</tr></thead><tbody>${rows
          .map(
            (row) =>
              `<tr>${row.map((cell) => `<td>${inline(cell)}</td>`).join("")}</tr>`,
          )
          .join("")}</tbody></table>`,
      );
      continue;
    }
    if (/^\s*>/.test(line)) {
      flushParagraph();
      const quote: string[] = [];
      while (index < lines.length && /^\s*>/.test(lines[index])) {
        quote.push(lines[index].replace(/^\s*>\s?/, ""));
        index += 1;
      }
      const joined = quote.join("<br/>");
      const lower = joined.toLowerCase();
      const tone = /важно|внимание|warning|осторожно/.test(lower)
        ? " is-warning"
        : /нельзя|ошибка|опасн|запрещ|error/.test(lower)
          ? " is-danger"
          : "";
      out.push(
        `<blockquote class="chat-callout${tone}"><p>${inline(joined)}</p></blockquote>`,
      );
      continue;
    }
    const unordered = /^\s*[-*]\s+(.*)$/.exec(line);
    const ordered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (unordered || ordered) {
      flushParagraph();
      const orderedList = Boolean(ordered);
      const items: string[] = [];
      while (index < lines.length) {
        const match = orderedList
          ? /^\s*\d+[.)]\s+(.*)$/.exec(lines[index])
          : /^\s*[-*]\s+(.*)$/.exec(lines[index]);
        if (!match) break;
        items.push(`<li>${inline(match[1])}</li>`);
        index += 1;
      }
      out.push(
        orderedList ? `<ol>${items.join("")}</ol>` : `<ul>${items.join("")}</ul>`,
      );
      continue;
    }
    paragraph.push(inline(line));
    index += 1;
  }
  flushParagraph();
  if (inCode && code.length) {
    out.push(`<pre class="chat-code"><code>${escape(code.join(NL))}</code></pre>`);
  }
  return out.join("");
}
