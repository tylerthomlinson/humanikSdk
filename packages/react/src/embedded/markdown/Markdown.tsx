/**
 * A huma's answer drawn from parseMarkdown and parseInline as React elements. No HTML string is
 * ever set, so an answer cannot inject markup. Code and tables scroll sideways inside the bubble.
 */

import { Fragment, useMemo, type ReactNode } from 'react';
import { CopyButton } from '../chat/CopyButton.js';
import { Icon } from '../styles/icons.js';
import { parseInline, type Inline } from './parseInline.js';
import { parseMarkdown, type Block } from './parseMarkdown.js';

export function Markdown({ text }: { text: string }) {
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  return <div className="hk-md"><Blocks blocks={blocks} /></div>;
}

function Blocks({ blocks }: { blocks: Block[] }) {
  return <>{blocks.map((b, i) => <BlockView key={i} block={b} />)}</>;
}

function BlockView({ block }: { block: Block }): ReactNode {
  switch (block.type) {
    case 'heading':
      return <p role="heading" aria-level={block.level} className="hk-md-heading" data-level={block.level}><Text source={block.text} /></p>;
    case 'paragraph':
      return <p><Text source={block.text} /></p>;
    case 'rule':
      return <hr />;
    case 'quote':
      return <blockquote><Blocks blocks={block.blocks} /></blockquote>;
    case 'code':
      return (
        <div className="hk-md-code">
          <div><span>{block.lang || 'text'}</span><CopyButton text={block.text} label="Copy the code" /></div>
          <pre><code>{block.text}</code></pre>
        </div>
      );
    case 'list': {
      const Tag = block.ordered ? 'ol' : 'ul';
      return (
        <Tag start={block.ordered && block.start !== 1 ? block.start : undefined} data-tasks={block.items.some((it) => it.checked !== null) || undefined}>
          {block.items.map((it, i) => (
            <li key={i}>
              {it.checked !== null && <span className="hk-md-check" role="img" aria-label={it.checked ? 'Done' : 'Not done'}>{it.checked && <Icon name="check" size={11} />}</span>}
              <div><Blocks blocks={it.blocks} /></div>
            </li>
          ))}
        </Tag>
      );
    }
    case 'table':
      return (
        <div className="hk-md-table">
          <table>
            <thead><tr>{block.header.map((h, i) => <th key={i} style={{ textAlign: block.align[i] ?? 'left' }}><Text source={h} /></th>)}</tr></thead>
            <tbody>
              {block.rows.map((r, i) => (
                <tr key={i}>{block.header.map((_, j) => <td key={j} style={{ textAlign: block.align[j] ?? 'left' }}><Text source={r[j] ?? ''} /></td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

const Text = ({ source }: { source: string }) => <Inlines nodes={parseInline(source)} />;

function Inlines({ nodes }: { nodes: Inline[] }) {
  return (
    <>
      {nodes.map((n, i) => {
        switch (n.type) {
          case 'text': return <Fragment key={i}>{n.text}</Fragment>;
          case 'break': return <br key={i} />;
          case 'code': return <code key={i}>{n.text}</code>;
          case 'strong': return <strong key={i}><Inlines nodes={n.children} /></strong>;
          case 'em': return <em key={i}><Inlines nodes={n.children} /></em>;
          case 'strike': return <s key={i}><Inlines nodes={n.children} /></s>;
          case 'link': {
            const away = /^https?:/i.test(n.href);
            return <a key={i} href={n.href} {...(away ? { target: '_blank', rel: 'noopener noreferrer' } : {})}><Inlines nodes={n.children} /></a>;
          }
        }
      })}
    </>
  );
}
