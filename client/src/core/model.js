// Model data murni: normalisasi, pohon sub-tugas, dan turunan proyek.
// Semua fungsi menerima data sebagai argumen sehingga mudah diuji dan tidak
// bergantung pada state global. Nilai status/tahap memakai kode stabil; teks
// tampilannya diterjemahkan oleh i18n.

import { uid } from './dom.js';
import { t } from './i18n.js';
import { STATUS_ORDER, localDate } from './format.js';

export const PROJECT_STAGES = ['prep', 'active', 'done'];

export function normalizeNode(node = {}) {
  return {
    id: String(node.id || uid()),
    title: String(node.title || ''),
    detail: String(node.detail || node.description || ''),
    pic: String(node.pic || ''),
    start: String(node.start || ''),
    due: String(node.due || node.deadline || ''),
    done: !!node.done,
    predecessors: Array.isArray(node.predecessors) ? node.predecessors : [],
    attachments: Array.isArray(node.attachments) ? node.attachments : [],
    children: (Array.isArray(node.children) ? node.children : []).map(normalizeNode),
  };
}

export function normalizeTask(task = {}) {
  return {
    ...task,
    id: String(task.id || uid()),
    title: String(task.title || ''),
    project: String(task.project || ''),
    projectId: task.projectId != null ? String(task.projectId) : '',
    folderId: task.folderId != null ? String(task.folderId) : '',
    pic: String(task.pic || ''),
    start: String(task.start || task.gantt_start || ''),
    due: String(task.due || task.gantt_finish || ''),
    status: STATUS_ORDER.includes(task.status) ? task.status : 'Open',
    priority: ['normal', 'high', 'low'].includes(task.priority) ? task.priority : 'normal',
    note: String(task.note || ''),
    updated: String(task.updated || ''),
    predecessors: Array.isArray(task.predecessors) ? task.predecessors : [],
    attachments: Array.isArray(task.attachments) ? task.attachments : [],
    subs: (Array.isArray(task.subs) ? task.subs : []).map(normalizeNode),
  };
}

export const flatten = (nodes = []) => (nodes || []).flatMap((node) => [node, ...flatten(node.children)]);

export const countNodes = (nodes = []) => flatten(nodes).length;

export const countDone = (nodes = []) => flatten(nodes).filter((node) => node.done).length;

export const hasBlankNode = (nodes = []) => flatten(nodes).some((node) => !node.title.trim());

export function findNode(nodes = [], id) {
  return flatten(nodes).find((node) => String(node.id) === String(id)) || null;
}

export function nodeAtPath(nodes = [], path = []) {
  let list = nodes;
  let node = null;
  for (const index of path) {
    node = list?.[index];
    if (!node) return null;
    list = node.children;
  }
  return node;
}

export function removeNodeAtPath(nodes = [], path = []) {
  if (!path.length) return;
  const parent = nodeAtPath(nodes, path.slice(0, -1));
  const list = parent ? parent.children : nodes;
  list.splice(path[path.length - 1], 1);
}

/** Progres tugas: dari sub-tugas bila ada, selain itu dari status. */
export function taskPct(task) {
  if (task.status === 'Done') return 100;
  const nodes = flatten(task.subs || []);
  if (nodes.length) return Math.round((nodes.filter((node) => node.done).length / nodes.length) * 100);
  if (task.status === 'Review') return 85;
  if (task.status === 'In Progress') return 50;
  return 0;
}

export const projectKey = (folderId, name) => JSON.stringify([String(folderId || ''), String(name || '').trim()]);

export const stageForPct = (pct) => (pct >= 100 ? 'done' : pct > 0 ? 'active' : 'prep');

export const taskDeadlines = (task) => [task.due, ...flatten(task.subs || []).map((node) => node.due)].filter(Boolean).sort();

/**
 * Gabungkan proyek tersimpan dengan tugas. Tugas terhubung lewat projectId,
 * atau lewat nama+folder untuk data lama.
 */
export function collectProjects(records = [], tasks = []) {
  const projects = (records || []).map((record) => {
    const project = {
      ...record,
      id: record.id != null ? String(record.id) : '',
      folderId: String(record.folderId || ''),
      priority: ['normal', 'high', 'low'].includes(record.priority) ? record.priority : 'normal',
      milestones: Array.isArray(record.milestones) ? record.milestones : [],
      items: [],
      managed: true,
    };
    project.key = projectKey(project.folderId, project.name);
    return project;
  });

  const byKey = new Map(projects.map((project) => [project.key, project]));
  const byId = new Map(projects.filter((project) => project.id).map((project) => [project.id, project]));

  (tasks || []).forEach((task) => {
    const name = String(task.project || '').trim();
    if (!name && !task.projectId) return;
    let project = task.projectId ? byId.get(String(task.projectId)) : null;
    if (!project) project = byKey.get(projectKey(task.folderId, name));
    if (!project) {
      project = { id: '', name: name || t('common.noProject'), folderId: String(task.folderId || ''), milestones: [], items: [], managed: false };
      project.key = projectKey(project.folderId, project.name);
      byKey.set(project.key, project);
      projects.push(project);
    }
    project.items.push(task);
  });

  return projects
    .map(decorateProject)
    .sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999') || a.name.localeCompare(b.name));
}

function decorateProject(project) {
  const count = project.items.length;
  const done = project.items.filter((task) => task.status === 'Done').length;
  const pct = count ? Math.round(project.items.reduce((sum, task) => sum + taskPct(task), 0) / count) : 0;
  const dates = project.items.flatMap(taskDeadlines).sort();
  const deadline = project.due || dates.at(-1) || '';
  const lateTasks = project.items.filter((task) => task.due && task.status !== 'Done' && task.due < localDate()).length;

  let state = 'notStarted';
  if (count && done === count) state = 'done';
  else if ((deadline && deadline < localDate()) || lateTasks) state = 'overdue';
  else if (project.items.some((task) => task.status !== 'Open')) state = 'active';

  return { ...project, count, done, pct, deadline, lateTasks, state, stage: stageForPct(pct) };
}

/** Baris dokumen: setiap lampiran tugas/sub-tugas beserta lokasinya. */
export function documentRows(tasks = [], folders = []) {
  const rows = [];
  const folderName = (id) => folders.find((folder) => String(folder.id) === String(id))?.name || t('common.noFolder');

  const walk = (task, node, trail) => {
    const path = [...trail, { id: node.id, name: node.title || t('common.untitled') }];
    (node.attachments || []).forEach((file) => rows.push({
      taskId: task.id,
      nodeId: node === task ? '' : node.id,
      file,
      taskStatus: task.status,
      project: task.project || t('common.noProject'),
      folder: folderName(task.folderId),
      path,
    }));
    const children = node === task ? node.subs || [] : node.children || [];
    children.forEach((child) => walk(task, child, path));
  };

  (tasks || []).forEach((task) => walk(task, task, []));
  return rows;
}

export function matchesDeadline(task, filter, today = localDate()) {
  if (filter === 'all') return true;
  if (!task.due) return false;
  if (filter === 'late') return task.status !== 'Done' && task.due < today;
  if (filter === 'today') return task.due === today;
  if (filter === 'week') {
    const end = new Date();
    end.setDate(end.getDate() + 7);
    return task.due > today && task.due <= localDate(end);
  }
  return true;
}
