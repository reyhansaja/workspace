// Pembantu DOM: pencarian elemen, escape HTML, id unik, delegasi event.

export const $ = (id) => document.getElementById(id);

export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const esc = (value = '') => String(value).replace(/[&<>"']/g, (c) => ESCAPES[c]);

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

/**
 * Satu listener per kontainer; aksi dibaca dari atribut data-action.
 * Menghindari handler inline dan variabel global.
 */
export function bindActions(root, handlers, event = 'click') {
  if (!root) return;
  root.addEventListener(event, (e) => {
    const target = e.target.closest('[data-action]');
    if (!target || !root.contains(target)) return;
    const handler = handlers[target.dataset.action];
    if (!handler) return;
    e.preventDefault();
    handler(target, e);
  });
}

/** Path node sub-tugas (array indeks) <-> atribut data-path ("0.1.2"). */
export const pathToString = (path) => path.join('.');
export const stringToPath = (value) => String(value || '').split('.').filter(Boolean).map(Number);
