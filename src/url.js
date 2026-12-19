import LZString from 'lz-string';

const HASH_KEY = 'j';
const PATH_KEY = 'p';

/** Encode JSON string into a shareable URL. */
export function encodeToURL(jsonStr, path = []) {
  const compressed = LZString.compressToEncodedURIComponent(jsonStr);
  const url = new URL(window.location.href);
  const params = new URLSearchParams();
  params.set(HASH_KEY, compressed);
  if (path.length) params.set(PATH_KEY, JSON.stringify(path));
  url.hash = params.toString();
  return url.toString();
}

/** Persist JSON to URL hash without navigation. */
export function saveToURL(jsonStr, path = []) {
  history.replaceState(null, '', encodeToURL(jsonStr, path));
}

/** Read JSON from URL hash. Returns null if absent or corrupt. */
export function loadFromURL() {
  const hash = window.location.hash.slice(1);
  const params = new URLSearchParams(hash);
  const compressed = params.get(HASH_KEY);
  if (!compressed) return null;
  return LZString.decompressFromEncodedURIComponent(compressed);
}

/** Read a focused path from the URL hash. */
export function loadPathFromURL() {
  const raw = new URLSearchParams(window.location.hash.slice(1)).get(PATH_KEY);
  if (!raw) return [];
  try {
    const path = JSON.parse(raw);
    return Array.isArray(path) && path.every((part) =>
      typeof part === 'string' || Number.isInteger(part)
    ) ? path : [];
  } catch {
    return [];
  }
}

/** Copy the shareable URL to clipboard. */
export async function copyShareURL(jsonStr, path = []) {
  const url = await compactShareURL(jsonStr, path);
  if (url.length > 8192) throw new RangeError('Link too long');
  await navigator.clipboard.writeText(url);
}

/** Strip the JSON hash from the URL. */
export function clearURL() {
  history.replaceState(null, '', window.location.pathname + window.location.search);
}


const SESSION = 'json-grid:current';
const SESSION_LIMIT = 1024 * 1024;

export function clearSession() {
  if (location.hash) clearURL();
  try { sessionStorage.removeItem(SESSION); } catch { /* storage blocked */ }
}

// Only explicit sharing puts response data in a link.
export function saveSession(text, path = []) {
  clearSession();
  if (text.length > SESSION_LIMIT) return;
  try { sessionStorage.setItem(SESSION, JSON.stringify({ text, path })); }
  catch { /* Reload persistence is optional in private browsing. */ }
}

export async function compactShareURL(text, path = []) {
  const legacy = encodeToURL(text, path);
  if (!globalThis.CompressionStream) return legacy;
  try {
    const bytes = new TextEncoder().encode(JSON.stringify([text, path]));
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
    if (compressed.length > 6144) return legacy;
    const encoded = btoa(String.fromCharCode(...compressed)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
    const url = new URL(location.href);
    url.hash = 'z=' + encoded;
    return url.href.length < legacy.length ? url.href : legacy;
  } catch { return legacy; }
}

async function decodeShare(encoded) {
  const binary = atob(encoded.replaceAll('-', '+').replaceAll('_', '/'));
  const bytes = Uint8Array.from(binary, ch => ch.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const decoder = new TextDecoder();
  let json = '';
  const reader = stream.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    json += decoder.decode(value, {stream:true});
    if (json.length > SESSION_LIMIT) {
      await reader.cancel();
      throw new RangeError('Invalid link');
    }
  }
  const [text, path] = JSON.parse(json + decoder.decode());
  return { text, path };
}

export async function restoreDocument() {
  try {
    const params = new URLSearchParams(location.hash.slice(1));
    let doc;
    if (params.has('z')) doc = await decodeShare(params.get('z'));
    else if (params.has('j')) doc = { text: loadFromURL(), path: loadPathFromURL() };
    else doc = JSON.parse(sessionStorage.getItem(SESSION));
    if (typeof doc?.text !== 'string' || !Array.isArray(doc.path) ||
        !doc.path.every(k => typeof k === 'string' || Number.isInteger(k))) return null;
    return doc;
  } catch { return null; }
}
