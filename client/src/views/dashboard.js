// Dashboard: ringkasan angka, progres keseluruhan, prioritas, dan portofolio folder.

import { $, esc } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { DOC_PURPOSES, dueLabel, purposeLabel, statusClass, statusLabel } from '../core/format.js';
import { state } from '../core/store.js';
import { collectProjects, documentRows, taskPct } from '../core/model.js';
import { showView } from '../ui/shell.js';
import { openTaskDialog, openTasksFor } from './tasks.js';
import { openRegisterFor } from './register.js';

export function initDashboard() {
  $('dashStats').addEventListener('click', (event) => {
    const button = event.target.closest('[data-stat]');
    if (!button) return;
    if (button.dataset.stat === 'Done') {
      showView('doneView');
      return;
    }
    $('taskSearch').value = '';
    $('taskStatusFilter').value = button.dataset.stat === 'working' ? 'In Progress' : button.dataset.stat === 'Open' ? 'Open' : 'all';
    showView('tasksView');
  });

  $('issueCounts').addEventListener('click', (event) => {
    const button = event.target.closest('[data-purpose]');
    if (button) openRegisterFor(button.dataset.purpose);
  });

  $('folderDashboard').addEventListener('click', (event) => {
    const project = event.target.closest('[data-project]');
    if (project) {
      openTasksFor(project.dataset.project);
      return;
    }
    const folder = event.target.closest('[data-folder]');
    if (folder) openTasksFor(folder.dataset.folder);
  });

  $('attentionList').addEventListener('click', (event) => {
    const button = event.target.closest('[data-edit-task]');
    if (button) openTaskDialog(button.dataset.editTask);
  });
}

export function renderDashboard() {
  renderStats();
  renderProgress();
  renderAttention();
  renderIssueCounts();
  renderFolders();
}

function renderStats() {
  const open = state.tasks.filter((task) => task.status !== 'Done');
  const stats = [
    { key: 'all', label: t('dash.stats.active'), value: open.length, caption: t('dash.stats.activeHint') },
    { key: 'Open', label: t('dash.stats.open'), value: open.filter((task) => task.status === 'Open').length, caption: t('dash.stats.openHint') },
    { key: 'working', label: t('dash.stats.working'), value: open.filter((task) => task.status === 'In Progress' || task.status === 'Review').length, caption: t('dash.stats.workingHint') },
    { key: 'Done', label: t('dash.stats.done'), value: state.tasks.length - open.length, caption: t('dash.stats.doneHint') },
  ];

  $('dashStats').innerHTML = stats.map((stat) => `<button type="button" class="stat" data-stat="${stat.key}">
    <div class="stat-top"><span>${esc(stat.label)}</span></div>
    <strong>${stat.value}</strong>
    <small class="stat-caption">${esc(stat.caption)}</small>
  </button>`).join('');
}

function renderProgress() {
  const total = state.tasks.length;
  const done = state.tasks.filter((task) => task.status === 'Done').length;
  const pct = total ? Math.round(state.tasks.reduce((sum, task) => sum + taskPct(task), 0) / total) : 0;

  $('overallPct').textContent = pct + '%';
  $('overallDonut').style.setProperty('--angle', pct * 3.6 + 'deg');
  $('overallDescription').textContent = total
    ? t('dash.overall.summary', { total, done, open: total - done })
    : t('dash.overall.empty');
}

function renderAttention() {
  const attention = state.tasks
    .filter((task) => task.status !== 'Done')
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'))
    .slice(0, 4);

  $('attentionCount').textContent = t('dash.attention.count', { n: attention.length });
  $('attentionList').innerHTML = attention.length
    ? attention.map((task) => {
      const folder = state.folders.find((item) => String(item.id) === String(task.folderId))?.name || t('common.noFolder');
      return `<div class="dash-attention-item">
        <div class="dash-attention-dot"></div>
        <div class="grow">
          <strong>${esc(task.title)}</strong>
          <div class="dash-attention-meta">${esc(task.project || t('common.noProject'))} · ${esc(folder)}</div>
          <div class="dash-attention-meta">PIC: ${esc(task.pic || t('common.unassigned'))} · ${esc(dueLabel(task))}</div>
        </div>
        <span class="tag status-tag ${statusClass(task.status)}">${esc(statusLabel(task.status))}</span>
        <button type="button" class="dash-edit-task" data-edit-task="${esc(task.id)}" aria-label="${esc(t('dash.attention.open', { title: task.title }))}">${esc(t('common.edit'))}</button>
      </div>`;
    }).join('')
    : `<div class="dash-no-attention">${esc(t('dash.attention.empty'))}</div>`;
}

function renderIssueCounts() {
  const rows = documentRows(state.tasks, state.folders);
  $('issueCounts').innerHTML = DOC_PURPOSES.map((purpose) => `<button type="button" data-purpose="${purpose}" title="${esc(purposeLabel(purpose))}">
    <span>${esc(purposeLabel(purpose))}</span>
    <strong>${rows.filter((row) => row.file.purpose === purpose).length}</strong>
  </button>`).join('');
}

function renderFolders() {
  const projects = collectProjects(state.projects, state.tasks);
  const groups = state.folders.map((folder) => ({
    id: String(folder.id),
    name: folder.name,
    description: folder.description || '',
    projects: projects.filter((project) => project.folderId === String(folder.id)),
  }));

  const loose = state.tasks.filter((task) => !state.folders.some((folder) => String(folder.id) === String(task.folderId)));
  if (loose.length) {
    groups.push({
      id: '__none__',
      name: t('dash.folder.none'),
      description: t('dash.folder.noneHint'),
      projects: projects.filter((project) => !project.folderId),
    });
  }

  $('dashboardFolderCount').textContent = t('dash.folders.count', { n: groups.length });
  $('folderDashboard').innerHTML = groups.length
    ? groups.map(folderCard).join('')
    : `<div class="empty">${esc(t('dash.folder.emptyList'))}</div>`;
}

function folderCard(folder) {
  const tasks = state.tasks.filter((task) => (folder.id === '__none__'
    ? !state.folders.some((item) => String(item.id) === String(task.folderId))
    : String(task.folderId) === folder.id));
  const pct = tasks.length ? Math.round(tasks.reduce((sum, task) => sum + taskPct(task), 0) / tasks.length) : 0;
  const done = tasks.filter((task) => task.status === 'Done').length;

  const rows = folder.projects.length
    ? folder.projects.map((project) => `<button type="button" class="dash-project-row" data-project="${esc(project.name)}">
        <span class="dash-project-name"><span class="dash-project-marker"></span><span>${esc(project.name)}</span></span>
        <span class="dash-project-progress">
          <span class="dash-project-track"><i style="width:${project.pct}%"></i></span>
          <strong>${project.pct}%</strong>
        </span>
        <span class="dash-project-meta">${esc(t('dash.project.meta', { n: project.count, done: project.done }))}</span>
        <span class="dash-row-chevron">›</span>
      </button>`).join('')
    : `<div class="dash-folder-empty">${esc(t('dash.folder.empty'))}</div>`;

  return `<article class="dash-folder-card">
    <button type="button" class="dash-folder-heading" data-folder="${esc(folder.name)}">
      <span class="dash-folder-icon">▤</span>
      <span class="dash-folder-title-wrap"><strong>${esc(folder.name)}</strong><small>${esc(folder.description || t('dash.folder.fallback'))}</small></span>
      <span class="dash-folder-open">${esc(t('dash.folder.open'))}</span>
    </button>
    <div class="dash-folder-summary">
      <div class="dash-folder-donut" role="img" aria-label="${esc(t('dash.folder.progressAria', { name: folder.name, pct }))}" style="--folder-angle:${pct * 3.6}deg"><strong>${pct}%</strong></div>
      <div class="dash-folder-bar-wrap">
        <div class="dash-folder-stats">
          <span>${esc(t('dash.folder.stats', { n: tasks.length }))}</span>
          <span>${esc(t('dash.folder.projects', { n: folder.projects.length }))}</span>
          <span>${esc(t('dash.folder.done', { n: done }))}</span>
        </div>
      </div>
    </div>
    <div class="dash-project-list">${rows}</div>
  </article>`;
}
