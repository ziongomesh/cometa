const { Markup } = require('telegraf');
const { getEnabledOperators, getOperatorByName, getPlansByOperator, createPendingRecharge, syncPlansWithApi } = require('../services/recargas');
const { detectOperator, createRecharge, getCatalog } = require('../gateway/poeki');
const { getUserByTelegramId, addBalance } = require('../services/users');
const { getConfig } = require('../services/config_modulos');
const config = require('../config');

function registerRecargaHandler(bot) {
  // Status da API
  bot.action('menu_api_status', async (ctx) => {
    try { await ctx.answerCbQuery(); } catch (e) {}
    console.log(`[Status] Usuário ${ctx.from.id} verificando status da API.`);
    
    await ctx.editMessageText('⌛ Consultando status dos serviços...');

    try {
      const startTime = Date.now();
      const poekiOps = await require('../gateway/poeki').listOperators();
      const ping = Date.now() - startTime;
      
      const activeOps = poekiOps.data.filter(op => op.enabled).map(op => op.operator.toUpperCase()).join(', ');
      
      const statusMsg = 
        `━━━━━━━━━━━━━━━━━━\n` +
        `📊 *STATUS DO SISTEMA*\n` +
        `━━━━━━━━━━━━━━━━━━\n\n` +
        `📞 *Módulo Recarga:* ✅ ONLINE\n` +
        `├ ⚡ Ping: \`${ping}ms\`\n` +
        `└ 📶 Operadoras: ${activeOps || 'Nenhuma'}\n\n` +
        `📱 *Módulo SMS:* ⏳ (EM BREVE)\n\n` +
        `🕒 *Última atualização:* ${new Date().toLocaleTimeString('pt-BR')}`;

      await ctx.editMessageText(statusMsg, {
        parse_mode: 'Markdown',
        ...Markup.inlineKeyboard([[Markup.button.callback('⬅️ Voltar', 'menu_voltar')]])
      });
    } catch (error) {
      console.error(`[Status] Erro ao consultar API:`, error.message);
      await ctx.editMessageText(
        `❌ *Erro ao consultar API*\n\nO serviço da Poeki pode estar instável no momento.`,
        {
          parse_mode: 'Markdown',
          ...Markup.inlineKeyboard([[Markup.button.callback('⬅️ Voltar', 'menu_voltar')]])
        }
      );
    }
  });

  // Menu principal de recarga
  bot.action('loja_recarga', async (ctx) => {
    try { await ctx.answerCbQuery(); } catch (e) {}
    console.log(`[Recarga] Usuário ${ctx.from.id} (@${ctx.from.username}) acessou o menu de recargas.`);
    
    try {
      // Busca operadoras direto da API Poeki para garantir sincronia
      const poekiOps = await require('../gateway/poeki').listOperators();
      console.log(`[Recarga] API Poeki retornou ${poekiOps.data.length} operadoras.`);
      
      // Filtra com base nas configurações do admin
      const activeOps = [];
      for (const op of poekiOps.data.filter(o => o.enabled)) {
        const isEnabled = await getConfig(`op_${op.operator.toLowerCase()}`);
        if (isEnabled) {
          activeOps.push(op);
        }
      }
      
      if (activeOps.length === 0) {
        console.log(`[Recarga] Nenhuma operadora ativa retornada pela API.`);
        return ctx.editMessageText('❌ Nenhuma operadora disponível no momento.', 
          Markup.inlineKeyboard([[Markup.button.callback('⬅️ Voltar', 'menu_loja')]]));
      }

      const operatorList = activeOps.map(op => op.operator.toUpperCase()).join(', ');
      const buttons = activeOps.map(op => [Markup.button.callback(op.operator.toUpperCase(), `recarga_op_${op.operator}`)]);
      buttons.push([Markup.button.callback('⬅️ Voltar', 'menu_loja')]);

    await ctx.editMessageText(
      `━━━━━━━━━━━━━━━━━━\n` +
      `📞 *RECARGA DE OPERADORA*\n` +
      `━━━━━━━━━━━━━━━━━━\n\n` +
      `✅ *Operadoras Ativas:* ${operatorList}\n\n` +
      `👇 *Selecione a operadora abaixo:*`,
      { parse_mode: 'Markdown', ...Markup.inlineKeyboard(buttons) }
    );
    } catch (error) {
      console.error(`[Recarga] Erro ao listar operadoras da API:`, error.message);
      // Fallback para o banco de dados local se a API falhar
      const operators = await getEnabledOperators();
      const buttons = operators.map(op => [Markup.button.callback(op.name.toUpperCase(), `recarga_op_${op.name}`)]);
      buttons.push([Markup.button.callback('⬅️ Voltar', 'menu_loja')]);
      await ctx.editMessageText(`📞 RECARGA DE OPERADORA\n\nEscolha a operadora desejada:`, Markup.inlineKeyboard(buttons));
    }
  });

  // Seleção de operadora -> Pedir número
  bot.action(/recarga_op_(.+)/, async (ctx) => {
    try { await ctx.answerCbQuery(); } catch (e) {}
    const opName = ctx.match[1];
    console.log(`[Recarga] Usuário ${ctx.from.id} selecionou a operadora: ${opName.toUpperCase()}`);
    ctx.session.recarga = { operator: opName };
    
    await ctx.editMessageText(
      `━━━━━━━━━━━━━━━━━━\n` +
      `📱 *OPERADORA:* ${opName.toUpperCase()}\n` +
      `━━━━━━━━━━━━━━━━━━\n\n` +
      `⌨️ *Por favor, digite o número de telefone com DDD:*\n` +
      `_(Exemplo: 11999999999)_`,
      { parse_mode: 'Markdown', ...Markup.inlineKeyboard([[Markup.button.callback('❌ Cancelar', 'loja_recarga')]]) }
    );
    ctx.session.awaitingRecargaPhone = true;
  });

  // Interceptar número de telefone
  bot.on('text', async (ctx, next) => {
    if (!ctx.session.awaitingRecargaPhone) return next();

    const phone = ctx.text.replace(/\D/g, '');
    console.log(`[Recarga] Usuário ${ctx.from.id} digitou o número: ${phone}`);

    if (phone.length < 10 || phone.length > 11) {
      console.log(`[Recarga] Número inválido digitado pelo usuário ${ctx.from.id}: ${phone}`);
      return ctx.reply('❌ Número inválido. Digite o número com DDD (ex: 11999999999):');
    }

    if (!ctx.session.recarga) return ctx.reply('❌ Sessão expirada. Inicie o processo de recarga novamente.');

    const selectedOp = ctx.session.recarga.operator;
    ctx.session.recarga.phone = phone;
    ctx.session.awaitingRecargaPhone = false;

    await ctx.reply(`🔍 Verificando número ${phone}...`);

    try {
      console.log(`[Recarga] Chamando API de detecção para o número: ${phone}`);
      const detection = await detectOperator(phone);
      const detectedOp = detection.data.operator.toLowerCase();
      console.log(`[Recarga] API detectou operadora: ${detectedOp.toUpperCase()} para o número ${phone}`);

      if (detectedOp !== selectedOp.toLowerCase()) {
        console.log(`[Recarga] Divergência: Usuário escolheu ${selectedOp.toUpperCase()} mas a API detectou ${detectedOp.toUpperCase()}`);
        return ctx.reply(
          `⚠️ O número informado parece ser da operadora ${detectedOp.toUpperCase()}, mas você selecionou ${selectedOp.toUpperCase()}.\n\nDeseja continuar mesmo assim ou corrigir?`,
          Markup.inlineKeyboard([
            [Markup.button.callback('✅ Continuar', `recarga_confirm_phone_${phone}`)],
            [Markup.button.callback('🔄 Corrigir Número', `recarga_op_${selectedOp}`)],
            [Markup.button.callback('❌ Cancelar', 'loja_recarga')]
          ])
        );
      }

      // Se bater, vai direto para os planos
      console.log(`[Recarga] Operadora confirmada. Carregando planos para ${selectedOp.toUpperCase()}`);
      await showRecargaPlans(ctx, selectedOp, phone);

    } catch (error) {
      console.error(`[Recarga] Erro na detecção da API Poeki:`, error.message);
      // Se falhar a detecção, permite continuar para os planos da operadora selecionada
      await ctx.reply(
        `Não foi possível confirmar a operadora do número ${phone} automaticamente.\n\nDeseja prosseguir com a recarga para ${selectedOp.toUpperCase()}?`,
        Markup.inlineKeyboard([
          [Markup.button.callback('✅ Sim, continuar', `recarga_confirm_phone_${phone}`)],
          [Markup.button.callback('❌ Não, cancelar', 'loja_recarga')]
        ])
      );
    }
  });

  // Confirmação de telefone após aviso de operadora divergente
  bot.action(/recarga_confirm_phone_(.+)/, async (ctx) => {
    try { await ctx.answerCbQuery(); } catch (e) {}
    if (!ctx.session.recarga) return ctx.editMessageText('❌ Sessão expirada. Inicie novamente.');
    const phone = ctx.match[1];
    const operator = ctx.session.recarga.operator;
    await showRecargaPlans(ctx, operator, phone);
  });

  // Mostrar planos da operadora
  async function showRecargaPlans(ctx, opName, phone) {
    console.log(`[Recarga] Sincronizando planos com a API Poeki...`);
    try {
      const catalog = await getCatalog();
      if (catalog.success) {
        await syncPlansWithApi(catalog.data);
        console.log(`[Recarga] Sincronização concluída.`);
      }
    } catch (err) {
      console.error(`[Recarga] Falha ao sincronizar planos:`, err.message);
    }

    console.log(`[Recarga] Buscando planos no DB para a operadora: ${opName.toUpperCase()}`);
    const plans = await getPlansByOperator(opName);
    console.log(`[Recarga] Encontrados ${plans.length} planos no DB para ${opName.toUpperCase()}`);

    if (plans.length === 0) {
      return ctx.reply(`❌ Não há planos configurados para a operadora ${opName.toUpperCase()}.`,
        Markup.inlineKeyboard([[Markup.button.callback('⬅️ Voltar', 'loja_recarga')]]));
    }

    // Se valor_recebido for 0, usamos o amount ou cost como referência visual
    const buttons = plans.map(p => {
      const labelValue = Number(p.valor_recebido) > 0 ? p.valor_recebido : p.amount;
      return [
        Markup.button.callback(`R$ ${Number(labelValue).toFixed(2)} (Preço: R$ ${Number(p.amount).toFixed(2)})`, `recarga_buy_plan_${p.id}`)
      ];
    });
    buttons.push([Markup.button.callback('⬅️ Voltar', 'loja_recarga')]);

    const msg = `━━━━━━━━━━━━━━━━━━\n` +
                `📱 *OPERADORA:* ${opName.toUpperCase()}\n` +
                `📞 *NÚMERO:* ${phone}\n` +
                `━━━━━━━━━━━━━━━━━━\n\n` +
                `🎁 *ESCOLHA O PLANO DE RECARGA:*`;
    
    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, Markup.inlineKeyboard(buttons));
    } else {
      await ctx.reply(msg, Markup.inlineKeyboard(buttons));
    }
  }

  // Confirmar compra do plano
  bot.action(/recarga_buy_plan_(.+)/, async (ctx) => {
    try { await ctx.answerCbQuery(); } catch (e) {}
    if (!ctx.session.recarga) return ctx.editMessageText('❌ Sessão expirada. Inicie novamente.');
    const planId = ctx.match[1];
    const { operator, phone } = ctx.session.recarga;
    
    const [planRows] = await require('../db').pool.execute('SELECT * FROM planos WHERE id = ?', [planId]);
    const plan = planRows[0];

    if (!plan) return ctx.reply('❌ Plano não encontrado.');

    const user = await getUserByTelegramId(ctx.from.id);
    const userSaldo = Number(user.saldo);
    const planAmount = Number(plan.amount);

    console.log(`[Recarga] Verificando saldo: Usuário tem R$ ${userSaldo}, Plano custa R$ ${planAmount}`);

    if (userSaldo < planAmount) {
      return ctx.reply(`❌ Saldo insuficiente. O plano custa R$ ${planAmount.toFixed(2)} e seu saldo é R$ ${userSaldo.toFixed(2)}.`,
        Markup.inlineKeyboard([[Markup.button.callback('💰 Adicionar Saldo', 'menu_adicionar_saldo')]]));
    }

    await ctx.editMessageText(
      `━━━━━━━━━━━━━━━━━━\n` +
      `⚠️ *CONFIRMAÇÃO DE COMPRA*\n` +
      `━━━━━━━━━━━━━━━━━━\n\n` +
      `📱 *Operadora:* ${operator.toUpperCase()}\n` +
      `📞 *Número:* ${phone}\n` +
      `💰 *Valor da Recarga:* R$ ${plan.valor_recebido}\n` +
      `💵 *Total a Pagar:* R$ ${plan.amount}\n\n` +
      `📌 *Deseja confirmar a recarga?*\n` +
      `_O valor será descontado do seu saldo imediatamente._`,
      { parse_mode: 'Markdown', ...Markup.inlineKeyboard([
        [Markup.button.callback('✅ Confirmar e Pagar', `recarga_final_confirm_${planId}`)],
        [Markup.button.callback('❌ Cancelar', 'loja_recarga')]
      ]) }
    );
  });

  // Execução final da recarga
  bot.action(/recarga_final_confirm_(.+)/, async (ctx) => {
    try { await ctx.answerCbQuery(); } catch (e) {}
    if (!ctx.session.recarga) return ctx.editMessageText('❌ Sessão expirada. Inicie novamente.');
    const planId = ctx.match[1];
    const { operator, phone } = ctx.session.recarga;

    try {
      const [planRows] = await require('../db').pool.execute('SELECT * FROM planos WHERE id = ?', [planId]);
      const plan = planRows[0];

      const user = await getUserByTelegramId(ctx.from.id);
      const userSaldo = Number(user.saldo);
      const planAmount = Number(plan.amount);

      if (userSaldo < planAmount) {
        return ctx.reply('❌ Saldo insuficiente.');
      }

      // 1. Criar recarga na Poeki
      // Se valor_recebido for 0, usamos o amount ou cost para a API
      const apiAmount = Number(plan.valor_recebido) > 0 ? plan.valor_recebido : plan.amount;
      
      console.log(`[Recarga] Solicitando API Poeki: Op=${operator}, Phone=${phone}, Amount=${apiAmount}`);
      
      const poekiResponse = await createRecharge({
        operator: operator.toLowerCase(),
        phone: phone,
        amount: apiAmount,
        webhookUrl: `${config.publicBaseUrl}/webhook/poeki`,
        idempotencyKey: `rec_${ctx.from.id}_${Date.now()}`
      });

      if (!poekiResponse.success) {
        throw new Error(poekiResponse.message || 'Erro na API Poeki');
      }

      // 2. Descontar saldo
      await addBalance(ctx.from.id, -plan.amount);

      // 3. Registrar no DB
      await createPendingRecharge({
        telegramId: ctx.from.id,
        operadora: operator,
        telefone: phone,
        amount: plan.amount,
        cost: plan.cost,
        poekiId: poekiResponse.data.id
      });

      await ctx.editMessageText(
        `⏳ Processando sua recarga...\n\n📱 Operadora: ${operator.toUpperCase()}\n📞 Número: ${phone}\n💰 Valor: R$ ${plan.valor_recebido}\n\nPor favor, aguarde a confirmação da rede. Isso pode levar alguns segundos.`
      );
      
      console.log(`[Recarga] Recarga ${poekiResponse.data.id} iniciada com status: ${poekiResponse.data.status}`);

    } catch (error) {
      console.error('[Recarga] Erro ao processar:', error.message);
      await ctx.reply(`❌ Erro ao processar recarga: ${error.message}`);
    } finally {
      delete ctx.session.recarga;
      delete ctx.session.awaitingRecargaPhone;
    }
  });
}

module.exports = { registerRecargaHandler };
