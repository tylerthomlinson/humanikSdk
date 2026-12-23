/**
 * The mentions in a message's text, the way HumaChat's console reads them: `@all` wakes every huma,
 * `@` and a huma's name wakes that huma. Longest names first, so `@Sales Lead` is not also read as
 * `@Sales`.
 */

export function mentionsIn(text: string, humas: Array<{ id: string; name: string }>): string[] {
  const out: string[] = [];
  if (/(^|\s)@all(\s|$|[.,!?])/i.test(text)) out.push('all');
  let rest = text;
  for (const h of [...humas].filter((x) => x.name).sort((a, b) => b.name.length - a.name.length)) {
    const token = `@${h.name}`;
    if (rest.toLowerCase().includes(token.toLowerCase())) {
      if (!out.includes(h.id)) out.push(h.id);
      rest = rest.split(new RegExp(escapeRegExp(token), 'ig')).join(' ');
    }
  }
  return out;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
