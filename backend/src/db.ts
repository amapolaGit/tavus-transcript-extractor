import mysql, { type Pool, type PoolOptions } from 'mysql2/promise';
import { config } from './config';

let pool: Pool | null = null;

const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id CHAR(36) NOT NULL,
    email VARCHAR(254) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    name VARCHAR(120) NOT NULL DEFAULT '',
    role ENUM('admin', 'user') NOT NULL DEFAULT 'user',
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    last_login_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uq_users_email (email)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS pals (
    pal_id VARCHAR(64) NOT NULL,
    pal_name VARCHAR(255) NOT NULL DEFAULT '',
    last_synced_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (pal_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS conversations (
    conversation_id VARCHAR(64) NOT NULL,
    pal_id VARCHAR(64) NULL,
    name VARCHAR(512) NOT NULL DEFAULT 'Conversacion sin nombre',
    status VARCHAR(64) NOT NULL DEFAULT 'unknown',
    tavus_created_at DATETIME(3) NULL,
    tavus_updated_at DATETIME(3) NULL,
    extraction_status VARCHAR(32) NOT NULL DEFAULT 'pending',
    error TEXT NULL,
    attempts INT NOT NULL DEFAULT 0,
    turns_count INT NOT NULL DEFAULT 0,
    participants_json TEXT NULL,
    duration_seconds DOUBLE NULL,
    has_transcript TINYINT(1) NOT NULL DEFAULT 0,
    transcript_source VARCHAR(120) NULL,
    processed_at DATETIME(3) NULL,
    last_seen_at DATETIME(3) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (conversation_id),
    KEY idx_conv_pal_created (pal_id, tavus_created_at),
    KEY idx_conv_status (extraction_status)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS transcript_turns (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    conversation_id VARCHAR(64) NOT NULL,
    turn_index INT NOT NULL,
    role VARCHAR(32) NOT NULL,
    role_label VARCHAR(64) NOT NULL,
    content LONGTEXT NOT NULL,
    turn_timestamp DOUBLE NULL,
    seconds_from_start DOUBLE NULL,
    duration DOUBLE NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_turn_conversation_index (conversation_id, turn_index),
    KEY idx_turn_conversation (conversation_id),
    CONSTRAINT fk_turn_conversation FOREIGN KEY (conversation_id)
      REFERENCES conversations (conversation_id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS perceptions (
    conversation_id VARCHAR(64) NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'absent',
    analysis LONGTEXT NULL,
    reason VARCHAR(191) NULL,
    perception_timestamp VARCHAR(64) NULL,
    translation_text LONGTEXT NULL,
    translation_language VARCHAR(16) NULL,
    translation_provider VARCHAR(64) NULL,
    translation_model VARCHAR(128) NULL,
    translated_at DATETIME(3) NULL,
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (conversation_id),
    CONSTRAINT fk_perception_conversation FOREIGN KEY (conversation_id)
      REFERENCES conversations (conversation_id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS sync_runs (
    id CHAR(36) NOT NULL,
    pal_id VARCHAR(64) NOT NULL,
    triggered_by VARCHAR(32) NOT NULL DEFAULT 'manual',
    status VARCHAR(16) NOT NULL DEFAULT 'running',
    started_at DATETIME(3) NOT NULL,
    finished_at DATETIME(3) NULL,
    discovered INT NOT NULL DEFAULT 0,
    queued INT NOT NULL DEFAULT 0,
    processed INT NOT NULL DEFAULT 0,
    skipped INT NOT NULL DEFAULT 0,
    new_conversations INT NOT NULL DEFAULT 0,
    updated_conversations INT NOT NULL DEFAULT 0,
    available INT NOT NULL DEFAULT 0,
    errors INT NOT NULL DEFAULT 0,
    error TEXT NULL,
    PRIMARY KEY (id),
    KEY idx_sync_pal_started (pal_id, started_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

function buildPoolOptions(): PoolOptions {
  const base: PoolOptions = {
    waitForConnections: true,
    connectionLimit: config.db.connectionLimit,
    queueLimit: 0,
    charset: 'utf8mb4',
    timezone: 'Z',
    supportBigNumbers: true,
    bigNumberStrings: false,
    connectTimeout: 10_000,
    
  };
  
  if (config.db.ssl) {
  base.ssl = {
    minVersion: 'TLSv1.2',
  };
} else if (!config.isProduction) {
  base.allowPublicKeyRetrieval = true;
}

  if (config.db.url) {
    const url = new URL(config.db.url);
    base.host = url.hostname;
    base.port = url.port ? Number.parseInt(url.port, 10) : 3306;
    base.user = decodeURIComponent(url.username);
    base.password = decodeURIComponent(url.password);
    base.database = decodeURIComponent(url.pathname.replace(/^\//, ''));
    return base;
  }

  base.user = config.db.user;
  base.password = config.db.password;
  base.database = config.db.name;

  if (config.db.socketPath) {
    base.socketPath = config.db.socketPath;
  } else {
    base.host = config.db.host;
    base.port = config.db.port;
  }

  return base;
}

export function getPool(): Pool {
  if (!pool) {
    throw new Error('La base de datos MySQL no esta inicializada. Llama a initDatabase() al arrancar.');
  }
  return pool;
}

export async function initDatabase(): Promise<void> {
  if (!config.auth.jwtSecret) {
    throw new Error(
      'AUTH_JWT_SECRET es obligatorio en produccion. Define un secreto largo y aleatorio.',
    );
  }
  if (config.isProduction && config.auth.jwtSecret.length < 32) {
    throw new Error(
      'AUTH_JWT_SECRET debe tener al menos 32 caracteres en produccion (por ejemplo: openssl rand -hex 32).',
    );
  }

  pool = mysql.createPool(buildPoolOptions());

  // MySQL/MariaDB guardan DATETIME sin zona horaria. Forzamos cada conexion a
  // UTC para que NOW()/CURRENT_TIMESTAMP y las fechas enviadas por mysql2
  // (timezone 'Z') coincidan, sin importar la zona del servidor.
  pool.pool.on('connection', (connection) => {
    connection.query("SET time_zone = '+00:00'", () => undefined);
  });

  try {
    await pool.query('SELECT 1');
  } catch (error) {
    const message = error instanceof Error ? error.message : 'error desconocido';
    const cloudRunHint =
      config.isProduction && !config.db.socketPath
        ? ' En Cloud Run agrega la instancia en Connections -> Cloud SQL y define ' +
          'DB_SOCKET_PATH=/cloudsql/PROYECTO:REGION:INSTANCIA. No uses DB_HOST con la IP publica.'
        : config.db.socketPath
          ? ' Revisa que la instancia este conectada en Cloud Run y que la cuenta de servicio tenga Cloud SQL Client.'
          : '';
    throw new Error(
      `No se pudo conectar a MySQL (${describeTarget()}): ${message}. ` +
        `Revisa DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME o DATABASE_URL.${cloudRunHint}`,
    );
  }

  if (config.db.autoMigrate) {
    for (const statement of SCHEMA_STATEMENTS) {
      await pool.query(statement);
    }
  }
}

export async function closeDatabase(): Promise<void> {
  if (!pool) return;
  const current = pool;
  pool = null;
  await current.end();
}

export function describeDatabaseTarget(): string {
  if (config.db.url) return 'DATABASE_URL';
  if (config.db.socketPath) return `socket ${config.db.socketPath}`;
  return `${config.db.host}:${config.db.port}/${config.db.name}`;
}

function describeTarget(): string {
  return describeDatabaseTarget();
}
