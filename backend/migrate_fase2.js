const db = require('./database');

console.log("Migrando base de datos para Fase 2...");

db.serialize(() => {
  // Añadir budget_limit a categories
  db.run("ALTER TABLE categories ADD COLUMN budget_limit INTEGER;", (err) => {
    if (err && err.message.includes('duplicate column name')) {
      console.log("La columna 'budget_limit' ya existe en categories.");
    } else if (err) {
      console.error("Error al añadir 'budget_limit':", err.message);
    } else {
      console.log("Columna 'budget_limit' añadida correctamente a categories.");
    }
  });

  // Crear tabla subscriptions
  const createSubSql = `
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
  `;
  db.run(createSubSql, (err) => {
    if (err) {
      console.error("Error al crear tabla subscriptions:", err.message);
    } else {
      console.log("Tabla 'subscriptions' creada correctamente.");
    }
  });
});

setTimeout(() => {
  console.log("Migración completada.");
  process.exit(0);
}, 1000);
