// Satu sumber kebenaran untuk label, format tanggal, dan istilah.

export const STATUS_ORDER = ['Open', 'In Progress', 'Review', 'Done'];

export const STATUS_LABELS = {
  Open: 'Belum mulai',
  'In Progress': 'Dikerjakan',
  Review: 'Review',
  Done: 'Selesai',
};

export const DOC_PURPOSES = ['For Information', 'For Review', 'For Approval', 'For Construction'];

export const PURPOSE_LABELS = {
  'For Information': 'IFI · Untuk informasi',
  'For Review': 'IFR · Untuk ditinjau',
  'For Approval': 'IFA · Untuk disetujui',
  'For Construction': 'IFC · Untuk pelaksanaan',
};

export const statusLabel = (status) => STATUS_LABELS[status] || STATUS_LABELS.Open;

export const statusClass = (status) => 'status-' + String(status || 'Open').toLowerCase().replace(/\s+/g, '-');

export const purposeLabel = (purpose) => PURPOSE_LABELS[purpose] || purpose || 'Belum ditentukan';

/** Tanggal lokal dalam format YYYY-MM-DD. */
export function localDate(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Nomor hari sejak epoch, atau null bila tanggal tidak valid (1900–2200). */
export function dateNumber(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return null;
  const year = Number(value.slice(0, 4));
  if (year < 1900 || year > 2200) return null;
  const time = Date.parse(value + 'T00:00:00Z');
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value) return null;
  return Math.floor(time / 86400000);
}

export const isValidDate = (value) => !value || dateNumber(value) !== null;

export function formatDate(value) {
  if (!value) return 'Belum ditentukan';
  const time = Date.parse(value + 'T00:00:00');
  if (!Number.isFinite(time)) return 'Belum ditentukan';
  return new Date(time).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDateTime(value) {
  const time = Date.parse(value || '');
  return Number.isFinite(time)
    ? new Date(time).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
    : '';
}

export const stamp = () => new Date().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });

export function dueLabel(task) {
  if (!task.due) return 'Tanpa tenggat';
  const prefix = task.status !== 'Done' && task.due < localDate() ? 'Terlambat · ' : task.due === localDate() ? 'Hari ini · ' : 'Tenggat · ';
  return prefix + formatDate(task.due);
}

export const isOverdue = (task) => !!task.due && task.status !== 'Done' && task.due < localDate();
