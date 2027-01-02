import { describe, expect, it } from 'vitest';
import { parseInline } from './parseInline.js';
import { parseMarkdown } from './parseMarkdown.js';

describe('markdown', () => {
  it('draws an unsafe link as plain text', () => {
    expect(parseInline('[click](javascript:alert)')).toEqual([{ type: 'text', text: 'click' }]);
    expect(parseInline('[docs](https://a.test)')[0]).toMatchObject({ type: 'link', href: 'https://a.test' });
  });

  it('reads a list, a table and a code block cut off midway', () => {
    const blocks = parseMarkdown('- one\n- [x] two\n\n| a | b |\n| - | -: |\n| 1 | 2 |\n\n```ts\nconst a = 1');
    expect(blocks.map((b) => b.type)).toEqual(['list', 'table', 'code']);
    expect(blocks[2]).toMatchObject({ lang: 'ts', text: 'const a = 1' });
  });
});
