module.paths.push('C:/code/infimech-erp/server/node_modules');
const db = require('../utils/db');

// Helper: Save subtasks recursively
async function saveSubsRecursive(taskId, parentId, level, subs = [], targetProjectId) {
  const created = [];
  if (!Array.isArray(subs)) return created;

  for (const s of subs) {
    let resolvedPicUserId = null;
    if (s.assignedToId) {
      resolvedPicUserId = parseInt(s.assignedToId);
    } else if (s.pic && s.pic.trim()) {
      const [matched] = await db.query('SELECT id FROM User WHERE username = ? OR name = ? LIMIT 1', [s.pic.trim(), s.pic.trim()]);
      if (matched.length > 0) resolvedPicUserId = matched[0].id;
    }

    const [subRes] = await db.query(
      'INSERT INTO subtasks (task_id, parent_id, level, title, description, deadline, is_done, assignedToId) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [
        taskId,
        parentId,
        level,
        s.title || '',
        s.detail || s.description || '',
        s.deadline ? s.deadline.slice(0, 10) : null,
        s.done ? 1 : 0,
        resolvedPicUserId
      ]
    );

    const subId = subRes.insertId;

    if (resolvedPicUserId && targetProjectId) {
      await db.query('INSERT IGNORE INTO project_users (project_id, user_id) VALUES (?, ?)', [targetProjectId, resolvedPicUserId]);
    }

    let childNodes = [];
    if (Array.isArray(s.children) && s.children.length > 0) {
      childNodes = await saveSubsRecursive(taskId, subId, level + 1, s.children, targetProjectId);
    }

    created.push({
      id: subId.toString(),
      parentId: parentId ? parentId.toString() : null,
      level,
      title: s.title || '',
      detail: s.detail || s.description || '',
      deadline: s.deadline || '',
      done: !!s.done,
      assignedToId: resolvedPicUserId ? resolvedPicUserId.toString() : '',
      pic: s.pic || '',
      children: childNodes
    });
  }
  return created;
}

const workspaceController = {
  // Users
  getUsers: async (req, res) => {
    try {
      const [users] = await db.query('SELECT id, username, name, email, roleId FROM User WHERE is_approved = 1 ORDER BY username ASC');
      res.json(users);
    } catch (err) {
      console.error('getUsers error:', err);
      res.status(500).json({ error: err.message });
    }
  },

  // Folders
  getFolders: async (req, res) => {
    try {
      const [folders] = await db.query('SELECT * FROM folders ORDER BY name ASC');
      res.json(folders);
    } catch (err) {
      console.error('getFolders error:', err);
      res.status(500).json({ error: err.message });
    }
  },

  createFolder: async (req, res) => {
    try {
      const { name, description } = req.body;
      if (!name || !name.trim()) return res.status(400).json({ error: 'Nama folder harus diisi' });

      const inviteToken = Math.random().toString(36).substring(2, 15);
      const [result] = await db.query(
        'INSERT INTO folders (name, description, user_id, invite_token, created_at) VALUES (?, ?, ?, ?, NOW())',
        [name.trim(), description || '', req.userId, inviteToken]
      );
      res.json({ id: result.insertId, name: name.trim(), description: description || '', user_id: req.userId });
    } catch (err) {
      console.error('createFolder error:', err);
      res.status(500).json({ error: err.message });
    }
  },

  updateFolder: async (req, res) => {
    try {
      const { id } = req.params;
      const { name, description } = req.body;
      await db.query('UPDATE folders SET name = ?, description = ? WHERE id = ?', [name, description, id]);
      res.json({ success: true, id, name, description });
    } catch (err) {
      console.error('updateFolder error:', err);
      res.status(500).json({ error: err.message });
    }
  },

  deleteFolder: async (req, res) => {
    try {
      const { id } = req.params;
      // Detach projects from folder instead of cascading delete
      await db.query('UPDATE projects SET folder_id = NULL WHERE folder_id = ?', [id]);
      await db.query('DELETE FROM folders WHERE id = ?', [id]);
      res.json({ success: true, id });
    } catch (err) {
      console.error('deleteFolder error:', err);
      res.status(500).json({ error: err.message });
    }
  },

  // Projects
  getProjects: async (req, res) => {
    try {
      const query = `
        SELECT 
          p.id, p.name, p.title, p.description, p.folder_id, p.status, p.assignedToId,
          p.client, p.stage, p.priority, p.milestones, p.start_date, p.due_date, p.created_at,
          f.name as folder_name,
          u.username as pic_username, u.name as pic_name,
          COUNT(DISTINCT t.id) as total_tasks,
          SUM(CASE WHEN t.status IN ('done', 'Done') THEN 1 ELSE 0 END) as done_tasks
        FROM projects p
        LEFT JOIN folders f ON p.folder_id = f.id
        LEFT JOIN User u ON p.assignedToId = u.id
        LEFT JOIN tasks t ON t.project_id = p.id
        WHERE p.name != 'DELETED_MARKER'
        GROUP BY p.id
        ORDER BY p.name ASC
      `;
      const [rows] = await db.query(query);
      const formatted = rows.map(r => {
        let milestonesList = [];
        if (r.milestones) {
          try {
            milestonesList = typeof r.milestones === 'string' ? JSON.parse(r.milestones) : r.milestones;
          } catch (e) {
            milestonesList = [];
          }
        }
        const total = Number(r.total_tasks) || 0;
        const done = Number(r.done_tasks) || 0;
        const progress = total > 0 ? Math.round((done / total) * 100) : 0;

        return {
          id: r.id,
          name: r.name || r.title || 'Untitled Project',
          title: r.title || r.name || 'Untitled Project',
          description: r.description || '',
          folder_id: r.folder_id,
          folderName: r.folder_name || 'Tanpa Folder',
          status: r.status || 'on_progress',
          assignedToId: r.assignedToId,
          pic: r.pic_name || r.pic_username || '',
          client: r.client || '-',
          stage: r.stage || 'Initiation',
          priority: r.priority || 'Medium',
          milestones: milestonesList,
          start_date: r.start_date ? new Date(r.start_date).toISOString().slice(0, 10) : '',
          due_date: r.due_date ? new Date(r.due_date).toISOString().slice(0, 10) : '',
          total_tasks: total,
          done_tasks: done,
          progress
        };
      });
      res.json(formatted);
    } catch (err) {
      console.error('getProjects error:', err);
      res.status(500).json({ error: err.message });
    }
  },

  createProject: async (req, res) => {
    try {
      const { name, title, description, folder_id, assignedToId, client, stage, priority, milestones, start_date, due_date } = req.body;
      const projName = (name || title || 'New Project').trim();
      const inviteToken = Math.random().toString(36).substring(2, 15);
      const milestonesStr = Array.isArray(milestones) ? JSON.stringify(milestones) : (milestones || '[]');

      const [resProj] = await db.query(
        `INSERT INTO projects (name, title, description, folder_id, assignedToId, status, invite_token, client, stage, priority, milestones, start_date, due_date, created_at)
         VALUES (?, ?, ?, ?, ?, 'on_progress', ?, ?, ?, ?, ?, ?, ?, NOW())`,
        [
          projName,
          title || projName,
          description || '',
          folder_id || null,
          assignedToId || null,
          inviteToken,
          client || '',
          stage || 'Initiation',
          priority || 'Medium',
          milestonesStr,
          start_date || null,
          due_date || null
        ]
      );
      res.json({ id: resProj.insertId, name: projName, success: true });
    } catch (err) {
      console.error('createProject error:', err);
      res.status(500).json({ error: err.message });
    }
  },

  updateProject: async (req, res) => {
    try {
      const { id } = req.params;
      const { name, title, description, folder_id, assignedToId, status, client, stage, priority, milestones, start_date, due_date } = req.body;
      const milestonesStr = Array.isArray(milestones) ? JSON.stringify(milestones) : (milestones || '[]');

      await db.query(
        `UPDATE projects SET 
           name = COALESCE(?, name),
           title = COALESCE(?, title),
           description = COALESCE(?, description),
           folder_id = ?,
           assignedToId = ?,
           status = COALESCE(?, status),
           client = COALESCE(?, client),
           stage = COALESCE(?, stage),
           priority = COALESCE(?, priority),
           milestones = ?,
           start_date = ?,
           due_date = ?
         WHERE id = ?`,
        [
          name,
          title || name,
          description,
          folder_id || null,
          assignedToId || null,
          status,
          client,
          stage,
          priority,
          milestonesStr,
          start_date || null,
          due_date || null,
          id
        ]
      );
      res.json({ success: true, id });
    } catch (err) {
      console.error('updateProject error:', err);
      res.status(500).json({ error: err.message });
    }
  },

  deleteProject: async (req, res) => {
    try {
      const { id } = req.params;
      await db.query("UPDATE projects SET name = 'DELETED_MARKER' WHERE id = ?", [id]);
      res.json({ success: true, id });
    } catch (err) {
      console.error('deleteProject error:', err);
      res.status(500).json({ error: err.message });
    }
  },

  // Tasks & Multi-Level Subtasks
  getTasks: async (req, res) => {
    try {
      const query = `
        SELECT 
          t.id, t.project_id, t.title, t.description, t.status, t.priority, t.deadline,
          t.gantt_start, t.gantt_finish, t.predecessors, t.created_at, t.completed_at,
          p.name as project_name, p.folder_id, p.assignedToId as project_pic_id,
          f.name as folder_name,
          u.username as pic_username, u.name as pic_name
        FROM tasks t
        JOIN projects p ON t.project_id = p.id
        LEFT JOIN folders f ON p.folder_id = f.id
        LEFT JOIN User u ON p.assignedToId = u.id
        WHERE p.name != 'DELETED_MARKER'
        ORDER BY t.created_at DESC
      `;
      const [rows] = await db.query(query);
      if (rows.length === 0) return res.json([]);

      const taskIds = rows.map(r => r.id);

      // Fetch all subtasks for these tasks
      const [subRows] = await db.query(
        `SELECT st.id, st.task_id, st.parent_id, st.level, st.title, st.description, st.deadline, st.is_done, st.assignedToId,
                u.username as pic_username, u.name as pic_name
         FROM subtasks st
         LEFT JOIN User u ON st.assignedToId = u.id
         WHERE st.task_id IN (?)
         ORDER BY st.level ASC, st.id ASC`,
        [taskIds]
      );

      // Build recursive subtask tree per task
      const subtaskMap = {};
      const byTask = {};
      subRows.forEach(st => {
        if (!byTask[st.task_id]) byTask[st.task_id] = [];
        const node = {
          id: st.id.toString(),
          parentId: st.parent_id ? st.parent_id.toString() : null,
          level: st.level || 1,
          title: st.title || '',
          detail: st.description || '',
          deadline: st.deadline ? new Date(st.deadline).toISOString().slice(0, 10) : '',
          done: st.is_done === 1 || st.is_done === true,
          assignedToId: st.assignedToId ? st.assignedToId.toString() : '',
          pic: st.pic_name || st.pic_username || '',
          children: []
        };
        subtaskMap[node.id] = node;
        byTask[st.task_id].push(node);
      });

      const treeByTask = {};
      for (const [tId, flatSubs] of Object.entries(byTask)) {
        const roots = [];
        flatSubs.forEach(item => {
          if (item.parentId && subtaskMap[item.parentId]) {
            subtaskMap[item.parentId].children.push(item);
          } else {
            roots.push(item);
          }
        });
        treeByTask[tId] = roots;
      }

      const formatted = rows.map(t => {
        const subs = treeByTask[t.id] || [];
        const isDone = t.status === 'done' || t.status === 'Done';

        return {
          id: t.id.toString(),
          title: t.title,
          project: t.project_name || 'General',
          projectId: t.project_id,
          folder: t.folder_name || 'Tanpa Folder',
          folderId: t.folder_id ? t.folder_id.toString() : '',
          pic: t.pic_name || t.pic_username || '',
          due: t.deadline ? new Date(t.deadline).toISOString().slice(0, 10) : '',
          status: isDone ? 'Done' : (t.status === 'hold' ? 'Review' : 'Open'),
          isDone,
          note: t.description || '',
          start: t.gantt_start ? new Date(t.gantt_start).toISOString().slice(0, 10) : '',
          gantt_start: t.gantt_start ? new Date(t.gantt_start).toISOString().slice(0, 10) : '',
          gantt_finish: t.gantt_finish ? new Date(t.gantt_finish).toISOString().slice(0, 10) : (t.deadline ? new Date(t.deadline).toISOString().slice(0, 10) : ''),
          predecessors: t.predecessors || '',
          completed_at: t.completed_at ? new Date(t.completed_at).toISOString() : null,
          updated: t.created_at ? new Date(t.created_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '',
          subs
        };
      });

      res.json(formatted);
    } catch (err) {
      console.error('getTasks error:', err);
      res.status(500).json({ error: err.message });
    }
  },

  createTask: async (req, res) => {
    try {
      const userId = req.userId;
      const { title, project, folderId, pic, picId, projectPicId, due, status, note, subs = [], gantt_start, gantt_finish, predecessors } = req.body;

      if (!title || !title.trim()) {
        return res.status(400).json({ error: 'Judul task tidak boleh kosong' });
      }

      let targetProjectId = null;
      const projName = (project || 'General').trim();
      const [existing] = await db.query('SELECT id FROM projects WHERE name = ? LIMIT 1', [projName]);
      if (existing.length > 0) {
        targetProjectId = existing[0].id;
      } else {
        const invite = Math.random().toString(36).substring(2, 15);
        const [pRes] = await db.query(
          'INSERT INTO projects (name, title, folder_id, assignedToId, status, invite_token, created_at) VALUES (?, ?, ?, ?, ?, ?, NOW())',
          [projName, projName, folderId || null, projectPicId || null, 'on_progress', invite]
        );
        targetProjectId = pRes.insertId;
        await db.query('INSERT IGNORE INTO project_users (project_id, user_id) VALUES (?, ?)', [targetProjectId, userId]);
      }

      let dbStatus = 'on_progress';
      if (status === 'Done') dbStatus = 'done';
      else if (status === 'Review') dbStatus = 'hold';

      const [taskRes] = await db.query(
        `INSERT INTO tasks (project_id, title, description, status, deadline, gantt_start, gantt_finish, predecessors, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
        [
          targetProjectId,
          title.trim(),
          note || '',
          dbStatus,
          due || null,
          gantt_start || due || null,
          gantt_finish || due || null,
          predecessors || ''
        ]
      );
      const newTaskId = taskRes.insertId;

      let createdSubs = [];
      if (Array.isArray(subs) && subs.length > 0) {
        createdSubs = await saveSubsRecursive(newTaskId, null, 1, subs, targetProjectId);
      }

      res.json({
        id: newTaskId.toString(),
        title: title.trim(),
        project: projName,
        projectId: targetProjectId,
        folderId: folderId || '',
        pic: pic || '',
        due: due || '',
        status: status || 'Open',
        note: note || '',
        subs: createdSubs,
        success: true
      });
    } catch (err) {
      console.error('createTask error:', err);
      res.status(500).json({ error: err.message });
    }
  },

  updateTask: async (req, res) => {
    try {
      const { id } = req.params;
      const { title, project, folderId, pic, due, status, note, subs, gantt_start, gantt_finish, predecessors } = req.body;

      let dbStatus = 'on_progress';
      if (status === 'Done') dbStatus = 'done';
      else if (status === 'Review') dbStatus = 'hold';

      let targetProjectId = null;
      if (project) {
        const [pRows] = await db.query('SELECT id FROM projects WHERE name = ? LIMIT 1', [project.trim()]);
        if (pRows.length > 0) targetProjectId = pRows[0].id;
      }

      const updates = [];
      const params = [];
      if (title !== undefined) { updates.push('title = ?'); params.push(title); }
      if (note !== undefined) { updates.push('description = ?'); params.push(note); }
      if (status !== undefined) {
        updates.push('status = ?');
        params.push(dbStatus);
        if (dbStatus === 'done') updates.push('completed_at = NOW()');
        else updates.push('completed_at = NULL');
      }
      if (due !== undefined) { updates.push('deadline = ?'); params.push(due || null); }
      if (gantt_start !== undefined) { updates.push('gantt_start = ?'); params.push(gantt_start || null); }
      if (gantt_finish !== undefined) { updates.push('gantt_finish = ?'); params.push(gantt_finish || null); }
      if (predecessors !== undefined) { updates.push('predecessors = ?'); params.push(predecessors || ''); }
      if (targetProjectId) { updates.push('project_id = ?'); params.push(targetProjectId); }

      if (updates.length > 0) {
        params.push(id);
        await db.query(`UPDATE tasks SET ${updates.join(', ')} WHERE id = ?`, params);
      }

      // If subs array was provided, replace subtasks cleanly
      if (Array.isArray(subs)) {
        await db.query('DELETE FROM subtasks WHERE task_id = ?', [id]);
        await saveSubsRecursive(id, null, 1, subs, targetProjectId);
      }

      res.json({ success: true, id });
    } catch (err) {
      console.error('updateTask error:', err);
      res.status(500).json({ error: err.message });
    }
  },

  deleteTask: async (req, res) => {
    try {
      const { id } = req.params;
      await db.query('DELETE FROM subtasks WHERE task_id = ?', [id]);
      await db.query('DELETE FROM task_users WHERE task_id = ?', [id]);
      await db.query('DELETE FROM tasks WHERE id = ?', [id]);
      res.json({ success: true, id });
    } catch (err) {
      console.error('deleteTask error:', err);
      res.status(500).json({ error: err.message });
    }
  },

  toggleTask: async (req, res) => {
    try {
      const { id } = req.params;
      const [rows] = await db.query('SELECT status FROM tasks WHERE id = ?', [id]);
      if (rows.length === 0) return res.status(404).json({ error: 'Task tidak ditemukan' });

      const currentStatus = rows[0].status;
      const newStatus = (currentStatus === 'done' || currentStatus === 'Done') ? 'on_progress' : 'done';
      const completedAt = newStatus === 'done' ? 'NOW()' : 'NULL';

      await db.query(`UPDATE tasks SET status = ?, completed_at = ${completedAt} WHERE id = ?`, [newStatus, id]);
      res.json({ success: true, id, status: newStatus });
    } catch (err) {
      console.error('toggleTask error:', err);
      res.status(500).json({ error: err.message });
    }
  },

  toggleSubtask: async (req, res) => {
    try {
      const { id } = req.params;
      const [rows] = await db.query('SELECT is_done, task_id FROM subtasks WHERE id = ?', [id]);
      if (rows.length === 0) return res.status(404).json({ error: 'Subtask tidak ditemukan' });

      const newDone = rows[0].is_done ? 0 : 1;
      await db.query('UPDATE subtasks SET is_done = ? WHERE id = ?', [newDone, id]);

      // Cascade down to child subtasks
      await db.query('UPDATE subtasks SET is_done = ? WHERE parent_id = ?', [newDone, id]);

      res.json({ success: true, id, done: newDone === 1 });
    } catch (err) {
      console.error('toggleSubtask error:', err);
      res.status(500).json({ error: err.message });
    }
  },

  // Document Register
  getDocuments: async (req, res) => {
    try {
      const query = `
        SELECT d.*, p.name as project_name, u.username as creator_name
        FROM project_documents d
        LEFT JOIN projects p ON d.project_id = p.id
        LEFT JOIN User u ON d.created_by = u.id
        ORDER BY d.created_at DESC
      `;
      const [rows] = await db.query(query);
      res.json(rows);
    } catch (err) {
      console.error('getDocuments error:', err);
      res.status(500).json({ error: err.message });
    }
  },

  createDocument: async (req, res) => {
    try {
      const { project_id, doc_number, title, purpose, revision, status, file_url } = req.body;
      if (!title || !title.trim()) return res.status(400).json({ error: 'Judul dokumen wajib diisi' });

      const [result] = await db.query(
        `INSERT INTO project_documents (project_id, doc_number, title, purpose, revision, status, file_url, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
        [
          project_id || null,
          doc_number || `DOC-${Date.now().toString().slice(-6)}`,
          title.trim(),
          purpose || 'IFR',
          revision || 'Rev A',
          status || 'Under Review',
          file_url || '',
          req.userId
        ]
      );
      res.json({ id: result.insertId, success: true });
    } catch (err) {
      console.error('createDocument error:', err);
      res.status(500).json({ error: err.message });
    }
  },

  updateDocument: async (req, res) => {
    try {
      const { id } = req.params;
      const { title, purpose, revision, status, file_url } = req.body;
      await db.query(
        'UPDATE project_documents SET title = COALESCE(?, title), purpose = COALESCE(?, purpose), revision = COALESCE(?, revision), status = COALESCE(?, status), file_url = COALESCE(?, file_url) WHERE id = ?',
        [title, purpose, revision, status, file_url, id]
      );
      res.json({ success: true, id });
    } catch (err) {
      console.error('updateDocument error:', err);
      res.status(500).json({ error: err.message });
    }
  },

  deleteDocument: async (req, res) => {
    try {
      const { id } = req.params;
      await db.query('DELETE FROM project_documents WHERE id = ?', [id]);
      res.json({ success: true, id });
    } catch (err) {
      console.error('deleteDocument error:', err);
      res.status(500).json({ error: err.message });
    }
  },

  // Notes
  getNotes: async (req, res) => {
    try {
      const query = `
        SELECT n.*, f.name as folder_name, p.name as project_name, u.username as author_name
        FROM notes n
        LEFT JOIN folders f ON n.folder_id = f.id
        LEFT JOIN projects p ON n.project_id = p.id
        LEFT JOIN User u ON n.created_by = u.id
        ORDER BY n.updated_at DESC
      `;
      const [rows] = await db.query(query);
      const formatted = rows.map(n => ({
        id: n.id.toString(),
        title: n.title,
        folderId: n.folder_id ? n.folder_id.toString() : '',
        folderName: n.folder_name || '',
        projectId: n.project_id ? n.project_id.toString() : '',
        project: n.project_name || n.category || '',
        category: n.category || 'Lainnya',
        body: n.content || '',
        author: n.author_name || 'User',
        createdAt: n.created_at ? new Date(n.created_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '',
        updatedAt: n.updated_at ? new Date(n.updated_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : ''
      }));
      res.json(formatted);
    } catch (err) {
      console.error('getNotes error:', err);
      res.status(500).json({ error: err.message });
    }
  },

  createNote: async (req, res) => {
    try {
      const { title, body, folderId, projectId, category } = req.body;
      if (!title || !title.trim()) return res.status(400).json({ error: 'Judul catatan wajib diisi' });

      const [result] = await db.query(
        'INSERT INTO notes (title, content, category, folder_id, project_id, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())',
        [title.trim(), body || '', category || 'Lainnya', folderId || null, projectId || null, req.userId]
      );
      res.json({ id: result.insertId, success: true });
    } catch (err) {
      console.error('createNote error:', err);
      res.status(500).json({ error: err.message });
    }
  },

  updateNote: async (req, res) => {
    try {
      const { id } = req.params;
      const { title, body, folderId, projectId, category } = req.body;
      await db.query(
        'UPDATE notes SET title = COALESCE(?, title), content = COALESCE(?, content), category = COALESCE(?, category), folder_id = ?, project_id = ?, updated_at = NOW() WHERE id = ?',
        [title, body, category, folderId || null, projectId || null, id]
      );
      res.json({ success: true, id });
    } catch (err) {
      console.error('updateNote error:', err);
      res.status(500).json({ error: err.message });
    }
  },

  deleteNote: async (req, res) => {
    try {
      const { id } = req.params;
      await db.query('DELETE FROM notes WHERE id = ?', [id]);
      res.json({ success: true, id });
    } catch (err) {
      console.error('deleteNote error:', err);
      res.status(500).json({ error: err.message });
    }
  }
};

module.exports = workspaceController;
