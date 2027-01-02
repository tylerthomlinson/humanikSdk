/**
 * Inline markdown → spans: `code`, **bold**, *italic* / _italic_, ~~struck~~, [links](https://…),
 * bare https:// links, and line breaks. Drawn by Markdown.tsx.
 *
 * Links keep only safe targets (http, https, mailto, tel, and paths on this site); any other
 * target, `javascript:` included, is drawn as plain text.
 */

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'break' }
  | { type: 'code'; text: string }
  | { type: 'strong' | 'em' | 'strike'; children: Inline[] }
  | { type: 'link'; href: string; children: Inline[] };

// Order matters: code first (nothing inside it is parsed), then links, then the marks.
const TOKEN = new RegExp(
  [
    /\\([\\`*_{}[\]()#+\-.!|~>])/, //                        1    \* (an escaped mark)
    /(`+)([^`]|[^`][\s\S]*?[^`])\2(?!`)/, //                     2,3  code
    /\[([^\]\n]+)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/, //   4,5  [text](url)
    /\*\*(?!\s)([\s\S]+?)(?<!\s)\*\*/, //                         6    **bold**
    /(?<![\w])__(?!\s)([\s\S]+?)(?<!\s)__(?![\w])/, //            7    __bold__
    /~~(?!\s)([\s\S]+?)(?<!\s)~~/, //                             8    ~~struck~~
    /\*(?![\s*])([\s\S]+?)(?<![\s*])\*/, //                       9    *italic*
    /(?<![\w])_(?![\s_])([\s\S]+?)(?<![\s_])_(?![\w])/, //        10   _italic_
    /(https?:\/\/[^\s<>()]*[^\s<>().,;:!?'"*_~])/, //             11   bare link
    /(\n)/, //                                                    12   line break
  ].map((r) => r.source).join('|'),
  'g',
);

export function safeHref(href: string): string | null {
  const h = href.trim();
  if (/^(https?:|mailto:|tel:)/i.test(h)) return h;
  if (h.startsWith('/') && !h.startsWith('//')) return h;
  if (h.startsWith('#')) return h;
  return null;
}

export function parseInline(source: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  // A fresh RegExp per call keeps recursion (bold inside a link) from sharing lastIndex.
  const re = new RegExp(TOKEN.source, 'g');
  while ((m = re.exec(source))) {
    if (m.index > last) out.push({ type: 'text', text: source.slice(last, m.index) });
    last = m.index + m[0].length;
    if (m[1] !== undefined) out.push({ type: 'text', text: m[1] });
    else if (m[3] !== undefined) out.push({ type: 'code', text: m[3].replace(/^ (.*) $/s, '$1') });
    else if (m[4] !== undefined) {
      const href = safeHref(m[5]!);
      out.push(href ? { type: 'link', href, children: parseInline(m[4]) } : { type: 'text', text: m[4] });
    }
    else if (m[6] !== undefined) out.push({ type: 'strong', children: parseInline(m[6]) });
    else if (m[7] !== undefined) out.push({ type: 'strong', children: parseInline(m[7]) });
    else if (m[8] !== undefined) out.push({ type: 'strike', children: parseInline(m[8]) });
    else if (m[9] !== undefined) out.push({ type: 'em', children: parseInline(m[9]) });
    else if (m[10] !== undefined) out.push({ type: 'em', children: parseInline(m[10]) });
    else if (m[11] !== undefined) out.push({ type: 'link', href: m[11], children: [{ type: 'text', text: m[11] }] });
    else if (m[12] !== undefined) out.push({ type: 'break' });
  }
  if (last < source.length) out.push({ type: 'text', text: source.slice(last) });
  return out;
}
