const { pool } = require('../db');

async function getConfigs() {
  const [rows] = await pool.query('SELECT * FROM config_modulos');
  return rows;
}

async function getConfig(chave) {
  const [rows] = await pool.query('SELECT valor FROM config_modulos WHERE chave = ?', [chave]);
  return rows.length > 0 ? rows[0].valor : true;
}

async function updateConfig(chave, valor) {
  await pool.query('UPDATE config_modulos SET valor = ? WHERE chave = ?', [valor, chave]);
}

module.exports = {
  getConfigs,
  getConfig,
  updateConfig
};
