# Telegram Store Bot

Bot de loja no Telegram (eSIM, SMS, Recarga de Operadora) com saldo via PIX (gateway VizzionPay) e persistência em MySQL.

## 1. Instalar dependências

```bash
npm install
```

## 2. Configurar o banco de dados

Crie o banco (ou deixe o script criar automaticamente ao rodar, contanto que o usuário do MySQL tenha permissão):

```bash
mysql -u root -p < schema.sql
```

## 3. Configurar variáveis de ambiente

Copie `.env.example` para `.env` e preencha:

```bash
cp .env.example .env
```

- `BOT_TOKEN`: token do @BotFather
- `BOT_USERNAME`: username do bot (sem @), usado para gerar o link de afiliado
- `SUPPORT_USERNAME`: usuário do Telegram do suporte (ex: venturacdt)
- `DB_*`: dados de acesso ao MySQL
- `VIZZIONPAY_*`: dados da sua conta na VizzionPay (ver seção abaixo)

## 4. ⚠️ Ajustar a integração com a VizzionPay

O arquivo `src/gateway/vizzionpay.js` contém **placeholders** para:

- Endpoint de criação de cobrança PIX
- Nomes dos campos do corpo da requisição
- Formato da resposta (onde vêm o QR Code, o copia-e-cola e o ID da transação)
- Formato do payload do webhook de confirmação de pagamento

Não foi possível extrair a documentação completa da VizzionPay automaticamente (o site bloqueia acesso automatizado). Veja os comentários `TODO` nesse arquivo e ajuste conforme a documentação oficial antes de colocar em produção.

## 5. Rodar o bot

```bash
npm start
```

Isso inicia:
- O bot do Telegram (modo polling)
- Um servidor HTTP na porta `WEBHOOK_PORT` (padrão 3000) escutando em `/webhook/vizzionpay`, que deve ser configurado como URL de callback na VizzionPay (você vai precisar expor essa porta publicamente, ex: via Nginx + domínio, ou ngrok em testes)

## Estrutura

```
src/
  config.js          # variáveis de ambiente centralizadas
  db.js               # pool MySQL + criação das tabelas
  index.js            # entry point
  bot/
    start.js          # /iniciar e menu principal
    loja.js            # eSIM / SMS / Recarga
    perfil.js          # dados do usuário + afiliados
    suporte.js          # botão de suporte -> @venturacdt
    deposito.js          # fluxo "Adicionar Saldo" (cria pix_pagamentos pending)
  gateway/
    vizzionpay.js          # integração com a API da VizzionPay (AJUSTAR)
  services/
    users.js                # CRUD de usuários e saldo
    payments.js               # pending -> paid, bônus, comissão de afiliado
  webhook/
    server.js                  # recebe confirmação de pagamento da VizzionPay
schema.sql                       # tabelas usuarios e pix_pagamentos
```

## Regras de negócio já implementadas

- Ao pedir depósito: cria a cobrança na VizzionPay e já insere a linha em `pix_pagamentos` com `status = 'pending'`.
- Quando o webhook confirma o pagamento: atualiza `status = 'paid'`, credita saldo do usuário (valor + bônus, se aplicável) e credita comissão (20% por padrão, configurável) para quem indicou o usuário.
- Processamento idempotente: se o webhook chegar duplicado, o pagamento só é processado uma vez (`UPDATE ... WHERE status = 'pending'`).
- Bônus de 100% para depósitos a partir de R$ 100 (configurável via `.env`).
