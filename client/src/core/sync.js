// Sinkronisasi data ERP -> state lokal. Selalu minta konfirmasi bila data lokal
// akan digantikan, supaya pekerjaan yang belum dikirim tidak hilang diam-diam.

import { fetchWorkspace } from './api.js';
import { t } from './i18n.js';
import { save, state } from './store.js';
import { askConfirm, toast } from '../ui/shell.js';

export async function syncWorkspace({ confirmReplace = true } = {}) {
  if (confirmReplace && state.tasks.length && !askConfirm(t('sync.confirm'))) {
    return false;
  }

  const data = await fetchWorkspace();
  state.tasks = data.tasks;
  if (data.folders.length) state.folders = data.folders;
  state.projects = data.projects;
  state.notes = data.notes;
  save();
  toast(t('sync.done'));
  return true;
}
