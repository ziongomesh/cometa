const { Markup } = require('telegraf');
const { getOrCreateUser } = require('../services/users');
const { isAdmin } = require('../services/admins');
const config = require('../config');

async function mainMenuKeyboard(telegramId) {
  const buttons = [
    [Markup.button.callback('💰 Adicionar Saldo', 'menu_adicionar_saldo'),
     Markup.button.callback('🛒 Loja', 'menu_loja')],
    [Markup.button.callback('👤 Perfil', 'menu_perfil'),
     Markup.button.callback('💬 Suporte', 'menu_suporte')],
    [Markup.button.url('📢 Canal WhatsApp', 'https://whatsapp.com/channel/0029Vb8xDKB17Emn14n5a443')],
    [Markup.button.callback('📊 Status da API', 'menu_api_status')],
  ];

  if (await isAdmin(telegramId)) {
    buttons.push([Markup.button.callback('⚙️ Painel Admin', 'admin_panel')]);
  }

  return Markup.inlineKeyboard(buttons);
}

function registerStartHandler(bot) {
  bot.command(['iniciar', 'start'], async (ctx) => {
    const telegramUser = ctx.from;
    const payload = ctx.startPayload; // ex: "ref_5156236769"
    let indicadoPor = null;
    if (payload && payload.startsWith('ref_')) {
      indicadoPor = payload.replace('ref_', '');
    }

    const user = await getOrCreateUser({
      telegramId: telegramUser.id,
      nome: telegramUser.first_name,
      username: telegramUser.username,
      indicadoPor,
    });

    const nomeExibido = telegramUser.first_name || 'Usuário';

    const texto =
      `👋 Olá ${nomeExibido}, Bem-vindo(a)!\n\n` +
      `🏦 Faça recargas rapidamente pelo /pix!\n\n` +
      `📋 Seu perfil:\n` +
      `├ 🆔 ID: ${user.telegram_id}\n` +
      `└ 💰 Saldo: R$ ${Number(user.saldo).toFixed(2)}\n\n` +
      `🎁 BÔNUS ESPECIAL PIX!\n` +
      `💎 Depósitos acima de R$ ${config.bonus.valorMinimo.toFixed(2)} ganham ${config.bonus.percentual}% de bônus!`;

    await ctx.reply(texto, await mainMenuKeyboard(telegramUser.id));
  });

  bot.action('menu_voltar', async (ctx) => {
    await ctx.answerCbQuery();
    const user = await getOrCreateUser({
      telegramId: ctx.from.id,
      nome: ctx.from.first_name,
      username: ctx.from.username,
    });
    const texto =
      `👋 Olá ${ctx.from.first_name || 'Usuário'}, Bem-vindo(a) de volta!\n\n` +
      `📋 Seu perfil:\n` +
      `├ 🆔 ID: ${user.telegram_id}\n` +
      `└ 💰 Saldo: R$ ${Number(user.saldo).toFixed(2)}`;
    await ctx.editMessageText(texto, await mainMenuKeyboard(ctx.from.id));
  });
}

module.exports = { registerStartHandler, mainMenuKeyboard };
