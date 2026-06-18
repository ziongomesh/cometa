const { Markup } = require('telegraf');
const config = require('../config');

function registerSuporteHandler(bot) {
  bot.action('menu_suporte', async (ctx) => {
    await ctx.answerCbQuery();
    await ctx.editMessageText(
      '💬 Suporte\n\nPrecisa de ajuda? Fale diretamente com nosso atendimento:',
      Markup.inlineKeyboard([
        [Markup.button.url('Abrir conversa', `https://t.me/${config.supportUsername}`)],
        [Markup.button.callback('⬅️ Voltar', 'menu_voltar')],
      ])
    );
  });
}

module.exports = { registerSuporteHandler };
