const { pool } = require('../db');

async function getUserByTelegramId(telegramId) {
  const [rows] = await pool.query(
    'SELECT * FROM usuarios WHERE telegram_id = ? LIMIT 1',
    [telegramId]
  );
  return rows[0] || null;
}

async function getUserByUsername(username) {
  const [rows] = await pool.query(
    'SELECT * FROM usuarios WHERE username = ? LIMIT 1',
    [username]
  );
  return rows[0] || null;
}

/**
 * Busca o usuário ou cria caso ainda não exista.
 * indicadoPor: telegram_id de quem indicou (vindo do payload do /start, ex: ref_123456)
 */
async function getOrCreateUser({ telegramId, nome, username, indicadoPor }) {
  const existing = await getUserByTelegramId(telegramId);
  if (existing) {
    await pool.query(
      'UPDATE usuarios SET nome = ?, username = ?, ultimo_acesso = NOW() WHERE telegram_id = ?',
      [nome || existing.nome, username || existing.username, telegramId]
    );
    return getUserByTelegramId(telegramId);
  }

  // Só aceita indicação se o "indicador" realmente existir e não for o próprio usuário.
  let indicadoPorValido = null;
  if (indicadoPor && Number(indicadoPor) !== Number(telegramId)) {
    const indicador = await getUserByTelegramId(indicadoPor);
    if (indicador) indicadoPorValido = indicador.telegram_id;
  }

  await pool.query(
    `INSERT INTO usuarios (telegram_id, nome, username, indicado_por)
     VALUES (?, ?, ?, ?)`,
    [telegramId, nome || null, username || null, indicadoPorValido]
  );

  return getUserByTelegramId(telegramId);
}

async function addBalance(telegramId, valor) {
  await pool.query(
    'UPDATE usuarios SET saldo = saldo + ? WHERE telegram_id = ?',
    [valor, telegramId]
  );
}

async function addAffiliateEarnings(telegramId, valor) {
  await pool.query(
    `UPDATE usuarios
     SET saldo = saldo + ?, total_ganho_afiliado = total_ganho_afiliado + ?
     WHERE telegram_id = ?`,
    [valor, valor, telegramId]
  );
}

async function getAffiliateStats(telegramId) {
  const [[{ indicados }]] = await pool.query(
    'SELECT COUNT(*) AS indicados FROM usuarios WHERE indicado_por = ?',
    [telegramId]
  );
  return { indicados };
}

module.exports = {
  getUserByTelegramId,
  getOrCreateUser,
  addBalance,
  addAffiliateEarnings,
  getAffiliateStats,
  getUserByUsername,
};
