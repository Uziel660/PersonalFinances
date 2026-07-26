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
    console.error(
      '❌ No se pudo activar foreign_keys, la integridad referencial no está garantizada:',
      err.message
    );
    process.exit(1);
  }
  console.log('🔒 PRAGMA foreign_keys = ON aplicado correctamente.');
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
 * Un esquema incompleto deja al servidor respondiendo 500 en cada ruta, así
 * que se aborta el arranque en lugar de continuar en un estado inconsistente.
 */
function failFatal(action, err) {
  console.error(`❌ Error fatal al ${action}:`, err.message);
  process.exit(1);
}

/**
 * Definición del esquema.
 * Se ejecuta en serie para garantizar el orden: primero `categories`
 * (tabla "padre"), luego `transactions` (tabla "hija" con FK).
 */
db.serialize(() => {
  // ------------------------------------------------------------------
  // Tabla: categories
  // ------------------------------------------------------------------
  // id       -> Identificador único autoincremental.
  // name     -> Nombre de la categoría (ej. "Comida", "Salario").
  // type     -> 'income' (ingreso) o 'expense' (gasto). Restringido con CHECK.
  // icon     -> Nombre/clave de un ícono para mostrar en el frontend.
  db.run(`
    CREATE TABLE IF NOT EXISTS categories (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      name         TEXT NOT NULL,
      type         TEXT NOT NULL CHECK (type IN ('income', 'expense')),
      icon         TEXT,
      budget_limit INTEGER
    );
  `, (err) => {
    if (err) {
      failFatal('crear la tabla categories', err);
      return;
    }

    db.get('SELECT COUNT(*) AS count FROM categories', (countErr, row) => {
      if (countErr) {
        failFatal('contar las categorías existentes', countErr);
        return;
      }
      if (row && row.count === 0) {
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
          stmt.run(cat, (insertErr) => {
            if (insertErr) {
              console.error(`❌ No se pudo sembrar la categoría "${cat[1]}":`, insertErr.message);
            }
          });
        }
        stmt.finalize((finalizeErr) => {
          if (finalizeErr) {
            failFatal('sembrar las categorías por defecto', finalizeErr);
            return;
          }
          console.log('🌱 Categorías por defecto sembradas en SQLite.');
        });
      }
    });
  });

  // ------------------------------------------------------------------
  // Tabla: transactions
  // ------------------------------------------------------------------
  // id           -> Identificador único autoincremental.
  // amount       -> Monto guardado en CENTAVOS (INTEGER) para evitar
  //                 errores de precisión con decimales flotantes.
  //                 Ej: RD$1,500.50 se guarda como 150050.
  // type         -> 'income' o 'expense', debe coincidir con la lógica
  //                 de la categoría asociada (validación a nivel de app).
  // category_id  -> Llave foránea que referencia a categories(id).
  // description  -> Texto libre opcional describiendo la transacción.
  // date         -> Fecha de la transacción en formato ISO 8601 (YYYY-MM-DD).
  //
  // ON DELETE RESTRICT: evita borrar una categoría si todavía tiene
  // transacciones asociadas (protege la integridad del historial).
  db.run(`
    CREATE TABLE IF NOT EXISTS transactions (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      amount      INTEGER NOT NULL CHECK (amount > 0),
      type        TEXT NOT NULL CHECK (type IN ('income', 'expense')),
      category_id INTEGER NOT NULL,
      description TEXT,
      tags        TEXT,
      date        TEXT NOT NULL,
      FOREIGN KEY (category_id)
        REFERENCES categories(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE
    );
  `, (err) => {
    if (err) failFatal('crear la tabla transactions', err);
  });

  // ------------------------------------------------------------------
  // Tabla: subscriptions
  // ------------------------------------------------------------------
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
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT
    );
  `, (err) => {
    if (err) failFatal('crear la tabla subscriptions', err);
  });

  // ------------------------------------------------------------------
  // Tabla: savings_goals
  // ------------------------------------------------------------------
  db.run(`
    CREATE TABLE IF NOT EXISTS savings_goals (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      name          TEXT NOT NULL,
      target_amount INTEGER NOT NULL CHECK (target_amount > 0),
      current_amount INTEGER NOT NULL DEFAULT 0,
      icon          TEXT,
      deadline      TEXT,
      is_pinned     INTEGER DEFAULT 0
    );
  `, (err) => {
    if (err) {
      failFatal('crear la tabla savings_goals', err);
      return;
    }
    // La tabla puede existir de una versión anterior sin la columna: el único
    // error aceptable aquí es que la columna ya exista.
    db.run('ALTER TABLE savings_goals ADD COLUMN is_pinned INTEGER DEFAULT 0;', (alterErr) => {
      if (alterErr && !alterErr.message.includes('duplicate column name')) {
        failFatal('añadir la columna is_pinned a savings_goals', alterErr);
      }
    });
  });

  // ------------------------------------------------------------------
  // Índices de rendimiento (idempotentes con IF NOT EXISTS)
  // ------------------------------------------------------------------
  // Acelera filtros por fecha (ORDER BY date DESC) y filtros por
  // año/mes con strftime que escanean la columna date.
  db.run('CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions(date DESC);', (err) => {
    if (err) console.error('❌ No se pudo crear idx_transactions_date:', err.message);
  });

  // Acelera filtros combinados de tipo + categoría, los más frecuentes
  // en la vista del histórico.
  db.run('CREATE INDEX IF NOT EXISTS idx_transactions_type_cat ON transactions(type, category_id);', (err) => {
    if (err) console.error('❌ No se pudo crear idx_transactions_type_cat:', err.message);
  });
});

module.exports = db;
