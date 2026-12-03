module.paths.push('C:/code/infimech-erp/server/node_modules');
require('dotenv').config({ path: __dirname + '/../.env' });
const mysql = require('mysql2/promise');

async function migrate() {
  console.log('Connecting to database...');
  const pool = mysql.createPool({
    uri: process.env.DATABASE_URL,
    waitForConnections: true,
    connectionLimit: 2
  });

  try {
    // 1. Add columns to projects
    const projectCols = [
      { name: 'client', def: 'VARCHAR(255) NULL' },
      { name: 'stage', def: "VARCHAR(50) NULL DEFAULT 'Initiation'" },
      { name: 'priority', def: "VARCHAR(20) NULL DEFAULT 'Medium'" },
      { name: 'milestones', def: 'TEXT NULL' },
      { name: 'start_date', def: 'DATE NULL' },
      { name: 'due_date', def: 'DATE NULL' }
    ];

    for (const col of projectCols) {
      const [exists] = await pool.query(
        "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'projects' AND COLUMN_NAME = ?",
        [col.name]
      );
      if (exists.length === 0) {
        console.log(`Adding column ${col.name} to projects...`);
        await pool.query(`ALTER TABLE \`projects\` ADD COLUMN \`${col.name}\` ${col.def}`);
      } else {
        console.log(`Column ${col.name} already exists in projects.`);
      }
    }

    // 2. Add description to folders
    const [folderDesc] = await pool.query(
      "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'folders' AND COLUMN_NAME = 'description'"
    );
    if (folderDesc.length === 0) {
      console.log('Adding column description to folders...');
      await pool.query('ALTER TABLE `folders` ADD COLUMN `description` TEXT NULL');
    } else {
      console.log('Column description already exists in folders.');
    }

    // 3. Add folder_id and project_id to notes
    const noteCols = [
      { name: 'folder_id', def: 'INT(11) NULL' },
      { name: 'project_id', def: 'INT(11) NULL' }
    ];
    for (const col of noteCols) {
      const [exists] = await pool.query(
        "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'notes' AND COLUMN_NAME = ?",
        [col.name]
      );
      if (exists.length === 0) {
        console.log(`Adding column ${col.name} to notes...`);
        await pool.query(`ALTER TABLE \`notes\` ADD COLUMN \`${col.name}\` ${col.def}`);
      } else {
        console.log(`Column ${col.name} already exists in notes.`);
      }
    }

    // 4. Add gantt columns to tasks
    const taskCols = [
      { name: 'gantt_start', def: 'DATE NULL' },
      { name: 'gantt_finish', def: 'DATE NULL' },
      { name: 'predecessors', def: 'TEXT NULL' }
    ];
    for (const col of taskCols) {
      const [exists] = await pool.query(
        "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tasks' AND COLUMN_NAME = ?",
        [col.name]
      );
      if (exists.length === 0) {
        console.log(`Adding column ${col.name} to tasks...`);
        await pool.query(`ALTER TABLE \`tasks\` ADD COLUMN \`${col.name}\` ${col.def}`);
      } else {
        console.log(`Column ${col.name} already exists in tasks.`);
      }
    }

    // 5. Create project_documents table if not exists
    console.log('Ensuring project_documents table exists...');
    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`project_documents\` (
        \`id\` INT(11) NOT NULL AUTO_INCREMENT,
        \`project_id\` INT(11) NULL,
        \`doc_number\` VARCHAR(100) NULL,
        \`title\` VARCHAR(255) NOT NULL,
        \`purpose\` VARCHAR(50) NOT NULL DEFAULT 'IFR',
        \`revision\` VARCHAR(20) NULL DEFAULT 'Rev A',
        \`status\` VARCHAR(50) NULL DEFAULT 'Under Review',
        \`file_url\` VARCHAR(255) NULL,
        \`created_by\` INT(11) NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
    console.log('Table project_documents is ready.');

    console.log('\nMigration completed successfully without altering existing tables!');
  } catch (error) {
    console.error('Migration error:', error);
  } finally {
    await pool.end();
  }
}

migrate();
