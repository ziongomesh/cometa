const express = require('express');
const { isValidWebhookSignature, parseWebhookPayload } = require('../gateway/vizzionpay');
const { markPaymentPaid, markPaymentExpired, markPaymentFailed } = require('../services/payments');
const { updateRechargeStatus, getRechargeByPoekiId } = require('../services/recargas');
const config = require('../config');

function createWebhookServer({ onPaymentPaid, onRechargeUpdate } = {}) {
  const app = express();
  app.use(express.json());

  app.post(config.webhookPath, async (req, res) => {
    try {
      if (!isValidWebhookSignature(req)) {
        return res.status(401).json({ error: 'invalid_signature' });
      }

      const { externalId, status } = parseWebhookPayload(req.body);
      if (!externalId) {
        return res.status(400).json({ error: 'missing_external_id' });
      }

      if (status === 'paid') {
        const result = await markPaymentPaid(externalId);
        if (result.ok && !result.alreadyProcessed && onPaymentPaid) {
          await onPaymentPaid(result.payment);
        }
      } else if (status === 'expired') {
        await markPaymentExpired(externalId);
      } else if (status === 'failed') {
        await markPaymentFailed(externalId);
      }

      return res.status(200).json({ received: true });
    } catch (err) {
      console.error('[webhook] erro ao processar webhook:', err);
      return res.status(500).json({ error: 'internal_error' });
    }
  });

  // Webhook da Poeki para status de recarga
  app.post('/webhook/poeki', async (req, res) => {
    try {
      // Na Poeki, o ID da recarga no webhook vem no campo _id
      const { _id, id, status, phoneNumber, value } = req.body;
      const poekiId = _id || id;
      
      console.log(`[Poeki Webhook] Recarga ${poekiId} atualizada para: ${status}`);

      const recarga = await getRechargeByPoekiId(poekiId);
      if (recarga) {
        console.log(`[Poeki Webhook] Recarga encontrada no DB. Atualizando status de ${recarga.status} para ${status}...`);
        
        // Só processa se o status mudou
        if (recarga.status !== status) {
          await updateRechargeStatus(poekiId, status);
          if (onRechargeUpdate) {
            await onRechargeUpdate(recarga, status);
          }
        } else {
          console.log(`[Poeki Webhook] Status já está atualizado no SQL.`);
        }
      } else {
        console.log(`[Poeki Webhook] Recarga ${poekiId} não encontrada no banco de dados local.`);
      }

      return res.status(200).json({ success: true });
    } catch (err) {
      console.error('[Poeki Webhook] Erro:', err.message);
      return res.status(500).json({ error: 'internal_error' });
    }
  });

  return {
    listen: () =>
      app.listen(config.webhookPort, () => {
        console.log(`[webhook] Servidor escutando na porta ${config.webhookPort}`);
        console.log(`[webhook] Rota local: http://localhost:${config.webhookPort}${config.webhookPath}`);
        if (config.publicBaseUrl) {
          console.log(`[webhook] URL pública configurada: ${config.publicBaseUrl}${config.webhookPath}`);
        }
      }),
  };
}

module.exports = { createWebhookServer };
