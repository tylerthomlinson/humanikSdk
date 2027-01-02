/** "Copy", then "Copied" for a moment. Used under an answer and on a code block. */

import { useState } from 'react';
import { Icon } from '../styles/icons.js';

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="hk-copy"
      aria-label={label}
      onClick={() => void navigator.clipboard?.writeText(text).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }, () => undefined)}
    >
      <Icon name={copied ? 'check' : 'copy'} size={12} />
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}
