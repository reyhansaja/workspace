// Folder kerja: dikelola dari satu dialog di halaman Tugas.

import { $, esc, uid } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { findFolder, save, state } from '../core/store.js';
import { askConfirm, openDialog, toast } from '../ui/shell.js';
import { apiRequest, bestEffort, session } from '../core/api.js';

export function initFolders() {
  $('folderForm').addEventListener('submit', saveFolder);
  $('cancelFolderEdit').addEventListener('click', resetForm);
  $('folderList').addEventListener('click', onListClick);
}

export function openFolderDialog() {
  resetForm();
  renderFolderList();
  openDialog('folderDialog');
}

function renderFolderList() {
  $('folderList').innerHTML = state.folders.length
    ? state.folders.map((folder) => {
      const count = state.tasks.filter((task) => String(task.folderId) === String(folder.id)).length;
      return `<div class="folderitem">
        <div class="grow">
          <div class="foldername">${esc(folder.name)}</div>
          <div class="meta">${esc(folder.description || t('folder.noDescription'))} · ${esc(t('folder.taskCount', { n: count }))}</div>
        </div>
        <div class="actions" style="margin-top:0">
          <button type="button" class="small" data-edit-folder="${esc(folder.id)}">${esc(t('common.edit'))}</button>
          <button type="button" class="small" data-delete-folder="${esc(folder.id)}">${esc(t('common.delete'))}</button>
        </div>
      </div>`;
    }).join('')
    : `<div class="empty">${esc(t('folder.empty'))}</div>`;
}

function resetForm() {
  $('folderForm').reset();
  $('folderId').value = '';
  $('saveFolderBtn').textContent = t('folder.add');
  $('cancelFolderEdit').classList.add('hidden');
}

function onListClick(event) {
  const edit = event.target.closest('[data-edit-folder]');
  if (edit) {
    const folder = findFolder(edit.dataset.editFolder);
    if (!folder) return;
    $('folderId').value = folder.id;
    $('folderName').value = folder.name;
    $('folderDescription').value = folder.description || '';
    $('saveFolderBtn').textContent = t('folder.save');
    $('cancelFolderEdit').classList.remove('hidden');
    $('folderName').focus();
    return;
  }

  const remove = event.target.closest('[data-delete-folder]');
  if (remove) deleteFolder(remove.dataset.deleteFolder);
}

function saveFolder(event) {
  event.preventDefault();

  const id = $('folderId').value;
  const name = $('folderName').value.trim();
  const description = $('folderDescription').value.trim();
  if (!name) return;

  if (state.folders.some((folder) => folder.name.toLowerCase() === name.toLowerCase() && folder.id !== id)) {
    toast(t('folder.exists'));
    return;
  }

  if (id) state.folders = state.folders.map((folder) => (folder.id === id ? { ...folder, name, description } : folder));
  else state.folders.push({ id: uid(), name, description });

  save();
  resetForm();
  renderFolderList();
  toast(t(id ? 'folder.updated' : 'folder.added'));

  if (session.token) {
    bestEffort(id
      ? apiRequest('/workspace/folders/' + id, 'PUT', { name, description })
      : apiRequest('/workspace/folders', 'POST', { name, description }));
  }
}

function deleteFolder(id) {
  const folder = findFolder(id);
  if (!folder) return;
  if (!askConfirm(t('folder.confirm.delete', { name: folder.name }))) return;

  state.tasks.forEach((task) => {
    if (String(task.folderId) === String(id)) task.folderId = '';
  });
  state.projects.forEach((project) => {
    if (String(project.folderId) === String(id)) project.folderId = '';
  });
  state.folders = state.folders.filter((item) => String(item.id) !== String(id));

  save();
  renderFolderList();
  toast(t('folder.deleted'));

  if (session.token) bestEffort(apiRequest('/workspace/folders/' + id, 'DELETE'));
}
