import { describe, expect, it } from 'vitest';
import { project, PAGE } from '../../src/projection.js';
import { JSONGrid } from '../../src/JSONGrid.js';
import { inferSchema } from '../../src/schema.js';

describe('worker snapshots', () => {
  it('keeps original indices across matching pages and scopes', () => {
    const rows = Array.from({ length: 1000 }, (_, i) => ({ key: i % 2 ? 'a.b' : 'ax' }));
    const cache = new Map();
    project(rows, { query: 'a' }, cache);
    const page = project(rows, { query: 'a.', pages: new Map([['', PAGE]]) }, cache);
    expect(page.meta.get(page.view).length).toBe(500);
    expect(page.meta.get(page.view).indices[0]).toBe(241);
    expect(page.view[241].key).toBe('a.b');
    expect(project(rows, {query:'key',scope:'values'},cache).view[1]).toBeDefined();
    const noHits = project(rows, {query:'key',scope:'values'},cache);
    expect(noHits.meta.get(noHits.view).filtered).toBe(false);
    const keys = project(rows, {query:'key',scope:'keys'},cache);
    expect(keys.meta.get(keys.view).length).toBe(1000);
  });

  it('projects a distant property of a wide object without losing special keys', () => {
    const obj = Object.fromEntries(Array.from({length:500}, (_,i)=>['a/' + i, i]));
    const {view} = project(obj, {query:'a/499'}, new Map());
    expect(Object.keys(view)).toEqual(['a/499']);
    const data = JSON.parse('{"__proto__":{"name":"abc"}}');
    expect(project(data, {}, new Map()).view.__proto__.name).toBe('abc');
  });

  it('keeps immutable edits local to affected branches', () => {
    const data = {items:[{v:1},{v:2}]};
    const edited = JSONGrid.setValueAtPath(data,['items',1,'v'],4);
    expect(data.items[1].v).toBe(2);
    expect(edited.items[0]).toBe(data.items[0]);
    expect(edited.items[1].v).toBe(4);
  });

  it('includes late schema fields without requiring them on every row', () => {
    const rows = Array.from({length:1100}, (_,i)=> i===1060?{id:i,late:true}:{id:i});
    const {items} = inferSchema(rows);
    expect(items.required).toEqual(['id']);
    expect(items.properties.late.type).toContain('null');
  });
});
