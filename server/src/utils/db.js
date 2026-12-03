module.paths.push('C:/code/infimech-erp/server/node_modules');
const mysql = require('mysql2/promise');
require('dotenv').config({ path: __dirname + '/../../.env' });

const pool = mysql.createPool({
  uri: process.env.DATABASE_URL,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

module.exports = pool;
