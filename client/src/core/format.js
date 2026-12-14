// Satu sumber label, format tanggal, dan istilah. Semua teks tampilan lewat i18n.

import { locale, t } from './i18n.js';

export const STATUS_ORDER = ['Open', 'In Progress', 'Review', 'Done'];

export const DOC_PURPOSES = ['For Information', 'For Review', 'For Approval', 'For Construction'];

export const statusLabel = (status) => t('status.' + (STATUS_ORDER.includes(status) ? status : 'Open'));

export const statusClass = (status) => 'status-' + String(status || 'Open').toLowerCase().replace(/\s+/g, '-');

export const purposeLabel = (purpose) => (DOC_PURPOSES.includes(purpose) ? t('purpose.' + purpose) : t('purpose.none'));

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
  if (!value) return t('common.notSet');
  const time = Date.parse(value + 'T00:00:00');
  if (!Number.isFinite(time)) return t('common.notSet');
  return new Date(time).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
}

export const stamp = () => new Date().toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' });

export function dueLabel(task) {
  if (!task.due) return t('common.noDeadline');
  const date = formatDate(task.due);
  if (task.status !== 'Done' && task.due < localDate()) return t('due.overdue', { date });
  if (task.due === localDate()) return t('due.today', { date });
  return t('due.normal', { date });
}

export const isOverdue = (task) => !!task.due && task.status !== 'Done' && task.due < localDate();
