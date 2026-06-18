const { Markup } = require('telegraf');
const { getAvailableEsims, markEsimAsSold, getStockCountByOperadora } = require('../services/esims');
const { addBalance, getUserByTelegramId } = require('../services/users');
const { isAdmin } = require('../services/admins');
const { getConfig } = require('../services/config_modulos');
const path = require('path');

async function lojaKeyboard() {
  const buttons = [];
  
  if (await getConfig('modulo_esim')) {
    buttons.push([Markup.button.callback('📶 eSIM', 'loja_esim')]);
  }
  
  if (await getConfig('modulo_recarga')) {
    buttons.push([Markup.button.callback('📞 Recarga de Operadora', 'loja_recarga')]);
  }

  if (await getConfig('modulo_sms')) {
    buttons.push([Markup.button.callback('📱 SMS (Números Virtuais)', 'loja_sms')]);
  }
  buttons.push([Markup.button.callback('⬅️ Voltar', 'menu_voltar')]);

  return Markup.inlineKeyboard(buttons);
}

function registerLojaHandler(bot) {
  bot.action('menu_loja', async (ctx) => {
    await ctx.answerCbQuery();
    const keyboard = await lojaKeyboard();
    await ctx.editMessageText('🛒 LOJA\n\nEscolha uma categoria:', keyboard);
  });

  bot.action('loja_esim', async (ctx) => {
    await ctx.answerCbQuery();
    
    const textoRegras = 
      `📶 *eSIM*\n\n` +
      `👆 Veja as regras antes de comprar quando houver estoque.\n\n` +
      `━━━━━━━━━━━━━━━━━━\n` +
      `📶 *Regras — eSIM*\n` +
      `━━━━━━━━━━━━━━━━━━\n\n` +
      `⏳ *Ativação do chip:* pode levar até 3 horas\n` +
      `🔗 *Prazo para vincular ao aparelho:* até 15 minutos\n\n` +
      `✅ Material garantido e funcionando\n` +
      `✅ Troca realizada em até 5 minutos\n` +
      `⚠️ *Verifique se o seu aparelho é compatível com eSIM*`;

    await ctx.editMessageText(textoRegras, {
      parse_mode: 'Markdown',
      ...Markup.inlineKeyboard([
        [Markup.button.callback('✅ Aceitar e Ver Estoque', 'loja_esim_estoque')],
        [Markup.button.callback('⬅️ Voltar', 'menu_loja')]
      ])
    });
  });

  bot.action('loja_esim_estoque', async (ctx) => {
    await ctx.answerCbQuery();

    const stock = {
      vivo: await getStockCountByOperadora('vivo'),
      claro: await getStockCountByOperadora('claro'),
      tim: await getStockCountByOperadora('tim'),
      pagmenos: await getStockCountByOperadora('pagmenos'),
    };

    const formatLabel = (name, count) => `📶 ${name.toUpperCase()} (${count}) — R$ 0.00`; // Preço base será atualizado no próximo nível

    const buttons = [];
    if (await getConfig('op_vivo')) buttons.push([Markup.button.callback(formatLabel('Vivo', stock.vivo), 'buy_esim_operadora_vivo')]);
    if (await getConfig('op_claro')) buttons.push([Markup.button.callback(formatLabel('Claro', stock.claro), 'buy_esim_operadora_claro')]);
    if (await getConfig('op_tim')) buttons.push([Markup.button.callback(formatLabel('TIM', stock.tim), 'buy_esim_operadora_tim')]);
    if (await getConfig('op_pagmenos')) buttons.push([Markup.button.callback(formatLabel('Pagmenos', stock.pagmenos), 'buy_esim_operadora_pagmenos')]);
    buttons.push([Markup.button.callback('⬅️ Voltar', 'loja_esim')]);

    await ctx.editMessageText(
      '📶 *eSIM*\n\nEscolha a operadora desejada:',
      {
        parse_mode: 'Markdown',
        ...Markup.inlineKeyboard(buttons)
      }
    );
  });

  bot.action(/buy_esim_operadora_(.+)/, async (ctx) => {
    await ctx.answerCbQuery();
    const operadora = ctx.match[1];
    ctx.session.buyEsim = { operadora };
    await ctx.editMessageText(
      `Operadora: ${operadora.toUpperCase()}\n\nEscolha o tipo de DDD:`,
      Markup.inlineKeyboard([
        [Markup.button.callback('DDD Aleatório', 'buy_esim_ddd_aleatorio')],
        [Markup.button.callback('DDD Específico', 'buy_esim_ddd_especifico')],
        [Markup.button.callback('⬅️ Voltar', 'loja_esim')],
      ])
    );
  });

  bot.action('buy_esim_ddd_aleatorio', async (ctx) => {
    await ctx.answerCbQuery();
    if (!ctx.session.buyEsim) return ctx.editMessageText('❌ Sessão expirada. Inicie novamente.', { reply_markup: lojaKeyboard().reply_markup });
    const operadora = ctx.session.buyEsim.operadora;
    const esims = await getAvailableEsims(operadora, 'aleatorio');

    if (esims.length === 0) {
      return ctx.editMessageText(
        `❌ Não há eSIMs da ${operadora.toUpperCase()} com DDD Aleatório em estoque no momento.`,
        Markup.inlineKeyboard([[Markup.button.callback('⬅️ Voltar', 'loja_esim')]])
      );
    }

    // Agrupa por nome de produto e preço para mostrar opções com estoque
    const produtosMap = new Map();
    esims.forEach(e => {
      const key = `${e.nome_produto}|${e.preco}`;
      if (!produtosMap.has(key)) {
        produtosMap.set(key, { nome: e.nome_produto, preco: e.preco, count: 0 });
      }
      produtosMap.get(key).count++;
    });

    const buttons = Array.from(produtosMap.values()).map(p => {
      const label = `📶 ${p.nome.toUpperCase()} (${p.count}) — R$ ${Number(p.preco).toFixed(2)}`;
      return [Markup.button.callback(label, `buy_esim_select_prod_${Buffer.from(p.nome + '|' + p.preco).toString('base64')}`)];
    });
    buttons.push([Markup.button.callback('⬅️ Voltar', 'loja_esim')]);

    await ctx.editMessageText(
      `📶 eSIM ${operadora.toUpperCase()} (DDD Aleatório)\n\nEscolha um produto:`,
      Markup.inlineKeyboard(buttons)
    );
  });

  bot.action('buy_esim_ddd_especifico', async (ctx) => {
    await ctx.answerCbQuery();
    if (!ctx.session.buyEsim) return ctx.editMessageText('❌ Sessão expirada. Inicie novamente.', { reply_markup: lojaKeyboard().reply_markup });
    const operadora = ctx.session.buyEsim.operadora;
    const esims = await getAvailableEsims(operadora, 'especifico');

    if (esims.length === 0) {
      return ctx.editMessageText(
        `❌ Não há eSIMs da ${operadora.toUpperCase()} com DDD Específico em estoque no momento.`,
        Markup.inlineKeyboard([[Markup.button.callback('⬅️ Voltar', 'loja_esim')]])
      );
    }

    const ddds = [...new Set(esims.map(e => e.ddd))];
    const buttons = ddds.map(d => [Markup.button.callback(`DDD ${d}`, `buy_esim_select_ddd_${d}`)]);
    buttons.push([Markup.button.callback('⬅️ Voltar', 'loja_esim')]);

    await ctx.editMessageText(
      `📶 eSIM ${operadora.toUpperCase()} (DDD Específico)\n\nEscolha o DDD desejado:`,
      Markup.inlineKeyboard(buttons)
    );
  });

  bot.action(/buy_esim_select_ddd_(.+)/, async (ctx) => {
    await ctx.answerCbQuery();
    if (!ctx.session.buyEsim) return ctx.editMessageText('❌ Sessão expirada. Inicie novamente.', { reply_markup: lojaKeyboard().reply_markup });
    const ddd = ctx.match[1];
    ctx.session.buyEsim.ddd = ddd;
    const operadora = ctx.session.buyEsim.operadora;
    const esims = await getAvailableEsims(operadora, 'especifico', ddd);

    const produtosMap = new Map();
    esims.forEach(e => {
      const key = `${e.nome_produto}|${e.preco}`;
      if (!produtosMap.has(key)) {
        produtosMap.set(key, { nome: e.nome_produto, preco: e.preco, count: 0 });
      }
      produtosMap.get(key).count++;
    });

    const buttons = Array.from(produtosMap.values()).map(p => {
      const label = `📶 ${p.nome.toUpperCase()} (DDD ${ddd}) (${p.count}) — R$ ${Number(p.preco).toFixed(2)}`;
      return [Markup.button.callback(label, `buy_esim_select_prod_${Buffer.from(p.nome + '|' + p.preco).toString('base64')}`)];
    });
    buttons.push([Markup.button.callback('⬅️ Voltar', 'loja_esim')]);

    await ctx.editMessageText(
      `📶 eSIM ${operadora.toUpperCase()} (DDD ${ddd})\n\nEscolha um produto:`,
      Markup.inlineKeyboard(buttons)
    );
  });

  bot.action(/buy_esim_select_prod_(.+)/, async (ctx) => {
    await ctx.answerCbQuery();
    if (!ctx.session.buyEsim) return;
    
    const dataBase64 = ctx.match[1];
    const data = Buffer.from(dataBase64, 'base64').toString();
    const [prodName, prodPreco] = data.split('|');
    
    const operadora = ctx.session.buyEsim.operadora;
    const ddd = ctx.session.buyEsim.ddd || null;
    const tipoDdd = ddd ? 'especifico' : 'aleatorio';

    const allAvailable = await getAvailableEsims(operadora, tipoDdd, ddd);
    const targetEsim = allAvailable.find(e => e.nome_produto === prodName && String(e.preco) === String(prodPreco));

    if (!targetEsim) {
      return ctx.editMessageText('❌ Produto esgotado.', Markup.inlineKeyboard([[Markup.button.callback('⬅️ Voltar', 'loja_esim')]]));
    }

    ctx.session.buyEsim.targetId = targetEsim.id;
    ctx.session.buyEsim.nome = targetEsim.nome_produto;
    ctx.session.buyEsim.preco = targetEsim.preco;
    ctx.session.buyEsim.descricao = targetEsim.descricao_produto;
    ctx.session.buyEsim.qr_code_path = targetEsim.qr_code_path;

    await ctx.editMessageText(
      `🛒 *CONFIRMAÇÃO DE COMPRA*\n\n` +
      `📦 *Produto:* ${targetEsim.nome_produto}\n` +
      `💰 *Preço:* R$ ${Number(targetEsim.preco).toFixed(2)}\n` +
      `📖 *Descrição:* ${targetEsim.descricao_produto || 'Sem descrição'}\n\n` +
      `📌 *Deseja confirmar a compra?*\n_O valor será descontado do seu saldo._`,
      {
        parse_mode: 'Markdown',
        ...Markup.inlineKeyboard([
          [Markup.button.callback('✅ Confirmar e Pagar', 'buy_esim_confirm')],
          [Markup.button.callback('❌ Cancelar', 'loja_esim')],
        ])
      }
    );
  });

  bot.action('buy_esim_confirm', async (ctx) => {
    await ctx.answerCbQuery();
    if (!ctx.session.buyEsim) return ctx.reply('❌ Sessão expirada. Inicie novamente.');
    const user = await getUserByTelegramId(ctx.from.id);
    const { targetId, nome, qr_code_path, preco } = ctx.session.buyEsim;
    
    const precoCobrar = Number(preco); 

    if (user.saldo < precoCobrar) {
      return ctx.reply('❌ Saldo insuficiente. Adicione saldo para continuar.');
    }

    try {
      await markEsimAsSold(targetId, ctx.from.id);
      
      if (precoCobrar > 0) {
        await addBalance(ctx.from.id, -precoCobrar);
      }

      const qrPath = path.join(__dirname, '..', '..', qr_code_path);
      const caption = `✅ *Compra realizada com sucesso!*\n\n📦 *Produto:* ${nome}\n\n📌 *Abaixo está o seu QR Code:*`;

      await ctx.replyWithPhoto({ source: qrPath }, { 
        caption: caption,
        parse_mode: 'Markdown'
      });

    } catch (error) {
      console.error('Erro na compra:', error);
      await ctx.reply('❌ Ocorreu um erro ao processar sua compra.');
    } finally {
      delete ctx.session.buyEsim;
    }
  });

  bot.action('loja_sms', async (ctx) => {
    await ctx.answerCbQuery();
    // TODO: integrar com o fornecedor de números virtuais (SMS)
    await ctx.editMessageText(
      '📱 SMS (Números Virtuais)\n\nEm breve você poderá comprar números virtuais direto por aqui.',
      Markup.inlineKeyboard([[Markup.button.callback('⬅️ Voltar', 'menu_loja')]])
    );
  });

  // O handler 'loja_recarga' agora é gerenciado pelo src/bot/recarga.js
  // Removido o placeholder antigo daqui para evitar conflitos.
}

module.exports = { registerLojaHandler, lojaKeyboard };
