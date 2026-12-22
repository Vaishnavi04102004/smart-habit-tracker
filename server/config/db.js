const mysql = require('mysql2/promise');
require('dotenv').config();

const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'habit_app',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'smart_habit_tracker',
  waitForConnections: true,
  connectionLimit: 12,
  queueLimit: 0,
  dateStrings: true
});

module.exports = pool;
