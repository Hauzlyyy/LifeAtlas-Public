export const sessionExpired = 'lifeatlas:session-expired';
export const sessionChannel = 'lifeatlas-session';
let documentId: string | undefined;

export function sessionDocument() {
  return documentId ??= crypto.randomUUID();
}

export function reportSessionChange() {
  if (!('BroadcastChannel' in window)) return;
  const channel = new BroadcastChannel(sessionChannel);
  channel.postMessage({ changed: true, document: sessionDocument() });
  channel.close();
}
