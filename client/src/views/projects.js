// Halaman Proyek: daftar proyek, rincian, milestone, dan formulir proyek.

import { $, esc, uid } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { formatDate, isValidDate, stamp } from '../core/format.js';
import { save, state } from '../core/store.js';
import { PROJECT_STAGES, collectProjects, projectKey } from '../core/model.js';
import { closeDialog, openDialog, showView, toast } from '../ui/shell.js';
import { changeTaskStatus, openTaskDialog, taskCard } from './tasks.js';
import { renderGantt } from './gantt.js';
import { apiRequest, bestEffort, session } from '../core/api.js';

const PRIORITIES = ['normal', 'high', 'low'];
const API_PRIORITY = { normal: 'Normal', high: 'High', low: 'Low' };

let selectedKey = null;

export function initProjects() {
  $('newProjectBtn').addEventListener('click', () => openProjectDialog());
  $('projectSearch').addEventListener('input', renderProjects);
  $('projectStateFilter').addEventListener('change', renderProjects);
  $('projectGrid').addEventListener('click', onProjectClick);
  $('projectDetail').addEventListener('click', onDetailClick);
  $('projectDetail').addEventListener('change', onDetailChange);
  $('projectForm').addEventListener('submit', saveProject);
}

export function renderProjects() {
  const projects = collectProjects(state.projects, state.tasks);
  const query = ($('projectSearch').value || '').trim().toLowerCase();
  const stateFilter = $('projectStateFilter').value;

  const visible = projects.filter((project) => (stateFilter === 'all' || project.state === stateFilter)
    && (!query || [project.name, project.client, project.owner, ...project.items.map((task) => task.pic)].join(' ').toLowerCase().includes(query)));

  $('projectStats').innerHTML = [
    [t('projects.stat.total'), projects.length],
    [t('projects.stat.open'), projects.filter((project) => project.state !== 'done').length],
    [t('projects.stat.late'), projects.filter((project) => project.state === 'overdue').length],
    [t('projects.stat.done'), projects.filter((project) => project.state === 'done').length],
  ].map(([label, value]) => `<div class="stat"><small>${esc(label)}</small><strong>${value}</strong></div>`).join('');

  $('projectResults').textContent = t('projects.results', { shown: visible.length, total: projects.length });
  $('projectGrid').innerHTML = visible.length
    ? visible.map(projectCard).join('')
    : `<div class="empty"><strong>${esc(t('projects.empty'))}</strong>${esc(t('projects.emptyHint'))}<br><button type="button" class="primary" id="emptyNewProject">${esc(t('projects.new'))}</button></div>`;

  $('emptyNewProject')?.addEventListener('click', () => openProjectDialog());

  if (selectedKey && projects.some((project) => project.key === selectedKey)) renderProjectDetail(selectedKey);
  else $('projectDetail').classList.add('hidden');
}

function projectCard(project) {
  return `<article class="project-card">
    <div class="project-card-top">
      <span class="project-count-label">${esc(state.folders.find((folder) => String(folder.id) === String(project.folderId))?.name || t('common.noFolder'))}</span>
      <span class="project-state ${project.state === 'overdue' ? 'late' : project.state === 'done' ? 'done' : ''}">${esc(t('state.' + project.state))}</span>
    </div>
    <h3>${esc(project.name)}</h3>
    ${stageTrack(project.stage)}
    <p>${esc(project.client || t('projects.card.client'))} · ${esc(t('projects.card.priority', { level: t('priority.' + project.priority) }))}</p>
    <div class="project-summary"><span>${esc(t('projects.card.progress', { done: project.done, count: project.count }))}</span><strong>${project.pct}%</strong></div>
    <div class="progressbar"><span style="width:${project.pct}%"></span></div>
    <div class="project-facts">
      <div><small>${esc(t('projects.card.manager'))}</small>${esc(project.owner || t('common.unassigned'))}</div>
      <div><small>${esc(t('projects.card.target'))}${!project.due && project.deadline ? esc(t('projects.card.targetFromTasks')) : ''}</small>${esc(formatDate(project.deadline))}</div>
    </div>
    ${project.lateTasks ? `<span class="project-state late">${esc(t('projects.card.late', { n: project.lateTasks }))}</span>` : ''}
    <div class="actions">
      <button type="button" class="blue" data-project-detail="${esc(project.key)}">${esc(t('projects.card.detail'))}</button>
      <button type="button" data-project-edit="${esc(project.key)}">${esc(t('common.edit'))}</button>
      <button type="button" data-project-gantt="${esc(project.key)}">${esc(t('projects.card.schedule'))}</button>
    </div>
  </article>`;
}

function stageTrack(stage) {
  const index = PROJECT_STAGES.indexOf(stage);
  return `<div class="stage-track" aria-label="${esc(t('projects.stageAria', { stage: t('stage.' + stage) }))}">
    ${PROJECT_STAGES.map((code, position) => `<div class="stage-step ${position < index ? 'reached' : ''} ${position === index ? 'current' : ''}">
      <span class="stage-number">${position < index ? '✓' : position + 1}</span>
      <span>${esc(t('stage.' + code))}</span>
    </div>`).join('')}
  </div>`;
}

function onProjectClick(event) {
  const detail = event.target.closest('[data-project-detail]');
  if (detail) {
    renderProjectDetail(detail.dataset.projectDetail);
    $('projectDetail').scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }

  const edit = event.target.closest('[data-project-edit]');
  if (edit) {
    openProjectDialog(edit.dataset.projectEdit);
    return;
  }

  const gantt = event.target.closest('[data-project-gantt]');
  if (gantt) {
    showView('ganttView');
    $('ganttProject').value = gantt.dataset.projectGantt;
    renderGantt();
  }
}

function renderProjectDetail(key) {
  const project = collectProjects(state.projects, state.tasks).find((item) => item.key === key);
  const panel = $('projectDetail');
  if (!project) {
    panel.classList.add('hidden');
    return;
  }

  selectedKey = key;
  const milestones = project.milestones || [];

  panel.classList.remove('hidden');
  panel.innerHTML = `<div class="project-detail-head">
      <div>
        <h2>${esc(project.name)}</h2>
        <span class="project-state ${project.state === 'overdue' ? 'late' : project.state === 'done' ? 'done' : ''}">${esc(t('state.' + project.state))}</span>
      </div>
      <div class="actions" style="margin:0">
        <button type="button" data-project-edit="${esc(project.key)}">${esc(t('projects.detail.edit'))}</button>
        <button type="button" class="blue" data-project-task="${esc(project.key)}">${esc(t('projects.detail.addTask'))}</button>
        <button type="button" data-project-close aria-label="${esc(t('projects.detail.close'))}">×</button>
      </div>
    </div>
    <p class="project-detail-note">${esc(project.description || t('projects.detail.noScope'))}</p>
    <div class="project-timeline">${esc(t('projects.detail.start'))}: <strong>${esc(formatDate(project.start))}</strong> &nbsp; → &nbsp; ${esc(t('projects.detail.target'))}: <strong>${esc(formatDate(project.deadline))}</strong>${!project.due && project.deadline ? esc(t('projects.detail.fromTasks')) : ''}</div>
    <div class="project-summary"><span>${esc(t('projects.detail.summary', { count: project.count, done: project.done, late: project.lateTasks }))}</span><strong>${project.pct}%</strong></div>
    <div class="progressbar"><span style="width:${project.pct}%"></span></div>
    ${stageTrack(project.stage)}
    <p class="helper">${esc(t('projects.detail.stageHint', { stages: PROJECT_STAGES.map((code) => t('stage.' + code)).join(' → ') }))}</p>
    <div class="project-section-label">${esc(t('projects.detail.milestones'))} <span class="project-count-label">${esc(t('projects.detail.milestoneCount', { done: milestones.filter((item) => item.done).length, total: milestones.length }))}</span></div>
    ${milestones.length
      ? milestones.map((item) => `<label class="milestone-row ${item.done ? 'complete' : ''}">
          <input type="checkbox" ${item.done ? 'checked' : ''} data-milestone="${esc(item.id)}" data-project="${esc(project.key)}">
          <span>${esc(item.title)}</span>
        </label>`).join('')
      : `<p class="helper">${esc(t('projects.detail.milestoneEmpty'))}</p>`}
    <div class="project-section-label">${esc(t('projects.detail.tasks'))}</div>
    <div class="project-task-list">${project.items.length ? project.items.map(taskCard).join('') : `<div class="empty">${esc(t('projects.detail.noTasks'))}</div>`}</div>`;
}

function onDetailClick(event) {
  const close = event.target.closest('[data-project-close]');
  if (close) {
    selectedKey = null;
    $('projectDetail').classList.add('hidden');
    return;
  }

  const edit = event.target.closest('[data-project-edit]');
  if (edit) {
    openProjectDialog(edit.dataset.projectEdit);
    return;
  }

  const addTask = event.target.closest('[data-project-task]');
  if (addTask) {
    const project = collectProjects(state.projects, state.tasks).find((item) => item.key === addTask.dataset.projectTask);
    if (!project) return;
    openTaskDialog();
    $('taskProject').value = project.key;
    $('taskProject').dispatchEvent(new Event('change'));
    $('taskTitle').focus();
    return;
  }

  const editTask = event.target.closest('[data-edit-task]');
  if (editTask) openTaskDialog(editTask.dataset.editTask);
}

function onDetailChange(event) {
  const status = event.target.closest('[data-status-task]');
  if (status) {
    changeTaskStatus(status.dataset.statusTask, status.value);
    return;
  }

  const milestone = event.target.closest('[data-milestone]');
  if (!milestone) return;

  const record = state.projects.find((item) => projectKey(item.folderId, item.name) === milestone.dataset.project);
  const item = record?.milestones?.find((entry) => String(entry.id) === milestone.dataset.milestone);
  if (!item) return;

  item.done = milestone.checked;
  record.updated = stamp();
  save();
  toast(t('projects.milestone.updated'));
}

export function openProjectDialog(projectKeyValue = '') {
  const project = projectKeyValue
    ? collectProjects(state.projects, state.tasks).find((item) => item.key === projectKeyValue)
    : null;

  $('projectForm').reset();
  $('projectFormError').classList.add('hidden');
  $('projectId').value = project ? project.key : '';
  $('projectDialogTitle').textContent = t(project ? 'projects.dialog.edit' : 'projects.dialog.new');
  $('projectFolder').innerHTML = `<option value="">${esc(t('common.noFolder'))}</option>`
    + state.folders.map((folder) => `<option value="${esc(folder.id)}">${esc(folder.name)}</option>`).join('');
  $('projectPriority').innerHTML = PRIORITIES.map((code) => `<option value="${code}">${esc(t('priority.' + code))}</option>`).join('');

  if (project) {
    $('projectName').value = project.name;
    $('projectFolder').value = project.folderId || '';
    $('projectClient').value = project.client || '';
    $('projectOwner').value = project.owner || '';
    $('projectPriority').value = project.priority || 'normal';
    $('projectStart').value = project.start || '';
    $('projectDue').value = project.due || '';
    $('projectDescription').value = project.description || '';
    $('projectMilestones').value = (project.milestones || []).map((item) => item.title).join('\n');
  }

  openDialog('projectDialog');
  $('projectName').focus();
}

function projectFormError(message) {
  const el = $('projectFormError');
  el.textContent = message;
  el.classList.remove('hidden');
}

function saveProject(event) {
  event.preventDefault();

  const oldKey = $('projectId').value;
  const name = $('projectName').value.trim();
  const folderId = $('projectFolder').value || '';
  const start = $('projectStart').value;
  const due = $('projectDue').value;

  if (!name) return projectFormError(t('projects.err.name'));
  if (!isValidDate(start) || !isValidDate(due)) return projectFormError(t('projects.err.date'));
  if (start && due && start > due) return projectFormError(t('projects.err.order'));

  const projects = collectProjects(state.projects, state.tasks);
  const current = oldKey ? projects.find((item) => item.key === oldKey) : null;
  const newKey = projectKey(folderId, name);
  if (newKey !== oldKey && projects.some((item) => item.key === newKey)) {
    return projectFormError(t('projects.err.duplicate'));
  }

  const titles = [...new Set($('projectMilestones').value.split('\n').map((line) => line.trim()).filter(Boolean))];
  const milestones = titles.map((title) => current?.milestones?.find((item) => item.title === title) || { id: uid(), title, done: false });

  const record = {
    id: current?.id || uid(),
    name,
    folderId,
    client: $('projectClient').value.trim(),
    owner: $('projectOwner').value.trim(),
    priority: $('projectPriority').value,
    start,
    due,
    description: $('projectDescription').value.trim(),
    milestones,
    updated: stamp(),
  };

  // Tugas dan catatan yang terhubung ikut diperbarui saat nama atau folder berubah.
  state.tasks.forEach((task) => {
    const linked = current?.id ? String(task.projectId) === String(current.id) : projectKey(task.folderId, task.project) === oldKey;
    if (!linked) return;
    task.project = name;
    task.projectId = record.id;
    task.folderId = folderId;
  });
  state.notes.forEach((note) => {
    if (note.project === current?.name) note.project = name;
  });

  const index = state.projects.findIndex((item) => (current?.id && String(item.id) === String(current.id)) || projectKey(item.folderId, item.name) === oldKey);
  if (index >= 0) state.projects[index] = record;
  else state.projects.push(record);

  selectedKey = projectKey(folderId, name);
  save();
  closeDialog('projectDialog');
  renderProjects();
  toast(t(current ? 'projects.updated' : 'projects.saved'));

  if (session.token) {
    const payload = {
      name,
      folder_id: folderId || null,
      client: record.client,
      priority: API_PRIORITY[record.priority] || 'Normal',
      start_date: start || null,
      due_date: due || null,
      description: record.description,
      milestones: titles,
    };
    bestEffort(current?.id
      ? apiRequest('/workspace/projects/' + current.id, 'PUT', payload)
      : apiRequest('/workspace/projects', 'POST', payload));
  }
}
