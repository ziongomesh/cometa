const { pool } = require('../db');
const config = require('../config');
const { addBalance, addAffiliateEarnings, getUserByTelegramId } = require('./users');

/**
 * Cria a linha do depósito em pix_pagamentos já como 'pending'.
 * Isso deve ser chamado IMEDIATAMENTE após pedir a cobrança no gateway,
 * antes de mostrar o QR Code/copia-e-cola pro usuário.
 */
async function createPendingPayment({ telegramId, valor, externalId, qrCode, copiaCola }) {
  const bonusAplicado =
    valor >= config.bonus.valorMinimo ? valor * (config.bonus.percentual / 100) : 0;

  const [result] = await pool.query(
    `INSERT INTO pix_pagamentos
      (telegram_id, valor, bonus_aplicado, status, external_id, qr_code, copia_cola)
     VALUES (?, ?, ?, 'pending', ?, ?, ?)`,
    [telegramId, valor, bonusAplicado, externalId, qrCode || null, copiaCola || null]
  );

  return getPaymentById(result.insertId);
}

async function getPaymentById(id) {
  const [rows] = await pool.query('SELECT * FROM pix_pagamentos WHERE id = ? LIMIT 1', [id]);
  return rows[0] || null;
}

async function getPaymentByExternalId(externalId) {
  const [rows] = await pool.query(
    'SELECT * FROM pix_pagamentos WHERE external_id = ? LIMIT 1',
    [externalId]
  );
  return rows[0] || null;
}

/**
 * Chamado quando o webhook da VizzionPay confirma o pagamento.
 * - Marca a linha como 'paid' (idempotente: se já estava paid, não credita de novo)
 * - Credita saldo do usuário (valor + bônus)
 * - Credita comissão do afiliado, se houver indicador
 */
async function markPaymentPaid(externalId) {
  const payment = await getPaymentByExternalId(externalId);
  if (!payment) return { ok: false, reason: 'payment_not_found' };
  if (payment.status === 'paid') return { ok: true, alreadyProcessed: true, payment };

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [updateResult] = await connection.query(
      `UPDATE pix_pagamentos SET status = 'paid' WHERE external_id = ? AND status = 'pending'`,
      [externalId]
    );

    // Se updateResult.affectedRows === 0, outra requisição já processou esse pagamento.
    if (updateResult.affectedRows === 0) {
      await connection.rollback();
      return { ok: true, alreadyProcessed: true };
    }

    const creditoTotal = Number(payment.valor) + Number(payment.bonus_aplicado);

    await connection.query(
      'UPDATE usuarios SET saldo = saldo + ? WHERE telegram_id = ?',
      [creditoTotal, payment.telegram_id]
    );

    const user = await getUserByTelegramId(payment.telegram_id);

    if (user && user.indicado_por) {
      const comissao = Number(payment.valor) * (config.comissaoAfiliadoPercentual / 100);
      await connection.query(
        `UPDATE usuarios
         SET saldo = saldo + ?, total_ganho_afiliado = total_ganho_afiliado + ?
         WHERE telegram_id = ?`,
        [comissao, comissao, user.indicado_por]
      );
    }

    await connection.commit();
    return { ok: true, payment: { ...payment, status: 'paid' } };
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

async function markPaymentExpired(externalId) {
  await pool.query(
    `UPDATE pix_pagamentos SET status = 'expired' WHERE external_id = ? AND status = 'pending'`,
    [externalId]
  );
}

async function markPaymentFailed(externalId) {
  await pool.query(
    `UPDATE pix_pagamentos SET status = 'failed' WHERE external_id = ? AND status = 'pending'`,
    [externalId]
  );
}

module.exports = {
  createPendingPayment,
  getPaymentById,
  getPaymentByExternalId,
  markPaymentPaid,
  markPaymentExpired,
  markPaymentFailed,
};
