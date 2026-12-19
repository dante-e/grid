import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearURL,
  encodeToURL,
  loadFromURL,
  loadPathFromURL,
  saveToURL,
} from '../../src/url.js';

const SAMPLE = JSON.stringify({ name: 'Alice', items: [{ id: 1 }, { id: 2 }] });

describe('url sharing', () => {
  beforeEach(() => {
    history.replaceState(null, '', '/?keep=1');
  });

  it('round-trips JSON without a focus path', () => {
    const url = encodeToURL(SAMPLE);
    history.replaceState(null, '', url);
    expect(loadFromURL()).toBe(SAMPLE);
    expect(loadPathFromURL()).toEqual([]);
  });

  it('round-trips JSON with a focus path', () => {
    const path = ['items', 1, 'id'];
    const url = encodeToURL(SAMPLE, path);
    history.replaceState(null, '', url);
    expect(loadFromURL()).toBe(SAMPLE);
    expect(loadPathFromURL()).toEqual(path);
  });

  it('omits the path parameter when the path is empty', () => {
    const url = new URL(encodeToURL(SAMPLE, []));
    expect(url.hash).not.toContain('p=');
  });

  it('saveToURL persists JSON in the hash without navigating', () => {
    saveToURL(SAMPLE, ['items', 0]);
    expect(loadFromURL()).toBe(SAMPLE);
    expect(loadPathFromURL()).toEqual(['items', 0]);
    expect(window.location.search).toBe('?keep=1');
  });

  it('returns null from loadFromURL when no hash is present', () => {
    expect(loadFromURL()).toBeNull();
  });

  it('returns [] from loadPathFromURL when missing', () => {
    expect(loadPathFromURL()).toEqual([]);
  });

  it('returns [] from loadPathFromURL for invalid JSON', () => {
    history.replaceState(null, '', '/#p=%7Bnot-json');
    expect(loadPathFromURL()).toEqual([]);
  });

  it('returns [] from loadPathFromURL for non-array path', () => {
    history.replaceState(null, '', '/#' + new URLSearchParams({ p: '{"a":1}' }).toString());
    expect(loadPathFromURL()).toEqual([]);
  });

  it('returns [] from loadPathFromURL for non-string/non-integer segments', () => {
    for (const path of [['a', 1.5], ['a', null], ['a', {}], ['a', true], [1, [2]]]) {
      history.replaceState(null, '', '/#' + new URLSearchParams({ p: JSON.stringify(path) }).toString());
      expect(loadPathFromURL()).toEqual([]);
    }
  });

  it('accepts string and integer path segments', () => {
    const path = ['a', 0, 'b', -1];
    history.replaceState(null, '', '/#' + new URLSearchParams({ p: JSON.stringify(path) }).toString());
    expect(loadPathFromURL()).toEqual(path);
  });

  it('clearURL strips the hash and preserves path and query', () => {
    history.replaceState(null, '', '/some/path?keep=1#' + new URLSearchParams({ j: 'abc', p: '["a"]' }).toString());
    clearURL();
    expect(window.location.hash).toBe('');
    expect(window.location.pathname).toBe('/some/path');
    expect(window.location.search).toBe('?keep=1');
  });
});
