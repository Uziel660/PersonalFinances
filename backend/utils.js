/**
 * utils.js
 * -----------------------------------------------------------------------
 * Utilidades compartidas por las rutas de server.js.
 *
 * Reúne los patrones que estaban repetidos en casi cada endpoint:
 *  - Respuestas de error homogéneas (`{ error: string }`).
 *  - Conversión monto <-> centavos y fecha de hoy en ISO.
 *  - Construcción de los filtros WHERE de transacciones.
 *  - Mapeo de filas de resumen (centavos -> decimal).
 * -----------------------------------------------------------------------
 */

/** Responde con `{ error }` a partir de un Error de sqlite3 o texto libre. */
function sendError(res, err, status = 500) {
  const message = err && err.message ? err.message : String(err);
  return res.status(status).json({ error: message });
}

/** Responde 404 con un mensaje descriptivo. */
function sendNotFound(res, message) {
  return res.status(404).json({ error: message });
}

/** Monto en unidades normales -> centavos (INTEGER) para guardar en SQLite. */
function toCents(amount) {
  return Math.round(Number(amount) * 100);
}

/** Centavos -> unidades decimales para el frontend (null se preserva). */
function fromCents(cents) {
  return cents === null || cents === undefined ? null : cents / 100;
}

/** Date -> cadena YYYY-MM-DD. */
function toISODate(date) {
  return date.toISOString().split('T')[0];
}

/** Fecha de hoy en formato YYYY-MM-DD. */
function todayISO() {
  return toISODate(new Date());
}

/**
 * Construye el fragmento WHERE y los parámetros para filtrar transacciones.
 * Solo agrega los filtros presentes, así que sirve tanto para el listado
 * como para la exportación a CSV.
 */
function buildTransactionFilters({ type, category_id, year, month, tags, search } = {}) {
  let clause = '';
  const params = [];

  if (type) {
    clause += ' AND t.type = ?';
    params.push(type);
  }
  if (category_id) {
    clause += ' AND t.category_id = ?';
    params.push(category_id);
  }
  if (year) {
    clause += " AND strftime('%Y', t.date) = ?";
    params.push(year);
  }
  if (month) {
    clause += " AND strftime('%m', t.date) = ?";
    params.push(month);
  }
  if (tags) {
    clause += ' AND t.tags LIKE ?';
    params.push(`%${tags}%`);
  }
  if (search) {
    clause += ' AND (t.description LIKE ? OR t.tags LIKE ?)';
    params.push(`%${search}%`, `%${search}%`);
  }

  return { clause, params };
}

/** Fila de gasto agrupado por categoría -> objeto con montos decimales. */
function mapCategorySummaryRow(row) {
  return {
    id: row.id,
    name: row.name,
    icon: row.icon,
    amount: fromCents(row.total_cents),
    budget_limit: fromCents(row.budget_limit),
  };
}

/**
 * Filas `{ type, total_cents }` -> totales por tipo en decimal.
 * Si un tipo no aparece en la consulta, cuenta como 0.
 */
function summarizeTotals(rows) {
  const totals = { income: 0, expense: 0 };
  rows.forEach((row) => {
    totals[row.type] = row.total_cents;
  });

  return {
    total_income: totals.income / 100,
    total_expense: totals.expense / 100,
    balance: (totals.income - totals.expense) / 100,
  };
}

/**
 * Busca el id de la categoría "Ahorro", usada por las metas para registrar
 * aportes y reembolsos. Llama `callback(null, id)` o `callback(error)`.
 */
function findSavingsCategoryId(db, callback) {
  db.get("SELECT id FROM categories WHERE name = 'Ahorro'", (err, category) => {
    if (err || !category) {
      return callback(err || new Error('Categoría Ahorro no encontrada'));
    }
    callback(null, category.id);
  });
}

module.exports = {
  findSavingsCategoryId,
  sendError,
  sendNotFound,
  toCents,
  fromCents,
  toISODate,
  todayISO,
  buildTransactionFilters,
  mapCategorySummaryRow,
  summarizeTotals,
};
