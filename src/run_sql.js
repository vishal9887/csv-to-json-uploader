// src/run_sql.js
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
dotenv.config();

const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.PGHOST || 'localhost',
  user: process.env.PGUSER || 'postgres',
  password: process.env.PGPASSWORD || '',
  database: process.env.PGDATABASE || 'mydb',
  port: process.env.PGPORT ? Number(process.env.PGPORT) : 5432,
});

async function main() {
  try {
    const sqlPath = path.resolve(process.cwd(), 'create_table.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');
    console.log('Running SQL from', sqlPath);
    await pool.query(sql);
    console.log('✅ Table created (or already exists).');
  } catch (err) {
    console.error('❌ Error executing SQL:', err.message || err);
  } finally {
    await pool.end();
  }
}

if (require.main === module) main();
module.exports = main;
