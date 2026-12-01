// Makes every <table> in the app usable on phones and tablets without
// touching each page. Works with styles/responsive.css.
//
// For each table it:
//   1. marks the parent with data-rsp-scroll (horizontal scroll) unless an
//      ancestor already scrolls sideways;
//   2. copies header text into each body cell as data-label;
//   3. marks simple, read-only data tables with data-rsp-cards so they show
//      as stacked cards on phones.
//
// Only data-* attributes are added. React leaves attributes it didn't set
// alone, and we never move or wrap nodes, so reconciliation is unaffected.
//
// Opt out per table with <table data-no-cards> (keeps a scrolling table).

const EDITABLE = 'input:not([type="checkbox"]):not([type="radio"]), select, textarea, [contenteditable="true"]';

function headerLabels(table) {
  const headRow = table.tHead && table.tHead.rows[table.tHead.rows.length - 1];
  if (!headRow) return null;
  const labels = [];
  for (const th of headRow.cells) {
    const text = (th.getAttribute('aria-label') || th.textContent || '').replace(/\s+/g, ' ').trim();
    const span = th.colSpan || 1;
    for (let i = 0; i < span; i++) labels.push(text);
  }
  return labels;
}

function hasScrollingAncestor(el) {
  let p = el.parentElement;
  for (let depth = 0; p && depth < 4; depth++, p = p.parentElement) {
    if (p.hasAttribute('data-rsp-scroll')) return true;
    const ox = getComputedStyle(p).overflowX;
    if (ox === 'auto' || ox === 'scroll') return true;
  }
  return false;
}

function processTable(table) {
  const parent = table.parentElement;
  if (!parent) return;

  if (!table.hasAttribute('data-rsp-seen')) {
    table.setAttribute('data-rsp-seen', '');
    if (!hasScrollingAncestor(table)) parent.setAttribute('data-rsp-scroll', '');
  }

  const labels = headerLabels(table);
  const body = table.tBodies[0];
  if (!labels || labels.length < 3 || !body) {
    table.removeAttribute('data-rsp-cards');
    return;
  }

  let cardable = !table.hasAttribute('data-no-cards') && !table.querySelector('tbody ' + EDITABLE);
  for (const tbody of table.tBodies) {
    for (const row of tbody.rows) {
      let col = 0;
      for (const cell of row.cells) {
        if (cell.colSpan > 1 || cell.rowSpan > 1) {
          // Full-width rows (empty states, group headers) are fine; merged
          // cells in the middle of data rows aren't.
          if (row.cells.length > 1) cardable = false;
        }
        const label = labels[col] || '';
        if (cell.getAttribute('data-label') !== label) cell.setAttribute('data-label', label);
        col += cell.colSpan || 1;
      }
    }
  }

  if (cardable) {
    if (!table.hasAttribute('data-rsp-cards')) table.setAttribute('data-rsp-cards', '');
  } else {
    table.removeAttribute('data-rsp-cards');
  }
}

let scheduled = false;
function scan() {
  scheduled = false;
  document.querySelectorAll('table').forEach(processTable);
}
function schedule() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(scan);
}

export function initResponsiveTables() {
  if (typeof window === 'undefined' || typeof MutationObserver === 'undefined') return;
  const observer = new MutationObserver((mutations) => {
    // Our own attribute writes don't trigger this (we only observe childList).
    for (const m of mutations) {
      if (m.addedNodes.length || m.removedNodes.length) { schedule(); return; }
    }
  });
  const start = () => {
    observer.observe(document.body, { childList: true, subtree: true });
    schedule();
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });
}
