// Kerangka tampilan: navigasi antar halaman, notifikasi, urungkan, dan dialog.

import { $, $$ } from '../core/dom.js';
import { state } from '../core/store.js';

const TITLES = {
  dashboardView: 'Dashboard',
  ganttView: 'Jadwal',
  projectsView: 'Proyek',
  tasksView: 'Tugas',
  registerView: 'Dokumen',
  notesView: 'Catatan',
  doneView: 'Selesai',
};

const renderers = new Map();

export const registerView = (id, render) => renderers.set(id, render);

export const activeView = () => $$('.view').find((view) => view.classList.contains('active'))?.id || 'dashboardView';

export function showView(id) {
  if (!TITLES[id]) return;
  if (!$(id)?.classList.contains('active')) window.scrollTo(0, 0);

  $$('.view').forEach((view) => view.classList.toggle('active', view.id === id));
  $$('.navbtn').forEach((button) => {
    const active = button.dataset.view === id;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });

  const name = $('pageName');
  if (name) name.textContent = TITLES[id];

  setMenu(false);
  renderers.get(id)?.();
  $$(`.navbtn[data-view="${id}"]`).forEach((button) => button.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
}

/** Render ulang halaman aktif setelah data berubah. */
export function refresh() {
  renderers.get(activeView())?.();
  updateCounts();
}

export function updateCounts() {
  const open = state.tasks.filter((task) => task.status !== 'Done').length;
  const done = state.tasks.length - open;
  setText('navTaskCount', open);
  setText('navDoneCount', done);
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
  const banner = $('undoBanner');
  setText('undoMessage', message);
  if (banner) banner.classList.remove('hidden');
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
  toast('Perubahan dibatalkan');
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
