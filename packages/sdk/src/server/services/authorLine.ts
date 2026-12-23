/**
 * The `from` line of a group message (createHumaGroupHandler, since 0.7.0). In a group every user
 * of your app posts as the same HumaChat member, your app, so each message starts with a marked
 * line naming who wrote it. The humi read it, and so does anyone in HumaChat who may read the
 * group. On the way back the SDK takes it off and returns it as `author`.
 *
 *   [humanik-from user="u_42"]Ana Ruiz[/humanik-from]
 */

const OPEN_RE = /^\[humanik-from user="([^"\n]*)"\]([^\n]*?)\[\/humanik-from\]\n/;

export function applyAuthor(content: string, userId: string, name: string): string {
  const safeId = userId.replace(/["\n]/g, '');
  const safeName = name.replace(/\[\/humanik-from\]|\n/g, ' ').trim() || 'User';
  return `[humanik-from user="${safeId}"]${safeName}[/humanik-from]\n${content}`;
}

/** The author and the rest of the content; `author` is null when the line is not there. */
export function readAuthor(content: string): { author: { userId: string; name: string } | null; rest: string } {
  const m = OPEN_RE.exec(content);
  if (!m) return { author: null, rest: content };
  return { author: { userId: m[1] ?? '', name: m[2] ?? '' }, rest: content.slice(m[0].length) };
}
