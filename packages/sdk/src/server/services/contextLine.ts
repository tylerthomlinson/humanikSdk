/**
 * The `context` line (spec section 5.1): what the developer wants the huma to know about the
 * page, sent above the user's message. It is wrapped in markers so the SDK can strip it from
 * the user's own lines on the way back; a huma's reply is never touched.
 */

export const CONTEXT_OPEN = '[humanik-context]\n';
export const CONTEXT_CLOSE = '[/humanik-context]';

/** The content the API receives. A blank prefix is sent as no prefix at all. */
export function applyContext(text: string, prefix: string | null): string {
  if (prefix === null) return text;
  // Guard against the closing marker inside the developer's string: the first marker on the
  // way back must be the real one.
  const safe = prefix.replace(CONTEXT_CLOSE, '[/humanik-context-]');
  if (safe.trim() === '') return text;
  return `${CONTEXT_OPEN}${safe}\n${CONTEXT_CLOSE}\n\n${text}`;
}

/** The content the browser sees: the user's own words, without the context line. */
export function stripContext(content: string): string {
  if (!content.startsWith(CONTEXT_OPEN)) return content;
  const end = content.indexOf(CONTEXT_CLOSE, CONTEXT_OPEN.length);
  if (end === -1) return content;
  return content.slice(end + CONTEXT_CLOSE.length).replace(/^\s+/, '');
}
