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
  const url = encodeToURL(jsonStr, path);
  await navigator.clipboard.writeText(url);
}

/** Strip the JSON hash from the URL. */
export function clearURL() {
  history.replaceState(null, '', window.location.pathname + window.location.search);
}
