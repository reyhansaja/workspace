// Kerangka tampilan: navigasi antar halaman, notifikasi, urungkan, dan dialog.

import { $, $$ } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { state } from '../core/store.js';

const VIEW_KEYS = {
  dashboardView: 'nav.dashboard',
  ganttView: 'nav.schedule',
  projectsView: 'nav.projects',
  tasksView: 'nav.tasks',
  registerView: 'nav.documents',
  notesView: 'nav.notes',
  doneView: 'nav.done',
};

const renderers = new Map();

export const registerView = (id, render) => renderers.set(id, render);

export const activeView = () => $$('.view').find((view) => view.classList.contains('active'))?.id || 'dashboardView';

export function showView(id) {
  if (!VIEW_KEYS[id]) return;
  if (!$(id)?.classList.contains('active')) window.scrollTo(0, 0);

  $$('.view').forEach((view) => view.classList.toggle('active', view.id === id));
  $$('.navbtn').forEach((button) => {
    const active = button.dataset.view === id;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });

  const name = $('pageName');
  if (name) name.textContent = t(VIEW_KEYS[id]);

  setMenu(false);
  renderers.get(id)?.();
  $$(`.navbtn[data-view="${id}"]`).forEach((button) => button.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
}

/** Render ulang halaman aktif setelah data atau bahasa berubah. */
export function refresh() {
  renderers.get(activeView())?.();
  updateCounts();
}

export function updateCounts() {
  const open = state.tasks.filter((task) => task.status !== 'Done').length;
  setText('navTaskCount', open);
  setText('navDoneCount', state.tasks.length - open);
  setText('navNotesCount', state.notes.length);
}

const setText = (id, value) => {
  const el = $(id);
  if (el) el.textContent = value;
};

export function setMenu(open) {
  const nav = $('mainNav');
  const button = $('menuSwitch');
  if (nav) nav.classList.toggle('menu-open', open);
  if (button) button.setAttribute('aria-expanded', String(open));
}

let toastTimer;
export function toast(message) {
  const el = $('toast');
  if (!el) return;
  el.textContent = '✓ ' + message;
  el.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('visible'), 3000);
}

let undoAction = null;
let undoTimer;

export function offerUndo(message, action) {
  undoAction = action;
  setText('undoMessage', message);
  $('undoBanner')?.classList.remove('hidden');
  clearTimeout(undoTimer);
  undoTimer = setTimeout(hideUndo, 8000);
}

export function hideUndo() {
  undoAction = null;
  $('undoBanner')?.classList.add('hidden');
}

export function runUndo() {
  const action = undoAction;
  hideUndo();
  if (!action) return;
  action();
  toast(t('undo.done'));
}

export function openDialog(id) {
  const dialog = $(id);
  if (dialog && !dialog.open) dialog.showModal();
}

export function closeDialog(id) {
  const dialog = $(id);
  if (dialog?.open) dialog.close();
}

export const askConfirm = (message) => window.confirm(message);
