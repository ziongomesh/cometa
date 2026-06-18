const mysql = require('mysql2/promise');
const config = require('./config');

const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  waitForConnections: true,
  connectionLimit: 10,
});

// Instruções fixas no código (não depende de ler/parsear o schema.sql em runtime).
// O schema.sql na raiz do projeto continua existindo só como referência para
// rodar manualmente no phpMyAdmin/console, caso precise recriar o banco do zero.
const CREATE_TABLE_USUARIOS = `
CREATE TABLE IF NOT EXISTS usuarios (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  telegram_id BIGINT NOT NULL UNIQUE,
  nome VARCHAR(255) NULL,
  username VARCHAR(255) NULL,
  saldo DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  indicado_por BIGINT NULL,
  total_ganho_afiliado DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ultimo_acesso DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_indicado_por FOREIGN KEY (indicado_por)
    REFERENCES usuarios(telegram_id)
    ON DELETE SET NULL
) ENGINE=InnoDB
`;

const CREATE_TABLE_ADMINS = `
CREATE TABLE IF NOT EXISTS admins (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  telegram_id BIGINT NOT NULL UNIQUE,
  username VARCHAR(255) NULL,
  criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB
`;

const CREATE_TABLE_ESIMS = `
CREATE TABLE IF NOT EXISTS esims (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  operadora VARCHAR(50) NOT NULL,
  tipo_ddd ENUM('aleatorio', 'especifico') NOT NULL,
  ddd VARCHAR(3) NULL,
  nome_produto VARCHAR(255) NOT NULL,
  preco DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  descricao_produto TEXT NULL,
  qr_code_path VARCHAR(255) NOT NULL,
  disponivel BOOLEAN NOT NULL DEFAULT TRUE,
  criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  vendido_em DATETIME NULL,
  vendido_para_telegram_id BIGINT NULL,
  CONSTRAINT fk_vendido_para_usuario FOREIGN KEY (vendido_para_telegram_id)
    REFERENCES usuarios(telegram_id)
    ON DELETE SET NULL
) ENGINE=InnoDB
`;

const CREATE_TABLE_PIX_PAGAMENTOS = `
CREATE TABLE IF NOT EXISTS pix_pagamentos (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  telegram_id BIGINT NOT NULL,
  valor DECIMAL(10,2) NOT NULL,
  bonus_aplicado DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  status ENUM('pending','paid','expired','failed') NOT NULL DEFAULT 'pending',
  external_id VARCHAR(120) NULL,
  qr_code TEXT NULL,
  copia_cola TEXT NULL,
  criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  atualizado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_pagamento_usuario FOREIGN KEY (telegram_id)
    REFERENCES usuarios(telegram_id)
    ON DELETE CASCADE,
  INDEX idx_status (status),
  INDEX idx_external_id (external_id)
) ENGINE=InnoDB
`;

/**
 * Garante que as tabelas existem. O banco (database) em si já deve existir
 * (criado manualmente ou pelo painel de hospedagem) e estar configurado em
 * DB_NAME no .env, pois a connection pool acima já conecta direto nele.
 */
async function initDb() {
  const connection = await pool.getConnection();
  try {
    await connection.query(CREATE_TABLE_USUARIOS);
    await connection.query(CREATE_TABLE_PIX_PAGAMENTOS);
    await connection.query(CREATE_TABLE_ADMINS);
    await connection.query(CREATE_TABLE_ESIMS);
    
    // Garantir que a coluna preco existe (caso a tabela tenha sido criada sem ela)
    try {
      await connection.query('ALTER TABLE esims ADD COLUMN IF NOT EXISTS preco DECIMAL(10,2) NOT NULL DEFAULT 0.00 AFTER nome_produto');
    } catch (e) {
      // Ignora erro se a coluna já existir ou se o MariaDB/MySQL não suportar IF NOT EXISTS no ALTER
      console.log('[db] Tentativa de adicionar coluna preco à tabela esims.');
    }

    // Tabela de configurações de módulos e operadoras
    await connection.query(`
      CREATE TABLE IF NOT EXISTS config_modulos (
        chave VARCHAR(50) PRIMARY KEY,
        valor BOOLEAN NOT NULL DEFAULT TRUE,
        descricao VARCHAR(255)
      ) ENGINE=InnoDB
    `);

    // Inserir valores padrão se não existirem
    const defaultConfigs = [
      ['modulo_esim', true, 'Categoria eSIM'],
      ['modulo_recarga', true, 'Categoria Recarga'],
      ['modulo_sms', true, 'Categoria SMS'],
      ['op_vivo', true, 'Operadora Vivo'],
      ['op_claro', true, 'Operadora Claro'],
      ['op_tim', true, 'Operadora TIM'],
      ['op_pagmenos', true, 'Operadora Pagmenos']
    ];

    for (const [chave, valor, desc] of defaultConfigs) {
      await connection.query(
        'INSERT IGNORE INTO config_modulos (chave, valor, descricao) VALUES (?, ?, ?)',
        [chave, valor, desc]
      );
    }

    console.log('[db] Tabelas e configurações verificadas/criadas com sucesso.');
  } finally {
    connection.release();
  }
}

module.exports = { pool, initDb };
