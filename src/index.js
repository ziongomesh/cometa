const { Telegraf, session } = require('telegraf');
const config = require('./config');
const { initDb } = require('./db');

const { registerStartHandler } = require('./bot/start');
const { registerLojaHandler } = require('./bot/loja');
const { registerPerfilHandler } = require('./bot/perfil');
const { registerSuporteHandler } = require('./bot/suporte');
const { registerDepositoHandler } = require('./bot/deposito');
const { registerAdminHandler } = require('./bot/admin');
const { registerRecargaHandler } = require('./bot/recarga');
const { getActiveRecharges, updateRechargeStatus } = require('./services/recargas');
const { getRechargeDetails } = require('./gateway/poeki');
const { addBalance } = require('./services/users');

const { createWebhookServer } = require('./webhook/server');

async function main() {
  if (!config.botToken) {
    throw new Error('BOT_TOKEN não configurado no .env');
  }

  await initDb();

  const bot = new Telegraf(config.botToken);
  bot.use(session({ defaultSession: () => ({}) })); // sessão em memória (suficiente para o fluxo de depósito)

  // Tratamento de erros global para evitar que o bot caia
  bot.catch((err, ctx) => {
    console.error(`[Bot Error] Erro ao processar update ${ctx.update.update_id}:`, err.message);
    // Não encerra o processo, apenas loga o erro
  });

  // Handlers com listeners de texto específicos devem vir primeiro
  registerRecargaHandler(bot);
  registerDepositoHandler(bot);
  registerAdminHandler(bot);
  
  // Handlers de comandos e menus
  registerStartHandler(bot);
  registerLojaHandler(bot);
  registerPerfilHandler(bot);
  registerSuporteHandler(bot);

  const webhookServer = createWebhookServer({
    onPaymentPaid: async (payment) => {
      // Notifica o usuário no Telegram quando o pagamento for confirmado
      try {
        await bot.telegram.sendMessage(
          payment.telegram_id,
          `✅ Pagamento confirmado!\n\n💰 R$ ${Number(payment.valor).toFixed(2)} + bônus de R$ ${Number(
            payment.bonus_aplicado
          ).toFixed(2)} já estão no seu saldo.`
        );
      } catch (err) {
        console.error('[index] erro ao notificar usuário sobre pagamento:', err.message);
      }
    },
    onRechargeUpdate: async (recarga, status) => {
      try {
        console.log(`[Webhook] Notificando usuário ${recarga.telegram_id} sobre status: ${status}`);
        let message = '';
        
        switch (status) {
          case 'pendente':
            message = `⏳ *STATUS:* Sua recarga para o número *${recarga.telefone}* está como *PENDENTE* e sendo processada.`;
            break;
          case 'andamento':
            message = `⏳ *STATUS:* Sua recarga para o número *${recarga.telefone}* está em *ANDAMENTO*. Quase lá!`;
            break;
          case 'feita':
            message = `✅ *SUCESSO!* Sua recarga para o número *${recarga.telefone}* (${recarga.operadora.toUpperCase()}) foi *CONCLUÍDA*.`;
            break;
          case 'cancelada':
            message = `❌ *AVISO:* Sua recarga para o número *${recarga.telefone}* foi *CANCELADA*.\n\n💰 O valor de *R$ ${recarga.amount}* foi estornado para o seu saldo.`;
            // Estorno automático em caso de cancelamento
            await addBalance(recarga.telegram_id, recarga.amount);
            console.log(`[Webhook] Saldo de R$ ${recarga.amount} estornado para o usuário ${recarga.telegram_id}`);
            break;
          case 'expirada':
            message = `⚠️ *AVISO:* O tempo limite da sua recarga para *${recarga.telefone}* expirou.\n\n💰 O valor foi estornado para seu saldo.`;
            await addBalance(recarga.telegram_id, recarga.amount);
            break;
        }

        if (message) {
          await bot.telegram.sendMessage(recarga.telegram_id, message, { parse_mode: 'Markdown' });
        }
      } catch (err) {
        console.error('[index] erro ao notificar usuário sobre recarga:', err.message);
      }
    }
  });

  webhookServer.listen();

  await bot.launch();
  console.log('[bot] Bot do Telegram iniciado (polling).');

  // Sistema de Monitoramento Automático de Recargas (Segundo Plano)
  const checkActiveRecharges = async () => {
    console.log(`[Monitor] [${new Date().toLocaleTimeString()}] Iniciando verificação de rotina...`);
    try {
      const activeRecharges = await getActiveRecharges();
      console.log(`[Monitor] Encontradas ${activeRecharges.length} recargas no estado PENDENTE/ANDAMENTO.`);
      
      if (activeRecharges.length === 0) {
        return;
      }

      console.log(`\n[Monitor] 🔍 [${new Date().toLocaleTimeString()}] VARREDURA DE RECARGAS ATIVAS (${activeRecharges.length} encontradas)`);
      console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);

      for (const recarga of activeRecharges) {
        try {
          process.stdout.write(`[Monitor] 🛰️ Consultando Poeki ID: ${recarga.poeki_id}... `);
          const details = await getRechargeDetails(recarga.poeki_id);
          
          if (!details || !details.success || !details.data) {
            console.log(`❌ ERRO NA API`);
            continue;
          }

          const newStatus = details.data.status;
          const oldStatus = recarga.status;
          console.log(`STATUS: ${newStatus.toUpperCase()}`);

          if (newStatus !== oldStatus) {
            console.log(`[Monitor] 🔄 MUDANÇA DETECTADA: ${oldStatus.toUpperCase()} -> ${newStatus.toUpperCase()}`);
            console.log(`[Monitor] 💾 Atualizando SQL para recarga ${recarga.poeki_id}...`);
            
            // Atualiza no banco
            await updateRechargeStatus(recarga.poeki_id, newStatus);

            // Notifica o usuário
            let message = '';
            switch (newStatus) {
              case 'pendente':
                message = `⏳ *STATUS:* Sua recarga para o número *${recarga.telefone}* está como *PENDENTE* e sendo processada.`;
                break;
              case 'andamento':
                message = `⏳ *STATUS:* Sua recarga para o número *${recarga.telefone}* está em *ANDAMENTO*.`;
                break;
              case 'feita':
                message = `✅ *SUCESSO!* Sua recarga para o número *${recarga.telefone}* (${recarga.operadora.toUpperCase()}) foi *CONCLUÍDA*.`;
                break;
              case 'cancelada':
                message = `❌ *AVISO:* Sua recarga para o número *${recarga.telefone}* foi *CANCELADA*.\n\n💰 O valor de *R$ ${recarga.amount}* foi estornado para o seu saldo.`;
                await addBalance(recarga.telegram_id, recarga.amount);
                break;
              case 'expirada':
                message = `⚠️ *AVISO:* O tempo limite da sua recarga para *${recarga.telefone}* expirou.\n\n💰 O valor foi estornado para seu saldo.`;
                await addBalance(recarga.telegram_id, recarga.amount);
                break;
            }

            if (message) {
              try {
                await bot.telegram.sendMessage(recarga.telegram_id, message, { parse_mode: 'Markdown' });
                console.log(`[Monitor] 📱 Notificação enviada ao cliente (ID: ${recarga.telegram_id})`);
              } catch (msgErr) {
                console.error(`[Monitor] ❌ Falha ao notificar cliente: ${msgErr.message}`);
              }
            }
          }
        } catch (err) {
          console.log(`❌ ERRO: ${err.message}`);
        }
      }
      console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`);
    } catch (err) {
      console.error('[Monitor] ❌ Erro fatal no monitoramento:', err.message);
    }
  };

  // Executa uma vez imediatamente ao iniciar
  console.log('\n[Sistema] 🚀 Bot iniciado. Executando varredura imediata de recargas...');
  checkActiveRecharges();

  // Agenda para rodar a cada 15 segundos (Polling agressivo para tempo real)
  setInterval(checkActiveRecharges, 15000);

  process.once('SIGINT', () => bot.stop('SIGINT'));
  process.once('SIGTERM', () => bot.stop('SIGTERM'));
}

main().catch((err) => {
  console.error('Erro fatal ao iniciar:', err);
  process.exit(1);
});
