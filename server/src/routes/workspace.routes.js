module.paths.push('C:/code/infimech-erp/server/node_modules');
const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const { verifyToken } = require('../middleware/auth.middleware');
const workspaceController = require('../controllers/workspace.controller');

// Upload setup for attachments & documents
const uploadDir = path.join(__dirname, '../../uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
  }
});
const upload = multer({ storage });

// All routes require authentication
router.use(verifyToken);

// Users
router.get('/users', workspaceController.getUsers);

// Folders
router.get('/folders', workspaceController.getFolders);
router.post('/folders', workspaceController.createFolder);
router.put('/folders/:id', workspaceController.updateFolder);
router.delete('/folders/:id', workspaceController.deleteFolder);

// Projects
router.get('/projects', workspaceController.getProjects);
router.post('/projects', workspaceController.createProject);
router.put('/projects/:id', workspaceController.updateProject);
router.delete('/projects/:id', workspaceController.deleteProject);

// Tasks & Subtasks
router.get('/tasks', workspaceController.getTasks);
router.post('/tasks', workspaceController.createTask);
router.put('/tasks/:id', workspaceController.updateTask);
router.delete('/tasks/:id', workspaceController.deleteTask);
router.put('/tasks/:id/toggle', workspaceController.toggleTask);
router.put('/subtasks/:id/toggle', workspaceController.toggleSubtask);

// Documents
router.get('/documents', workspaceController.getDocuments);
router.post('/documents', upload.single('file'), (req, res, next) => {
  if (req.file) {
    req.body.file_url = `/uploads/${req.file.filename}`;
  }
  next();
}, workspaceController.createDocument);
router.put('/documents/:id', workspaceController.updateDocument);
router.delete('/documents/:id', workspaceController.deleteDocument);

// Notes
router.get('/notes', workspaceController.getNotes);
router.post('/notes', workspaceController.createNote);
router.put('/notes/:id', workspaceController.updateNote);
router.delete('/notes/:id', workspaceController.deleteNote);

module.exports = router;
