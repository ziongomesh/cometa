require('dotenv').config();

module.exports = {
  botToken: process.env.BOT_TOKEN,
  botUsername: process.env.BOT_USERNAME,
  supportUsername: process.env.SUPPORT_USERNAME || 'venturacdt',
  masterAdminId: process.env.MASTER_ADMIN_ID,

  db: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'telegram_store',
  },

  vizzionpay: {
    baseUrl: process.env.VIZZION_BASE_URL || process.env.VIZZIONPAY_BASE_URL,
    publicKey: process.env.VIZZION_PUBLIC_KEY,
    secretKey: process.env.VIZZION_SECRET_KEY || process.env.VIZZIONPAY_API_KEY,
    webhookSecret: process.env.VIZZIONPAY_WEBHOOK_SECRET,
  },

  // URL pública que aponta para este servidor (ex: túnel do ngrok).
  // Usada para informar a VizzionPay onde ela deve enviar a confirmação de pagamento.
  publicBaseUrl: process.env.PUBLIC_BASE_URL,
  webhookPath: process.env.WEBHOOK_PATH || '/webhook/vizzionpay',

  bonus: {
    valorMinimo: Number(process.env.BONUS_VALOR_MINIMO || 100),
    percentual: Number(process.env.BONUS_PERCENTUAL || 100),
  },

  comissaoAfiliadoPercentual: Number(process.env.COMISSAO_AFILIADO_PERCENTUAL || 20),

  webhookPort: Number(process.env.WEBHOOK_PORT || 3000),
  poekiApiKey: process.env.POEKI_API_KEY,
};
