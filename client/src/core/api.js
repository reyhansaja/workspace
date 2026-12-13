// Lapisan API ERP. Workspace tetap jalan tanpa login; sinkronisasi hanya aktif
// bila ada token.

import { normalizeTask } from './model.js';

const API_BASE = (import.meta.env && import.meta.env.VITE_API_BASE) || '/api';

export const session = { token: '', user: null };

let onUnauthorized = () => {};

export const setUnauthorizedHandler = (handler) => {
  onUnauthorized = handler;
};

export function loadSession() {
  try {
    session.token = localStorage.getItem('imx_token') || '';
    session.user = JSON.parse(localStorage.getItem('imx_user') || 'null');
  } catch {
    session.token = '';
    session.user = null;
  }
}

export function setSession(token, user) {
  session.token = token || '';
  session.user = user || null;
  try {
    if (token) localStorage.setItem('imx_token', token);
    else localStorage.removeItem('imx_token');
    if (user) localStorage.setItem('imx_user', JSON.stringify(user));
    else localStorage.removeItem('imx_user');
  } catch {
    /* sesi tetap hidup di memori walau penyimpanan penuh */
  }
}

export function clearSession() {
  setSession('', null);
}

export async function apiRequest(endpoint, method = 'GET', body = null) {
  const headers = session.token ? { Authorization: 'Bearer ' + session.token } : {};
  const options = { method, headers };

  if (body instanceof FormData) {
    options.body = body;
  } else if (body) {
    headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  const response = await fetch(API_BASE + endpoint, options);

  if (response.status === 401 || response.status === 403) {
    clearSession();
    onUnauthorized();
    throw new Error('Sesi login berakhir. Silakan masuk kembali.');
  }

  const isJSON = (response.headers.get('content-type') || '').includes('application/json');
  const payload = isJSON ? await response.json().catch(() => null) : null;
  if (!response.ok) {
    throw new Error(payload?.message || payload?.error || 'Permintaan gagal (' + response.status + ')');
  }
  if (payload === null) {
    throw new Error('Respons server tidak dapat dibaca. Pastikan layanan ERP berjalan.');
  }
  return payload;
}

/** Kirim perubahan ke ERP tanpa mengganggu pemakaian lokal bila gagal. */
export async function bestEffort(promise) {
  try {
    return await promise;
  } catch (error) {
    console.warn('Sinkronisasi ERP gagal:', error.message);
    return null;
  }
}

export async function login(username, password) {
  const data = await apiRequest('/auth/login', 'POST', { username, password });
  setSession(data.token, data.user);
  return data.user;
}

export async function verifySession() {
  const user = await apiRequest('/auth/me');
  setSession(session.token, user);
  return user;
}

export async function fetchWorkspace() {
  const [tasks, folders, projects, notes] = await Promise.all([
    apiRequest('/workspace/tasks'),
    apiRequest('/workspace/folders'),
    apiRequest('/workspace/projects'),
    apiRequest('/workspace/notes'),
  ]);

  if (![tasks, folders, projects, notes].every(Array.isArray)) {
    throw new Error('Data ERP tidak dapat dibaca. Sinkronisasi dibatalkan agar data lokal tetap aman.');
  }

  return {
    tasks: (tasks || []).map((raw) => normalizeTask({
      id: raw.id,
      title: raw.title,
      project: raw.project,
      projectId: raw.projectId,
      folderId: raw.folderId,
      pic: raw.pic,
      start: raw.gantt_start || raw.start,
      due: raw.due || raw.gantt_finish,
      status: raw.status,
      note: raw.note,
      updated: raw.updated,
      subs: raw.subs,
    })),
    folders: (folders || []).map((raw) => ({
      id: String(raw.id),
      name: raw.name,
      description: raw.description || '',
    })),
    projects: (projects || []).map((raw) => ({
      id: String(raw.id),
      name: raw.name,
      folderId: raw.folder_id != null ? String(raw.folder_id) : '',
      client: raw.client || '',
      owner: raw.pic || '',
      priority: raw.priority || 'Normal',
      start: raw.start_date || '',
      due: raw.due_date || '',
      description: raw.description || '',
      milestones: Array.isArray(raw.milestones) ? raw.milestones : [],
    })),
    notes: (notes || []).map((raw) => ({
      id: String(raw.id),
      title: raw.title,
      body: raw.body || '',
      folderId: raw.folderId || '',
      projectId: raw.projectId || '',
      project: raw.project || '',
      createdAt: raw.createdAt || '',
      updatedAt: raw.updatedAt || '',
    })),
  };
}
