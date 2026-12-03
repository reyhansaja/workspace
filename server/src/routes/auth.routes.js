module.paths.push('C:/code/infimech-erp/server/node_modules');
const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const db = require('../utils/db');
const { verifyToken } = require('../middleware/auth.middleware');

// Login endpoint matching infimech-erp exactly
router.post('/login', async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ message: 'Username dan password wajib diisi' });
  }

  try {
    const query = `
      SELECT u.*, r.name as roleName, r.permissions as rolePermissions 
      FROM User u 
      LEFT JOIN Role r ON u.roleId = r.id 
      WHERE u.username = ? OR u.email = ?
      LIMIT 1
    `;
    const [rows] = await db.query(query, [username, username]);

    if (!rows || rows.length === 0) {
      return res.status(401).json({ message: 'Kredensial tidak valid' });
    }

    const user = rows[0];

    if (user.is_approved === 0) {
      return res.status(403).json({ message: 'Pendaftaran Anda sedang menunggu persetujuan Admin' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Kredensial tidak valid' });
    }

    const permissions = typeof user.rolePermissions === 'string'
      ? JSON.parse(user.rolePermissions)
      : (user.rolePermissions || {});

    const token = jwt.sign(
      {
        id: user.id,
        username: user.username,
        email: user.email,
        name: user.name || user.username,
        roleId: user.roleId,
        roleName: user.roleName || 'User'
      },
      process.env.JWT_SECRET || 'infimech_erp_secret_2026_xK9mP',
      { expiresIn: '7d' }
    );

    res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        name: user.name || user.username,
        email: user.email,
        role: user.roleName || 'User',
        permissions
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Kesalahan server: ' + error.message });
  }
});

// Profile / Current User endpoint
router.get('/me', verifyToken, async (req, res) => {
  try {
    const query = `
      SELECT u.id, u.username, u.name, u.email, r.name as roleName, r.permissions as rolePermissions
      FROM User u
      LEFT JOIN Role r ON u.roleId = r.id
      WHERE u.id = ?
      LIMIT 1
    `;
    const [rows] = await db.query(query, [req.userId]);
    if (!rows || rows.length === 0) {
      return res.status(404).json({ message: 'User tidak ditemukan' });
    }
    const user = rows[0];
    const permissions = typeof user.rolePermissions === 'string'
      ? JSON.parse(user.rolePermissions)
      : (user.rolePermissions || {});

    res.json({
      id: user.id,
      username: user.username,
      name: user.name || user.username,
      email: user.email,
      role: user.roleName || 'User',
      permissions
    });
  } catch (error) {
    console.error('Auth /me error:', error);
    res.status(500).json({ message: 'Kesalahan server' });
  }
});

module.exports = router;
