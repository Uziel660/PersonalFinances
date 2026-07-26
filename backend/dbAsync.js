/**
 * dbAsync.js
 * -----------------------------------------------------------------------
 * Envoltorio con promesas sobre la API de callbacks de sqlite3.
 *
 * Motivo: con callbacks es fácil "perder" un error (por ejemplo llamar a
 * `db.run(...)` sin pasar callback, con lo cual sqlite3 emite el error y
 * nadie lo ve). Con promesas cualquier fallo se propaga hasta el
 * `catch` de la ruta, que responde un 500 con el detalle.
 * -----------------------------------------------------------------------
 */

const db = require('./database');

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) return reject(err);
      resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) return reject(err);
      resolve(row);
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });
  });
}

/**
 * Ejecuta `work` dentro de una transacción de SQLite.
 * Si `work` lanza, se hace ROLLBACK y el error se re-lanza; si el COMMIT
 * falla, también se propaga (antes se ignoraba y se respondía "éxito").
 */
async function withTransaction(work) {
  await run('BEGIN TRANSACTION');
  try {
    const result = await work();
    await run('COMMIT');
    return result;
  } catch (err) {
    try {
      await run('ROLLBACK');
    } catch (rollbackErr) {
      console.error('❌ Falló el ROLLBACK:', rollbackErr.message);
    }
    throw err;
  }
}

module.exports = { run, get, all, withTransaction };
