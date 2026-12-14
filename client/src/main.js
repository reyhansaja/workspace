// Titik masuk aplikasi: muat data & bahasa, pasang halaman, sambungkan aksi global.

import { $, $$, bindActions } from './core/dom.js';
import { initLang, setLang } from './core/i18n.js';
import { dismissDemo, load, state, subscribe } from './core/store.js';
import { loadSession } from './core/api.js';
import { hideUndo, openDialog, refresh, registerView, runUndo, setMenu, showView, updateCounts } from './ui/shell.js';
import { initDashboard, renderDashboard } from './views/dashboard.js';
import { focusTaskSearch, initTasks, openTaskDialog, renderDone, renderTasks, resetFilters } from './views/tasks.js';
import { initProjects, renderProjects } from './views/projects.js';
import { initGantt, renderGantt } from './views/gantt.js';
import { initRegister, renderRegister } from './views/register.js';
import { initNotes, openNoteDialog, renderNotes } from './views/notes.js';
import { initFolders, openFolderDialog } from './views/folders.js';
import { initAttachments } from './views/attachments.js';
import { initAuth, restoreSession, updateUserUI } from './views/auth.js';

function boot() {
  initLang();
  load();
  loadSession();

  registerView('dashboardView', renderDashboard);
  registerView('tasksView', renderTasks);
  registerView('doneView', renderDone);
  registerView('projectsView', renderProjects);
  registerView('ganttView', renderGantt);
  registerView('registerView', renderRegister);
  registerView('notesView', renderNotes);

  initDashboard();
  initTasks();
  initProjects();
  initGantt();
  initRegister();
  initNotes();
  initFolders();
  initAttachments();
  initAuth();

  subscribe(refresh);
  wireChrome();

  updateCounts();
  showView('dashboardView');
  afterLanguageChange();
  restoreSession();
}

/** Terapkan ulang semua teks dinamis setelah bahasa berganti. */
function afterLanguageChange() {
  updateUserUI();
  refresh();
  $('todayLabel').textContent = new Date().toLocaleDateString(
    document.documentElement.lang === 'id' ? 'id-ID' : 'en-US',
    { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
  );
  if (state.demo) $('demoNotice').classList.remove('hidden');
}

function wireChrome() {
  // Navigasi: satu listener untuk semua tombol ber-atribut data-view.
  document.addEventListener('click', (event) => {
    const target = event.target.closest('[data-view]');
    if (target) showView(target.dataset.view);

    const closer = event.target.closest('[data-close]');
    if (closer) closer.closest('dialog')?.close();
  });

  bindActions(document, {
    'new-task': () => openTaskDialog(),
    'new-note': () => openNoteDialog(),
    'manage-folders': () => openFolderDialog(),
    'open-register': () => showView('registerView'),
    'reset-filters': () => resetFilters(),
  });

  $('newTaskBtn').addEventListener('click', () => openTaskDialog());
  $('helpBtn').addEventListener('click', () => openDialog('helpDialog'));
  $('menuSwitch').addEventListener('click', () => setMenu($('menuSwitch').getAttribute('aria-expanded') !== 'true'));
  $('undoBtn').addEventListener('click', runUndo);
  $('undoDismiss').addEventListener('click', hideUndo);

  $('dismissDemo').addEventListener('click', () => {
    dismissDemo();
    $('demoNotice').classList.add('hidden');
  });

  $('langSwitch').addEventListener('click', (event) => {
    const button = event.target.closest('[data-lang]');
    if (button && button.dataset.lang !== document.documentElement.lang) {
      setLang(button.dataset.lang);
      afterLanguageChange();
    }
  });

  // Klik di luar dialog menutupnya, kecuali dialog login.
  $$('dialog').forEach((dialog) => {
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog && dialog.id !== 'loginDialog') dialog.close();
    });
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && $('mainNav').classList.contains('menu-open')) {
      setMenu(false);
      $('menuSwitch').focus();
      return;
    }
    if (!event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === 'n') {
      event.preventDefault();
      openTaskDialog();
    }
    if (key === 'f') {
      event.preventDefault();
      focusTaskSearch();
    }
  });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
