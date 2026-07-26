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
    if (err) {
      console.error("Error al buscar la categoría 'Ahorro':", err.message);
      process.exitCode = 1;
      return;
    }
    if (!row) {
      db.run("INSERT INTO categories (name, type, icon) VALUES ('Ahorro', 'expense', 'PiggyBank')", (insertErr) => {
        if (insertErr) {
          console.error("Error al crear la categoría 'Ahorro':", insertErr.message);
          process.exitCode = 1;
          return;
        }
        console.log("Categoría 'Ahorro' creada.");
      });
    }
  });
});

setTimeout(() => {
  const failed = process.exitCode === 1;
  console.log(failed ? "Migración completada con errores." : "Migración completada.");
  process.exit(failed ? 1 : 0);
}, 1000);
