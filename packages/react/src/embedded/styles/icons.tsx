/** The few icons the embedded components use, so the package needs no icon library. */

import type { ReactNode } from 'react';

const PATHS = {
  close: <path d="M6 6l12 12M18 6L6 18" />,
  back: <path d="M19 12H5M11 6l-6 6 6 6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  down: <path d="M6 9l6 6 6-6" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  send: <path d="M12 19V5M6 11l6-6 6 6" />,
  copy: <><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15H4.5A1.5 1.5 0 013 13.5V4.5A1.5 1.5 0 014.5 3h9A1.5 1.5 0 0115 4.5V5" /></>,
  file: <><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></>,
  clip: <path d="M20.5 11.5l-8.600 8.600a5.5 5.5 0 01-7.800-7.800l8.600-8.600a3.700 3.700 0 015.200 5.200l-8.600 8.600a1.800 1.800 0 01-2.600-2.600l7.900-7.900" />,
} satisfies Record<string, ReactNode>;

export function Icon({ name, size = 16 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg className="hk-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {PATHS[name]}
    </svg>
  );
}
