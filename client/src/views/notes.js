// Catatan rapat / keputusan. Disimpan di browser, terpisah dari tugas.

import { $, esc, uid } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { stamp } from '../core/format.js';
import { findFolder, save, state } from '../core/store.js';
import { collectProjects } from '../core/model.js';
import { askConfirm, closeDialog, openDialog, toast } from '../ui/shell.js';
import { apiRequest, bestEffort, session } from '../core/api.js';

export function initNotes() {
  $('noteSearch').addEventListener('input', renderNotes);
  $('noteFolderFilter').addEventListener('change', renderNotes);
  $('noteForm').addEventListener('submit', saveNote);
  $('notesList').addEventListener('click', onListClick);
}

export function openNoteDialog(noteId = null) {
  const note = noteId ? state.notes.find((item) => String(item.id) === String(noteId)) : null;

  $('noteForm').reset();
  $('noteId').value = note ? note.id : '';
  $('noteDialogTitle').textContent = t(note ? 'notes.dialog.edit' : 'notes.dialog.new');
  fillFolderOptions();
  fillProjectOptions();

  if (note) {
    $('noteTitle').value = note.title;
    $('noteFolder').value = note.folderId || '';
    $('noteProject').value = note.project || '';
    $('noteBody').value = note.body;
  }

  openDialog('noteDialog');
  $('noteTitle').focus();
}

export function renderNotes() {
  fillFolderFilter();

  const query = ($('noteSearch').value || '').trim().toLowerCase();
  const folderId = $('noteFolderFilter').value;

  const list = state.notes
    .filter((note) => folderId === 'all' || (note.folderId || '') === folderId)
    .filter((note) => !query || [note.title, note.body, note.project].join(' ').toLowerCase().includes(query))
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));

  $('notesList').innerHTML = list.length
    ? list.map(noteCard).join('')
    : `<div class="empty"><strong>${esc(t('notes.empty'))}</strong>${esc(t('notes.emptyHint'))}</div>`;
}

function noteCard(note) {
  return `<article class="note-card">
    <div class="note-card-head">
      <div class="grow">
        <h3>${esc(note.title)}</h3>
        <div class="note-meta">${esc(findFolder(note.folderId)?.name || t('notes.general'))}${note.project ? ' · ' + esc(note.project) : ''} · ${esc(t('notes.updated', { when: note.updatedAt || '—' }))}</div>
      </div>
    </div>
    <div class="note-body">${esc(note.body)}</div>
    <div class="actions">
      <button type="button" class="small" data-edit-note="${esc(note.id)}">${esc(t('common.edit'))}</button>
      <button type="button" class="small" data-delete-note="${esc(note.id)}">${esc(t('common.delete'))}</button>
    </div>
  </article>`;
}

function fillFolderOptions() {
  $('noteFolder').innerHTML = `<option value="">${esc(t('notes.form.folderNone'))}</option>`
    + state.folders.map((folder) => `<option value="${esc(folder.id)}">${esc(folder.name)}</option>`).join('');
}

function fillProjectOptions() {
  const projects = collectProjects(state.projects, state.tasks);
  $('noteProject').innerHTML = `<option value="">${esc(t('notes.form.projectNone'))}</option>`
    + projects.map((project) => `<option value="${esc(project.name)}">${esc(project.name)}</option>`).join('');
}

function fillFolderFilter() {
  const select = $('noteFolderFilter');
  const current = select.value || 'all';
  select.innerHTML = `<option value="all">${esc(t('notes.filterAll'))}</option>`
    + state.folders.map((folder) => `<option value="${esc(folder.id)}">${esc(folder.name)}</option>`).join('');
  select.value = [...select.options].some((option) => option.value === current) ? current : 'all';
}

function onListClick(event) {
  const edit = event.target.closest('[data-edit-note]');
  if (edit) {
    openNoteDialog(edit.dataset.editNote);
    return;
  }

  const remove = event.target.closest('[data-delete-note]');
  if (remove) deleteNote(remove.dataset.deleteNote);
}

function saveNote(event) {
  event.preventDefault();

  const title = $('noteTitle').value.trim();
  const body = $('noteBody').value.trim();
  if (!title || !body) {
    toast(t('notes.err.required'));
    return;
  }

  const id = $('noteId').value || uid();
  const existing = state.notes.find((note) => String(note.id) === String(id));
  const note = {
    id,
    title,
    body,
    folderId: $('noteFolder').value,
    project: $('noteProject').value,
    createdAt: existing?.createdAt || stamp(),
    updatedAt: stamp(),
  };

  if (existing) state.notes = state.notes.map((item) => (String(item.id) === String(id) ? note : item));
  else state.notes.unshift(note);

  save();
  closeDialog('noteDialog');
  toast(t(existing ? 'notes.updatedMsg' : 'notes.saved'));

  if (session.token) {
    const payload = { title, body, folderId: note.folderId || null, projectId: null, category: note.project || 'General' };
    bestEffort(existing
      ? apiRequest('/workspace/notes/' + id, 'PUT', payload)
      : apiRequest('/workspace/notes', 'POST', payload));
  }
}

function deleteNote(id) {
  const note = state.notes.find((item) => String(item.id) === String(id));
  if (!note || !askConfirm(t('notes.confirm.delete', { title: note.title }))) return;

  state.notes = state.notes.filter((item) => String(item.id) !== String(id));
  save();
  toast(t('notes.deleted'));

  if (session.token) bestEffort(apiRequest('/workspace/notes/' + id, 'DELETE'));
}
