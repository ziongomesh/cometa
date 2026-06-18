const { Markup } = require('telegraf');
const { createPixCharge } = require('../gateway/vizzionpay');
const { createPendingPayment } = require('../services/payments');
const config = require('../config');

function registerDepositoHandler(bot) {
  bot.action('menu_adicionar_saldo', async (ctx) => {
    await ctx.answerCbQuery();
    ctx.session.awaitingDepositAmount = true;
    await ctx.editMessageText(
      '💰 Adicionar Saldo\n\n' +
        `Digite o valor que deseja depositar (ex: 50 ou 50.00).\n` +
        `Depósitos a partir de R$ ${config.bonus.valorMinimo.toFixed(2)} ganham ${config.bonus.percentual}% de bônus!`,
      Markup.inlineKeyboard([[Markup.button.callback('⬅️ Cancelar', 'menu_voltar')]])
    );
  });

  bot.on('text', async (ctx, next) => {
    if (!ctx.session?.awaitingDepositAmount) return next();

    const valorTexto = ctx.message.text.replace(',', '.').trim();
    const valor = Number(valorTexto);

    if (!valor || isNaN(valor) || valor <= 0) {
      return ctx.reply('❌ Valor inválido. Digite apenas o número, ex: 50.00');
    }

    ctx.session.awaitingDepositAmount = false;

    try {
      // 1) Cria a cobrança no gateway
      const charge = await createPixCharge({ valor, telegramId: ctx.from.id });

      // 2) Já insere a linha em pix_pagamentos como 'pending'
      await createPendingPayment({
        telegramId: ctx.from.id,
        valor,
        externalId: charge.externalId,
        qrCode: charge.qrCode,
        copiaCola: charge.copiaCola,
      });

      let resposta = `✅ Cobrança PIX gerada!\n\n💰 Valor: R$ ${valor.toFixed(2)}\n\n`;
      if (charge.copiaCola) {
        resposta += `📋 Copia e cola:\n${charge.copiaCola}\n\n`;
      }
      resposta += `Assim que o pagamento for confirmado, seu saldo será atualizado automaticamente.`;

      await ctx.reply(resposta, Markup.inlineKeyboard([[Markup.button.callback('⬅️ Menu', 'menu_voltar')]]));
    } catch (err) {
      const status = err.response?.status;
      const body = err.response?.data;
      console.error('[deposito] erro ao criar cobrança PIX:', err.message);
      if (status) console.error('[deposito] status da VizzionPay:', status);
      if (body) console.error('[deposito] resposta da VizzionPay:', JSON.stringify(body));
      await ctx.reply(
        '❌ Não foi possível gerar a cobrança PIX agora. Tente novamente em alguns instantes ou fale com o suporte.'
      );
    }
  });
}

module.exports = { registerDepositoHandler };
