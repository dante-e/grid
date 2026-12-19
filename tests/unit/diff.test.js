import { describe, expect, it } from 'vitest';
import { applyDiffToGrid, buildDiffDisplayData, computePathChanges } from '../../src/diff.js';
import { JSONGrid } from '../../src/JSONGrid.js';

describe('diff display', () => {
  it('retains removed values without replacing right-side values', () => {
    const left = { kept: 'before', removed: { label: 'visible' }, list: [1, 2] };
    const right = { kept: 'after', list: [1] };

    expect(buildDiffDisplayData(left, right)).toEqual({
      kept: 'after',
      removed: { label: 'visible' },
      list: [1, 2],
    });
  });

  it('renders and annotates removed leaves', () => {
    const left = { removed: { label: 'visible' } };
    const right = {};
    const container = document.createElement('div');
    new JSONGrid(buildDiffDisplayData(left, right), container).render();

    applyDiffToGrid(container, computePathChanges(left, right));

    const removed = container.querySelector('[data-json-pointer="/removed/label"]');
    expect(removed.textContent).toBe('visible');
    expect(removed.classList.contains('diff-removed')).toBe(true);
  });

  it('records previous values for modified leaves', () => {
    const left = { kept: 'before', nested: { age: 21 }, list: [1, 2] };
    const right = { kept: 'after', nested: { age: 22 }, list: [1, 3] };

    const changes = computePathChanges(left, right);

    expect(changes.modified).toEqual(new Set(['/kept', '/nested/age', '/list/1']));
    expect(changes.before.get('/kept')).toBe('before');
    expect(changes.before.get('/nested/age')).toBe('21');
    expect(changes.before.get('/list/1')).toBe('2');
    expect(changes.before.size).toBe(3);
  });

  it('annotates modified spans with their previous value', () => {
    const left = { kept: 'before' };
    const right = { kept: 'after' };
    const container = document.createElement('div');
    new JSONGrid(buildDiffDisplayData(left, right), container).render();

    applyDiffToGrid(container, computePathChanges(left, right));

    const modified = container.querySelector('[data-json-pointer="/kept"]');
    expect(modified.textContent).toBe('after');
    expect(modified.classList.contains('diff-modified')).toBe(true);
    expect(modified.getAttribute('data-diff-before')).toBe('before');
    expect(modified.getAttribute('title')).toBe('Was: before');
  });
});
it('provides one navigation target for each changed container', () => {
  for (const [left, right] of [[{price:42}, {price:{amount:42}}], [1, []], [[1], [[]]]]) {
    const container = document.createElement('div');
    JSONGrid.resetInstanceCounter();
    new JSONGrid(buildDiffDisplayData(left, right), container).render();
    applyDiffToGrid(container, computePathChanges(left, right));
    expect(container.querySelectorAll('span.diff-modified')).toHaveLength(1);
    expect(container.querySelector('span.diff-modified').title).toMatch(/^Was: /);
  }
});
