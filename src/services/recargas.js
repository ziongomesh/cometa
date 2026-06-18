const { pool } = require('../db');

/**
 * Sincroniza planos da API com o Banco de Dados
 */
async function syncPlansWithApi(apiCatalog) {
  // apiCatalog formato: [{ operator: 'vivo', values: [{ amount: 15, cost: 14.50 }, ...] }, ...]
  for (const item of apiCatalog) {
    const operator = item.operator.toLowerCase();
    for (const plan of item.values) {
      const valorRecebido = plan.amount;
      const cost = plan.cost;

      // Verifica se o plano já existe
      const [existing] = await pool.execute(
        'SELECT id, amount FROM planos WHERE operadora = ? AND valor_recebido = ?',
        [operator, valorRecebido]
      );

      if (existing.length > 0) {
        // Atualiza apenas o custo se ele mudou
        await pool.execute(
          'UPDATE planos SET cost = ? WHERE id = ?',
          [cost, existing[0].id]
        );
      } else {
        // Insere novo plano com uma margem padrão de 30% (ajustável no DB depois)
        const defaultAmount = cost * 1.30;
        await pool.execute(
          'INSERT INTO planos (operadora, valor_recebido, amount, cost, enabled) VALUES (?, ?, ?, ?, 1)',
          [operator, valorRecebido, defaultAmount, cost]
        );
        console.log(`[Sync] Novo plano adicionado: ${operator} R$ ${valorRecebido} (Custo: ${cost})`);
      }
    }
  }
}

/**
 * Lista operadoras ativas
 */
async function getEnabledOperators() {
  const [rows] = await pool.execute('SELECT * FROM operadoras WHERE enabled = 1 AND poeki_allowed = 1');
  return rows;
}

/**
 * Obtém operadora pelo nome
 */
async function getOperatorByName(name) {
  const [rows] = await pool.execute('SELECT * FROM operadoras WHERE name = ?', [name.toLowerCase()]);
  return rows[0];
}

/**
 * Lista planos ativos de uma operadora
 */
async function getPlansByOperator(operatorName) {
  const [rows] = await pool.execute(
    'SELECT * FROM planos WHERE operadora = ? AND enabled = 1 ORDER BY amount ASC',
    [operatorName.toLowerCase()]
  );
  return rows;
}

/**
 * Cria um registro de recarga pendente
 */
async function createPendingRecharge({ telegramId, operadora, telefone, amount, cost, poekiId }) {
  const [result] = await pool.execute(
    'INSERT INTO recargas (telegram_id, operadora, telefone, amount, cost, status, poeki_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [telegramId, operadora, telefone, amount, cost, 'pendente', poekiId]
  );
  return result.insertId;
}

/**
 * Atualiza o status de uma recarga
 */
async function updateRechargeStatus(poekiId, status) {
  await pool.execute('UPDATE recargas SET status = ? WHERE poeki_id = ?', [status, poekiId]);
}

/**
 * Obtém recarga pelo ID da Poeki
 */
async function getRechargeByPoekiId(poekiId) {
  const [rows] = await pool.execute('SELECT * FROM recargas WHERE poeki_id = ?', [poekiId]);
  return rows[0];
}

/**
 * Busca todas as recargas que não estão em status final
 */
async function getActiveRecharges() {
  try {
    const [rows] = await pool.execute(
      "SELECT * FROM recargas WHERE status IN ('pendente', 'andamento')"
    );
    // console.log(`[SQL] getActiveRecharges retornou ${rows.length} linhas.`);
    return rows;
  } catch (error) {
    console.error('[SQL Error] Erro ao buscar recargas ativas:', error.message);
    return [];
  }
}

module.exports = {
  getActiveRecharges,
  syncPlansWithApi,
  getEnabledOperators,
  getOperatorByName,
  getPlansByOperator,
  createPendingRecharge,
  updateRechargeStatus,
  getRechargeByPoekiId
};
