CREATE DATABASE IF NOT EXISTS USE cometasmsbot;
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE cometasmsbot;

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
) ENGINE=InnoDB;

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
) ENGINE=InnoDB;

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
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS admins (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  telegram_id BIGINT NOT NULL UNIQUE,
  username VARCHAR(255) NULL,
  criado_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS config_modulos (
  chave VARCHAR(50) PRIMARY KEY,
  valor BOOLEAN NOT NULL DEFAULT TRUE,
  descricao VARCHAR(255)
) ENGINE=InnoDB;
