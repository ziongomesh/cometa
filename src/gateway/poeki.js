const axios = require('axios');
const config = require('../config');

const poekiApi = axios.create({
  baseURL: 'https://portal.poeki.dev/api/v2',
  headers: {
    'X-API-Key': config.poekiApiKey,
    'Content-Type': 'application/json'
  }
});

/**
 * Lista operadoras disponíveis na Poeki
 */
async function listOperators() {
  try {
    const response = await poekiApi.get('/operators');
    return response.data;
  } catch (error) {
    console.error('[Poeki] Erro ao listar operadoras:', error.message);
    throw error;
  }
}

/**
 * Detecta a operadora de um número de telefone
 */
async function detectOperator(phone) {
  try {
    const response = await poekiApi.post('/detect-operator', { phone });
    return response.data;
  } catch (error) {
    console.error('[Poeki] Erro ao detectar operadora:', error.message);
    throw error;
  }
}

/**
 * Obtém o catálogo de preços (custos)
 */
async function getCatalog() {
  try {
    const response = await poekiApi.get('/catalog');
    return response.data;
  } catch (error) {
    console.error('[Poeki] Erro ao obter catálogo:', error.message);
    throw error;
  }
}

/**
 * Solicita uma recarga
 */
async function createRecharge({ operator, phone, amount, webhookUrl, idempotencyKey }) {
  try {
    const response = await poekiApi.post('/recharges', {
      operator,
      phone,
      amount,
      webhookUrl,
      idempotencyKey
    });
    return response.data;
  } catch (error) {
    console.error('[Poeki] Erro ao criar recarga:', error.message);
    throw error;
  }
}

/**
 * Consulta saldo na Poeki
 */
async function getBalance() {
  try {
    const response = await poekiApi.get('/me/balance');
    return response.data;
  } catch (error) {
    console.error('[Poeki] Erro ao consultar saldo Poeki:', error.message);
    throw error;
  }
}

/**
 * Consulta detalhes de uma recarga específica
 */
async function getRechargeDetails(id) {
  try {
    // A rota correta na Poeki para detalhes de um pedido é /me/orders/:id
    const response = await poekiApi.get(`/me/orders/${id}`);
    return response.data;
  } catch (error) {
    console.error(`[Poeki] Erro ao consultar recarga ${id}:`, error.message);
    throw error;
  }
}

module.exports = {
  listOperators,
  detectOperator,
  getCatalog,
  createRecharge,
  getBalance,
  getRechargeDetails
};
