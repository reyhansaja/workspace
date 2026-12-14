// Halaman Dokumen: rekap lampiran semua tugas, dikelompokkan per tugas.

import { $, esc } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { DOC_PURPOSES, purposeLabel, statusLabel } from '../core/format.js';
import { saveRegisterMode, state } from '../core/store.js';
import { documentRows } from '../core/model.js';
import { openAttachments } from './attachments.js';
import { openTaskDialog } from './tasks.js';
import { showView, toast } from '../ui/shell.js';

export function initRegister() {
  $('docFilter').insertAdjacentHTML('beforeend', DOC_PURPOSES.map((purpose) => `<option value="${purpose}">${esc(purposeLabel(purpose))}</option>`).join(''));

  $('docQuery').addEventListener('input', renderRegister);
  $('docFilter').addEventListener('change', renderRegister);

  $('registerModes').addEventListener('click', (event) => {
    const mode = event.target.closest('[data-mode]');
    if (!mode) return;
    saveRegisterMode(mode.dataset.mode);
    renderRegister();
  });

  $('docUploadBtn').addEventListener('click', () => {
    const taskId = $('docUploadTarget').value;
    if (!taskId) {
      toast(t('docs.pickTask'));
      return;
    }
    openAttachments(taskId);
  });

  $('registerResult').addEventListener('click', (event) => {
    const edit = event.target.closest('[data-edit-task]');
    if (edit) openTaskDialog(edit.dataset.editTask);
  });
}

export function openRegisterFor(purpose = '') {
  showView('registerView');
  $('docFilter').value = purpose || '';
  renderRegister();
}

export function renderRegister() {
  const query = ($('docQuery').value || '').trim().toLowerCase();
  const purpose = $('docFilter').value;

  $('registerModes').querySelectorAll('button[data-mode]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.mode === state.registerMode));
  });

  fillUploadTargets();

  const rows = documentRows(state.tasks, state.folders)
    .filter((row) => !purpose || row.file.purpose === purpose)
    .filter((row) => !query || [row.file.name, row.folder, row.project, ...row.path.map((part) => part.name)].join(' ').toLowerCase().includes(query));

  const target = $('registerResult');

  if (!rows.length) {
    target.innerHTML = query || purpose
      ? `<div class="empty"><strong>${esc(t('docs.emptyFiltered'))}</strong><button type="button" class="small" data-reset-register>${esc(t('common.resetFilter'))}</button></div>`
      : `<div class="empty"><strong>${esc(t('docs.empty'))}</strong>${esc(t('docs.emptyHint'))}</div>`;
    target.querySelector('[data-reset-register]')?.addEventListener('click', () => openRegisterFor(''));
    return;
  }

  const groups = new Map();
  rows.forEach((row) => {
    if (!groups.has(row.taskId)) groups.set(row.taskId, []);
    groups.get(row.taskId).push(row);
  });

  const sections = [...groups.values()]
    .sort((a, b) => a[0].folder.localeCompare(b[0].folder) || a[0].project.localeCompare(b[0].project) || a[0].path[0].name.localeCompare(b[0].path[0].name))
    .map(registerSection);

  target.innerHTML = `<div class="register-total">${esc(t('docs.total', { documents: rows.length, tasks: groups.size }))}</div>
    <div class="reg-tree" data-layout="${state.registerMode}">${sections.join('')}</div>`;
}

function fillUploadTargets() {
  const select = $('docUploadTarget');
  const current = select.value;
  const options = state.tasks.map((task) => `<option value="${esc(task.id)}">${esc(task.title)}${task.project ? ' · ' + esc(task.project) : ''}</option>`);

  select.innerHTML = (state.tasks.length ? '' : `<option value="">${esc(t('docs.noTasks'))}</option>`) + options.join('');
  if ([...select.options].some((option) => option.value === current)) select.value = current;
}

function registerSection(files) {
  const work = files[0];
  const sorted = [...files].sort((a, b) => a.path.slice(1).map((part) => part.name).join('/').localeCompare(b.path.slice(1).map((part) => part.name).join('/'))
    || a.file.name.localeCompare(b.file.name));

  return `<section class="reg-section reg-work">
    <div class="reg-work-head">
      <div>
        <div class="reg-context"><span>${esc(t('common.folder'))} <b>${esc(work.folder)}</b></span><span>${esc(t('common.project'))} <b>${esc(work.project)}</b></span></div>
        <div class="reg-caption">${esc(t('docs.mainTask'))}</div>
        <h3>${esc(work.path[0].name)}</h3>
        <div class="reg-work-status">${esc(statusLabel(work.taskStatus))} · ${esc(t('docs.count', { n: files.length }))}</div>
      </div>
      <button type="button" data-edit-task="${esc(work.taskId)}">${esc(t('docs.openTask'))}</button>
    </div>
    <div class="reg-files">${sorted.map(fileRow).join('')}</div>
  </section>`;
}

function fileRow(row) {
  const file = row.file;
  const type = file.kind === 'link' ? t('docs.link') : (file.name.match(/\.([a-z0-9]{1,8})$/i)?.[1] || t('docs.file')).toUpperCase();
  const location = row.path.slice(1).length
    ? row.path.slice(1).map((part) => esc(part.name)).join(' <span aria-hidden="true">›</span> ')
    : esc(t('docs.onTask'));

  return `<button type="button" class="reg-file" data-attachments-task="${esc(row.taskId)}" data-attachments-node="${esc(row.nodeId)}" title="${esc(t('docs.openTitle', { name: file.name }))}">
    <span class="reg-type" aria-hidden="true">${esc(type)}</span>
    <span class="reg-file-info">
      <strong>${esc(file.name)}</strong>
      <span class="reg-position"><b>${esc(t('docs.location'))}</b>${location}</span>
    </span>
    <small>${esc(purposeLabel(file.purpose))}</small>
  </button>`;
}
