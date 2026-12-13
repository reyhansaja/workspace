// State aplikasi + penyimpanan browser. Satu tempat menulis, satu tempat memberi kabar.

import { normalizeTask, projectKey } from './model.js';
import { stamp } from './format.js';

const KEYS = {
  tasks: 'imxSimpleTasks',
  folders: 'imxTaskFolders',
  notes: 'imxSimpleNotes',
  projects: 'imxProjects',
  mode: 'imxRegisterMode',
};

export const DEFAULT_FOLDERS = [
  { id: 'folder-it', name: 'IT', description: 'Pekerjaan IT dan pengembangan sistem' },
  { id: 'folder-simulasi', name: 'Simulasi', description: 'Pekerjaan CFD, FEA, dan simulasi teknik' },
  { id: 'folder-internal', name: 'Manajemen Internal', description: 'Pekerjaan internal dan manajemen perusahaan' },
];

export const state = {
  tasks: [],
  folders: [],
  notes: [],
  projects: [],
  registerMode: 'list',
  demo: false,
};

const listeners = new Set();
export const subscribe = (listener) => listeners.add(listener);
const emit = () => listeners.forEach((listener) => listener());

function read(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn('Penyimpanan browser tidak cukup untuk menyimpan data.', error);
  }
}

export function load() {
  const storedTasks = read(KEYS.tasks, null);
  state.demo = !Array.isArray(storedTasks);
  state.tasks = (Array.isArray(storedTasks) ? storedTasks : demoTasks()).map(normalizeTask);
  state.folders = read(KEYS.folders, DEFAULT_FOLDERS);
  state.notes = read(KEYS.notes, []);
  state.projects = read(KEYS.projects, []);
  state.registerMode = localStorage.getItem(KEYS.mode) === 'cards' ? 'cards' : 'list';
}

export function save() {
  write(KEYS.tasks, state.tasks);
  write(KEYS.folders, state.folders);
  write(KEYS.notes, state.notes);
  write(KEYS.projects, state.projects);
  emit();
}

export function saveRegisterMode(mode) {
  state.registerMode = mode;
  try {
    localStorage.setItem(KEYS.mode, mode);
  } catch {
    /* preferensi tampilan tidak penting bila penyimpanan penuh */
  }
}

export const dismissDemo = () => {
  state.demo = false;
};

export const findTask = (id) => state.tasks.find((task) => String(task.id) === String(id)) || null;

export const findFolder = (id) => state.folders.find((folder) => String(folder.id) === String(id)) || null;

export const findProjectRecord = (id) => state.projects.find((project) => String(project.id) === String(id)) || null;

export function removeTask(id) {
  const index = state.tasks.findIndex((task) => String(task.id) === String(id));
  if (index < 0) return null;
  const [removed] = state.tasks.splice(index, 1);
  return { removed, index };
}

export function restoreTask(task, index) {
  if (state.tasks.some((item) => item.id === task.id)) return;
  state.tasks.splice(Math.min(index, state.tasks.length), 0, task);
}

/** Proyek tersimpan untuk nama+folder tertentu (dipakai saat menyimpan tugas). */
export function upsertProjectFor(name, folderId) {
  const key = projectKey(folderId, name);
  return state.projects.find((project) => projectKey(project.folderId, project.name) === key) || null;
}

function demoTasks() {
  return [
    {
      id: 'demo-1',
      title: 'Tinjau hasil simulasi CFD',
      project: 'SO2 Scrubber',
      folderId: 'folder-simulasi',
      pic: 'Engineer A',
      start: '2026-10-08',
      due: '2026-10-15',
      status: 'In Progress',
      note: 'Periksa konvergensi sebelum laporan final.',
      updated: stamp(),
      subs: [
        { id: 'demo-1-a', title: 'Periksa residual solver', detail: 'Pastikan residual memenuhi kriteria.', pic: 'Engineer C', due: '2026-10-13', done: true },
        { id: 'demo-1-b', title: 'Validasi pressure drop', detail: 'Bandingkan dengan basis desain.', pic: 'Engineer A', due: '2026-10-14', done: false },
      ],
    },
    {
      id: 'demo-2',
      title: 'Revisi laporan FEA',
      project: 'Tangki 190D-19',
      folderId: 'folder-simulasi',
      pic: 'Engineer B',
      start: '2026-10-09',
      due: '2026-10-14',
      status: 'Review',
      note: 'Draf siap diperiksa.',
      updated: stamp(),
      subs: [{ id: 'demo-2-a', title: 'Perbarui tabel hasil', detail: '', pic: 'Engineer B', due: '2026-10-14', done: true }],
    },
  ];
}
