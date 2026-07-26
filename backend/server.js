/**
 * server.js
 * -----------------------------------------------------------------------
 * Servidor Express principal del portal de finanzas personales.
 *
 * Expone una API REST básica para:
 *  - Categorías: listar y crear (necesarias para poblar transacciones).
 *  - Transacciones: GET (listar con JOIN a categoría), POST (crear),
 *    DELETE (eliminar por id).
 *
 * Todas las respuestas son JSON. Los errores devuelven { error: string }.
 * -----------------------------------------------------------------------
 */

const express = require('express');
const cors = require('cors');
const db = require('./database');
console.log("BASE DE DATOS EN USO:", require('path').resolve(__dirname, 'database.sqlite'));
const { backupDatabaseToDrive, getLastBackupStatus } = require('./driveBackup');
const dbAsync = require('./dbAsync');

/**
 * Envuelve un handler async para que cualquier rechazo llegue al middleware
 * de errores de Express, en vez de quedar como una promesa no manejada que
 * deja al cliente esperando indefinidamente.
 */
const asyncHandler = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);

/**
 * Los errores de restricción de SQLite (FK, CHECK, NOT NULL) los provoca el
 * cliente al enviar datos inválidos, no el servidor: se reportan como 400.
 */
function isConstraintError(err) {
  return typeof err.message === 'string' && err.message.includes('SQLITE_CONSTRAINT');
}

const app = express();
const PORT = process.env.PORT || 3000;



// ---------------------------------------------------------------------
// Middlewares globales
// ---------------------------------------------------------------------
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'DELETE', 'PUT'],
  credentials: true
}));          // Permite peticiones desde el frontend (otro puerto/origen).
app.use(express.json());  // Parsea automáticamente bodies JSON entrantes.

// =======================================================================
// Backup automático a Google Drive (con debounce)
// =======================================================================
/**
 * Por qué debounce y no llamar directo:
 * Si el usuario hace varias transacciones seguidas (ej. 5 POST en 10
 * segundos), no queremos disparar 5 subidas a Google Drive. El debounce
 * "reinicia el reloj" en cada llamada, así que solo se ejecuta UN backup
 * real BACKUP_DELAY_MS después de la ÚLTIMA operación exitosa.
 *
 * Esto es "fire and forget": no se hace `await` de scheduleBackup()
 * dentro de las rutas, para no demorar la respuesta HTTP al cliente.
 */
const BACKUP_DELAY_MS = 5000; // 5 segundos de inactividad antes de subir a Drive
let backupTimeout = null;

function scheduleBackup() {
  if (backupTimeout) {
    clearTimeout(backupTimeout);
  }

  backupTimeout = setTimeout(() => {
    backupDatabaseToDrive()
      .then(() => console.log('✅ Backup automático completado.'))
      .catch((err) => {
        console.error('❌ Error en backup automático:', err.message);
        if (err.response && err.response.data) {
          console.error('Detalles del error de Google Drive:', JSON.stringify(err.response.data, null, 2));
        } else {
          console.error(err);
        }
      });
  }, BACKUP_DELAY_MS);
}

// =======================================================================
// RUTAS: BACKUPS
// =======================================================================

app.get('/api/backup/status', (req, res) => {
  res.status(200).json(getLastBackupStatus());
});

app.post('/api/backup/run', async (req, res) => {
  try {
    await backupDatabaseToDrive();
    res.status(200).json({ message: 'Backup completado exitosamente', status: getLastBackupStatus() });
  } catch (error) {
    console.error('❌ Fallo al ejecutar el backup manual:', error);
    res.status(500).json({ error: 'Fallo al ejecutar backup: ' + error.message, status: getLastBackupStatus() });
  }
});

// =======================================================================
// RUTAS: CATEGORIES
// =======================================================================

/**
 * GET /api/categories
 * Devuelve todas las categorías disponibles.
 */
app.get('/api/categories', (req, res) => {
  const sql = 'SELECT id, name, type, icon, budget_limit FROM categories ORDER BY name ASC;';

  db.all(sql, [], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.status(200).json(rows);
  });
});

/**
 * POST /api/categories
 * Crea una nueva categoría.
 * Body esperado: { name: string, type: 'income'|'expense', icon?: string }
 */
app.post('/api/categories', (req, res) => {
  const { name, type, icon } = req.body;

  if (!name || !type) {
    return res.status(400).json({ error: 'Los campos "name" y "type" son obligatorios.' });
  }
  if (!['income', 'expense'].includes(type)) {
    return res.status(400).json({ error: 'El campo "type" debe ser "income" o "expense".' });
  }

  const sql = 'INSERT INTO categories (name, type, icon) VALUES (?, ?, ?);';

  db.run(sql, [name, type, icon || null], function (err) {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    // "this.lastID" contiene el id autogenerado por SQLite.
    res.status(201).json({ id: this.lastID, name, type, icon: icon || null });
  });
});

/**
 * DELETE /api/categories/:id
 * Elimina una categoría específica por su id.
 * La restricción de llave foránea ON DELETE RESTRICT evita que se borre si tiene transacciones.
 */
app.delete('/api/categories/:id', (req, res) => {
  const { id } = req.params;

  const sql = 'DELETE FROM categories WHERE id = ?;';

  db.run(sql, [id], function (err) {
    if (err) {
      if (err.message.includes('FOREIGN KEY constraint failed')) {
        return res.status(400).json({
          error: 'No se puede eliminar la categoría porque tiene transacciones asociadas.',
        });
      }
      return res.status(500).json({ error: err.message });
    }
    if (this.changes === 0) {
      return res.status(404).json({ error: `No existe una categoría con id ${id}.` });
    }
    res.status(200).json({ message: `Categoría ${id} eliminada correctamente.` });
  });
});

/**
 * PUT /api/categories/:id
 * Actualiza una categoría (específicamente su budget_limit).
 * Body esperado: { budget_limit: number | null }
 */
app.put('/api/categories/:id', (req, res) => {
  const { id } = req.params;
  const { budget_limit } = req.body;

  // Convert to cents if it's a number, otherwise null
  const limitInCents = typeof budget_limit === 'number' ? Math.round(budget_limit * 100) : null;

  const sql = 'UPDATE categories SET budget_limit = ? WHERE id = ?;';

  db.run(sql, [limitInCents, id], function (err) {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (this.changes === 0) {
      return res.status(404).json({ error: `No existe una categoría con id ${id}.` });
    }
    res.status(200).json({ message: `Límite de categoría ${id} actualizado correctamente.` });
  });
});

// =======================================================================
// RUTAS: TRANSACTIONS
// =======================================================================

/**
 * GET /api/transactions
 * Lista todas las transacciones, incluyendo el nombre e ícono de su
 * categoría asociada (JOIN), y convierte el monto de centavos a
 * unidades decimales para que el frontend no tenga que hacerlo.
 *
 * Soporta filtros opcionales por query string:
 *   ?type=income|expense
 *   ?category_id=<id>
 */
app.get('/api/transactions', (req, res) => {
  const { type, category_id, year, month, tags, search, page, limit } = req.query;

  let baseSql = `
    FROM transactions t
    INNER JOIN categories c ON c.id = t.category_id
    WHERE 1 = 1
  `;
  const params = [];

  if (type) {
    baseSql += ' AND t.type = ?';
    params.push(type);
  }
  if (category_id) {
    baseSql += ' AND t.category_id = ?';
    params.push(category_id);
  }
  if (year) {
    baseSql += " AND strftime('%Y', t.date) = ?";
    params.push(year);
  }
  if (month) {
    baseSql += " AND strftime('%m', t.date) = ?";
    params.push(month);
  }
  if (tags) {
    baseSql += " AND t.tags LIKE ?";
    params.push(`%${tags}%`);
  }
  if (search) {
    baseSql += " AND (t.description LIKE ? OR t.tags LIKE ?)";
    params.push(`%${search}%`, `%${search}%`);
  }

  // If page and limit are provided, return paginated object, else return array (retro-compatibility)
  if (page && limit) {
    const pageNum = parseInt(page, 10);
    const limitNum = parseInt(limit, 10);
    const offsetNum = (pageNum - 1) * limitNum;

    // Get total count first
    const countSql = `SELECT COUNT(*) as count ${baseSql}`;
    db.get(countSql, params, (errCount, rowCount) => {
      if (errCount) return res.status(500).json({ error: errCount.message });

      let dataSql = `
        SELECT
          t.id, t.amount, (t.amount / 100.0) AS amount_decimal, t.type,
          t.description, t.tags, t.date,
          c.id AS category_id, c.name AS category_name, c.icon AS category_icon
        ${baseSql}
        ORDER BY t.date DESC, t.id DESC
        LIMIT ? OFFSET ?;
      `;
      const dataParams = [...params, limitNum, offsetNum];

      db.all(dataSql, dataParams, (errData, rows) => {
        if (errData) return res.status(500).json({ error: errData.message });
        res.status(200).json({
          data: rows,
          total: rowCount.count,
          page: pageNum,
          totalPages: Math.ceil(rowCount.count / limitNum)
        });
      });
    });
  } else {
    // Retro-compatible exact behavior
    let sql = `
      SELECT
        t.id, t.amount, (t.amount / 100.0) AS amount_decimal, t.type,
        t.description, t.tags, t.date,
        c.id AS category_id, c.name AS category_name, c.icon AS category_icon
      ${baseSql}
      ORDER BY t.date DESC, t.id DESC;
    `;
    db.all(sql, params, (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.status(200).json(rows);
    });
  }
});

/**
 * GET /api/transactions/export
 * Exporta transacciones a formato CSV, con los mismos filtros que GET /api/transactions
 */
app.get('/api/transactions/export', (req, res) => {
  const { type, category_id, year, month, tags } = req.query;

  let sql = `
    SELECT
      t.date,
      t.description,
      t.tags,
      c.name AS category_name,
      t.type,
      (t.amount / 100.0) AS amount_decimal
    FROM transactions t
    INNER JOIN categories c ON c.id = t.category_id
    WHERE 1 = 1
  `;
  const params = [];

  if (type) {
    sql += ' AND t.type = ?';
    params.push(type);
  }
  if (category_id) {
    sql += ' AND t.category_id = ?';
    params.push(category_id);
  }
  if (year) {
    sql += " AND strftime('%Y', t.date) = ?";
    params.push(year);
  }
  if (month) {
    sql += " AND strftime('%m', t.date) = ?";
    params.push(month);
  }
  if (tags) {
    sql += " AND t.tags LIKE ?";
    params.push(`%${tags}%`);
  }

  sql += ' ORDER BY t.date DESC, t.id DESC;';

  db.all(sql, params, (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }

    const csvLines = [];
    // Header
    csvLines.push('Fecha,Descripción,Etiquetas,Categoría,Tipo,Monto');
    
    rows.forEach(row => {
      // Escapar campos con comas
      const desc = row.description ? `"${row.description.replace(/"/g, '""')}"` : '';
      const tagsStr = row.tags ? `"${row.tags.replace(/"/g, '""')}"` : '';
      const typeStr = row.type === 'income' ? 'Ingreso' : 'Gasto';
      csvLines.push(`${row.date},${desc},${tagsStr},${row.category_name},${typeStr},${row.amount_decimal}`);
    });

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="transacciones.csv"');
    res.status(200).send(csvLines.join('\\n'));
  });
});

/**
 * GET /api/summary
 * Calcula el resumen financiero general para el Dashboard:
 * total de ingresos, total de gastos y balance actual.
 * Los montos se devuelven ya convertidos de centavos a decimal.
 */
app.get('/api/summary', (req, res) => {
  const sql = `
    SELECT
      type,
      SUM(amount) AS total_cents
    FROM transactions
    GROUP BY type;
  `;

  db.all(sql, [], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }

    // rows llega como algo tipo: [{ type: 'income', total_cents: 150000 }, { type: 'expense', total_cents: 45000 }]
    // Si no hay transacciones de un tipo, simplemente no aparece la fila, por eso usamos valores por defecto en 0.
    const totals = { income: 0, expense: 0 };

    rows.forEach((row) => {
      totals[row.type] = row.total_cents;
    });

    const totalIncome = totals.income / 100;
    const totalExpense = totals.expense / 100;
    const balance = totalIncome - totalExpense;

    res.status(200).json({
      total_income: totalIncome,
      total_expense: totalExpense,
      balance: balance,
    });
  });
});

/**
 * GET /api/summary/monthly
 * Calcula el resumen financiero mensual (ingresos y gastos) para gráficos:
 * Agrupa por año-mes, convierte los montos de centavos a decimal y ordena cronológicamente.
 */
app.get('/api/summary/monthly', (req, res) => {
  const sql = `
    SELECT
      strftime('%Y-%m', date) AS month,
      SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END) AS income_cents,
      SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END) AS expense_cents
    FROM transactions
    GROUP BY month
    ORDER BY month ASC;
  `;

  db.all(sql, [], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }

    const monthlySummary = rows.map((row) => ({
      month: row.month,
      income: row.income_cents / 100,
      expense: row.expense_cents / 100,
    }));

    res.status(200).json(monthlySummary);
  });
});

/**
 * GET /api/summary/range
 * Resumen financiero por rango de fechas (start y end).
 */
app.get('/api/summary/range', (req, res) => {
  const { start, end } = req.query;
  if (!start || !end) return res.status(400).json({ error: 'start y end requeridos (YYYY-MM-DD).' });

  const summarySql = `
    SELECT type, SUM(amount) AS total_cents
    FROM transactions
    WHERE date BETWEEN ? AND ?
    GROUP BY type;
  `;
  
  db.all(summarySql, [start, end], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    
    const totals = { income: 0, expense: 0 };
    rows.forEach((r) => { totals[r.type] = r.total_cents; });

    const categorySql = `
      SELECT c.id, c.name, c.icon, c.budget_limit, SUM(t.amount) AS total_cents
      FROM transactions t
      INNER JOIN categories c ON c.id = t.category_id
      WHERE t.type = 'expense' AND t.date BETWEEN ? AND ?
      GROUP BY c.id
      ORDER BY total_cents DESC;
    `;

    db.all(categorySql, [start, end], (errCat, catRows) => {
      if (errCat) return res.status(500).json({ error: errCat.message });

      const categories = catRows.map(r => ({
        id: r.id, name: r.name, icon: r.icon,
        amount: r.total_cents / 100,
        budget_limit: r.budget_limit !== null ? r.budget_limit / 100 : null
      }));

      res.status(200).json({
        total_income: totals.income / 100,
        total_expense: totals.expense / 100,
        balance: (totals.income - totals.expense) / 100,
        categories
      });
    });
  });
});

/**
 * GET /api/summary/categories
 * Devuelve el total de gastos agrupados por categoría para el mes actual
 * (o un mes específico si se pasa por query params ?year=2026&month=07).
 */
app.get('/api/summary/categories', (req, res) => {
  const { year, month } = req.query;
  
  let sql = `
    SELECT
      c.id,
      c.name,
      c.icon,
      c.budget_limit,
      SUM(t.amount) AS total_cents
    FROM transactions t
    INNER JOIN categories c ON c.id = t.category_id
    WHERE t.type = 'expense'
  `;
  const params = [];

  if (year) {
    sql += " AND strftime('%Y', t.date) = ?";
    params.push(year);
  } else {
    // Por defecto, año actual
    sql += " AND strftime('%Y', t.date) = strftime('%Y', 'now', 'localtime')";
  }
  
  if (month) {
    sql += " AND strftime('%m', t.date) = ?";
    params.push(month);
  } else {
    // Por defecto, mes actual
    sql += " AND strftime('%m', t.date) = strftime('%m', 'now', 'localtime')";
  }

  sql += `
    GROUP BY c.id
    ORDER BY total_cents DESC;
  `;

  db.all(sql, params, (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }

    const categorySummary = rows.map((row) => ({
      id: row.id,
      name: row.name,
      icon: row.icon,
      amount: row.total_cents / 100,
      budget_limit: row.budget_limit !== null ? row.budget_limit / 100 : null,
    }));

    res.status(200).json(categorySummary);
  });
});

/**
 * POST /api/transactions
 * Crea una nueva transacción.
 * Body esperado:
 * {
 *   amount: number,       // en unidades normales, ej: 1500.50 (se convierte a centavos)
 *   type: 'income'|'expense',
 *   category_id: number,
 *   description?: string,
 *   date: string          // formato YYYY-MM-DD
 * }
 */
app.post('/api/transactions', (req, res) => {
  const { amount, type, category_id, description, tags, date } = req.body;

  // --- Validaciones básicas ---
  if (amount === undefined || !type || !category_id || !date) {
    return res.status(400).json({
      error: 'Los campos "amount", "type", "category_id" y "date" son obligatorios.',
    });
  }
  if (!['income', 'expense'].includes(type)) {
    return res.status(400).json({ error: 'El campo "type" debe ser "income" o "expense".' });
  }
  if (isNaN(amount) || Number(amount) <= 0) {
    return res.status(400).json({ error: 'El campo "amount" debe ser un número mayor a 0.' });
  }

  // Conversión a centavos (INTEGER) para precisión exacta.
  const amountInCents = Math.round(Number(amount) * 100);

  const sql = `
    INSERT INTO transactions (amount, type, category_id, description, tags, date)
    VALUES (?, ?, ?, ?, ?, ?);
  `;

  db.run(sql, [amountInCents, type, category_id, description || null, tags || null, date], function (err) {
    if (err) {
      // Error típico aquí: FOREIGN KEY constraint failed (category_id inexistente).
      if (isConstraintError(err)) {
        return res.status(400).json({ error: err.message });
      }
      console.error('❌ Error al crear la transacción:', err);
      return res.status(500).json({ error: err.message });
    }
    res.status(201).json({
      id: this.lastID,
      amount: amountInCents,
      amount_decimal: amountInCents / 100,
      type,
      category_id,
      description: description || null,
      tags: tags || null,
      date,
    });

    // Backup se agenda DESPUÉS de responder al cliente, y no se espera
    // (no bloquea la respuesta HTTP).
    scheduleBackup();
  });
});

/**
 * PUT /api/transactions/:id
 * Edita una transacción existente.
 */
app.put('/api/transactions/:id', (req, res) => {
  const { id } = req.params;
  const { amount, category_id, description, tags, date } = req.body;
  if (amount === undefined || !category_id || !date) {
    return res.status(400).json({ error: 'Campos requeridos faltantes.' });
  }
  if (isNaN(amount) || Number(amount) <= 0) {
    return res.status(400).json({ error: 'El campo "amount" debe ser un número mayor a 0.' });
  }

  const amountInCents = Math.round(Number(amount) * 100);
  const sql = `
    UPDATE transactions 
    SET amount = ?, category_id = ?, description = ?, tags = ?, date = ?
    WHERE id = ?;
  `;

  db.run(sql, [amountInCents, category_id, description || null, tags || null, date, id], function (err) {
    if (err) {
      if (isConstraintError(err)) return res.status(400).json({ error: err.message });
      console.error('❌ Error al actualizar la transacción:', err);
      return res.status(500).json({ error: err.message });
    }
    if (this.changes === 0) return res.status(404).json({ error: 'Transacción no encontrada.' });
    res.status(200).json({ message: 'Actualizado correctamente.' });
    scheduleBackup();
  });
});

/**
 * GET /api/tags
 * Extrae y deduce todas las etiquetas únicas.
 */
app.get('/api/tags', (req, res) => {
  const sql = 'SELECT tags FROM transactions WHERE tags IS NOT NULL AND tags != "";';
  db.all(sql, [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    
    const uniqueTags = new Set();
    rows.forEach(row => {
      // Maneja CSV strings como "viaje, regalos, fiesta"
      const tList = row.tags.split(',').map(t => t.trim()).filter(Boolean);
      tList.forEach(t => uniqueTags.add(t));
    });

    res.status(200).json(Array.from(uniqueTags).sort());
  });
});

/**
 * DELETE /api/transactions/:id
 * Elimina una transacción específica por su id.
 */
app.delete('/api/transactions/:id', (req, res) => {
  const { id } = req.params;

  const sql = 'DELETE FROM transactions WHERE id = ?;';

  db.run(sql, [id], function (err) {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (this.changes === 0) {
      return res.status(404).json({ error: `No existe una transacción con id ${id}.` });
    }
    res.status(200).json({ message: `Transacción ${id} eliminada correctamente.` });

    // Igual que en el POST: se agenda el backup después de responder.
    scheduleBackup();
  });
});

// =======================================================================
// RUTAS: SUBSCRIPTIONS
// =======================================================================

/**
 * GET /api/subscriptions
 * Devuelve todas las suscripciones.
 */
app.get('/api/subscriptions', (req, res) => {
  const sql = `
    SELECT 
      s.id, 
      s.name, 
      (s.amount / 100.0) AS amount_decimal, 
      s.type, 
      s.category_id, 
      s.frequency, 
      s.next_date, 
      s.active,
      c.name AS category_name,
      c.icon AS category_icon
    FROM subscriptions s
    INNER JOIN categories c ON c.id = s.category_id
    ORDER BY s.next_date ASC;
  `;
  db.all(sql, [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.status(200).json(rows);
  });
});

/**
 * POST /api/subscriptions
 * Crea una nueva suscripción.
 */
app.post('/api/subscriptions', (req, res) => {
  const { name, amount, type, category_id, frequency, next_date } = req.body;
  if (!name || !amount || !type || !category_id || !frequency || !next_date) {
    return res.status(400).json({ error: 'Todos los campos son obligatorios.' });
  }

  const amountInCents = Math.round(Number(amount) * 100);
  const sql = `
    INSERT INTO subscriptions (name, amount, type, category_id, frequency, next_date)
    VALUES (?, ?, ?, ?, ?, ?);
  `;
  db.run(sql, [name, amountInCents, type, category_id, frequency, next_date], function(err) {
    if (err) {
      if (isConstraintError(err)) return res.status(400).json({ error: err.message });
      console.error('❌ Error al crear la suscripción:', err);
      return res.status(500).json({ error: err.message });
    }
    res.status(201).json({ id: this.lastID });
  });
});

/**
 * PUT /api/subscriptions/:id
 * Actualiza una suscripción (toggle active).
 */
app.put('/api/subscriptions/:id', (req, res) => {
  const { active } = req.body;
  const sql = 'UPDATE subscriptions SET active = ? WHERE id = ?;';
  db.run(sql, [active ? 1 : 0, req.params.id], function(err) {
    if (err) {
      console.error('❌ Error al actualizar la suscripción:', err);
      return res.status(500).json({ error: err.message });
    }
    // Sin esta comprobación un id inexistente respondía 200 y la UI mostraba
    // el cambio como aplicado.
    if (this.changes === 0) return res.status(404).json({ error: 'Suscripción no encontrada.' });
    res.status(200).json({ message: 'Actualizado' });
  });
});

/**
 * DELETE /api/subscriptions/:id
 * Elimina una suscripción.
 */
app.delete('/api/subscriptions/:id', (req, res) => {
  const sql = 'DELETE FROM subscriptions WHERE id = ?;';
  db.run(sql, [req.params.id], function(err) {
    if (err) {
      console.error('❌ Error al eliminar la suscripción:', err);
      return res.status(500).json({ error: err.message });
    }
    if (this.changes === 0) return res.status(404).json({ error: 'Suscripción no encontrada.' });
    res.status(200).json({ message: 'Eliminado' });
  });
});

/**
 * POST /api/subscriptions/process
 * Procesa las suscripciones pendientes y genera transacciones.
 */
app.post('/api/subscriptions/process', asyncHandler(async (req, res) => {
  const today = new Date().toISOString().split('T')[0];

  const subs = await dbAsync.all(
    'SELECT * FROM subscriptions WHERE active = 1 AND next_date <= ?;',
    [today]
  );
  if (subs.length === 0) return res.status(200).json({ processed: 0, errors: [] });

  let processedCount = 0;
  const errors = [];

  for (const sub of subs) {
    // La transacción generada y el avance de next_date deben aplicarse juntos:
    // si el UPDATE falla, la suscripción se cobraría otra vez en el siguiente
    // procesamiento y quedaría duplicada.
    try {
      await dbAsync.withTransaction(async () => {
        await dbAsync.run(
          `INSERT INTO transactions (amount, type, category_id, description, tags, date)
           VALUES (?, ?, ?, ?, ?, ?);`,
          [sub.amount, sub.type, sub.category_id, `${sub.name} (Auto)`, 'suscripcion', sub.next_date]
        );

        const dateObj = new Date(sub.next_date);
        if (sub.frequency === 'monthly') dateObj.setMonth(dateObj.getMonth() + 1);
        else if (sub.frequency === 'yearly') dateObj.setFullYear(dateObj.getFullYear() + 1);
        else if (sub.frequency === 'weekly') dateObj.setDate(dateObj.getDate() + 7);
        else if (sub.frequency === 'biweekly') dateObj.setDate(dateObj.getDate() + 14);

        await dbAsync.run('UPDATE subscriptions SET next_date = ? WHERE id = ?;', [
          dateObj.toISOString().split('T')[0],
          sub.id,
        ]);
      });
      processedCount++;
    } catch (err) {
      console.error(`❌ Error al procesar la suscripción ${sub.id} (${sub.name}):`, err.message);
      errors.push({ id: sub.id, name: sub.name, error: err.message });
    }
  }

  // 207 Multi-Status: parte de las suscripciones falló, el cliente debe verlo.
  res.status(errors.length > 0 ? 207 : 200).json({ processed: processedCount, errors });
}));

// =======================================================================
// RUTAS: SAVINGS GOALS
// =======================================================================

/**
 * GET /api/goals
 * Obtiene todas las metas de ahorro.
 */
app.get('/api/goals', (req, res) => {
  const sql = 'SELECT * FROM savings_goals ORDER BY deadline ASC;';
  db.all(sql, [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    
    // Transform to decimal before sending to frontend
    const goals = rows.map(r => ({
      ...r,
      target_amount_decimal: r.target_amount / 100,
      current_amount_decimal: r.current_amount / 100
    }));
    res.status(200).json(goals);
  });
});

/**
 * POST /api/goals
 * Crea una meta de ahorro.
 */
app.post('/api/goals', (req, res) => {
  const { name, target_amount, icon, deadline } = req.body;
  if (!name || !target_amount) {
    return res.status(400).json({ error: 'Faltan campos obligatorios' });
  }

  if (isNaN(target_amount) || Number(target_amount) <= 0) {
    return res.status(400).json({ error: 'El campo "target_amount" debe ser un número mayor a 0' });
  }

  const targetCents = Math.round(Number(target_amount) * 100);
  const sql = 'INSERT INTO savings_goals (name, target_amount, icon, deadline) VALUES (?, ?, ?, ?)';
  db.run(sql, [name, targetCents, icon || null, deadline || null], function(err) {
    if (err) {
      console.error('❌ Error al crear la meta:', err);
      return res.status(500).json({ error: err.message });
    }
    res.status(201).json({ id: this.lastID });
  });
});

/**
 * PUT /api/goals/:id
 * Actualiza el estado de la meta (is_pinned)
 */
app.put('/api/goals/:id', (req, res) => {
  const { is_pinned } = req.body;
  const goalId = req.params.id;

  if (is_pinned === undefined) {
    return res.status(400).json({ error: 'Campo is_pinned requerido' });
  }

  const sql = 'UPDATE savings_goals SET is_pinned = ? WHERE id = ?';
  db.run(sql, [is_pinned ? 1 : 0, goalId], function(err) {
    if (err) {
      console.error('❌ Error al actualizar la meta:', err);
      return res.status(500).json({ error: err.message });
    }
    if (this.changes === 0) return res.status(404).json({ error: 'Meta no encontrada' });
    res.status(200).json({ message: 'Meta actualizada' });
  });
});

/**
 * DELETE /api/goals/:id
 * Borra una meta de ahorro. Si tiene dinero acumulado, lo devuelve al balance como "income".
 */
app.delete('/api/goals/:id', asyncHandler(async (req, res) => {
  const goalId = req.params.id;

  const goal = await dbAsync.get('SELECT name, current_amount FROM savings_goals WHERE id = ?', [goalId]);
  if (!goal) return res.status(404).json({ error: 'Meta no encontrada' });

  const refundAmount = goal.current_amount;

  if (refundAmount <= 0) {
    await dbAsync.run('DELETE FROM savings_goals WHERE id = ?', [goalId]);
    return res.status(200).json({ message: 'Meta eliminada' });
  }

  const cat = await dbAsync.get("SELECT id FROM categories WHERE name = 'Ahorro'");
  if (!cat) {
    return res.status(500).json({ error: 'Categoría Ahorro no encontrada para reembolso' });
  }

  const today = new Date().toISOString().split('T')[0];

  await dbAsync.withTransaction(async () => {
    await dbAsync.run('DELETE FROM savings_goals WHERE id = ?', [goalId]);
    await dbAsync.run(
      `INSERT INTO transactions (amount, type, category_id, description, tags, date)
       VALUES (?, 'income', ?, ?, 'meta_ahorro_reembolso', ?)`,
      [refundAmount, cat.id, `Reembolso por borrar meta: ${goal.name}`, today]
    );
  });

  res.status(200).json({ message: 'Meta eliminada y saldo reembolsado', refunded: true });
}));

/**
 * POST /api/goals/:id/contribute
 * Aporta dinero a la meta: suma a current_amount y crea un gasto en la cuenta principal
 * bajo la categoría "Ahorro".
 */
app.post('/api/goals/:id/contribute', asyncHandler(async (req, res) => {
  const { amount } = req.body;
  const goalId = req.params.id;
  if (!amount || isNaN(amount) || Number(amount) <= 0) {
    return res.status(400).json({ error: 'Monto inválido' });
  }

  const amountCents = Math.round(Number(amount) * 100);
  const today = new Date().toISOString().split('T')[0];

  // Necesitamos el id de la categoría "Ahorro"
  const cat = await dbAsync.get("SELECT id FROM categories WHERE name = 'Ahorro'");
  if (!cat) return res.status(500).json({ error: 'Categoría Ahorro no encontrada' });

  // Obtener nombre de la meta para la descripción de la transacción
  const goal = await dbAsync.get('SELECT name FROM savings_goals WHERE id = ?', [goalId]);
  if (!goal) return res.status(404).json({ error: 'Meta no encontrada' });

  await dbAsync.withTransaction(async () => {
    // 1. Añadir a la meta (y desanclar automáticamente si se completa)
    await dbAsync.run(
      `UPDATE savings_goals
       SET current_amount = current_amount + ?,
           is_pinned = CASE WHEN (current_amount + ?) >= target_amount THEN 0 ELSE is_pinned END
       WHERE id = ?`,
      [amountCents, amountCents, goalId]
    );

    // 2. Crear gasto asociado
    await dbAsync.run(
      `INSERT INTO transactions (amount, type, category_id, description, tags, date)
       VALUES (?, 'expense', ?, ?, 'meta_ahorro', ?)`,
      [amountCents, cat.id, `Aporte a: ${goal.name}`, today]
    );
  });

  res.status(200).json({ message: 'Aporte realizado' });
}));

// =======================================================================
// Manejo de rutas no encontradas
// =======================================================================
app.use((req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada.' });
});

// =======================================================================
// Manejo centralizado de errores
// =======================================================================
/**
 * Último eslabón: cualquier error lanzado en un handler (incluido el JSON mal
 * formado que rechaza express.json) sale como JSON `{ error }` en vez del HTML
 * por defecto de Express, que el frontend no puede parsear.
 */
app.use((err, req, res, next) => {
  console.error(`❌ Error no manejado en ${req.method} ${req.originalUrl}:`, err);

  if (res.headersSent) {
    return next(err);
  }

  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'El cuerpo de la petición no es JSON válido.' });
  }

  const status = isConstraintError(err) ? 400 : err.status || 500;
  res.status(status).json({ error: err.message || 'Error interno del servidor.' });
});

// =======================================================================
// INICIO DEL SERVIDOR
// =======================================================================
// Sin estos listeners, un fallo asíncrono fuera de una ruta (por ejemplo en el
// backup con debounce) solo imprime un warning y deja el proceso en un estado
// desconocido.
process.on('unhandledRejection', (reason) => {
  console.error('❌ Promesa rechazada sin manejar:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('❌ Excepción no capturada, cerrando el proceso:', err);
  process.exit(1);
});

app.listen(PORT, () => {
  console.log(`✅ Backend corriendo en http://localhost:${PORT}`);
});
