// Public entry for @humanikio/sdk/server: re-exports only, no logic (codeLayout rule 10).
// The Next.js and Express adapters are subpaths of their own (`/server/next`, `/server/express`)
// so they are not loaded by an import that does not ask for them.

export { createHumaChatHandler } from './humaChatHandler.js';
export type { HumaChatHandler, HumaChatHandlerOptions, WhenBusy } from './humaChatHandler.js';
export type { ThreadView } from './routes/threadRoutes.js';
export { NEW_THREAD_ID } from './routes/threadRoutes.js';
export type { MessageView } from './services/messageView.js';
export type { OwnershipStore, OwnershipEntry } from './store/ownershipStore.js';
export { memoryOwnership } from './store/memoryOwnership.js';
export type { RateLimiter } from './concurrency/memoryLimiter.js';
export { memoryLimiter } from './concurrency/memoryLimiter.js';
