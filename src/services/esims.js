const { pool } = require("../db");

async function addEsim({ operadora, tipo_ddd, ddd, nome_produto, preco, descricao_produto, qr_code_path }) {
  const [result] = await pool.query(
    `INSERT INTO esims (operadora, tipo_ddd, ddd, nome_produto, preco, descricao_produto, qr_code_path)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [operadora, tipo_ddd, ddd, nome_produto, preco, descricao_produto, qr_code_path]
  );
  return result.insertId;
}

async function getAvailableEsims(operadora, tipo_ddd, ddd = null) {
  let query = `SELECT * FROM esims WHERE operadora = ? AND tipo_ddd = ? AND disponivel = TRUE`;
  let params = [operadora, tipo_ddd];

  if (tipo_ddd === 'especifico' && ddd) {
    query += ` AND ddd = ?`;
    params.push(ddd);
  }

  const [rows] = await pool.query(query, params);
  return rows;
}

async function markEsimAsSold(esimId, telegramId) {
  try {
    const [result] = await pool.query(
      `UPDATE esims SET disponivel = FALSE, vendido_em = NOW(), vendido_para_telegram_id = ? WHERE id = ?`,
      [telegramId, esimId]
    );
    console.log(`[ESIM Sale] eSIM ID: ${esimId} marcado como vendido para ${telegramId}. Afetado: ${result.affectedRows}`);
  } catch (error) {
    console.error(`[ESIM Sale Error] Falha ao marcar eSIM ${esimId} como vendido:`, error.message);
    throw error;
  }
}

async function getStockCountByOperadora(operadora) {
  const [rows] = await pool.query(
    'SELECT COUNT(*) as count FROM esims WHERE operadora = ? AND disponivel = TRUE',
    [operadora]
  );
  return rows[0].count;
}

async function getStockCountByOperadoraAndType(operadora, tipo_ddd) {
  const [rows] = await pool.query(
    'SELECT COUNT(*) as count FROM esims WHERE operadora = ? AND tipo_ddd = ? AND disponivel = TRUE',
    [operadora, tipo_ddd]
  );
  return rows[0].count;
}

module.exports = {
  addEsim,
  getAvailableEsims,
  markEsimAsSold,
  getStockCountByOperadora,
  getStockCountByOperadoraAndType,
};
