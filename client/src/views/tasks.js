// Halaman Tugas + Selesai + formulir tugas (termasuk sub-tugas).

import { $, esc, pathToString, stringToPath, uid } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { STATUS_ORDER, dueLabel, formatDate, isValidDate, localDate, stamp, statusClass, statusLabel } from '../core/format.js';
import { findTask, removeTask, restoreTask, save, state } from '../core/store.js';
import {
  collectProjects, countNodes, hasBlankNode, matchesDeadline, nodeAtPath,
  normalizeNode, normalizeTask, removeNodeAtPath, taskPct,
} from '../core/model.js';
import { activeView, askConfirm, closeDialog, offerUndo, openDialog, showView, toast } from '../ui/shell.js';
import { apiRequest, bestEffort, session } from '../core/api.js';
import { applyBackup, buildBackup, restoreFiles, validateBackup } from './attachments.js';

const MAX_EDITOR_DEPTH = 3;

let dueFilter = 'all';
let editorNodes = [];
// Grup folder/proyek tertutup sejak awal; kunci masuk ke sini saat dibuka user.
const expanded = new Set();
let filtering = false;

export function initTasks() {
  $('taskSearch').addEventListener('input', renderTasks);
  $('taskStatusFilter').addEventListener('change', renderTasks);
  $('taskSort').addEventListener('change', renderTasks);
  $('doneSearch').addEventListener('input', renderDone);

  document.querySelectorAll('[data-due]').forEach((chip) => {
    chip.addEventListener('click', () => {
      dueFilter = chip.dataset.due;
      document.querySelectorAll('[data-due]').forEach((item) => item.setAttribute('aria-pressed', String(item === chip)));
      renderTasks();
    });
  });

  ['taskList', 'doneList'].forEach((id) => {
    $(id).addEventListener('click', onListClick);
    $(id).addEventListener('change', onListChange);
    $(id).addEventListener('keydown', onListKeydown);
  });

  $('taskForm').addEventListener('submit', saveTask);
  $('deleteTaskBtn').addEventListener('click', deleteTask);
  $('addRootNode').addEventListener('click', () => {
    editorNodes.push(normalizeNode({}));
    renderEditor();
  });
  $('taskTree').addEventListener('input', onTreeInput);
  $('taskTree').addEventListener('click', onTreeClick);
  $('taskProject').addEventListener('change', syncFolderFromProject);

  $('exportBackup').addEventListener('click', exportBackup);
  $('importBackup').addEventListener('click', () => $('importFile').click());
  $('importFile').addEventListener('change', importBackup);
}

/* ------------------------------- daftar tugas ------------------------------ */

export function renderTasks() {
  const list = $('taskList');
  if (!list) return;

  const query = ($('taskSearch').value || '').trim().toLowerCase();
  const status = $('taskStatusFilter').value;
  const sort = $('taskSort').value;
  const today = localDate();

  const visible = state.tasks
    .filter((task) => task.status !== 'Done')
    .filter((task) => status === 'all' || task.status === status)
    .filter((task) => matchesDeadline(task, dueFilter, today))
    .filter((task) => !query || searchable(task).includes(query));

  visible.sort(sort === 'title'
    ? (a, b) => a.title.localeCompare(b.title)
    : (a, b) => (a.due || '9999').localeCompare(b.due || '9999'));

  $('taskResultSummary').textContent = t('tasks.summary', {
    shown: visible.length,
    active: state.tasks.filter((task) => task.status !== 'Done').length,
  });

  // Saat mencari/memfilter, hasil dibuka otomatis agar tidak tersembunyi di grup tertutup.
  filtering = !!query || status !== 'all' || dueFilter !== 'all';

  const groups = groupByFolder(visible);
  list.innerHTML = groups.length
    ? groups.map(folderMarkup).join('')
    : emptyState(filtering);
}

export function renderDone() {
  const query = ($('doneSearch').value || '').trim().toLowerCase();
  const done = state.tasks
    .filter((task) => task.status === 'Done')
    .filter((task) => !query || searchable(task).includes(query));

  $('doneCount').textContent = t('done.count', { n: done.length });
  $('doneList').innerHTML = done.length
    ? done.map(taskCard).join('')
    : `<div class="empty">${esc(t('done.empty'))}</div>`;
}

export function resetFilters() {
  dueFilter = 'all';
  $('taskSearch').value = '';
  $('taskStatusFilter').value = 'all';
  $('taskSort').value = 'due';
  document.querySelectorAll('[data-due]').forEach((chip) => chip.setAttribute('aria-pressed', String(chip.dataset.due === 'all')));
  renderTasks();
}

/** Buka halaman Tugas dengan kata kunci tertentu (dipakai dashboard). */
export function openTasksFor(text) {
  showView('tasksView');
  $('taskSearch').value = text || '';
  renderTasks();
}

export function focusTaskSearch() {
  showView('tasksView');
  $('taskSearch').focus();
}

const searchable = (task) => [
  task.title, task.project, task.pic, task.note,
  state.folders.find((folder) => String(folder.id) === String(task.folderId))?.name || '',
  ...task.subs.map((node) => node.title),
].join(' ').toLowerCase();

function groupByFolder(tasks) {
  const groups = state.folders.map((folder) => ({
    id: String(folder.id),
    name: folder.name,
    tasks: tasks.filter((task) => String(task.folderId) === String(folder.id)),
  }));
  const others = tasks.filter((task) => !state.folders.some((folder) => String(folder.id) === String(task.folderId)));
  if (others.length) groups.push({ id: '__none__', name: t('common.noFolder'), tasks: others });
  return groups.filter((group) => group.tasks.length);
}

function groupByProject(tasks) {
  const map = new Map();
  tasks.forEach((task) => {
    const name = task.project || t('common.noProject');
    if (!map.has(name)) map.set(name, []);
    map.get(name).push(task);
  });
  return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

function folderMarkup(group) {
  const key = 'folder::' + group.id;
  const isCollapsed = !expanded.has(key) && !filtering;
  const projects = groupByProject(group.tasks);

  return `<section class="progress-folder" id="folder-${esc(group.id)}">
    ${groupHead(key, 'progress-folder', esc(t('tasks.folderHead', { name: group.name })), t('tasks.count', { n: group.tasks.length }), isCollapsed)}
    ${isCollapsed ? '' : `<div class="progress-folder-body">
      ${projects.map(([name, tasks]) => projectMarkup(key, name, tasks)).join('')}
    </div>`}
  </section>`;
}

function projectMarkup(folderKey, name, tasks) {
  const key = folderKey + '::project::' + name;
  const isCollapsed = !expanded.has(key) && !filtering;

  return `<div class="progress-project">
    ${groupHead(key, 'progress-project', esc(name), t('tasks.count', { n: tasks.length }), isCollapsed)}
    ${isCollapsed ? '' : `<div class="progress-project-body">${tasks.map(taskCard).join('')}</div>`}
  </div>`;
}

function groupHead(key, kind, label, count, isCollapsed) {
  return `<div class="${kind}-head" role="button" tabindex="0" data-toggle="${esc(key)}" aria-expanded="${!isCollapsed}">
    <span class="tree-triangle">${isCollapsed ? '▶' : '▼'}</span>
    <span>${label}</span>
    <span class="tree-count">${esc(count)}</span>
  </div>`;
}

function emptyState(isFiltered) {
  return isFiltered
    ? `<div class="empty"><strong>${esc(t('tasks.emptyFiltered'))}</strong>${esc(t('tasks.emptyFilteredHint'))}<br>
        <button type="button" class="small" data-action="reset-filters">${esc(t('common.resetFilter'))}</button></div>`
    : `<div class="empty"><strong>${esc(t('tasks.empty'))}</strong>${esc(t('tasks.emptyHint'))}<br>
        <button type="button" class="primary" data-action="new-task">${esc(t('top.newTask'))}</button></div>`;
}

export function taskCard(task) {
  const folder = state.folders.find((item) => String(item.id) === String(task.folderId))?.name || t('common.noFolder');
  const overdue = task.status !== 'Done' && task.due && task.due < localDate();
  const pct = taskPct(task);

  return `<article class="task ${task.status === 'Done' ? 'done' : ''}">
    <div class="taskrow">
      <div class="grow">
        <div class="tasktitle">${esc(task.title)}</div>
        <div class="task-meta-chips">
          <span>${esc(task.project || t('common.noProject'))}</span>
          <span>PIC: ${esc(task.pic || t('common.unassigned'))}</span>
          <span>${esc(folder)}</span>
          <span class="${overdue ? 'late' : task.due === localDate() ? 'today' : ''}">${esc(dueLabel(task))}</span>
        </div>
      </div>
      <span class="tag status-tag ${statusClass(task.status)}">${esc(statusLabel(task.status))}</span>
    </div>
    ${task.note ? `<div class="meta">${esc(task.note)}</div>` : ''}
    ${task.subs.length ? `<details class="task-details" data-task-details="${esc(task.id)}">
      <summary>${esc(t('tasks.details', { n: countNodes(task.subs), pct }))}</summary>
      <div class="subtasks">${subtaskList(task, task.subs, [])}</div>
    </details>` : ''}
    <div class="last">${esc(t('common.updated', { when: task.updated || '—' }))}</div>
    <div class="actions">
      <label class="task-status-label">${esc(t('common.status'))}
        <select data-status-task="${esc(task.id)}" aria-label="${esc(t('tasks.statusAria', { title: task.title }))}">
          ${STATUS_ORDER.map((value) => `<option value="${value}" ${task.status === value ? 'selected' : ''}>${esc(statusLabel(value))}</option>`).join('')}
        </select>
      </label>
      <button type="button" class="small" data-attachments-task="${esc(task.id)}">${esc(task.attachments.length ? t('tasks.attachmentsCount', { n: task.attachments.length }) : t('tasks.attachments'))}</button>
      <button type="button" class="small" data-edit-task="${esc(task.id)}">${esc(t('common.edit'))}</button>
      ${task.status === 'Done' ? `<button type="button" class="small blue" data-reopen-task="${esc(task.id)}">${esc(t('tasks.reopen'))}</button>` : ''}
    </div>
  </article>`;
}

function subtaskList(task, nodes, path) {
  return nodes.map((node, index) => {
    const nodePath = [...path, index];
    return `<div class="tree-display-node ${node.done ? 'subsub-done' : ''}" style="--depth:${Math.min(nodePath.length - 1, 12)}">
      <input type="checkbox" ${node.done ? 'checked' : ''} aria-label="${esc(node.title || t('common.untitled'))}"
        data-check-task="${esc(task.id)}" data-check-path="${pathToString(nodePath)}">
      <div class="tree-display-content">
        <div class="tree-display-title">
          <strong>${esc(node.title || t('common.untitled'))}</strong>
          ${node.pic ? `<span class="sub-pic-badge">PIC: ${esc(node.pic)}</span>` : ''}
          ${node.due ? `<span class="sub-due-badge">${esc(formatDate(node.due))}</span>` : ''}
        </div>
        ${node.detail ? `<div class="tree-display-detail">${esc(node.detail)}</div>` : ''}
        ${node.children?.length ? `<div class="tree-display-children">${subtaskList(task, node.children, nodePath)}</div>` : ''}
      </div>
    </div>`;
  }).join('');
}

/* --------------------------------- event ---------------------------------- */

function onListClick(event) {
  const toggle = event.target.closest('[data-toggle]');
  if (toggle) {
    const key = toggle.dataset.toggle;
    if (expanded.has(key)) expanded.delete(key);
    else expanded.add(key);
    renderTasks();
    return;
  }

  const edit = event.target.closest('[data-edit-task]');
  if (edit) {
    openTaskDialog(edit.dataset.editTask);
    return;
  }

  const reopen = event.target.closest('[data-reopen-task]');
  if (reopen) changeTaskStatus(reopen.dataset.reopenTask, 'In Progress');
}

function onListKeydown(event) {
  const toggle = event.target.closest('[data-toggle]');
  if (!toggle || !['Enter', ' '].includes(event.key)) return;
  event.preventDefault();
  toggle.click();
}

function onListChange(event) {
  const select = event.target.closest('[data-status-task]');
  if (select) {
    changeTaskStatus(select.dataset.statusTask, select.value);
    return;
  }

  const checkbox = event.target.closest('[data-check-task]');
  if (checkbox) toggleSubtask(checkbox.dataset.checkTask, stringToPath(checkbox.dataset.checkPath), checkbox.checked);
}

export function changeTaskStatus(id, status) {
  const task = findTask(id);
  if (!task || task.status === status) return;

  const previous = { status: task.status, updated: task.updated };
  task.status = status;
  task.updated = stamp();
  save();

  offerUndo(t('task.undo.status', { status: statusLabel(status) }), () => {
    const current = findTask(id);
    if (!current) return;
    Object.assign(current, previous);
    save();
  });

  if (session.token) {
    const apiStatus = status === 'Done' ? 'done' : status === 'Review' ? 'hold' : 'open';
    bestEffort(apiRequest('/workspace/tasks/' + id, 'PUT', { status: apiStatus }));
  }
}

function toggleSubtask(taskId, path, done) {
  const task = findTask(taskId);
  const node = nodeAtPath(task?.subs || [], path);
  if (!node) return;

  node.done = done;
  task.updated = stamp();
  save();

  if (session.token && node.id) bestEffort(apiRequest('/workspace/subtasks/' + node.id + '/toggle', 'PUT'));
}

/* ------------------------------ formulir tugas ----------------------------- */

export function openTaskDialog(taskId = null) {
  const task = taskId ? findTask(taskId) : null;

  $('taskForm').reset();
  $('taskFormError').classList.add('hidden');
  $('taskId').value = task ? task.id : '';
  $('taskDialogTitle').textContent = t(task ? 'task.dialog.edit' : 'task.dialog.new');
  $('deleteTaskBtn').classList.toggle('hidden', !task);
  $('taskDocs').innerHTML = '';

  fillFolderOptions();
  fillProjectOptions(task);

  if (task) {
    $('taskTitle').value = task.title;
    $('taskPic').value = task.pic;
    $('taskStatus').value = task.status;
    $('taskStart').value = task.start;
    $('taskDue').value = task.due;
    $('taskNote').value = task.note;
    $('taskFolder').value = task.folderId || '';
    editorNodes = structuredClone(task.subs || []);
    $('taskDocs').innerHTML = `<div class="editor-docs">
      <div class="editor-doc-head">
        <strong>${esc(t('task.doc.head', { n: task.attachments.length }))}</strong>
        <button type="button" data-attachments-task="${esc(task.id)}">${esc(t('task.doc.add'))}</button>
      </div>
    </div>`;
  } else {
    editorNodes = [];
    $('taskDocs').innerHTML = `<p class="helper">${esc(t('task.form.docsHint'))}</p>`;
  }

  renderEditor();
  openDialog('taskDialog');
  $('taskTitle').focus();
}

function fillFolderOptions() {
  $('taskFolder').innerHTML = `<option value="">${esc(t('common.noFolder'))}</option>`
    + state.folders.map((folder) => `<option value="${esc(folder.id)}">${esc(folder.name)}</option>`).join('');
}

function fillProjectOptions(task) {
  const projects = collectProjects(state.projects, state.tasks);
  $('taskProject').innerHTML = `<option value="">${esc(t('common.noProject'))}</option>`
    + projects.map((project) => `<option value="${esc(project.key)}">${esc(project.name)}</option>`).join('');

  if (!task) return;
  const match = projects.find((project) => (task.projectId && project.id === task.projectId)
    || (!task.projectId && project.name === task.project));
  $('taskProject').value = match ? match.key : '';
}

function syncFolderFromProject() {
  const projects = collectProjects(state.projects, state.tasks);
  const project = projects.find((item) => item.key === $('taskProject').value);
  if (project?.folderId) $('taskFolder').value = project.folderId;
}

function renderEditor() {
  const container = $('taskTree');
  container.innerHTML = editorNodes.length
    ? editorMarkup(editorNodes, [], 1)
    : `<p class="helper">${esc(t('task.form.noSubs'))}</p>`;
}

const LEVEL_KEYS = { 1: 'task.level.sub', 2: 'task.level.detail', 3: 'task.level.subdetail' };

function editorMarkup(nodes, path, depth) {
  const levelLabel = t(LEVEL_KEYS[depth]);

  return nodes.map((node, index) => {
    const nodePath = [...path, index];
    const value = pathToString(nodePath);
    const children = depth < MAX_EDITOR_DEPTH ? editorMarkup(node.children || [], nodePath, depth + 1) : '';
    const addChild = depth < MAX_EDITOR_DEPTH
      ? `<button type="button" class="small" data-add-node="${value}">${esc(t(depth === 1 ? 'task.add.detail' : 'task.add.subdetail'))}</button>`
      : '';

    return `<div class="tree-editor-node level-${Math.min(depth + 1, 20)}">
      <div class="tree-editor-meta">${esc(levelLabel)} ${depth}</div>
      <div class="tree-editor-fields">
        <input placeholder="${esc(t('task.field.name', { level: levelLabel }))}" value="${esc(node.title)}" data-node-path="${value}" data-node-field="title">
        <input placeholder="${esc(t('task.field.detailPh'))}" value="${esc(node.detail)}" data-node-path="${value}" data-node-field="detail">
        <input placeholder="${esc(t('task.field.picPh'))}" value="${esc(node.pic)}" data-node-path="${value}" data-node-field="pic">
        <div class="detail-dates">
          <label>${esc(t('common.start'))}<input type="date" min="1900-01-01" max="2200-12-31" value="${esc(node.start)}" data-node-path="${value}" data-node-field="start"></label>
          <label>${esc(t('common.due'))}<input type="date" min="1900-01-01" max="2200-12-31" value="${esc(node.due)}" data-node-path="${value}" data-node-field="due"></label>
        </div>
        <button type="button" class="small" data-remove-node="${value}">${esc(t('common.delete'))}</button>
      </div>
      ${children}
      <div class="tree-editor-actions">${addChild}</div>
    </div>`;
  }).join('');
}

function onTreeInput(event) {
  const field = event.target.dataset?.nodeField;
  if (!field) return;
  const node = nodeAtPath(editorNodes, stringToPath(event.target.dataset.nodePath));
  if (node) node[field] = event.target.value;
}

function onTreeClick(event) {
  const add = event.target.closest('[data-add-node]');
  if (add) {
    const parent = nodeAtPath(editorNodes, stringToPath(add.dataset.addNode));
    if (!parent) return;
    parent.children = parent.children || [];
    parent.children.push(normalizeNode({}));
    renderEditor();
    return;
  }

  const remove = event.target.closest('[data-remove-node]');
  if (!remove) return;
  const path = stringToPath(remove.dataset.removeNode);
  const node = nodeAtPath(editorNodes, path);
  if (!node) return;
  if ((node.title || node.children?.length) && !askConfirm(t('task.confirm.removeNode'))) return;
  removeNodeAtPath(editorNodes, path);
  renderEditor();
}

function formError(message) {
  const el = $('taskFormError');
  el.textContent = message;
  el.classList.remove('hidden');
  el.scrollIntoView({ block: 'nearest' });
}

async function saveTask(event) {
  event.preventDefault();

  const title = $('taskTitle').value.trim();
  if (!title) {
    formError(t('task.form.err.title'));
    $('taskTitle').focus();
    return;
  }
  if (hasBlankNode(editorNodes)) {
    formError(t('task.form.err.blank'));
    return;
  }

  const start = $('taskStart').value;
  const due = $('taskDue').value;
  if (!isValidDate(start) || !isValidDate(due)) {
    formError(t('task.form.err.date'));
    return;
  }
  if (start && due && start > due) {
    formError(t('task.form.err.order'));
    return;
  }

  $('taskFormError').classList.add('hidden');

  const id = $('taskId').value;
  const existing = id ? findTask(id) : null;
  const projects = collectProjects(state.projects, state.tasks);
  const project = projects.find((item) => item.key === $('taskProject').value);

  const task = normalizeTask({
    ...(existing || {}),
    id: id || uid(),
    title,
    project: project?.name || '',
    projectId: project?.id || '',
    folderId: project?.folderId || $('taskFolder').value || '',
    pic: $('taskPic').value.trim(),
    status: $('taskStatus').value,
    start,
    due,
    note: $('taskNote').value.trim(),
    updated: stamp(),
    subs: editorNodes,
    attachments: existing?.attachments || [],
  });

  if (existing) state.tasks = state.tasks.map((item) => (String(item.id) === String(id) ? task : item));
  else state.tasks.unshift(task);

  save();
  closeDialog('taskDialog');
  if (activeView() !== 'projectsView') showView('tasksView');
  toast(t(existing ? 'task.updated' : 'task.saved'));
  await pushTask(task, !existing);
}

async function pushTask(task, isNew) {
  if (!session.token) return;

  const payload = {
    title: task.title,
    project: task.project || 'General',
    folderId: task.folderId || null,
    pic: task.pic,
    due: task.due || null,
    status: task.status === 'Done' ? 'done' : task.status === 'Review' ? 'hold' : 'open',
    note: task.note,
    subs: task.subs,
    gantt_start: task.start || null,
    gantt_finish: task.due || null,
  };

  if (isNew) {
    const created = await bestEffort(apiRequest('/workspace/tasks', 'POST', payload));
    if (created?.id) {
      task.id = String(created.id);
      save();
    }
    return;
  }

  await bestEffort(apiRequest('/workspace/tasks/' + task.id, 'PUT', payload));
}

function deleteTask() {
  const id = $('taskId').value;
  const removed = removeTask(id);
  if (!removed) return;
  if (!askConfirm(t('task.confirm.delete'))) {
    restoreTask(removed.removed, removed.index);
    return;
  }

  save();
  closeDialog('taskDialog');
  showView('tasksView');
  toast(t('task.deleted'));
  offerUndo(t('task.undo.deleted'), () => {
    restoreTask(removed.removed, removed.index);
    save();
  });

  if (session.token) bestEffort(apiRequest('/workspace/tasks/' + id, 'DELETE'));
}

/* --------------------------------- cadangan -------------------------------- */

function downloadJSON(data, name) {
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

async function exportBackup() {
  const button = $('exportBackup');
  button.disabled = true;
  button.textContent = t('task.export.preparing');
  try {
    downloadJSON(await buildBackup(), 'infimech-backup.json');
    toast(t('task.export.done'));
  } catch (error) {
    toast(t('task.export.fail', { msg: error.message }));
  } finally {
    button.disabled = false;
    button.textContent = t('tasks.export');
  }
}

async function importBackup(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  try {
    const data = validateBackup(JSON.parse(await file.text()));
    if (!askConfirm(t('task.import.confirm'))) return;
    await restoreFiles(data);
    applyBackup(data);
    save();
    toast(t('task.import.done'));
  } catch (error) {
    toast(t('task.import.fail', { msg: error.message }));
  } finally {
    event.target.value = '';
  }
}
