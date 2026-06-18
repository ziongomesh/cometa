const axios = require('axios');
const { v4: uuidv4 } = require('uuid');
const config = require('../config');

const client = axios.create({
  baseURL: config.vizzionpay.baseUrl, // já vem com /v1 (ex: https://app.vizzionpay.com.br/api/v1)
  headers: {
    // TODO: confirmar o esquema de autenticação real da VizzionPay.
    // Esse é um placeholder com public/secret key nos headers, padrão
    // comum em gateways nacionais. Se a doc pedir Basic Auth, troque por:
    // Authorization: `Basic ${Buffer.from(`${config.vizzionpay.secretKey}:`).toString('base64')}`
    'x-public-key': config.vizzionpay.publicKey,
    'x-secret-key': config.vizzionpay.secretKey,
    'Content-Type': 'application/json',
  },
  timeout: 15000,
});

/**
 * ====================================================================
 * ATENÇÃO: AJUSTAR CONFORME A DOCUMENTAÇÃO REAL DA VIZZIONPAY
 * ====================================================================
 * Não consegui acessar a documentação completa da VizzionPay
 * (https://app.vizzionpay.com.br/docs) por causa de proteção anti-bot
 * no site. Os campos abaixo (endpoint, nomes de campos, formato de
 * resposta) são um placeholder baseado no padrão comum de gateways
 * PIX brasileiros. Antes de usar em produção:
 *
 *   1. Confirme o endpoint exato de criação de cobrança
 *      (provavelmente algo como POST /v1/transactions ou /v1/charges)
 *   2. Confirme o header/forma de autenticação (Bearer token, x-api-key, etc)
 *   3. Confirme os nomes dos campos do body (amount em reais ou centavos?)
 *   4. Confirme o formato da resposta (onde vem o QR code / copia-e-cola / id)
 *   5. Confirme o formato do webhook (campo de status, nome do evento)
 * ====================================================================
 */

/**
 * Cria uma cobrança PIX.
 * @param {Object} params
 * @param {number} params.valor - valor em reais (ex: 50.00)
 * @param {number} params.telegramId - usado para correlationId/identifier
 * @returns {Promise<{ externalId: string, qrCode: string, copiaCola: string }>}
 */
async function createPixCharge({ valor, telegramId }) {
  const correlationId = `dep_${telegramId}_${uuidv4()}`;
  const webhookUrl = config.publicBaseUrl
    ? `${config.publicBaseUrl}${config.webhookPath}`
    : undefined;

  // TODO: ajustar endpoint e payload conforme doc real da VizzionPay
  // (o nome do campo "postbackUrl" abaixo é um placeholder - pode ser
  // "webhookUrl", "callbackUrl", "notificationUrl", etc. dependendo da API)
  const { data } = await client.post('/transactions', {
    amount: Math.round(valor * 100), // muitos gateways esperam valor em centavos
    paymentMethod: 'PIX',
    correlationId,
    postbackUrl: webhookUrl,
    // customer: { ... } // adicionar se a API exigir dados do pagador
  });

  // TODO: ajustar conforme os nomes reais dos campos retornados pela API
  return {
    externalId: data.id || data.transactionId || correlationId,
    qrCode: data.pix?.qrCodeImage || data.qrCodeImage || null,
    copiaCola: data.pix?.qrCode || data.pixCopiaECola || data.brCode || null,
  };
}

/**
 * Valida a assinatura do webhook (se a VizzionPay enviar algum header de
 * assinatura/segredo). Ajustar conforme a doc.
 */
function isValidWebhookSignature(req) {
  if (!config.vizzionpay.webhookSecret) return true; // sem validação configurada ainda
  const signature = req.headers['x-webhook-signature'] || req.headers['x-signature'];
  return signature === config.vizzionpay.webhookSecret;
}

/**
 * Extrai status normalizado ('paid' | 'expired' | 'failed' | 'pending')
 * e o externalId do corpo do webhook. Ajustar conforme o payload real.
 */
function parseWebhookPayload(body) {
  const externalId = body.id || body.transactionId || body.data?.id;
  const rawStatus = (body.status || body.event || body.data?.status || '').toLowerCase();

  let status = 'pending';
  if (['paid', 'completed', 'confirmed', 'approved'].includes(rawStatus)) status = 'paid';
  else if (['expired'].includes(rawStatus)) status = 'expired';
  else if (['failed', 'cancelled', 'canceled', 'refused'].includes(rawStatus)) status = 'failed';

  return { externalId, status };
}

module.exports = { createPixCharge, isValidWebhookSignature, parseWebhookPayload };
