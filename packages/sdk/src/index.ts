// Public entry for @humanikio/sdk: re-exports only, no logic (codeLayout rule 10).

export { Humanik, Humanik as default } from './humanikClient.js';
export { DirectMessage } from './humachat/directMessage.js';
export { GroupChat } from './humachat/groupChat.js';
export type { GroupInfo } from './humachat/groupChat.js';
export type { GroupMembersResource } from './humachat/groupMembersResource.js';
export type { ThreadsResource } from './humachat/threadsResource.js';
export type { MessagesResource } from './humachat/messagesResource.js';
export type { HumachatResource } from './humachat/humachatResource.js';
export type { StopOptions } from './humachat/actions/stopThread.js';
export type { NamespacesResource } from './namespaces/namespacesResource.js';
export type { NamespaceHandle, RunSqlOptions } from './namespaces/namespaceHandle.js';
export type { TableHandle, RowsResource } from './namespaces/tableHandle.js';
export type {
  Namespace,
  TableSummary,
  Column,
  Row,
  RowFilters,
  RowPage,
  ListRowsParams,
  InsertManyResult,
  SqlValue,
  SqlResult,
  SearchParams,
  SearchMatch,
  SearchResult,
} from './namespaces/namespacesApiShapes.js';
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
  Attachment,
  Album,
  FileInput,
  PassedOn,
  SystemLine,
  SentMessage,
  Answer,
  WaitOptions,
  Thread,
  ThreadProgress,
  ThreadStatus,
  StopResult,
  MessagePage,
  PollResult,
  Mention,
  GroupMember,
} from './types.js';
