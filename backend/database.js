/**
 * database.js
 * -----------------------------------------------------------------------
 * Módulo de conexión a la base de datos SQLite.
 *
 * Responsabilidades:
 *  1. Abrir (o crear si no existe) el archivo físico `database.sqlite`.
 *  2. Activar el chequeo de llaves foráneas (por defecto SQLite lo trae
 *     desactivado por compatibilidad histórica, así que hay que forzarlo
 *     en cada conexión).
 *  3. Definir el esquema normalizado (tablas `categories` y `transactions`)
 *     si aún no existe, usando `CREATE TABLE IF NOT EXISTS`.
 *
 * Este módulo exporta la instancia de la base de datos (`db`) para que
 * pueda ser reutilizada por las rutas en server.js.
 * -----------------------------------------------------------------------
 */

const sqlite3 = require('sqlite3').verbose();
const path = require('path');

// Ruta absoluta al archivo físico de la base de datos.
const DB_PATH = path.resolve(__dirname, 'database.sqlite');

// Se crea/abre la conexión. Si el archivo no existe, sqlite3 lo genera.
const db = new sqlite3.Database(DB_PATH, (err) => {
  if (err) {
    console.error('❌ Error al conectar con SQLite:', err.message);
    process.exit(1);
  }
  console.log(`✅ Conectado a SQLite en: ${DB_PATH}`);
});

/**
 * IMPORTANTE: SQLite NO valida las llaves foráneas por defecto.
 * Hay que ejecutar este PRAGMA en cada conexión (no queda "grabado"
 * en el archivo .sqlite, es una configuración de sesión).
 */
db.run('PRAGMA foreign_keys = ON;', (err) => {
  if (err) {
    console.error('❌ No se pudo activar foreign_keys:', err.message);
  } else {
    console.log('🔒 PRAGMA foreign_keys = ON aplicado correctamente.');
  }
});

/**
 * WAL (Write-Ahead Logging) permite lecturas y escrituras simultáneas
 * sin bloqueo mutuo. Ideal cuando el backup a Drive puede coincidir
 * con una consulta de lectura del frontend.
 */
db.run('PRAGMA journal_mode=WAL;', (err) => {
  if (err) {
    console.error('❌ No se pudo activar WAL mode:', err.message);
  } else {
    console.log('⚡ PRAGMA journal_mode=WAL aplicado correctamente.');
  }
});

/**
 * Definición del esquema.
 * Se ejecuta en serie para garantizar el orden: primero `categories`
 * (tabla "padre"), luego `transactions` (tabla "hija" con FK).
 */
db.serialize(() => {
  // 1. CREATE TABLES
  db.run(`
    CREATE TABLE IF NOT EXISTS categories (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      name         TEXT NOT NULL,
      type         TEXT NOT NULL CHECK (type IN ('income', 'expense')),
      icon         TEXT,
      budget_limit INTEGER,
      user_id      TEXT
    );
  `, (err) => {
    if (!err) {
      db.get('SELECT COUNT(*) AS count FROM categories', (err, row) => {
        if (!err && row && row.count === 0) {
          const stmt = db.prepare('INSERT INTO categories (id, name, type, icon) VALUES (?, ?, ?, ?)');
          const defaultCategories = [
            [1, 'Alimentación', 'expense', 'Utensils'],
            [2, 'Transporte', 'expense', 'Car'],
            [3, 'Vivienda', 'expense', 'Home'],
            [4, 'Entretenimiento', 'expense', 'Tv'],
            [5, 'Salud', 'expense', 'Activity'],
            [6, 'Salario', 'income', 'DollarSign'],
            [7, 'Freelance', 'income', 'Briefcase'],
            [8, 'Inversiones', 'income', 'TrendingUp'],
            [9, 'Ahorro', 'expense', 'PiggyBank']
          ];
          for (const cat of defaultCategories) {
            stmt.run(cat);
          }
          stmt.finalize(() => {
            console.log('🌱 Categorías por defecto sembradas en SQLite.');
          });
        }
      });
    }
  });

  // Idempotently ensure the global 'Otros' (expense, user_id=NULL) catch-all
  // category exists. Runs on every boot, inserts only if missing. Used by the
  // email harvester as a deterministic landing category for transactions whose
  // category cannot be resolved, instead of dumping them into an arbitrary /
  // misnamed category.
  db.run(
    `INSERT INTO categories (name, type, icon, user_id)
     SELECT 'Otros', 'expense', 'MoreHorizontal', NULL
     WHERE NOT EXISTS (
       SELECT 1 FROM categories
       WHERE lower(name) = 'otros' AND (user_id IS NULL)
     )`,
    function (err) {
      if (!err && this.changes > 0) {
        console.log('🌱 Categoría global "Otros" sembrada (cajón de sastre del harvester).');
      }
    }
  );

  db.run(`
    CREATE TABLE IF NOT EXISTS transactions (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      amount      INTEGER NOT NULL CHECK (amount > 0),
      type        TEXT NOT NULL CHECK (type IN ('income', 'expense')),
      category_id INTEGER NOT NULL,
      description TEXT,
      tags        TEXT,
      date        TEXT NOT NULL,
      user_id     TEXT,
      FOREIGN KEY (category_id)
        REFERENCES categories(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS subscriptions (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      name        TEXT NOT NULL,
      amount      INTEGER NOT NULL CHECK (amount > 0),
      type        TEXT NOT NULL CHECK (type IN ('income', 'expense')),
      category_id INTEGER NOT NULL,
      frequency   TEXT NOT NULL CHECK (frequency IN ('weekly', 'biweekly', 'monthly', 'yearly')),
      next_date   TEXT NOT NULL,
      active      INTEGER NOT NULL DEFAULT 1,
      user_id     TEXT,
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS savings_goals (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      name          TEXT NOT NULL,
      target_amount INTEGER NOT NULL CHECK (target_amount > 0),
      current_amount INTEGER NOT NULL DEFAULT 0,
      icon          TEXT,
      deadline      TEXT,
      is_pinned     INTEGER DEFAULT 0,
      user_id       TEXT
    );
  `);

  // ——— Fase 1: Integración Bancaria ———

  db.run(`
    CREATE TABLE IF NOT EXISTS email_integrations (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id        TEXT NOT NULL,
      provider       TEXT NOT NULL CHECK (provider IN ('gmail', 'outlook')),
      email_address  TEXT NOT NULL,
      access_token   TEXT,
      refresh_token  TEXT,
      status         TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'error', 'pending')),
      created_at     TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS bank_cards (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id        TEXT NOT NULL,
      bank_name      TEXT NOT NULL,
      last_4_digits  TEXT NOT NULL CHECK (length(last_4_digits) = 4),
      card_type      TEXT NOT NULL CHECK (card_type IN ('debit', 'credit', 'savings')),
      initial_balance INTEGER NOT NULL DEFAULT 0,
      product_name   TEXT,
      currency       TEXT NOT NULL DEFAULT 'RD$',
      credit_limit   INTEGER,
      brand          TEXT NOT NULL DEFAULT 'N/A',
      created_at     TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS processed_emails (
      message_id    TEXT PRIMARY KEY,
      processed_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Table: harvest_queue (SQLite-backed queue for bank email processing)
  db.run(`
    CREATE TABLE IF NOT EXISTS harvest_queue (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      integration_id INTEGER NOT NULL,
      message_id     TEXT NOT NULL,
      status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
      retry_count    INTEGER NOT NULL DEFAULT 0,
      next_retry_at  TEXT,
      error_message  TEXT,
      created_at     TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // 2. RUN ALTER TABLES (Migrations)
  db.run('ALTER TABLE categories ADD COLUMN user_id TEXT;', () => {});
  db.run('ALTER TABLE transactions ADD COLUMN user_id TEXT;', () => {});
  db.run('ALTER TABLE subscriptions ADD COLUMN user_id TEXT;', () => {});
  db.run('ALTER TABLE savings_goals ADD COLUMN is_pinned INTEGER DEFAULT 0;', () => {});
  db.run('ALTER TABLE savings_goals ADD COLUMN user_id TEXT;', () => {});
  db.run('ALTER TABLE transactions ADD COLUMN card_id INTEGER REFERENCES bank_cards(id);', () => {});
  db.run('ALTER TABLE transactions ADD COLUMN email_id TEXT;', () => {});
  db.run('ALTER TABLE bank_cards ADD COLUMN product_name TEXT;', () => {});
  db.run("ALTER TABLE bank_cards ADD COLUMN currency TEXT NOT NULL DEFAULT 'RD$';", () => {});
  db.run('ALTER TABLE bank_cards ADD COLUMN credit_limit INTEGER;', () => {});
  db.run("ALTER TABLE bank_cards ADD COLUMN brand TEXT NOT NULL DEFAULT 'N/A';", () => {});

  // 3. CREATE INDICES
  db.run('CREATE INDEX IF NOT EXISTS idx_categories_user ON categories(user_id);');
  db.run('CREATE INDEX IF NOT EXISTS idx_transactions_user ON transactions(user_id);');
  db.run('CREATE INDEX IF NOT EXISTS idx_subscriptions_user ON subscriptions(user_id);');
  db.run('CREATE INDEX IF NOT EXISTS idx_savings_goals_user ON savings_goals(user_id);');
  db.run('CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions(date DESC);');
  db.run('CREATE INDEX IF NOT EXISTS idx_transactions_type_cat ON transactions(type, category_id);');
  db.run('CREATE INDEX IF NOT EXISTS idx_email_integrations_user ON email_integrations(user_id);');
  db.run('CREATE INDEX IF NOT EXISTS idx_bank_cards_user ON bank_cards(user_id);');
  db.run('CREATE INDEX IF NOT EXISTS idx_transactions_card ON transactions(card_id);');
  db.run('CREATE INDEX IF NOT EXISTS idx_harvest_queue_status ON harvest_queue(status, next_retry_at);');
  db.run('CREATE INDEX IF NOT EXISTS idx_harvest_queue_integration ON harvest_queue(integration_id);');
  db.run('CREATE INDEX IF NOT EXISTS idx_transactions_email ON transactions(email_id);');
});

module.exports = db;
