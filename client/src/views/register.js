// Halaman Dokumen: rekap lampiran semua tugas, dikelompokkan per tugas.

import { $, esc } from '../core/dom.js';
import { DOC_PURPOSES, purposeLabel, statusLabel } from '../core/format.js';
import { saveRegisterMode, state } from '../core/store.js';
import { documentRows } from '../core/model.js';
import { openAttachments } from './attachments.js';
import { openTaskDialog } from './tasks.js';
import { showView, toast } from '../ui/shell.js';

export function initRegister() {
  $('docFilter').insertAdjacentHTML('beforeend', DOC_PURPOSES.map((purpose) => `<option value="${purpose}">${purposeLabel(purpose)}</option>`).join(''));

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
      toast('Pilih tugas tujuan unggahan terlebih dahulu.');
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
      ? '<div class="empty"><strong>Tidak ada dokumen yang cocok.</strong><button type="button" class="small" data-reset-register>Reset filter</button></div>'
      : '<div class="empty"><strong>Belum ada dokumen.</strong>Pilih tugas di atas lalu klik “Unggah dokumen”, atau tambahkan lampiran dari kartu tugas.</div>';
    target.querySelector('[data-reset-register]')?.addEventListener('click', () => openRegisterFor(''));
    return;
  }

  const groups = new Map();
  rows.forEach((row) => {
    if (!groups.has(row.taskId)) groups.set(row.taskId, []);
    groups.get(row.taskId).push(row);
  });

  const sections = [...groups.values()]
    .sort((a, b) => a[0].folder.localeCompare(b[0].folder, 'id') || a[0].project.localeCompare(b[0].project, 'id') || a[0].path[0].name.localeCompare(b[0].path[0].name, 'id'))
    .map(registerSection);

  target.innerHTML = `<div class="register-total">${rows.length} dokumen · ${groups.size} tugas</div>
    <div class="reg-tree" data-layout="${state.registerMode}">${sections.join('')}</div>`;
}

function fillUploadTargets() {
  const select = $('docUploadTarget');
  const current = select.value;
  const options = state.tasks.map((task) => `<option value="${esc(task.id)}">${esc(task.title)}${task.project ? ' · ' + esc(task.project) : ''}</option>`);

  select.innerHTML = (state.tasks.length ? '' : '<option value="">Belum ada tugas</option>') + options.join('');
  if ([...select.options].some((option) => option.value === current)) select.value = current;
}

function registerSection(files) {
  const work = files[0];
  const sorted = [...files].sort((a, b) => a.path.slice(1).map((part) => part.name).join('/').localeCompare(b.path.slice(1).map((part) => part.name).join('/'), 'id')
    || a.file.name.localeCompare(b.file.name, 'id'));

  return `<section class="reg-section reg-work">
    <div class="reg-work-head">
      <div>
        <div class="reg-context"><span>Folder <b>${esc(work.folder)}</b></span><span>Proyek <b>${esc(work.project)}</b></span></div>
        <div class="reg-caption">Tugas utama</div>
        <h3>${esc(work.path[0].name)}</h3>
        <div class="reg-work-status">${esc(statusLabel(work.taskStatus))} · ${files.length} dokumen</div>
      </div>
      <button type="button" data-edit-task="${esc(work.taskId)}">Buka tugas</button>
    </div>
    <div class="reg-files">${sorted.map(fileRow).join('')}</div>
  </section>`;
}

function fileRow(row) {
  const file = row.file;
  const type = file.kind === 'link' ? 'TAUTAN' : (file.name.match(/\.([a-z0-9]{1,8})$/i)?.[1] || 'BERKAS').toUpperCase();
  const location = row.path.slice(1).length
    ? row.path.slice(1).map((part) => esc(part.name)).join(' <span aria-hidden="true">›</span> ')
    : 'Langsung pada tugas utama';

  return `<button type="button" class="reg-file" data-attachments-task="${esc(row.taskId)}" data-attachments-node="${esc(row.nodeId)}" title="Buka lampiran ${esc(file.name)}">
    <span class="reg-type" aria-hidden="true">${esc(type)}</span>
    <span class="reg-file-info">
      <strong>${esc(file.name)}</strong>
      <span class="reg-position"><b>Lokasi lampiran</b>${location}</span>
    </span>
    <small>${esc(purposeLabel(file.purpose))}</small>
  </button>`;
}
