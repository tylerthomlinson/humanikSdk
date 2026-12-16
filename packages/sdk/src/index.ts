// Public entry for @humanikio/sdk: re-exports only, no logic (codeLayout rule 10).

export { Humanik, Humanik as default } from './humanikClient.js';
export { DirectMessage } from './humachat/directMessage.js';
export type { ThreadsResource } from './humachat/threadsResource.js';
export type { MessagesResource } from './humachat/messagesResource.js';
export type { HumachatResource } from './humachat/humachatResource.js';
export type { StopOptions } from './humachat/actions/stopThread.js';
export {
  HumanikError,
  APIError,
  BadRequestError,
  AuthenticationError,
  PaymentRequiredError,
  PermissionDeniedError,
  NotFoundError,
  ConflictError,
  RunNotStartedYetError,
  RateLimitError,
  InternalServerError,
  APIConnectionError,
  APIConnectionTimeoutError,
  APIUserAbortError,
  AnswerTimeoutError,
} from './errors/apiErrors.js';
export type {
  ClientOptions,
  RequestOptions,
  Message,
  MessageAuthor,
  SystemLine,
  SentMessage,
  Answer,
  WaitOptions,
  Thread,
  ThreadStatus,
  StopResult,
  MessagePage,
  PollResult,
} from './types.js';
