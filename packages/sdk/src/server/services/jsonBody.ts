/**
 * Reading the JSON body of a route request. An empty body is `null`, not an error: the routes
 * that need a field then answer `invalid_request` for it.
 */

import { failResponse } from './jsonResponses.js';

export interface ParsedBody {
  value: unknown;
  error: Response | null;
}

export async function readJsonBody(request: Request): Promise<ParsedBody> {
  if (request.body === null) return { value: null, error: null };

  let text: string;
  try {
    text = await request.text();
  } catch {
    return { value: null, error: failResponse(400, 'invalid_request', 'The request body could not be read.') };
  }
  if (text.trim() === '') return { value: null, error: null };

  try {
    return { value: JSON.parse(text), error: null };
  } catch {
    return { value: null, error: failResponse(400, 'invalid_request', 'The body must be JSON.') };
  }
}

export function plainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
