module.paths.push('C:/code/infimech-erp/server/node_modules');
require('dotenv').config({ path: __dirname + '/.env' });
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const authRoutes = require('./src/routes/auth.routes');
const workspaceRoutes = require('./src/routes/workspace.routes');

const app = express();

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Serve client static files (prefer built dist if available, fallback to client root)
const clientDist = path.join(__dirname, '../client/dist');
const clientRoot = path.join(__dirname, '../client');
const clientStatic = fs.existsSync(path.join(clientDist, 'index.html')) ? clientDist : clientRoot;
app.use(express.static(clientStatic));

// API Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'IMX Workspace EPC Controls API' });
});

// Mount API routes
app.use('/api/auth', authRoutes);
app.use('/api/workspace', workspaceRoutes);

// Fallback for SPA routing
app.use((req, res) => {
  if (req.path.startsWith('/api')) {
    return res.status(404).json({ error: 'Endpoint API tidak ditemukan' });
  }
  res.sendFile(path.join(clientStatic, 'index.html'));
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`IMX Workspace Server running at http://localhost:${PORT}`);
});
