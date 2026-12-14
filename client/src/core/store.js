// State aplikasi + penyimpanan browser. Satu tempat menulis, satu tempat memberi kabar.

import { normalizeTask } from './model.js';
import { stamp } from './format.js';
import { t } from './i18n.js';

const KEYS = {
  tasks: 'imxSimpleTasks',
  folders: 'imxTaskFolders',
  notes: 'imxSimpleNotes',
  projects: 'imxProjects',
  mode: 'imxRegisterMode',
};

export const defaultFolders = () => [
  { id: 'folder-it', name: t('seed.folder.it'), description: t('seed.folder.itDesc') },
  { id: 'folder-simulasi', name: t('seed.folder.simulation'), description: t('seed.folder.simulationDesc') },
  { id: 'folder-internal', name: t('seed.folder.internal'), description: t('seed.folder.internalDesc') },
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
    console.warn('Browser storage is full; data was not saved.', error);
  }
}

export function load() {
  const storedTasks = read(KEYS.tasks, null);
  state.demo = !Array.isArray(storedTasks);
  state.tasks = (Array.isArray(storedTasks) ? storedTasks : demoTasks()).map(normalizeTask);
  state.folders = read(KEYS.folders, defaultFolders());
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

function demoTasks() {
  return [
    {
      id: 'demo-1',
      title: t('seed.task1'),
      project: 'SO2 Scrubber',
      folderId: 'folder-simulasi',
      pic: 'Engineer A',
      start: '2026-10-08',
      due: '2026-10-15',
      status: 'In Progress',
      note: t('seed.task1Note'),
      updated: stamp(),
      subs: [
        { id: 'demo-1-a', title: t('seed.task1Sub1'), detail: t('seed.task1Sub1Detail'), pic: 'Engineer C', due: '2026-10-13', done: true },
        { id: 'demo-1-b', title: t('seed.task1Sub2'), detail: t('seed.task1Sub2Detail'), pic: 'Engineer A', due: '2026-10-14', done: false },
      ],
    },
    {
      id: 'demo-2',
      title: t('seed.task2'),
      project: 'Tank 190D-19',
      folderId: 'folder-simulasi',
      pic: 'Engineer B',
      start: '2026-10-09',
      due: '2026-10-14',
      status: 'Review',
      note: t('seed.task2Note'),
      updated: stamp(),
      subs: [{ id: 'demo-2-a', title: t('seed.task2Sub1'), detail: '', pic: 'Engineer B', due: '2026-10-14', done: true }],
    },
  ];
}
