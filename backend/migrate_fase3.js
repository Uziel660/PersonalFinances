const db = require('./database');

console.log("Migrando base de datos para Fase 3...");

db.serialize(() => {
  // Crear tabla savings_goals
  const createSql = `
    CREATE TABLE IF NOT EXISTS savings_goals (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      name          TEXT NOT NULL,
      target_amount INTEGER NOT NULL CHECK (target_amount > 0),
      current_amount INTEGER NOT NULL DEFAULT 0,
      icon          TEXT,
      deadline      TEXT
    );
  `;
  db.run(createSql, (err) => {
    if (err) {
      console.error("Error al crear tabla savings_goals:", err.message);
    } else {
      console.log("Tabla 'savings_goals' creada correctamente.");
    }
  });

  // Asegurar que exista una categoría "Ahorro" para enlazar las transacciones
  db.get("SELECT id FROM categories WHERE name = 'Ahorro'", (err, row) => {
    if (!row) {
      db.run("INSERT INTO categories (name, type, icon) VALUES ('Ahorro', 'expense', 'PiggyBank')");
      console.log("Categoría 'Ahorro' creada.");
    }
  });
});

setTimeout(() => {
  console.log("Migración completada.");
  process.exit(0);
}, 1000);
