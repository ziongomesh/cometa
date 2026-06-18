const { Markup } = require('telegraf');
const { isAdmin, addAdmin, removeAdmin } = require('../services/admins');
const config = require('../config');
const { getOrCreateUser, getUserByTelegramId, getUserByUsername } = require("../services/users");
const { addEsim, getStockCountByOperadoraAndType } = require("../services/esims");
const axios = require("axios");
const fs = require("fs");
const fsPromises = fs.promises;
const path = require("path");

// Estados para o fluxo de adição de eSIM
const ESIM_ADD_STATE = {
  OPERADORA: 'esim_add_operadora',
  TIPO_DDD: 'esim_add_tipo_ddd',
  DDD_ESPECIFICO: 'esim_add_ddd_especifico',
  NOME_PRODUTO: 'esim_add_nome_produto',
  DESCRICAO_PRODUTO: 'esim_add_descricao_produto',
  QR_CODE: 'esim_add_qr_code',
};

function adminKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('➕ Adicionar eSIM', 'admin_add_esim')],
    [Markup.button.callback('🗑️ Remover eSIM', 'admin_remove_esim')],
    [Markup.button.callback('👥 Gerenciar Admins', 'admin_manage_admins')],
    [Markup.button.callback('📂 Gerenciar Categorias', 'admin_manage_categories')],
    [Markup.button.callback('⬅️ Voltar ao Menu Principal', 'menu_voltar')],
  ]);
}

async function manageCategoriesKeyboard() {
  const { getConfigs } = require('../services/config_modulos');
  const configs = await getConfigs();
  const modules = configs.filter(c => c.chave.startsWith('modulo_'));

  const buttons = modules.map(m => {
    const status = m.valor ? '✅' : '❌';
    return [Markup.button.callback(`${status} ${m.descricao}`, `admin_toggle_module_${m.chave}`)];
  });

  buttons.push([Markup.button.callback('⬅️ Voltar ao Painel Admin', 'admin_panel')]);
  return Markup.inlineKeyboard(buttons);
}

function manageAdminsKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('➕ Adicionar Admin', 'admin_add_admin')],
    [Markup.button.callback('➖ Remover Admin', 'admin_remove_admin')],
    [Markup.button.callback('⬅️ Voltar ao Painel Admin', 'admin_panel')],
  ]);
}

function esimOperadoraKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('Vivo', 'esim_operadora_vivo')],
    [Markup.button.callback('Claro', 'esim_operadora_claro')],
    [Markup.button.callback('TIM', 'esim_operadora_tim')],
    [Markup.button.callback('Pagmenos', 'esim_operadora_pagmenos')],
    [Markup.button.callback('⬅️ Cancelar', 'admin_panel')],
  ]);
}

async function esimTipoDddKeyboard(operadora) {
  const countAleatorio = await getStockCountByOperadoraAndType(operadora, 'aleatorio');
  const countEspecifico = await getStockCountByOperadoraAndType(operadora, 'especifico');

  return Markup.inlineKeyboard([
    [Markup.button.callback(`DDD Aleatório (${countAleatorio})`, 'esim_tipo_ddd_aleatorio')],
    [Markup.button.callback(`DDD Específico (${countEspecifico})`, 'esim_tipo_ddd_especifico')],
    [Markup.button.callback('⬅️ Cancelar', 'admin_panel')],
  ]);
}

async function registerAdminHandler(bot) {
  // Middleware para verificar se o usuário é admin
  bot.use(async (ctx, next) => {
    const isCallbackAdmin = ctx.callbackQuery && ctx.callbackQuery.data.startsWith('admin_');
    const isCommandAdmin = ctx.message && ctx.message.text && ctx.message.text.startsWith('/admin');

    if (isCallbackAdmin || isCommandAdmin) {
      const isMasterAdmin = config.masterAdminId && String(ctx.from.id) === String(config.masterAdminId);
      const userIsAdmin = isMasterAdmin || await isAdmin(ctx.from.id);
      
      console.log(`[Admin Check] Usuário ${ctx.from.id} (@${ctx.from.username}) tentou acessar área admin. É Master? ${isMasterAdmin} | É DB Admin? ${userIsAdmin}`);
      
      if (!userIsAdmin) {
        if (isCallbackAdmin) {
          await ctx.answerCbQuery('❌ Você não tem permissão para acessar esta área.', { show_alert: true });
        } else {
          await ctx.reply('❌ Você não tem permissão para acessar esta área.');
        }
        return;
      }
    }
    return next();
  });

  // Comando para acessar o painel administrativo
  bot.command('admin', async (ctx) => {
    const userIsAdmin = await isAdmin(ctx.from.id);
    if (userIsAdmin) {
      await ctx.reply('⚙️ Painel Administrativo', adminKeyboard());
    } else {
      await ctx.reply('Você não tem permissão para acessar esta área.');
    }
  });

  bot.action('admin_panel', async (ctx) => {
    await ctx.answerCbQuery();
    await ctx.editMessageText('⚙️ Painel Administrativo', adminKeyboard());
  });

  // Gerenciar Admins
  bot.action('admin_manage_admins', async (ctx) => {
    await ctx.answerCbQuery();
    await ctx.editMessageText('👥 Gerenciar Administradores', manageAdminsKeyboard());
  });

  bot.action('admin_add_admin', async (ctx) => {
    await ctx.answerCbQuery();
    ctx.session.awaitingAdminId = true;
    await ctx.editMessageText('Por favor, envie o ID ou username do Telegram do usuário para adicionar como administrador.', Markup.inlineKeyboard([[Markup.button.callback('⬅️ Cancelar', 'admin_manage_admins')]]));
  });

  bot.action('admin_remove_admin', async (ctx) => {
    await ctx.answerCbQuery();
    ctx.session.awaitingAdminIdToRemove = true;
    await ctx.editMessageText('Por favor, envie o ID ou username do Telegram do usuário para remover como administrador.', Markup.inlineKeyboard([[Markup.button.callback('⬅️ Cancelar', 'admin_manage_admins')]]));
  });

  // Gerenciar Categorias
  bot.action('admin_manage_categories', async (ctx) => {
    await ctx.answerCbQuery();
    const keyboard = await manageCategoriesKeyboard();
    await ctx.editMessageText('📂 Gerenciar Categorias da Loja\n\nClique em uma categoria para ativar ou desativar:', keyboard);
  });

  bot.action(/^admin_toggle_module_(.+)$/, async (ctx) => {
    const { getConfig, updateConfig } = require('../services/config_modulos');
    const chave = ctx.match[1];
    const currentStatus = await getConfig(chave);
    await updateConfig(chave, !currentStatus);
    
    await ctx.answerCbQuery(`Categoria ${!currentStatus ? 'ativada' : 'desativada'} com sucesso!`);
    const keyboard = await manageCategoriesKeyboard();
    await ctx.editMessageText('📂 Gerenciar Categorias da Loja\n\nClique em uma categoria para ativar ou desativar:', keyboard);
  });

  // Fluxo de adição de eSIM
  bot.action('admin_add_esim', async (ctx) => {
    await ctx.answerCbQuery();
    ctx.session.esimAddState = ESIM_ADD_STATE.OPERADORA;
    ctx.session.newEsim = {};
    await ctx.editMessageText('Qual a operadora do eSIM?', esimOperadoraKeyboard());
  });

  bot.action(/^esim_operadora_(.+)$/, async (ctx) => {
    await ctx.answerCbQuery();
    if (!ctx.session.newEsim) ctx.session.newEsim = {};
    const operadora = ctx.match[1];
    ctx.session.newEsim.operadora = operadora;
    ctx.session.esimAddState = ESIM_ADD_STATE.TIPO_DDD;
    const keyboard = await esimTipoDddKeyboard(operadora);
    await ctx.editMessageText(`Operadora selecionada: ${operadora.toUpperCase()}.\n\nEscolha o tipo de DDD:`, keyboard);
  });

  bot.action(/^esim_tipo_ddd_aleatorio$/, async (ctx) => {
    await ctx.answerCbQuery();
    if (!ctx.session.newEsim) return ctx.editMessageText('❌ Sessão expirada. Inicie novamente.', adminKeyboard());
    ctx.session.newEsim.tipo_ddd = 'aleatorio';
    ctx.session.esimAddState = ESIM_ADD_STATE.NOME_PRODUTO;
    await ctx.editMessageText('Por favor, envie o nome do produto (ex: eSIM Brasil 10GB).', Markup.inlineKeyboard([[Markup.button.callback('⬅️ Cancelar', 'admin_panel')]]));
  });

  bot.action(/^esim_tipo_ddd_especifico$/, async (ctx) => {
    await ctx.answerCbQuery();
    if (!ctx.session.newEsim) return ctx.editMessageText('❌ Sessão expirada. Inicie novamente.', adminKeyboard());
    ctx.session.newEsim.tipo_ddd = 'especifico';
    ctx.session.esimAddState = ESIM_ADD_STATE.DDD_ESPECIFICO;
    await ctx.editMessageText('Qual o DDD desejado?', Markup.inlineKeyboard([[Markup.button.callback('⬅️ Cancelar', 'admin_panel')]]));
  });

  // Listener para mensagens de texto (para adicionar admin, remover admin, nome do produto, descrição, DDD)
  bot.on('text', async (ctx, next) => {
    // Se o usuário não estiver em um estado de espera de admin, passa para o próximo handler
    const states = [
      'awaitingAdminId',
      'awaitingAdminIdToRemove',
      'esimAddState'
    ];
    const isWaiting = states.some(s => ctx.session[s]);
    if (!isWaiting) return next();

    const userIsAdmin = await isAdmin(ctx.from.id);
    if (!userIsAdmin) return next();

    const text = ctx.message.text;

    // Adicionar/Remover Admin
    if (ctx.session.awaitingAdminId) {
      delete ctx.session.awaitingAdminId;
      let targetId = parseInt(text);
      let targetUsername = null;

      if (isNaN(targetId)) {
        const user = await getUserByUsername(text.replace("@", ""));
        if (user) {
          targetId = user.telegram_id;
          targetUsername = user.username;
        } else {
          await ctx.reply("Usuário não encontrado. Por favor, envie um ID numérico ou um username válido.");
          return;
        }
      } else {
        const user = await getUserByTelegramId(targetId);
        if (user) {
          targetUsername = user.username;
        }
      }

      if (targetId) {
        await addAdmin(targetId, targetUsername);
        await ctx.reply(`Usuário ${text} (ID: ${targetId}) adicionado como administrador.`, adminKeyboard());
      } else {
        await ctx.reply('Não foi possível adicionar o usuário como administrador. Verifique o ID/username.', adminKeyboard());
      }
      return;
    }

    if (ctx.session.awaitingAdminIdToRemove) {
      delete ctx.session.awaitingAdminIdToRemove;
      let targetId = parseInt(text);

      if (isNaN(targetId)) {
        const user = await getUserByUsername(text.replace("@", ""));
        if (user) {
          targetId = user.telegram_id;
        } else {
          await ctx.reply("Usuário não encontrado. Por favor, envie um ID numérico ou um username válido.");
          return;
        }
      }

      if (targetId) {
        await removeAdmin(targetId);
        await ctx.reply(`Usuário ${text} (ID: ${targetId}) removido dos administradores.`, adminKeyboard());
      } else {
        await ctx.reply('Não foi possível remover o usuário. Verifique o ID/username.', adminKeyboard());
      }
      return;
    }

    // Fluxo de adição de eSIM (continuação)
    if (ctx.session.esimAddState === ESIM_ADD_STATE.DDD_ESPECIFICO) {
      if (!ctx.session.newEsim) return ctx.reply('❌ Sessão expirada. Inicie novamente.', adminKeyboard());
      ctx.session.newEsim.ddd = text;
      ctx.session.esimAddState = ESIM_ADD_STATE.NOME_PRODUTO;
      await ctx.reply('DDD específico salvo. Agora, envie o nome do produto (ex: eSIM Brasil 10GB).', Markup.inlineKeyboard([[Markup.button.callback('⬅️ Cancelar', 'admin_panel')]]));
      return;
    }

    if (ctx.session.esimAddState === ESIM_ADD_STATE.NOME_PRODUTO) {
      if (!ctx.session.newEsim) return ctx.reply('❌ Sessão expirada. Inicie novamente.', adminKeyboard());
      ctx.session.newEsim.nome_produto = text;
      ctx.session.esimAddState = ESIM_ADD_STATE.PRECO;
      await ctx.reply('Nome do produto salvo. Agora, envie o preço do produto (ex: 25.00).', Markup.inlineKeyboard([[Markup.button.callback('⬅️ Cancelar', 'admin_panel')]]));
      return;
    }

    if (ctx.session.esimAddState === ESIM_ADD_STATE.PRECO) {
      if (!ctx.session.newEsim) return ctx.reply('❌ Sessão expirada. Inicie novamente.', adminKeyboard());
      const preco = parseFloat(text.replace(',', '.'));
      if (isNaN(preco)) {
        return ctx.reply('❌ Preço inválido. Digite um número (ex: 25.00):');
      }
      ctx.session.newEsim.preco = preco;
      ctx.session.esimAddState = ESIM_ADD_STATE.DESCRICAO_PRODUTO;
      await ctx.reply('Preço salvo. Agora, envie uma breve descrição do produto.', Markup.inlineKeyboard([[Markup.button.callback('⬅️ Cancelar', 'admin_panel')]]));
      return;
    }

    if (ctx.session.esimAddState === ESIM_ADD_STATE.DESCRICAO_PRODUTO) {
      if (!ctx.session.newEsim) return ctx.reply('❌ Sessão expirada. Inicie novamente.', adminKeyboard());
      ctx.session.newEsim.descricao_produto = text;
      ctx.session.esimAddState = ESIM_ADD_STATE.QR_CODE;
      await ctx.reply('Descrição salva. Por fim, envie a imagem do QR Code do eSIM.', Markup.inlineKeyboard([[Markup.button.callback('⬅️ Cancelar', 'admin_panel')]]));
      return;
    }
  });

  // Listener para imagens (QR Code do eSIM)
  bot.on('photo', async (ctx) => {
    const userIsAdmin = await isAdmin(ctx.from.id);
    if (!userIsAdmin) return; // Ignora mensagens de não-admins

    if (ctx.session.esimAddState === ESIM_ADD_STATE.QR_CODE) {
      if (!ctx.session.newEsim) return ctx.reply('❌ Sessão expirada. Inicie novamente.', adminKeyboard());
      const fileId = ctx.message.photo[ctx.message.photo.length - 1].file_id; // Pega a maior resolução
      const fileLink = await ctx.telegram.getFileLink(fileId);
      const qrCodeUrl = fileLink.href;

      try {
        const uploadDir = path.join(__dirname, "..", "..", "uploads");
        await fsPromises.mkdir(uploadDir, { recursive: true });

        const fileName = `esim_qr_${Date.now()}.png`;
        const filePath = path.join(uploadDir, fileName);

        const response = await axios({ url: qrCodeUrl, responseType: "stream" });
        await new Promise((resolve, reject) => {
          response.data.pipe(fs.createWriteStream(filePath))
            .on("finish", () => resolve())
            .on("error", e => reject(e));
        });

        ctx.session.newEsim.qr_code_path = `uploads/${fileName}`;

        await addEsim(ctx.session.newEsim);

        await ctx.reply("QR Code recebido e eSIM adicionado com sucesso!", adminKeyboard());
      } catch (error) {
        console.error("Erro ao adicionar eSIM:", error);
        await ctx.reply("Ocorreu um erro ao adicionar o eSIM. Tente novamente.", adminKeyboard());
      } finally {
        delete ctx.session.esimAddState;
        delete ctx.session.newEsim;
      }
    }
  });
}

module.exports = { registerAdminHandler };
