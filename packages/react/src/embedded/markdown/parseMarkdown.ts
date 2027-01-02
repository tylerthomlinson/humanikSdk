/**
 * Markdown → a small block tree, for a huma's answers (Markdown.tsx draws it).
 *
 * No package and no HTML: the tree is drawn as React elements, so nothing in an answer can inject
 * markup. Covers what model answers use: headings, paragraphs, bullet and numbered lists (nested
 * by indent), fenced code, quotes, GitHub tables, rules. Inline marks are in parseInline.ts.
 */

export type Block =
  | { type: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'code'; lang: string; text: string }
  | { type: 'list'; ordered: boolean; start: number; items: ListItem[] }
  | { type: 'quote'; blocks: Block[] }
  | { type: 'table'; header: string[]; align: Align[]; rows: string[][] }
  | { type: 'rule' };

export type Align = 'left' | 'center' | 'right' | null;

export interface ListItem {
  blocks: Block[];
  /** `- [ ]` / `- [x]`; null for a plain item. */
  checked: boolean | null;
}

const FENCE = /^(\s{0,3})(`{3,}|~{3,})\s*([\w+-]*)/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const QUOTE = /^\s{0,3}>\s?/;
const LIST = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const TABLE_DIVIDER = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

const indentOf = (s: string) => s.match(/^\s*/)![0].replace(/\t/g, '    ').length;
const isBlank = (s: string) => s.trim() === '';

function startsBlock(line: string, next: string | undefined): boolean {
  return FENCE.test(line) || HEADING.test(line) || RULE.test(line) || QUOTE.test(line) || LIST.test(line)
    || (line.includes('|') && next !== undefined && TABLE_DIVIDER.test(next) && next.includes('-'));
}

export function parseMarkdown(source: string): Block[] {
  return parseBlocks(source.replace(/\r\n?/g, '\n').split('\n'));
}

function parseBlocks(lines: string[]): Block[] {
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (isBlank(line)) { i++; continue; }

    const fence = line.match(FENCE);
    if (fence) {
      const marker = fence[2]!;
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.trim().startsWith(marker)) body.push(lines[i++]!);
      i++; // the closing fence (or the end, when the answer was cut off mid-block)
      blocks.push({ type: 'code', lang: fence[3] ?? '', text: body.join('\n') });
      continue;
    }

    const heading = line.match(HEADING);
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1]!.length as 1, text: heading[2]! });
      i++;
      continue;
    }

    if (RULE.test(line) && !LIST.test(line.replace(/^(\s*[-*])\s*$/, ''))) {
      blocks.push({ type: 'rule' });
      i++;
      continue;
    }

    if (QUOTE.test(line)) {
      const body: string[] = [];
      while (i < lines.length && !isBlank(lines[i]!) && (QUOTE.test(lines[i]!) || !startsBlock(lines[i]!, lines[i + 1]))) {
        body.push(lines[i++]!.replace(QUOTE, ''));
      }
      blocks.push({ type: 'quote', blocks: parseBlocks(body) });
      continue;
    }

    if (line.includes('|') && i + 1 < lines.length && TABLE_DIVIDER.test(lines[i + 1]!) && lines[i + 1]!.includes('-')) {
      const header = cells(line);
      const align = cells(lines[i + 1]!).map(alignOf);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && !isBlank(lines[i]!) && lines[i]!.includes('|')) rows.push(cells(lines[i++]!));
      blocks.push({ type: 'table', header, align, rows });
      continue;
    }

    if (LIST.test(line)) {
      i = parseList(lines, i, blocks);
      continue;
    }

    const para: string[] = [];
    while (i < lines.length && !isBlank(lines[i]!) && (para.length === 0 || !startsBlock(lines[i]!, lines[i + 1]))) {
      para.push(lines[i++]!.trim());
    }
    blocks.push({ type: 'paragraph', text: para.join('\n') });
  }
  return blocks;
}

/** One list from line `i`; pushes it to `out` and returns the line after it. */
function parseList(lines: string[], i: number, out: Block[]): number {
  const first = lines[i]!.match(LIST)!;
  const base = indentOf(first[1]!);
  const ordered = /\d/.test(first[2]!);
  const items: ListItem[] = [];

  while (i < lines.length) {
    const m = lines[i]!.match(LIST);
    if (!m || indentOf(m[1]!) > base + 1 || indentOf(m[1]!) < base || /\d/.test(m[2]!) !== ordered) break;
    // Where the item's own text starts; deeper lines are stripped to it, so a nested list parses
    // as a list of its own.
    const contentIndent = indentOf(m[1]!) + m[2]!.length + 1;
    const body = [m[3]!];
    i++;
    while (i < lines.length) {
      const l = lines[i]!;
      if (isBlank(l)) {
        let j = i + 1;
        while (j < lines.length && isBlank(lines[j]!)) j++;
        if (j < lines.length && indentOf(lines[j]!) > base) { body.push(''); i++; continue; }
        break;
      }
      if (indentOf(l) > base) { body.push(l.slice(Math.min(indentOf(l), contentIndent))); i++; continue; }
      // A line with no indent right after the item's text carries on its paragraph.
      if (!startsBlock(l, lines[i + 1]) && !isBlank(body[body.length - 1]!)) { body.push(l.trim()); i++; continue; }
      break;
    }
    const task = body[0]!.match(/^\[([ xX])\]\s+(.*)$/);
    if (task) body[0] = task[2]!;
    items.push({ blocks: parseBlocks(body), checked: task ? task[1] !== ' ' : null });
  }

  out.push({ type: 'list', ordered, start: ordered ? parseInt(first[2]!, 10) : 1, items });
  return i;
}

function cells(row: string): string[] {
  let s = row.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  return s.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
}

function alignOf(divider: string): Align {
  const left = divider.startsWith(':');
  const right = divider.endsWith(':');
  return left && right ? 'center' : right ? 'right' : left ? 'left' : null;
}
