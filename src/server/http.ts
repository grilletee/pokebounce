import { type ApiErrorBody, type ErrorCode, MAX_BODY_BYTES } from '../online';

/** An error that becomes a response: its HTTP status, a code and a sentence for the screen. */
export class HttpError extends Error {
  override readonly name = 'HttpError';
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export const badRequest = (message: string): HttpError =>
  new HttpError(400, 'bad_request', message);

export function json(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  });
}

export function errorResponse(error: HttpError, headers: Record<string, string> = {}): Response {
  const body: ApiErrorBody = { error: error.code, message: error.message };
  return json(error.status, body, headers);
}

/** The headers that let the game's pages call the server from the browser (CORS). */
export function corsHeaders(
  origin: string | null,
  allowed: readonly string[] | '*',
): Record<string, string> {
  const ok = origin !== null && (allowed === '*' || allowed.includes(origin));
  if (!ok) return { vary: 'Origin' };
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
    'access-control-allow-headers': 'authorization, content-type, apikey, x-client-info',
    'access-control-max-age': '86400',
    vary: 'Origin',
  };
}

/**
 * The body of a request as JSON, read at most `MAX_BODY_BYTES` (more is a 413, whatever the request
 * says its length is). An empty body is `{}`.
 */
export async function readJson(req: Request, max = MAX_BODY_BYTES): Promise<unknown> {
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > max) throw new HttpError(413, 'too_large', 'La petición es demasiado grande.');
  if (req.body === null) return {};
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw new HttpError(413, 'too_large', 'La petición es demasiado grande.');
    }
    chunks.push(value);
  }
  if (size === 0) return {};
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch {
    throw badRequest('El cuerpo de la petición no es JSON.');
  }
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The body as an object (an array or a number is a bad request). */
export function asRecord(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) throw badRequest('Se esperaba un objeto JSON.');
  return value;
}
