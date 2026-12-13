// Lampiran dokumen: unggah berkas (IndexedDB), tautan, pratinjau, dan cadangan.

import { $, esc, uid } from '../core/dom.js';
import { DOC_PURPOSES, purposeLabel, stamp } from '../core/format.js';
import { findTask, save, state } from '../core/store.js';
import { findNode, normalizeTask } from '../core/model.js';
import { askConfirm, openDialog } from '../ui/shell.js';

let target = { taskId: '', nodeId: '' };
let dbPromise = null;
let previewURL = null;
let busy = false;

export function openAttachments(taskId, nodeId = '') {
  target = { taskId: String(taskId || ''), nodeId: nodeId ? String(nodeId) : '' };
  const node = resolveTarget();
  if (!node) return;

  $('attachmentContext').textContent = (target.nodeId ? 'Sub-tugas: ' : 'Tugas: ') + (node.title || 'Tanpa nama');
  $('attachmentFiles').value = '';
  $('attachmentLinkForm').reset();
  $('attachmentMessage').textContent = '';
  $('attachmentPurpose').value = DOC_PURPOSES[0];
  renderAttachments();
  openDialog('attachmentDialog');
}

function resolveTarget() {
  const task = findTask(target.taskId);
  if (!task) return null;
  if (!target.nodeId) return task;
  return findNode(task.subs, target.nodeId);
}

function saveAttachments(node, list) {
  node.attachments = list;
  save();
  renderAttachments();
}

function attachmentMessage(message, isError = false) {
  const el = $('attachmentMessage');
  el.textContent = message;
  el.classList.toggle('attachment-status-error', isError);
}

export function renderAttachments() {
  const node = resolveTarget();
  const list = node?.attachments || [];
  const container = $('attachmentList');
  if (!container) return;

  container.innerHTML = list.length
    ? list.map((file) => {
      const viewURL = safeURL(file.url);
      const downloadURL = safeURL(file.downloadUrl) || viewURL;
      return `<article class="attachment-item">
        <div class="grow">
          <strong>${esc(file.name)}</strong>
          <div class="attachment-info">${file.kind === 'link' ? 'Tautan eksternal' : formatFileSize(file.size)} · ${esc(file.createdAt || '')}</div>
          <select aria-label="Tujuan penerbitan ${esc(file.name)}" data-purpose="${esc(file.id)}">
            ${DOC_PURPOSES.map((purpose) => `<option value="${purpose}" ${purpose === file.purpose ? 'selected' : ''}>${purposeLabel(purpose)}</option>`).join('')}
          </select>
        </div>
        <div class="actions">
          ${file.kind === 'link'
            ? (viewURL
              ? `<a href="${esc(viewURL)}" target="_blank" rel="noopener noreferrer">Lihat</a><a href="${esc(downloadURL)}" target="_blank" rel="noopener noreferrer" download="${esc(file.name)}" title="Unduh mengikuti izin penyedia berkas">Unduh</a>`
              : '<span class="inline-error">Tautan tidak valid</span>')
            : `<button type="button" data-file-action="view" data-file-id="${esc(file.id)}">Lihat</button><button type="button" data-file-action="download" data-file-id="${esc(file.id)}">Unduh</button>`}
          <button type="button" data-file-action="remove" data-file-id="${esc(file.id)}" aria-label="Hapus lampiran ${esc(file.name)}">Hapus</button>
        </div>
      </article>`;
    }).join('')
    : '<div class="empty">Belum ada lampiran. Unggah berkas atau tambahkan tautan dokumen.</div>';
}

const safeURL = (value) => {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
};

const formatFileSize = (size = 0) => (size < 1024 ? size + ' B' : size < 1048576 ? (size / 1024).toFixed(1) + ' KB' : (size / 1048576).toFixed(1) + ' MB');

function attachmentDB() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(new Error('Penyimpanan berkas tidak tersedia di browser ini. Gunakan tautan dokumen.'));
        return;
      }
      const request = indexedDB.open('InfimechDocumentFiles', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('files', { keyPath: 'id' });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).catch((error) => {
      dbPromise = null;
      throw error;
    });
  }
  return dbPromise;
}

async function fileStore(mode, action) {
  const db = await attachmentDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', mode);
    const request = action(tx.objectStore('files'));
    tx.oncomplete = () => resolve(request?.result);
    tx.onerror = () => reject(tx.error || new Error('Berkas gagal disimpan'));
    tx.onabort = () => reject(tx.error || new Error('Penyimpanan berkas dibatalkan'));
  });
}

const readFileBytes = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(new Error('Berkas tidak dapat dibaca'));
  reader.readAsArrayBuffer(file);
});

function triggerDownload(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

async function uploadFiles() {
  const node = resolveTarget();
  const files = [...$('attachmentFiles').files];
  if (!node || !files.length) {
    attachmentMessage('Pilih berkas terlebih dahulu.', true);
    return;
  }

  const button = $('uploadAttachments');
  const purpose = $('attachmentPurpose').value;
  button.disabled = true;
  busy = true;
  let saved = 0;

  try {
    for (const file of files) {
      attachmentMessage('Mengunggah ' + file.name + '…');
      const id = 'doc-' + uid();
      const bytes = await readFileBytes(file);
      await fileStore('readwrite', (store) => store.put({ id, bytes, type: file.type, name: file.name }));
      const metadata = { id, kind: 'file', name: file.name, size: file.size, type: file.type, purpose, createdAt: stamp() };
      saveAttachments(node, [...(node.attachments || []), metadata]);
      saved += 1;
    }
    $('attachmentFiles').value = '';
    attachmentMessage(saved + ' berkas berhasil diunggah.');
  } catch (error) {
    attachmentMessage(saved + ' berkas tersimpan. ' + error.message, true);
  } finally {
    busy = false;
    button.disabled = false;
  }
}

function addLink(event) {
  event.preventDefault();
  const node = resolveTarget();
  if (!node) return;

  const name = $('attachmentLinkName').value.trim();
  const url = safeURL($('attachmentLinkUrl').value);
  const rawDownload = $('attachmentDownloadUrl').value.trim();
  const downloadUrl = safeURL(rawDownload);

  if (!name || !url || (rawDownload && !downloadUrl)) {
    attachmentMessage('Isi nama dan tautan HTTP/HTTPS yang valid.', true);
    return;
  }

  saveAttachments(node, [...(node.attachments || []), {
    id: 'doc-' + uid(),
    kind: 'link',
    name,
    url,
    downloadUrl,
    purpose: $('attachmentPurpose').value,
    createdAt: stamp(),
  }]);
  $('attachmentLinkForm').reset();
  attachmentMessage('Tautan ditambahkan.');
}

async function actOnAttachment(action, id) {
  const node = resolveTarget();
  const file = node?.attachments?.find((item) => item.id === id);
  if (!file) return;

  if (action === 'remove') {
    if (!askConfirm('Hapus lampiran "' + file.name + '" dari pekerjaan ini?')) return;
    saveAttachments(node, node.attachments.filter((item) => item.id !== id));
    attachmentMessage('Lampiran dihapus.');
    return;
  }

  try {
    const stored = await fileStore('readonly', (store) => store.get(id));
    if (!stored) throw new Error('Berkas tidak ditemukan di browser ini. Pulihkan cadangan atau unggah ulang.');
    const blob = new Blob([stored.bytes], { type: stored.type || 'application/octet-stream' });

    if (action === 'download') {
      triggerDownload(blob, file.name);
      attachmentMessage('Unduhan dimulai.');
      return;
    }

    showPreview(blob, file, stored);
  } catch (error) {
    attachmentMessage(error.message, true);
  }
}

function showPreview(blob, file, stored) {
  const body = $('filePreviewBody');
  body.replaceChildren();
  $('filePreviewTitle').textContent = file.name;

  if (previewURL) URL.revokeObjectURL(previewURL);
  previewURL = null;

  const type = stored.type || '';
  if (['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/bmp', 'image/avif'].includes(type)) {
    previewURL = URL.createObjectURL(blob);
    const image = document.createElement('img');
    image.src = previewURL;
    image.alt = file.name;
    body.appendChild(image);
  } else if (type === 'application/pdf') {
    previewURL = URL.createObjectURL(blob);
    const frame = document.createElement('iframe');
    frame.title = file.name;
    frame.src = previewURL;
    body.appendChild(frame);
  } else if (type.startsWith('text/') || /\.(txt|csv|log|json)$/i.test(file.name)) {
    const pre = document.createElement('pre');
    const limited = stored.bytes.byteLength > 1048576;
    pre.textContent = new TextDecoder().decode(stored.bytes.slice(0, 1048576)) + (limited ? '\n[Pratinjau dibatasi 1 MB; unduh untuk isi lengkap.]' : '');
    body.appendChild(pre);
  } else {
    const note = document.createElement('p');
    note.className = 'guidance';
    note.textContent = 'Pratinjau tidak tersedia untuk format ini. Gunakan tombol unduh.';
    body.appendChild(note);
  }

  const download = document.createElement('button');
  download.type = 'button';
  download.className = 'blue';
  download.textContent = 'Unduh berkas';
  download.onclick = () => triggerDownload(blob, file.name);
  body.appendChild(download);

  openDialog('filePreviewDialog');
}

export function allAttachmentMetadata(tasks = state.tasks) {
  const result = [];
  const walk = (node) => {
    result.push(...(node.attachments || []));
    (node.subs || node.children || []).forEach(walk);
  };
  tasks.forEach(walk);
  return result;
}

function bufferToBase64(bytes) {
  let binary = '';
  const view = new Uint8Array(bytes);
  for (let i = 0; i < view.length; i += 32768) binary += String.fromCharCode(...view.subarray(i, i + 32768));
  return btoa(binary);
}

export async function buildBackup() {
  const references = [...new Map(
    allAttachmentMetadata().filter((file) => file.kind === 'file').map((file) => [file.id, file]),
  ).values()];

  const fileData = [];
  for (const file of references) {
    const stored = await fileStore('readonly', (store) => store.get(file.id));
    if (!stored) throw new Error('Berkas "' + file.name + '" tidak tersedia. Unggah ulang atau hapus rujukannya sebelum membuat cadangan.');
    fileData.push({ id: stored.id, name: stored.name, type: stored.type, base64: bufferToBase64(stored.bytes) });
  }

  return {
    format: 'infimech-task-tracker',
    version: 5,
    exportedAt: new Date().toISOString(),
    tasks: state.tasks,
    folders: state.folders,
    notes: state.notes,
    projects: state.projects,
    fileData,
  };
}

/** Validasi berkas cadangan sebelum menyentuh data yang ada. */
export function validateBackup(data) {
  const list = Array.isArray(data) ? data : data?.tasks;
  if (!Array.isArray(list)) throw new Error('Cadangan harus berisi daftar tugas.');

  const ids = new Set();
  const checkNode = (node, depth = 0) => {
    if (!node || typeof node !== 'object' || Array.isArray(node) || typeof node.title !== 'string') {
      throw new Error('Nama tugas atau sub-tugas pada cadangan tidak valid.');
    }
    if (depth > 20) throw new Error('Hierarki cadangan melebihi 20 tingkat.');
    if (node.id != null && typeof node.id !== 'string') throw new Error('ID tugas harus berupa teks.');
    if (node.id) {
      if (ids.has(node.id)) throw new Error('Ada ID tugas ganda pada cadangan.');
      ids.add(node.id);
    }
    ['project', 'pic', 'note', 'folderId', 'detail', 'start', 'due'].forEach((key) => {
      if (node[key] != null && typeof node[key] !== 'string') throw new Error('Kolom ' + key + ' pada cadangan harus berupa teks.');
    });
    if (node.status != null && !['Open', 'In Progress', 'Review', 'Done'].includes(node.status)) {
      throw new Error('Status tugas pada cadangan tidak dikenali.');
    }
    if (node.attachments != null && (!Array.isArray(node.attachments) || node.attachments.some((file) => !file || typeof file.id !== 'string' || typeof file.name !== 'string' || !['file', 'link'].includes(file.kind)))) {
      throw new Error('Lampiran pada cadangan tidak valid.');
    }
    ['subs', 'children'].forEach((key) => {
      if (node[key] != null && !Array.isArray(node[key])) throw new Error('Hierarki pada cadangan tidak valid.');
      (node[key] || []).forEach((child) => checkNode(child, depth + 1));
    });
  };

  list.forEach((task) => checkNode(task));
  if (!Array.isArray(data)) {
    ['folders', 'notes', 'projects'].forEach((key) => {
      if (data[key] != null && !Array.isArray(data[key])) throw new Error('Bagian ' + key + ' pada cadangan harus berupa daftar.');
    });
  }
  return Array.isArray(data) ? { tasks: data } : data;
}

/** Pulihkan berkas lampiran yang ikut tersimpan di cadangan. */
export async function restoreFiles(data) {
  if (!Array.isArray(data.fileData) || !data.fileData.length) return;
  const allowed = new Set(allAttachmentMetadata(data.tasks || []).filter((file) => file.kind === 'file').map((file) => file.id));

  const records = data.fileData.map((file) => {
    if (typeof file.id !== 'string' || typeof file.base64 !== 'string' || !allowed.has(file.id)) {
      throw new Error('Data berkas pada cadangan tidak valid.');
    }
    const binary = atob(file.base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return { id: file.id, name: String(file.name || 'berkas'), type: String(file.type || ''), bytes: bytes.buffer };
  });

  await fileStore('readwrite', (store) => {
    records.forEach((record) => store.put(record));
  });
}

export function applyBackup(data) {
  state.tasks = data.tasks.map(normalizeTask);
  if (Array.isArray(data.folders)) state.folders = data.folders;
  if (Array.isArray(data.notes)) state.notes = data.notes;
  state.projects = Array.isArray(data.projects) ? data.projects : [];
}

export function initAttachments() {
  $('uploadAttachments').addEventListener('click', uploadFiles);
  $('attachmentLinkForm').addEventListener('submit', addLink);

  $('attachmentList').addEventListener('click', (event) => {
    const button = event.target.closest('[data-file-action]');
    if (button) actOnAttachment(button.dataset.fileAction, button.dataset.fileId);
  });

  $('attachmentList').addEventListener('change', (event) => {
    const select = event.target.closest('[data-purpose]');
    if (!select) return;
    const node = resolveTarget();
    if (!node) return;
    saveAttachments(node, (node.attachments || []).map((file) => (file.id === select.dataset.purpose ? { ...file, purpose: select.value } : file)));
    attachmentMessage('Tujuan penerbitan diperbarui.');
  });

  $('filePreviewDialog').addEventListener('close', () => {
    if (previewURL) URL.revokeObjectURL(previewURL);
    previewURL = null;
    $('filePreviewBody').replaceChildren();
  });

  $('attachmentDialog').addEventListener('cancel', (event) => {
    if (busy) event.preventDefault();
  });

  // Tombol lampiran mana pun di halaman (kartu tugas, dokumen).
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-attachments-task]');
    if (!button) return;
    openAttachments(button.dataset.attachmentsTask, button.dataset.attachmentsNode || '');
  });
}
