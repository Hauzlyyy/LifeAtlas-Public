import 'server-only';
import { RequestError } from './config';
import { plannerJsonCharacters, standardJsonCharacters } from '../planner-limits';

export function apiResponse(data: unknown, status = 200, extras?: HeadersInit) {
  const headers = new Headers(extras);
  headers.set('Cache-Control', 'private, no-store');
  return Response.json(data, { status, headers });
}

export function apiError(error: unknown) {
  if (error instanceof RequestError) return apiResponse({ error: error.code }, error.status);
  return apiResponse({ error: 'storage' }, 500);
}

export async function readJson(request: Request, allowLarge?: (value: unknown) => boolean) {
  const mediaType = request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
  if (mediaType !== 'application/json') throw new RequestError(415, 'invalid');
  if (!request.body) throw new RequestError(400, 'invalid');
  const limit = allowLarge ? plannerJsonCharacters : standardJsonCharacters;
  const maxBytes = limit * 3;
  if (Number(request.headers.get('content-length')) > maxBytes) throw new RequestError(413, 'invalid');
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const chunks: string[] = [];
  let bytes = 0;
  let characters = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > maxBytes) throw new RequestError(413, 'invalid');
      const text = decoder.decode(chunk.value, { stream: true });
      characters += text.length;
      if (characters > limit) throw new RequestError(413, 'invalid');
      chunks.push(text);
    }
    const tail = decoder.decode();
    characters += tail.length;
    if (characters > limit) throw new RequestError(413, 'invalid');
    const result: unknown = JSON.parse(chunks.join('') + tail);
    if (characters > standardJsonCharacters && !allowLarge?.(result)) throw new RequestError(413, 'invalid');
    return result;
  } catch (error) {
    // Releasing the reader lets Next send the status without resetting the socket.
    throw error instanceof RequestError ? error : new RequestError(400, 'invalid');
  } finally {
    reader.releaseLock();
  }
}
