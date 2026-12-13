// Folder kerja: dikelola dari satu dialog di halaman Tugas.

import { $, esc, uid } from '../core/dom.js';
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
          <div class="meta">${esc(folder.description || 'Tanpa keterangan')} · ${count} tugas</div>
        </div>
        <div class="actions" style="margin-top:0">
          <button type="button" class="small" data-edit-folder="${esc(folder.id)}">Edit</button>
          <button type="button" class="small" data-delete-folder="${esc(folder.id)}">Hapus</button>
        </div>
      </div>`;
    }).join('')
    : '<div class="empty">Belum ada folder. Tambahkan folder pertama di formulir di atas.</div>';
}

function resetForm() {
  $('folderForm').reset();
  $('folderId').value = '';
  $('saveFolderBtn').textContent = '＋ Tambah folder';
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
    $('saveFolderBtn').textContent = 'Simpan perubahan';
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
    toast('Nama folder sudah dipakai. Pilih nama lain.');
    return;
  }

  if (id) state.folders = state.folders.map((folder) => (folder.id === id ? { ...folder, name, description } : folder));
  else state.folders.push({ id: uid(), name, description });

  save();
  resetForm();
  renderFolderList();
  toast(id ? 'Folder diperbarui' : 'Folder ditambahkan');

  if (session.token) {
    bestEffort(id
      ? apiRequest('/workspace/folders/' + id, 'PUT', { name, description })
      : apiRequest('/workspace/folders', 'POST', { name, description }));
  }
}

function deleteFolder(id) {
  const folder = findFolder(id);
  if (!folder) return;
  if (!askConfirm('Hapus folder "' + folder.name + '"? Tugas di dalamnya tidak dihapus, tetapi menjadi tanpa folder.')) return;

  state.tasks.forEach((task) => {
    if (String(task.folderId) === String(id)) task.folderId = '';
  });
  state.projects.forEach((project) => {
    if (String(project.folderId) === String(id)) project.folderId = '';
  });
  state.folders = state.folders.filter((item) => String(item.id) !== String(id));

  save();
  renderFolderList();
  toast('Folder dihapus');

  if (session.token) bestEffort(apiRequest('/workspace/folders/' + id, 'DELETE'));
}
