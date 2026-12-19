import { toJSONPointer } from './path.js';

export const PAGE = 120;
// Search entire records without allocating a Set for every matching object.
// Cache key checks because API responses commonly repeat the same field names.
export function matcher(query, scope) {
  const regex = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const keys = new Map();
  function keyMatches(key) {
    if (scope === 'values') return false;
    if (!keys.has(key)) keys.set(key, regex.test(key));
    return keys.get(key);
  }
  function contains(value) {
    if (value === null || typeof value !== 'object') return scope !== 'keys' && regex.test(value);
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) if (contains(value[i])) return true;
    } else {
      for (const key in value) if (keyMatches(key) || contains(value[key])) return true;
    }
    return false;
  }
  return { contains, keyMatches };
}

// A snapshot contains only the requested page of each large collection.
// A sparse array retains original row numbers, including after filtering.
export function project(root, { path = [], pages = new Map(), query = '', scope = 'all' }, cache) {
  const meta = new Map();
  const match = query && matcher(query, scope);
  function visit(value, trail) {
    if (value === null || typeof value !== 'object') return value;
    const array = Array.isArray(value);
    const result = array ? [] : Object.create(null);
    const keys = array ? null : Object.keys(value);
    const total = array ? value.length : keys.length;
    let indices;
    if (total > PAGE) {
      const id = toJSONPointer(trail);
      let hits;
      if (match) {
        const token = JSON.stringify([id, scope]) + query;
        hits = cache.get(token);
        if (!hits) {
          // A longer literal can only match a subset of a cached prefix.
          let candidates;
          for (const [key, previous] of cache) {
            if (token.startsWith(key) && (!candidates || previous.length < candidates.length)) candidates = previous;
          }
          hits = [];
          const size = candidates?.length ?? total;
          for (let i = 0; i < size; i++) {
            const key = candidates ? candidates[i] : array ? i : keys[i];
            if ((!array && match.keyMatches(key)) || match.contains(value[key])) hits.push(key);
          }
          if (array) hits = Uint32Array.from(hits);
          if (cache.size >= 6) cache.delete(cache.keys().next().value);
          cache.set(token, hits);
        }
      }
      const length = hits?.length || total;
      const start = Math.min(pages.get(id) || 0, Math.floor((length - 1) / PAGE) * PAGE);
      const end = Math.min(start + PAGE, length);
      indices = Array.from({ length: end - start }, (_, j) => {
        const pos = start + j;
        return hits?.length ? hits[pos] : array ? pos : keys[pos];
      });
      meta.set(result, { total, length, indices, filtered: !!hits?.length });
    } else indices = keys ?? value.keys();
    for (const key of indices) result[key] = visit(value[key], [...trail, key]);
    return result;
  }
  let value = root;
  for (const key of path) {
    if (value == null || !Object.hasOwn(value, key)) throw Error('Invalid focus path');
    value = value[key];
  }
  return { view: visit(value, path), meta };
}
