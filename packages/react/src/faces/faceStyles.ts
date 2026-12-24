/**
 * The faces' motion (2026-12-23): working eyes glance, a working halo turns, an asleep face snores.
 * COPIED from hos-frontend src/app/globals.css (the huma-* keyframes and classes, with their
 * prefers-reduced-motion rule), so a face moves in your app as it does in the console.
 *
 * Added to the page once, the first time a face renders in the browser (a <style> element with
 * the id below). Nothing is added during server rendering, and an app needs no stylesheet of its own.
 */

import { useEffect } from 'react';

const STYLE_ID = 'humanik-face-styles';

export const HUMA_FACE_CSS = `
@keyframes huma-glance {
  0%, 30%, 100% { transform: translateX(0); }
  45%, 60% { transform: translateX(2.5px); }
  75%, 90% { transform: translateX(-2.5px); }
}
.huma-glance {
  transform-box: fill-box;
  animation: huma-glance 3.2s ease-in-out infinite;
}
@keyframes huma-halo-spin {
  to { transform: rotate(360deg); }
}
.huma-halo-spin {
  transform-origin: 24px 24px;
  animation: huma-halo-spin 2.4s linear infinite;
}
@keyframes huma-halo-wake {
  0% { stroke-dasharray: 0 145; }
  70% { stroke-dasharray: 145 0; }
  100% { stroke-dasharray: 145 0; opacity: 0.35; }
}
.huma-halo-wake {
  stroke-dasharray: 36 109;
  animation: huma-halo-wake 1.8s ease-in-out infinite;
}
@keyframes huma-idle {
  0%, 22% { transform: translate(0, 0) scaleY(1); }
  27%, 40% { transform: translate(1.4px, -0.4px) scaleY(1); }
  45%, 58% { transform: translate(-1.2px, 0) scaleY(1); }
  63%, 84% { transform: translate(0, 0) scaleY(1); }
  87% { transform: translate(0, 0) scaleY(0.1); }
  90%, 100% { transform: translate(0, 0) scaleY(1); }
}
.huma-idle {
  transform-box: fill-box;
  transform-origin: center;
  animation: huma-idle 8s ease-in-out infinite;
}
@keyframes huma-z {
  0% { opacity: 0; transform: translate(0, 2px) scale(0.7); }
  25% { opacity: 0.8; }
  100% { opacity: 0; transform: translate(3px, -5px) scale(1.05); }
}
.huma-z {
  transform-box: fill-box;
  transform-origin: center;
  animation: huma-z 2.7s ease-out infinite;
}
.huma-z-2 { animation-delay: 0.9s; }
.huma-z-3 { animation-delay: 1.8s; }
@keyframes huma-snore {
  0%, 100% { transform: translateY(0); }
  45% { transform: translateY(0.9px); }
  60% { transform: translateY(0.7px); }
}
.huma-snore {
  transform-box: fill-box;
  animation: huma-snore 2.7s ease-in-out infinite;
}
@keyframes huma-eyes-think {
  0%, 15%, 100% { transform: translate(0, 0); }
  30%, 70% { transform: translate(1.8px, -1.8px); }
  80% { transform: translate(-0.6px, -0.6px); }
}
.huma-eyes-think { transform-box: fill-box; animation: huma-eyes-think 3.6s ease-in-out infinite; }
@keyframes huma-eyes-scan {
  0%, 100% { transform: translateX(-2.4px); }
  50% { transform: translateX(2.4px); }
}
.huma-eyes-scan { transform-box: fill-box; animation: huma-eyes-scan 1.1s ease-in-out infinite; }
@keyframes huma-eyes-read {
  0% { transform: translate(-2.2px, -1.6px); }
  22% { transform: translate(2.2px, -1.6px); }
  25% { transform: translate(-2.2px, 0); }
  47% { transform: translate(2.2px, 0); }
  50% { transform: translate(-2.2px, 1.6px); }
  72% { transform: translate(2.2px, 1.6px); }
  75%, 100% { transform: translate(-2.2px, -1.6px); }
}
.huma-eyes-read { transform-box: fill-box; animation: huma-eyes-read 2.8s linear infinite; }
@keyframes huma-eyes-dart {
  0%, 18% { transform: translate(-2px, -1px); }
  22%, 40% { transform: translate(2px, -1.4px); }
  44%, 62% { transform: translate(1.4px, 1.6px); }
  66%, 84% { transform: translate(-1.6px, 1px); }
  88%, 100% { transform: translate(-2px, -1px); }
}
.huma-eyes-dart { transform-box: fill-box; animation: huma-eyes-dart 2.2s steps(1, end) infinite; }
@keyframes huma-body-type {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-0.9px); }
}
.huma-body-type { transform-box: fill-box; transform-origin: center bottom; animation: huma-body-type 0.32s ease-in-out infinite; }
@keyframes huma-body-send {
  0%, 40%, 100% { transform: translate(0, 0) rotate(0deg); }
  55% { transform: translate(1.2px, 0) rotate(6deg); }
  70% { transform: translate(0.6px, -2.4px) rotate(2deg); }
  82% { transform: translate(0, 0) rotate(0deg); }
}
.huma-body-send { transform-box: fill-box; transform-origin: center bottom; animation: huma-body-send 1.4s ease-in-out infinite; }
@keyframes huma-body-shake {
  0%, 30%, 100% { transform: translateX(0); }
  6%, 18% { transform: translateX(-1.4px); }
  12%, 24% { transform: translateX(1.4px); }
}
.huma-body-shake { transform-box: fill-box; animation: huma-body-shake 1.6s ease-in-out infinite; }
@keyframes huma-halo-pulse {
  0% { transform: scale(0.92); opacity: 0.9; }
  100% { transform: scale(1.06); opacity: 0; }
}
.huma-halo-pulse { transform-origin: 24px 24px; animation: huma-halo-pulse 1.3s ease-out infinite; }
@keyframes huma-halo-flash {
  0%, 100% { opacity: 0.25; }
  50% { opacity: 1; }
}
.huma-halo-flash { animation: huma-halo-flash 0.8s ease-in-out infinite; }
@keyframes huma-orbit { to { transform: rotate(360deg); } }
.huma-orbit { transform-origin: 24px 24px; animation: huma-orbit 2.4s linear infinite; }
@media (prefers-reduced-motion: reduce) {
  .huma-glance, .huma-halo-spin, .huma-halo-wake, .huma-idle, .huma-z, .huma-snore,
  .huma-eyes-think, .huma-eyes-scan, .huma-eyes-read, .huma-eyes-dart,
  .huma-body-type, .huma-body-send, .huma-body-shake,
  .huma-halo-pulse, .huma-halo-flash, .huma-orbit { animation: none; }
}
`;

/** Adds the face styles to the document once. */
export function useFaceStyles(): void {
  useEffect(() => {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const el = document.createElement('style');
    el.id = STYLE_ID;
    el.textContent = HUMA_FACE_CSS;
    document.head.appendChild(el);
  }, []);
}
