import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DOMHelper } from '../../src/DOMHelper.js';
import { JSONGrid } from '../../src/JSONGrid.js';
import { state, resetPathState, setCurrentData } from '../../src/state.js';

describe('JSONGrid', () => {
  beforeEach(() => {
    JSONGrid.resetInstanceCounter();
    resetPathState();
    setCurrentData(null);
    document.getElementById('json-path-display')?.remove();
  });

  afterEach(() => {
    resetPathState();
    setCurrentData(null);
    document.getElementById('json-path-display')?.remove();
  });

  it('renders object and array values with canonical paths', () => {
    const container = document.createElement('div');
    new JSONGrid({ users: [{ 'display.name': 'Ada' }] }, container).render();

    const value = container.querySelector('[data-json-pointer="/users/0/display.name"]');
    expect(value.textContent).toBe('Ada');
    expect(value.dataset.jsonPath).toBe('x.users[0]["display.name"]');
  });

  it('renders primitive roots', () => {
    const container = document.createElement('div');
    new JSONGrid(false, container).render();

    expect(container.querySelector('[data-json-pointer=""]')?.textContent).toBe('false');
  });

  it.each([
    ['null', 'string', null],
    ['true', 'string', true],
    ['42', 'number', 42],
    ['plain text', 'string', 'plain text'],
  ])('parses %s using a %s hint', (raw, hint, expected) => {
    expect(JSONGrid.parseTypedValue(raw, hint)).toBe(expected);
  });

  it('keeps array index cells non-editable while value cells are editable', () => {
    const container = document.createElement('div');
    new JSONGrid([{ name: 'Ada' }], container).render();

    const indexCell = container.querySelector('[data-row-index="true"]');
    expect(indexCell).not.toBeNull();
    expect(indexCell.getAttribute('contenteditable')).toBeNull();

    const valueCell = container.querySelector('[data-json-pointer="/0/name"]');
    expect(valueCell).not.toBeNull();
    expect(valueCell.getAttribute('contenteditable')).toBe('true');
  });

  it.each([
    ['abc', 'number', 'abc'],
    ['02138', 'string', '02138'],
    ['007', 'string', '007'],
    ['', 'number', ''],
  ])('parses %s using a %s hint safely', (raw, hint, expected) => {
    expect(JSONGrid.parseTypedValue(raw, hint)).toBe(expected);
  });

  it('immutably updates nested objects and arrays', () => {
    const root = { users: [{ name: 'Ada', tags: ['math'] }] };
    const updated = JSONGrid.setValueAtPath(root, ['users', 0, 'name'], 'Grace');

    expect(updated).toEqual({ users: [{ name: 'Grace', tags: ['math'] }] });
    expect(root).toEqual({ users: [{ name: 'Ada', tags: ['math'] }] });
    expect(updated).not.toBe(root);
    expect(updated.users).not.toBe(root.users);
    expect(updated.users[0]).not.toBe(root.users[0]);

    const arrayRoot = [1, { deep: [2, 3] }];
    const updatedArray = JSONGrid.setValueAtPath(arrayRoot, [1, 'deep', 0], 99);
    expect(updatedArray).toEqual([1, { deep: [99, 3] }]);
    expect(arrayRoot).toEqual([1, { deep: [2, 3] }]);
    expect(updatedArray).not.toBe(arrayRoot);
  });

  it('toggles nested tables through their expander', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    new JSONGrid({ nested: { value: 1 } }, container).render();
    const expander = container.querySelector('.expander');
    const target = document.getElementById(
      expander.getAttribute(DOMHelper.EXPANDER_TARGET_ATTRIBUTE)
    );

    expect(target.classList.contains(DOMHelper.TABLE_SHRINKED_CLASSNAME)).toBe(true);
    expander.click();
    expect(target.classList.contains(DOMHelper.TABLE_SHRINKED_CLASSNAME)).toBe(false);
    expect(expander.querySelector('.expander-toggle').textContent).toBe('[-]');
    container.remove();
  });

  it('updates and locks the path display through delegated listeners', () => {
    const pathDisplay = document.createElement('div');
    pathDisplay.id = 'json-path-display';
    document.body.appendChild(pathDisplay);
    const container = document.createElement('div');
    document.body.appendChild(container);
    new JSONGrid({ a: 1, b: 'two' }, container).render();

    const spanA = container.querySelector('[data-json-pointer="/a"]');
    const tdA = spanA.closest('td');
    const spanB = container.querySelector('[data-json-pointer="/b"]');
    const tdB = spanB.closest('td');

    tdA.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    expect(tdA.classList.contains('cell-hover')).toBe(true);
    expect(pathDisplay.textContent).toBe('x.a');

    tdA.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
    expect(tdA.classList.contains('cell-hover')).toBe(false);

    tdA.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(state.lockedCell).toBe(tdA);
    expect(state.pathLocked).toBe(true);
    expect(tdA.classList.contains('cell-locked')).toBe(true);
    expect(pathDisplay.textContent).toBe('x.a');

    tdB.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    expect(pathDisplay.textContent).toBe('x.a');

    tdA.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(state.lockedCell).toBeNull();
    expect(state.pathLocked).toBe(false);
    expect(tdA.classList.contains('cell-locked')).toBe(false);
    expect(pathDisplay.textContent).toBe('Hover over a value to see its path');

    container.remove();
    pathDisplay.remove();
  });

  it('does not duplicate onDataChange callbacks when re-rendering the same container', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const onDataChange = vi.fn();
    setCurrentData({ a: 1 });

    new JSONGrid({ a: 1 }, container, [], onDataChange).render();
    new JSONGrid({ a: 1 }, container, [], onDataChange).render();

    const span = container.querySelector('[data-json-pointer="/a"]');
    span.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    span.textContent = '2';
    span.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));

    expect(onDataChange).toHaveBeenCalledTimes(1);
    expect(onDataChange).toHaveBeenCalledWith({ a: 2 });
    container.remove();
  });

  it('commits an inline edit on Enter', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const onDataChange = vi.fn();
    setCurrentData({ a: 1 });
    new JSONGrid({ a: 1 }, container, [], onDataChange).render();

    const span = container.querySelector('[data-json-pointer="/a"]');
    span.focus();
    span.textContent = '42';
    span.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(span.textContent).toBe('42');
    expect(span.dataset.valueType).toBe('number');
    expect(span.classList.contains('editable')).toBe(true);
    expect(onDataChange).toHaveBeenCalledTimes(1);
    expect(onDataChange).toHaveBeenCalledWith({ a: 42 });
    container.remove();
  });

  it('reverts an inline edit on Escape', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const onDataChange = vi.fn();
    setCurrentData({ a: 1 });
    new JSONGrid({ a: 1 }, container, [], onDataChange).render();

    const span = container.querySelector('[data-json-pointer="/a"]');
    span.focus();
    span.textContent = '99';
    span.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(span.textContent).toBe('1');
    expect(onDataChange).not.toHaveBeenCalled();
    container.remove();
  });
});