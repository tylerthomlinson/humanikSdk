/**
 * The element every embedded component sits in: the theme, the app's `--hk-…` variables, and the
 * stylesheet. The styles are in a <style> here, not in a file to import and not added in an effect,
 * so the server's first HTML is already styled and the app has no setup step.
 */

import type { ReactNode } from 'react';
import type { EmbeddedLook } from '../types.js';
import { EMBEDDED_CSS } from './embeddedCss.js';

export function EmbeddedRoot({ theme = 'dark', className, style, children }: EmbeddedLook & { children: ReactNode }) {
  return (
    <div className={`hk-root${className ? ` ${className}` : ''}`} data-hk-theme={theme} style={style}>
      <style dangerouslySetInnerHTML={{ __html: EMBEDDED_CSS }} />
      {children}
    </div>
  );
}
