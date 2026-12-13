// Halaman Jadwal (Gantt): baris pekerjaan + linimasa SVG sederhana.

import { $, esc } from '../core/dom.js';
import { dateNumber, formatDate, localDate } from '../core/format.js';
import { findTask, save, state } from '../core/store.js';
import { collectProjects, countDone, countNodes, taskPct } from '../core/model.js';
import { closeDialog, openDialog, toast } from '../ui/shell.js';
import { apiRequest, bestEffort, session } from '../core/api.js';
import { openProjectDialog } from './projects.js';

const collapsed = new Set();
let editingKey = null;

export function initGantt() {
  $('ganttProject').addEventListener('change', () => {
    collapsed.clear();
    renderGantt();
  });
  $('ganttScale').addEventListener('change', renderGantt);
  $('ganttTodayBtn').addEventListener('click', scrollToToday);
  $('ganttExpandBtn').addEventListener('click', () => {
    collapsed.clear();
    renderGantt();
  });
  $('ganttCollapseBtn').addEventListener('click', () => {
    buildRows().filter((row) => row.childKeys.length).forEach((row) => collapsed.add(row.key));
    renderGantt();
  });
  $('ganttCanvas').addEventListener('click', onCanvasClick);
  $('ganttCanvas').addEventListener('keydown', onCanvasKeydown);
  $('ganttForm').addEventListener('submit', saveSchedule);
}

export function renderGantt() {
  syncProjectOptions();

  const rows = buildRows();
  const canvas = $('ganttCanvas');
  if (!rows.length) {
    canvas.innerHTML = '<div class="empty">Belum ada pekerjaan untuk ditampilkan. Tambahkan tugas dari halaman Tugas.</div>';
    $('ganttSummary').textContent = '';
    $('ganttWarnings').textContent = '';
    return;
  }

  const map = new Map(rows.map((row) => [row.key, row]));
  const visible = rows.filter((row) => {
    let parent = row.parentKey;
    while (parent) {
      if (collapsed.has(parent)) return false;
      parent = map.get(parent)?.parentKey;
    }
    return true;
  });

  const today = dateNumber(localDate());
  const points = rows.flatMap((row) => [row.rangeStart, row.rangeFinish]).filter(Number.isFinite);
  const first = (points.length ? Math.min(...points) : today) - 4;
  const last = (points.length ? Math.max(...points) : today + 30) + 5;
  const scale = $('ganttScale').value;
  const px = Math.min(scale === 'day' ? 34 : scale === 'week' ? 13 : 4, 24000 / (last - first + 1));
  const width = Math.max(740, (last - first + 1) * px);
  const step = Math.max(scale === 'day' ? 1 : scale === 'week' ? 7 : 30, Math.ceil(65 / px));
  const height = 64 + visible.length * 44;
  const x = (day) => (day - first) * px;

  const names = visible.map((row) => `<div class="gantt-name-row ${row.kind === 'project' ? 'gantt-project-row' : ''}" style="padding-left:${Math.min(row.depth, 10) * 14 + 6}px">
    ${row.childKeys.length
      ? `<button type="button" class="gantt-toggle" data-gantt-toggle="${esc(row.key)}" aria-expanded="${!collapsed.has(row.key)}" aria-label="Buka atau tutup ${esc(row.title)}">${collapsed.has(row.key) ? '▶' : '▼'}</button>`
      : '<span style="width:24px;flex:none"></span>'}
    <button type="button" class="gantt-name-button ${row.childKeys.length ? 'parent' : ''}" data-gantt-edit="${esc(row.key)}" title="${esc(row.title)}">${row.kind === 'project' ? 'Proyek · ' : row.wbs + ' '}${esc(row.title)}</button>
    <span class="gantt-duration">${duration(row)}</span>
    <button type="button" class="small gantt-edit-btn" data-gantt-edit="${esc(row.key)}">Atur</button>
  </div>`).join('');

  let svg = `<svg class="gantt-chart" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Linimasa proyek">
    <rect width="${width}" height="64" fill="#f7faff"/>`;

  for (let day = first; day <= last; day += step) {
    svg += `<line x1="${x(day)}" y1="32" x2="${x(day)}" y2="${height}" stroke="#edf1f6"/>
      <text x="${x(day) + 5}" y="49" font-size="10" fill="#7b8798">${ganttDate(day)}</text>`;
  }

  visible.forEach((row, index) => {
    const y = 64 + index * 44;
    svg += `<rect x="0" y="${y}" width="${width}" height="44" fill="${index % 2 ? '#fbfcfe' : '#ffffff'}"/>`;

    if (row.kind === 'project') {
      if (Number.isFinite(row.rangeStart) && Number.isFinite(row.rangeFinish)) {
        const left = x(row.rangeStart);
        const barWidth = Math.max(px, (row.rangeFinish - row.rangeStart + 1) * px);
        svg += `<g class="gantt-bar" tabindex="0" role="button" data-gantt-edit="${esc(row.key)}" aria-label="Ringkasan ${esc(row.title)}">
          <rect x="${left}" y="${y + 15}" width="${barWidth}" height="8" rx="3" fill="#c3ccd8"/>
          <rect x="${left}" y="${y + 15}" width="${(barWidth * row.pct) / 100}" height="8" rx="3" fill="#74879e"/>
          <title>${esc(row.title)} · ${row.pct}%</title>
        </g>`;
      }
      return;
    }

    if (Number.isFinite(row.rangeStart) && Number.isFinite(row.rangeFinish)) {
      const left = x(row.rangeStart);
      const barWidth = Math.max(px, (row.rangeFinish - row.rangeStart + 1) * px);
      svg += `<g class="gantt-bar" tabindex="0" role="button" data-gantt-edit="${esc(row.key)}" aria-label="${esc(row.title)}, ${esc(row.startText)} sampai ${esc(row.finishText)}">
        <rect x="${left}" y="${y + 13}" width="${barWidth}" height="18" rx="5" fill="#3487ec" opacity="0.3"/>
        <rect x="${left}" y="${y + 13}" width="${Math.max(4, (barWidth * row.pct) / 100)}" height="18" rx="5" fill="#1b52a4"/>
        <text x="${left + 6}" y="${y + 26}" font-size="10" fill="#0b2b55">${row.pct}%</text>
        <title>${esc(row.title)} · ${esc(formatDate(row.startText))} – ${esc(formatDate(row.finishText))}</title>
      </g>`;
    } else if (Number.isFinite(row.rangeStart)) {
      svg += `<g class="gantt-bar" tabindex="0" role="button" data-gantt-edit="${esc(row.key)}" aria-label="Mulai ${esc(row.title)} ${esc(formatDate(row.startText))}">
        <circle cx="${x(row.rangeStart) + px / 2}" cy="${y + 22}" r="6" fill="#2563eb"/>
        <title>Mulai · ${esc(formatDate(row.startText))}</title>
      </g>`;
    } else if (Number.isFinite(row.rangeFinish)) {
      svg += `<g class="gantt-bar" tabindex="0" role="button" data-gantt-edit="${esc(row.key)}" aria-label="Tenggat ${esc(row.title)} ${esc(formatDate(row.finishText))}">
        <path d="M${x(row.rangeFinish) + px / 2} ${y + 14}l8 8 -8 8 -8 -8Z" fill="#173e81" stroke="#ffffff"/>
        <title>Tenggat · ${esc(formatDate(row.finishText))}</title>
      </g>`;
    } else {
      svg += `<text x="12" y="${y + 26}" font-size="11" fill="#9aa7b9">Belum dijadwalkan</text>`;
    }
  });

  if (today >= first && today <= last) {
    svg += `<line x1="${x(today)}" y1="0" x2="${x(today)}" y2="${height}" stroke="#c16aaa" stroke-width="1.5" stroke-dasharray="5 4"/>
      <text x="${x(today) + 4}" y="61" fill="#a34d8b" font-size="9">Hari ini</text>`;
  }
  svg += '</svg>';

  canvas.innerHTML = `<div class="gantt-grid">
    <div class="gantt-left">
      <div class="gantt-table-head"><span>Pekerjaan / WBS</span><span>Durasi</span></div>
      ${names}
    </div>
    <div>${svg}</div>
  </div>`;

  $('ganttViewport').dataset.todayX = String(x(today));
  $('ganttViewport').dataset.todayInRange = String(today >= first && today <= last);

  const projects = new Set(rows.filter((row) => row.kind === 'project').map((row) => row.key)).size;
  const activities = rows.filter((row) => row.kind !== 'project').length;
  $('ganttSummary').textContent = points.length
    ? `Rentang ${formatDate(ganttDateISO(first + 4))} – ${formatDate(ganttDateISO(last - 5))} · ${activities} kegiatan · ${projects} proyek`
    : 'Belum ada tanggal. Klik “Atur” pada baris pekerjaan untuk mengisi tanggal mulai dan tenggat.';

  $('ganttWarnings').textContent = warnings(rows);
}

const ganttDate = (day) => new Date(day * 86400000).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

const ganttDateISO = (day) => new Date(day * 86400000).toISOString().slice(0, 10);

const duration = (row) => (Number.isFinite(row.rangeStart) && Number.isFinite(row.rangeFinish)
  ? Math.max(0, row.rangeFinish - row.rangeStart + 1) + ' hari'
  : '—');

function warnings(rows) {
  const map = new Map(rows.map((row) => [row.key, row]));
  const messages = [];

  rows.forEach((row) => {
    if (Number.isFinite(row.start) && Number.isFinite(row.finish) && row.start > row.finish) {
      messages.push(row.title + ': tenggat sebelum tanggal mulai.');
    }
    (row.node?.predecessors || []).forEach((key) => {
      const predecessor = map.get(key);
      if (!predecessor) return;
      if (Number.isFinite(predecessor.rangeFinish) && Number.isFinite(row.rangeStart) && row.rangeStart <= predecessor.rangeFinish) {
        messages.push(row.title + ': dimulai sebelum "' + predecessor.title + '" selesai.');
      }
    });
  });

  return messages.slice(0, 3).join(' · ');
}

function syncProjectOptions() {
  const select = $('ganttProject');
  const current = select.value || 'all';
  const projects = collectProjects(state.projects, state.tasks);

  select.innerHTML = '<option value="all">Semua proyek</option>'
    + projects.map((project) => `<option value="${esc(project.key)}">${esc(project.name)}</option>`).join('');
  select.value = [...select.options].some((option) => option.value === current) ? current : 'all';
}

function makeRow(data) {
  return { ...data, childKeys: [], rangeStart: data.start, rangeFinish: data.finish };
}

function buildRows() {
  const projects = collectProjects(state.projects, state.tasks);
  const selection = $('ganttProject').value || 'all';
  const rows = [];

  projects
    .filter((project) => selection === 'all' || project.key === selection)
    .forEach((project) => {
      const projectRow = makeRow({
        key: 'project:' + project.key,
        kind: 'project',
        depth: 0,
        wbs: '',
        title: project.name,
        pct: project.pct,
        start: dateNumber(project.start),
        finish: dateNumber(project.due),
        startText: project.start,
        finishText: project.due,
        parentKey: null,
      });
      rows.push(projectRow);
      project.items.forEach((task, index) => walkTask(task, task, 1, projectRow, String(index + 1), rows));
    });

  state.tasks
    .filter((task) => !String(task.project || '').trim())
    .forEach((task, index) => walkTask(task, task, 0, null, String(index + 1), rows));

  const map = new Map(rows.map((row) => [row.key, row]));
  [...rows].reverse().forEach((row) => {
    const children = row.childKeys.map((key) => map.get(key));
    const starts = [row.start, ...children.map((child) => child.rangeStart)].filter(Number.isFinite);
    const finishes = [row.finish, ...children.map((child) => child.rangeFinish)].filter(Number.isFinite);
    row.rangeStart = starts.length ? Math.min(...starts) : null;
    row.rangeFinish = finishes.length ? Math.max(...finishes) : null;
  });

  return rows;
}

function walkTask(task, node, depth, parent, wbs, rows) {
  const isTask = node === task;
  const children = isTask ? task.subs || [] : node.children || [];
  const row = makeRow({
    key: isTask ? 'task:' + task.id : 'node:' + node.id,
    kind: isTask ? 'task' : 'node',
    depth,
    wbs,
    title: node.title || 'Tanpa nama',
    taskId: task.id,
    node,
    parentKey: parent ? parent.key : null,
    start: dateNumber(node.start),
    finish: dateNumber(node.due),
    startText: node.start,
    finishText: node.due,
    pct: isTask
      ? taskPct(task)
      : node.done
        ? 100
        : node.children?.length
          ? Math.round((countDone(node.children) / countNodes(node.children)) * 100)
          : 0,
  });

  rows.push(row);
  children.forEach((child, index) => {
    const childRow = walkTask(task, child, depth + 1, row, wbs + '.' + (index + 1), rows);
    row.childKeys.push(childRow.key);
  });
  return row;
}

function onCanvasClick(event) {
  const toggle = event.target.closest('[data-gantt-toggle]');
  if (toggle) {
    const key = toggle.dataset.ganttToggle;
    if (collapsed.has(key)) collapsed.delete(key);
    else collapsed.add(key);
    renderGantt();
    return;
  }

  const edit = event.target.closest('[data-gantt-edit]');
  if (edit) openScheduleEditor(edit.dataset.ganttEdit);
}

function onCanvasKeydown(event) {
  if (!['Enter', ' '].includes(event.key)) return;
  if (!event.target.matches('g[data-gantt-edit]')) return;
  event.preventDefault();
  openScheduleEditor(event.target.dataset.ganttEdit);
}

function scrollToToday() {
  const viewport = $('ganttViewport');
  if (viewport.dataset.todayInRange !== 'true') {
    toast('Tanggal hari ini berada di luar rentang jadwal.');
    return;
  }
  viewport.scrollLeft = Math.max(0, Number(viewport.dataset.todayX) - 120);
}

function related(rows, a, b) {
  const map = new Map(rows.map((row) => [row.key, row]));
  const isAncestor = (child, target) => {
    let parent = map.get(child)?.parentKey;
    while (parent) {
      if (parent === target) return true;
      parent = map.get(parent)?.parentKey;
    }
    return false;
  };
  return a === b || isAncestor(a, b) || isAncestor(b, a);
}

function openScheduleEditor(key) {
  if (key.startsWith('project:')) {
    openProjectDialog(key.slice('project:'.length));
    return;
  }

  const rows = buildRows();
  const row = rows.find((item) => item.key === key);
  if (!row) return;

  editingKey = key;
  $('ganttDialogContext').textContent = (row.wbs ? row.wbs + ' · ' : '') + row.title;
  $('ganttStart').value = row.startText || '';
  $('ganttFinish').value = row.finishText || '';
  $('ganttError').classList.add('hidden');

  const candidates = rows.filter((item) => item.kind !== 'project' && !related(rows, key, item.key));
  $('ganttPredecessors').innerHTML = candidates.length
    ? candidates.map((item) => `<label><input type="checkbox" value="${esc(item.key)}" ${(row.node?.predecessors || []).includes(item.key) ? 'checked' : ''}>${esc(item.wbs)} ${esc(item.title)}</label>`).join('')
    : '<span class="helper">Belum ada kegiatan lain yang bisa dipilih.</span>';

  openDialog('ganttDialog');
}

function hasCycle(rows, editedKey, predecessors) {
  const map = new Map(rows.map((row) => [row.key, row]));
  const visiting = new Set();
  const visited = new Set();

  const visit = (key) => {
    if (visiting.has(key)) return true;
    if (visited.has(key) || !map.has(key)) return false;
    visiting.add(key);
    const deps = key === editedKey ? predecessors : map.get(key).node?.predecessors || [];
    if (deps.some(visit)) return true;
    visiting.delete(key);
    visited.add(key);
    return false;
  };

  return rows.some((row) => visit(row.key));
}

function saveSchedule(event) {
  event.preventDefault();

  const rows = buildRows();
  const row = rows.find((item) => item.key === editingKey);
  if (!row) return;

  const start = $('ganttStart').value;
  const finish = $('ganttFinish').value;
  const checked = [...$('ganttPredecessors').querySelectorAll('input:checked')].map((input) => input.value);
  const predecessors = [...new Set([...checked, ...(row.node?.predecessors || []).filter((key) => rows.some((item) => item.key === key))])];

  const error = $('ganttError');
  if ((start && dateNumber(start) === null) || (finish && dateNumber(finish) === null)) {
    error.textContent = 'Gunakan tanggal antara tahun 1900 dan 2200.';
    error.classList.remove('hidden');
    return;
  }
  if (start && finish && start > finish) {
    error.textContent = 'Tenggat tidak boleh sebelum tanggal mulai.';
    error.classList.remove('hidden');
    return;
  }
  if (hasCycle(rows, row.key, predecessors)) {
    error.textContent = 'Pilihan ini membuat ketergantungan berputar. Pilih kegiatan lain.';
    error.classList.remove('hidden');
    return;
  }

  error.classList.add('hidden');

  row.node.start = start;
  row.node.due = finish;
  row.node.predecessors = predecessors;

  const task = findTask(row.taskId);
  if (task) {
    task.updated = new Date().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
    if (row.node === task) {
      task.start = start;
      task.due = finish;
    }
  }

  save();
  closeDialog('ganttDialog');
  renderGantt();
  toast('Jadwal disimpan');

  if (session.token && task) {
    bestEffort(apiRequest('/workspace/tasks/' + task.id, 'PUT', {
      gantt_start: start || null,
      gantt_finish: finish || null,
      predecessors: predecessors.join(','),
    }));
  }
}
