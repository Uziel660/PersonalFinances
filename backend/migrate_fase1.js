const db = require('./database');

console.log("Migrando base de datos para Fase 1...");

db.serialize(() => {
  // Ignoramos el error si la columna ya existe
  db.run("ALTER TABLE transactions ADD COLUMN tags TEXT;", (err) => {
    if (err && err.message.includes('duplicate column name')) {
      console.log("La columna 'tags' ya existe.");
    } else if (err) {
      console.error("Error al añadir columna 'tags':", err.message);
    } else {
      console.log("Columna 'tags' añadida correctamente a transactions.");
    }
  });
});

setTimeout(() => {
  console.log("Migración completada.");
  process.exit(0);
}, 1000);
