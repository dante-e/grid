// Keep only text snapshots for inactive documents. Workers and editors belong
// to the active document and are released on every switch.
export function documentTabs(strip, create, snapshot, restore) {
  let serial = 1;
  let active = { id: serial, title: 'Sample' };
  const tabs = [active];
  let switching = false;

  async function activate(next, closing = false) {
    if (switching || next === active) return;
    switching = true;
    strip.inert = true;
    create.disabled = true;
    if (!closing) Object.assign(active, snapshot());
    active = next;
    draw();
    try {
      await restore(next);
      // The live editor now owns this text.
      delete next.raw;
      delete next.draft;
      delete next.previous;
    } finally {
      switching = false;
      strip.inert = false;
      create.disabled = false;
      draw();
      strip.querySelector('[aria-current]')?.focus({preventScroll:true});
    }
  }

  function close(tab) {
    const current = tab === active ? snapshot() : tab;
    if (current.draft !== current.raw && !confirm('Discard unapplied source changes?')) return;
    const index = tabs.indexOf(tab);
    tabs.splice(index, 1);
    if (tab === active) activate(tabs[Math.min(index, tabs.length - 1)], true);
    else draw();
  }

  function draw() {
    strip.hidden = tabs.length < 2;
    strip.replaceChildren();
    if (strip.hidden) return;
    for (const tab of tabs) {
      const item = document.createElement('div');
      const select = document.createElement('button');
      const remove = document.createElement('button');
      const name = tab.id + ' \u00b7 ' + tab.title;
      select.textContent = select.title = name;
      select.onclick = () => activate(tab);
      if (tab === active) select.setAttribute('aria-current', 'page');
      remove.textContent = '\u00d7';
      remove.setAttribute('aria-label', 'Close ' + name);
      remove.onclick = () => close(tab);
      item.append(select, remove);
      strip.append(item);
    }
    strip.querySelector('[aria-current]').scrollIntoView({block:'nearest', inline:'nearest'});
  }

  create.onclick = () => {
    const tab = { id: ++serial, title: 'Untitled', raw: '', draft: '', open: true, path: [] };
    tabs.push(tab);
    activate(tab);
  };

  return label => {
    active.title = label;
    draw();
  };
}
