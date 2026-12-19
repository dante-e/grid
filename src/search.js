function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function highlightTextNodes(element, query) {
  if (!element) return 0;
  const q = String(query ?? '');
  if (!q) return 0;

  const doc = element.ownerDocument ?? document;
  const regex = new RegExp(escapeRegExp(q), 'gi');
  const walker = doc.createTreeWalker(element, NodeFilter.SHOW_TEXT, null);
  const textNodes = [];
  while (walker.nextNode()) {
    textNodes.push(walker.currentNode);
  }

  let count = 0;
  for (const node of textNodes) {
    if (node.parentElement?.closest('mark.highlight')) continue;
    const text = node.textContent ?? '';
    if (!text.trim()) continue;

    regex.lastIndex = 0;
    if (!regex.test(text)) continue;
    regex.lastIndex = 0;

    const frag = doc.createDocumentFragment();
    let last = 0;
    let match;
    while ((match = regex.exec(text)) !== null) {
      if (match[0].length === 0) {
        regex.lastIndex++;
        continue;
      }
      if (match.index > last) {
        frag.appendChild(doc.createTextNode(text.slice(last, match.index)));
      }
      const mark = doc.createElement('mark');
      mark.className = 'highlight';
      mark.textContent = match[0];
      frag.appendChild(mark);
      count++;
      last = match.index + match[0].length;
    }
    if (last < text.length) {
      frag.appendChild(doc.createTextNode(text.slice(last)));
    }
    node.parentNode.replaceChild(frag, node);
  }
  return count;
}

export function removeHighlights(container) {
  if (!container) return;
  const parents = new Set();
  container.querySelectorAll('mark.highlight').forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    parent.replaceChild((mark.ownerDocument ?? document).createTextNode(mark.textContent ?? ''), mark);
    parents.add(parent);
  });
  parents.forEach((parent) => parent.normalize());
}
