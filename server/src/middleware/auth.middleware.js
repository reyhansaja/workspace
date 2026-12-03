module.paths.push('C:/code/infimech-erp/server/node_modules');
const jwt = require('jsonwebtoken');

const verifyToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ message: 'Akses ditolak: Token tidak ditemukan' });
  }

  jwt.verify(token, process.env.JWT_SECRET || 'infimech_erp_secret_2026_xK9mP', (err, decoded) => {
    if (err) {
      return res.status(403).json({ message: 'Token tidak valid atau kadaluarsa' });
    }
    req.userId = decoded.id;
    req.roleId = decoded.roleId;
    req.roleName = decoded.roleName;
    req.user = decoded;
    next();
  });
};

module.exports = { verifyToken };
