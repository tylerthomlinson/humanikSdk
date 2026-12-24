/**
 * COPIED from hos-frontend src/components/huma/activity.ts (2026-12-23): only the HumaActivity type,
 * which says what a working huma is doing (its eyes and body move to match). The tool-name mapping
 * stays in the console.
 */

export type HumaActivity =
  | 'thinking'
  | 'searching'
  | 'reading'
  | 'writing'
  | 'sending'
  | 'browsing'
  | 'calling'
  | 'delegating'
  | 'failed'
