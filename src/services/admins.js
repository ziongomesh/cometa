const { pool } = require('../db');

async function isAdmin(telegramId) {
  try {
    const [rows] = await pool.query(
      'SELECT 1 FROM admins WHERE telegram_id = ? LIMIT 1',
      [telegramId]
    );
    const result = rows.length > 0;
    // console.log(`[DB Admin Check] ID: ${telegramId} | Resultado: ${result}`);
    return result;
  } catch (error) {
    console.error(`[DB Admin Check Error] ID: ${telegramId} | Erro:`, error.message);
    return false;
  }
}

async function addAdmin(telegramId, username) {
  await pool.query(
    'INSERT IGNORE INTO admins (telegram_id, username) VALUES (?, ?)',
    [telegramId, username]
  );
}

async function removeAdmin(telegramId) {
  await pool.query(
    'DELETE FROM admins WHERE telegram_id = ?',
    [telegramId]
  );
}

module.exports = {
  isAdmin,
  addAdmin,
  removeAdmin,
};
