import { describe, expect, it, beforeEach } from 'vitest';
import { highlightTextNodes, removeHighlights } from '../../src/search.js';

function makeValueSpan(text) {
  const span = document.createElement('span');
  span.className = 'value string editable';
  span.setAttribute('contenteditable', 'true');
  span.setAttribute('data-json-path', '$.value');
  span.textContent = text;
  return span;
}

describe('highlightTextNodes', () => {
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.innerHTML = '';
    document.body.appendChild(container);
  });

  it('matches case-insensitively and wraps each match in a mark.highlight', () => {
    const span = makeValueSpan('Hello hello HELLO');
    container.appendChild(span);

    const count = highlightTextNodes(span, 'hello');

    expect(count).toBe(3);
    const marks = span.querySelectorAll('mark.highlight');
    expect(marks).toHaveLength(3);
    expect([...marks].map((m) => m.textContent)).toEqual(['Hello', 'hello', 'HELLO']);
    expect(span.textContent).toBe('Hello hello HELLO');
  });

  it('treats regex special characters in the query as literals', () => {
    const specials = ['.', '*', '+', '?', '^', '$', '{', '}', '(', ')', '|', '[', ']', '\\'];
    for (const ch of specials) {
      const text = `before ${ch} after`;
      const span = makeValueSpan(text);
      container.appendChild(span);

      const count = highlightTextNodes(span, ch);

      expect(count, `query ${JSON.stringify(ch)}`).toBe(1);
      const marks = span.querySelectorAll('mark.highlight');
      expect(marks).toHaveLength(1);
      expect(marks[0].textContent).toBe(ch);
      expect(span.textContent).toBe(text);
    }
  });

  it('does not treat . in a query as a regex wildcard', () => {
    const dotSpan = makeValueSpan('a.b');
    const axbSpan = makeValueSpan('axb');
    container.append(dotSpan, axbSpan);

    expect(highlightTextNodes(dotSpan, 'a.b')).toBe(1);
    expect(dotSpan.querySelectorAll('mark.highlight')[0].textContent).toBe('a.b');
    expect(highlightTextNodes(axbSpan, 'a.b')).toBe(0);
    expect(axbSpan.querySelectorAll('mark.highlight')).toHaveLength(0);
  });

  it('handles bracket and parenthesis queries without throwing or mis-matching', () => {
    const span = makeValueSpan('items[0] and fn(x)');
    container.appendChild(span);

    expect(highlightTextNodes(span, '[0]')).toBe(1);
    expect(highlightTextNodes(span, '(x)')).toBe(1);
    expect([...span.querySelectorAll('mark.highlight')].map((m) => m.textContent))
      .toEqual(['[0]', '(x)']);
    expect(span.textContent).toBe('items[0] and fn(x)');
  });

  it('XSS regression: HTML tags in values stay plain text and create no elements', () => {
    const payloads = [
      '<img src=x onerror="window.__xss=1">',
      '<script>alert(1)</script>',
    ];

    for (const payload of payloads) {
      const span = makeValueSpan(payload);
      container.appendChild(span);

      const count = highlightTextNodes(span, 'img');
      const count2 = highlightTextNodes(span, 'script');
      const count3 = highlightTextNodes(span, 'onerror');

      expect(count + count2 + count3).toBeGreaterThan(0);
      expect(span.querySelector('img')).toBeNull();
      expect(span.querySelector('script')).toBeNull();
      expect(container.querySelector('img')).toBeNull();
      expect(container.querySelector('script')).toBeNull();
      expect(span.textContent).toBe(payload);
      expect(window.__xss).toBeUndefined();
    }
  });

  it('XSS regression: highlighting a tag-like query does not inject markup', () => {
    const payload = '<img src=x onerror="window.__xss=1">';
    const span = makeValueSpan(payload);
    container.appendChild(span);

    expect(highlightTextNodes(span, '<img')).toBe(1);
    const marks = span.querySelectorAll('mark.highlight');
    expect(marks).toHaveLength(1);
    expect(marks[0].textContent).toBe('<img');
    expect(span.querySelector('img')).toBeNull();
    expect(span.textContent).toBe(payload);
  });

  it('highlights text inside nested elements', () => {
    const span = makeValueSpan('');
    const bold = document.createElement('b');
    bold.textContent = 'find me';
    span.appendChild(bold);
    container.appendChild(span);

    expect(highlightTextNodes(span, 'me')).toBe(1);
    expect(bold.querySelectorAll('mark.highlight')).toHaveLength(1);
  });

  it('returns 0 and leaves DOM untouched for empty or non-matching queries', () => {
    const span = makeValueSpan('plain text');
    container.appendChild(span);
    const before = span.innerHTML;

    expect(highlightTextNodes(span, '')).toBe(0);
    expect(highlightTextNodes(span, 'missing')).toBe(0);
    expect(span.innerHTML).toBe(before);
  });

  it('does not create nested marks when called twice', () => {
    const span = makeValueSpan('foo foo');
    container.appendChild(span);

    expect(highlightTextNodes(span, 'foo')).toBe(2);
    expect(highlightTextNodes(span, 'foo')).toBe(0);
    expect(span.querySelectorAll('mark.highlight')).toHaveLength(2);
    expect(span.querySelectorAll('mark.highlight mark')).toHaveLength(0);
  });
});

describe('removeHighlights', () => {
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.innerHTML = '';
    document.body.appendChild(container);
  });

  it('restores exact text content and leaves no marks or wrapper spans', () => {
    const original = 'Foo bar foo Baz foo';
    const span = makeValueSpan(original);
    container.appendChild(span);

    highlightTextNodes(span, 'foo');
    expect(span.querySelectorAll('mark.highlight').length).toBe(3);

    removeHighlights(container);

    expect(span.querySelectorAll('mark').length).toBe(0);
    expect(span.children.length).toBe(0);
    expect(span.textContent).toBe(original);
    expect(span.childNodes.length).toBe(1);
    expect(span.childNodes[0].nodeType).toBe(Node.TEXT_NODE);
  });

  it('restores highlights that have the highlight-active class', () => {
    const original = 'alpha beta alpha';
    const span = makeValueSpan(original);
    container.appendChild(span);

    highlightTextNodes(span, 'alpha');
    span.querySelector('mark.highlight').classList.add('highlight-active');

    removeHighlights(container);

    expect(container.querySelectorAll('mark').length).toBe(0);
    expect(span.children.length).toBe(0);
    expect(span.textContent).toBe(original);
  });

  it('preserves non-highlight child elements while removing marks', () => {
    const span = makeValueSpan('');
    const bold = document.createElement('b');
    bold.textContent = 'bold match';
    span.appendChild(bold);
    container.appendChild(span);

    highlightTextNodes(span, 'match');
    removeHighlights(container);

    expect(span.querySelectorAll('mark').length).toBe(0);
    expect(span.querySelectorAll('span').length).toBe(0);
    expect(span.querySelector('b')).toBe(bold);
    expect(bold.children.length).toBe(0);
    expect(span.textContent).toBe('bold match');
  });

  it('is a no-op when there are no highlights', () => {
    const span = makeValueSpan('untouched');
    container.appendChild(span);

    removeHighlights(container);

    expect(span.children.length).toBe(0);
    expect(span.textContent).toBe('untouched');
    expect(span.childNodes.length).toBe(1);
  });

  it('restores XSS payload text exactly after highlight and unwrap', () => {
    const payload = '<img src=x onerror="window.__xss=1">';
    const span = makeValueSpan(payload);
    container.appendChild(span);

    highlightTextNodes(span, 'img');
    removeHighlights(container);

    expect(span.textContent).toBe(payload);
    expect(span.children.length).toBe(0);
    expect(span.querySelector('img')).toBeNull();
    expect(window.__xss).toBeUndefined();
  });
});
