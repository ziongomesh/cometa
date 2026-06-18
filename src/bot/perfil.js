const { Markup } = require('telegraf');
const { getUserByTelegramId, getAffiliateStats } = require('../services/users');
const config = require('../config');

function perfilKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('📊 Histórico de Compras', 'perfil_historico')],
    [Markup.button.callback('🔁 Reativação', 'perfil_reativacao')],
    [Markup.button.callback('🤖 Sobre o Bot', 'perfil_sobre')],
    [Markup.button.callback('⬅️ Voltar', 'menu_voltar')],
  ]);
}

function registerPerfilHandler(bot) {
  bot.action('menu_perfil', async (ctx) => {
    await ctx.answerCbQuery();

    const user = await getUserByTelegramId(ctx.from.id);
    const { indicados } = await getAffiliateStats(ctx.from.id);
    const linkAfiliado = `https://t.me/${config.botUsername}?start=ref_${ctx.from.id}`;
    const acesso = new Date(user.ultimo_acesso).toLocaleString('pt-BR');

    const texto =
      `👤 MEU PERFIL\n\n` +
      `📋 Informações Pessoais:\n` +
      `├ 👤 Nome: ${user.nome || ctx.from.first_name}\n` +
      `├ 🆔 ID: ${user.telegram_id}\n` +
      `└ 🕐 Acesso: ${acesso}\n\n` +
      `💰 Seu perfil:\n` +
      `├ 🆔 ID: ${user.telegram_id}\n` +
      `└ 💸 Saldo: R$ ${Number(user.saldo).toFixed(2)}\n\n` +
      `🤝 Afiliados\n` +
      `├ 👥 Indicados: ${indicados}\n` +
      `├ 💵 Total ganho como afiliado: R$ ${Number(user.total_ganho_afiliado).toFixed(2)}\n` +
      `├ 📈 Sua comissão: ${config.comissaoAfiliadoPercentual}% sobre recargas PIX dos indicados\n` +
      `└ 🔗 Link: ${linkAfiliado}\n\n` +
      `Toque no link acima (ou segure para copiar) e envie para quem quiser indicar.`;

    await ctx.editMessageText(texto, perfilKeyboard());
  });

  bot.action('perfil_historico', async (ctx) => {
    await ctx.answerCbQuery();
    const telegramId = ctx.from.id;
    const { pool } = require('../db');

    try {
      // Buscar Recargas
      const [recargas] = await pool.execute(
        'SELECT "RECARGA" as tipo, operadora, telefone as detalhe, amount, status, created_at FROM recargas WHERE telegram_id = ? ORDER BY created_at DESC LIMIT 10',
        [telegramId]
      );

      // Buscar eSIMs (se a tabela existir)
      let esims = [];
      try {
        const [rows] = await pool.execute(
          'SELECT "ESIM" as tipo, plano as operadora, codigo as detalhe, valor as amount, "feita" as status, data_venda as created_at FROM esim_vendas WHERE telegram_id = ? ORDER BY data_venda DESC LIMIT 10',
          [telegramId]
        );
        esims = rows;
      } catch (e) { /* Tabela pode não existir ainda */ }

      // Unificar e ordenar por data
      const historico = [...recargas, ...esims]
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
        .slice(0, 15); // Mostrar as últimas 15 compras

      if (historico.length === 0) {
        return ctx.editMessageText(
          '📊 *HISTÓRICO DE COMPRAS*\n\nVocê ainda não possui compras registradas.',
          { parse_mode: 'Markdown', ...Markup.inlineKeyboard([[Markup.button.callback('⬅️ Voltar', 'menu_perfil')]]) }
        );
      }

      let texto = `📊 *HISTÓRICO DE COMPRAS*\n`;
      texto += `_Últimas ${historico.length} transações:_\n\n`;

      historico.forEach(item => {
        const data = new Date(item.created_at).toLocaleDateString('pt-BR');
        const hora = new Date(item.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
        const icon = item.tipo === 'RECARGA' ? '📞' : '📱';
        const statusIcon = item.status === 'feita' ? '✅' : (item.status === 'cancelada' ? '❌' : '⏳');
        
        texto += `${icon} *${item.tipo}* - ${item.operadora.toUpperCase()}\n`;
        texto += `├ 💰 Valor: R$ ${Number(item.amount).toFixed(2)}\n`;
        texto += `├ 📅 Data: ${data} às ${hora}\n`;
        texto += `└ 📌 Status: ${statusIcon} ${item.status.toUpperCase()}\n\n`;
      });

      await ctx.editMessageText(texto, {
        parse_mode: 'Markdown',
        ...Markup.inlineKeyboard([[Markup.button.callback('⬅️ Voltar', 'menu_perfil')]])
      });

    } catch (error) {
      console.error('[Perfil] Erro ao buscar histórico:', error.message);
      await ctx.editMessageText('❌ Erro ao carregar histórico. Tente novamente mais tarde.', 
        Markup.inlineKeyboard([[Markup.button.callback('⬅️ Voltar', 'menu_perfil')]]));
    }
  });

  bot.action('perfil_reativacao', async (ctx) => {
    await ctx.answerCbQuery();
    await ctx.editMessageText(
      '🔁 Reativação\n\nEm breve disponível.',
      Markup.inlineKeyboard([[Markup.button.callback('⬅️ Voltar', 'menu_perfil')]])
    );
  });

  bot.action('perfil_sobre', async (ctx) => {
    await ctx.answerCbQuery();
    await ctx.editMessageText(
      '🤖 Sobre o Bot\n\nBot oficial da loja. Pagamentos via PIX, suporte humano disponível.',
      Markup.inlineKeyboard([[Markup.button.callback('⬅️ Voltar', 'menu_perfil')]])
    );
  });
}

module.exports = { registerPerfilHandler, perfilKeyboard };
