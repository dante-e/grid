import { describe, expect, it } from 'vitest';
import { _toCSV } from '../../src/export.js';

describe('_toCSV', () => {
  it('serialises an array of uniform objects', () => {
    const data = [
      { name: 'Alice', age: 30 },
      { name: 'Bob', age: 25 },
    ];
    expect(_toCSV(data)).toBe('name,age\nAlice,30\nBob,25');
  });

  it('unions ragged keys and fills missing values with null', () => {
    const data = [
      { a: 1 },
      { a: 2, b: 'two' },
      { c: true },
    ];
    expect(_toCSV(data)).toBe('a,b,c\n1,null,null\n2,two,null\nnull,null,true');
  });

  it('serialises a flat object as key,value rows', () => {
    expect(_toCSV({ a: 1, b: 'two' })).toBe('key,value\na,1\nb,two');
  });

  it('serialises primitive values as a single cell', () => {
    expect(_toCSV(42)).toBe('42');
    expect(_toCSV('hello')).toBe('hello');
    expect(_toCSV(true)).toBe('true');
  });

  it('renders null and undefined values as null', () => {
    expect(_toCSV({ a: null, b: undefined })).toBe('key,value\na,null\nb,null');
    expect(_toCSV(null)).toBe('null');
    expect(_toCSV(undefined)).toBe('null');
    expect(_toCSV([{ a: null, b: undefined }])).toBe('a,b\nnull,null');
  });

  it('serialises nested objects and arrays as JSON', () => {
    const data = [
      { id: 1, meta: { tags: ['x', 'y'] }, list: [1, 2] },
    ];
    expect(_toCSV(data)).toBe(
      'id,meta,list\n1,"{""tags"":[""x"",""y""]}","[1,2]"'
    );
    expect(_toCSV({ nested: { a: 1 }, arr: [1, 2] })).toBe(
      'key,value\nnested,"{""a"":1}"\narr,"[1,2]"'
    );
  });

  it('escapes commas, double quotes, and newlines', () => {
    const data = [
      { comma: 'a,b', quote: 'say "hi"', newline: 'line1\nline2' },
    ];
    expect(_toCSV(data)).toBe(
      'comma,quote,newline\n"a,b","say ""hi""","line1\nline2"'
    );
  });
});
