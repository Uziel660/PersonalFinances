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

const app = express();
const PORT = process.env.PORT || 3000;

// La API no tiene usuarios ni sesiones: solo debe ser accesible desde la
// propia máquina. Escuchar en 0.0.0.0 expondría todas las finanzas (y el
// endpoint de backup) a cualquiera en la red local.
const HOST = process.env.HOST || '127.0.0.1';

// Orígenes permitidos para el navegador. Por defecto solo el frontend local;
// se puede ampliar con ALLOWED_ORIGINS="http://mi-host:3001,...".
const DEFAULT_ALLOWED_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:3001',
  'http://127.0.0.1:3001',
  'http://localhost:3002',
  'http://127.0.0.1:3002',
];
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);
const allowedOrigins = ALLOWED_ORIGINS.length > 0 ? ALLOWED_ORIGINS : DEFAULT_ALLOWED_ORIGINS;

// Token compartido opcional: si se define API_TOKEN, toda petición debe
// incluir la cabecera `x-api-token`. Permite proteger la API cuando se
// expone fuera de localhost (por ejemplo mediante un túnel).
const API_TOKEN = process.env.API_TOKEN || null;

// ---------------------------------------------------------------------
// Middlewares globales
// ---------------------------------------------------------------------
app.use(cors({
  origin: (origin, callback) => {
    // Sin cabecera Origin (curl, el proxy del frontend en Next) o en la lista.
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(null, false);
  },
  methods: ['GET', 'POST', 'DELETE', 'PUT'],
  allowedHeaders: ['Content-Type', 'x-api-token'],
}));
app.use(express.json({ limit: '100kb' }));  // Parsea bodies JSON entrantes.

if (API_TOKEN) {
  app.use((req, res, next) => {
    if (req.get('x-api-token') !== API_TOKEN) {
      return res.status(401).json({ error: 'No autorizado.' });
    }
    next();
  });
}

// ---------------------------------------------------------------------
// Helpers de validación / respuesta
// ---------------------------------------------------------------------

/**
 * Registra el error real en el log del servidor y responde con un mensaje
 * genérico: los mensajes de SQLite filtran rutas de archivos y detalles del
 * esquema al cliente.
 */
function sendServerError(res, err, message = 'Error interno del servidor.') {
  console.error('❌', message, err);
  return res.status(500).json({ error: message });
}

/** Devuelve el id como entero positivo, o null si no es válido. */
function parseId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_PAGE_SIZE = 200;
const MAX_TEXT_LENGTH = 500;

/** true si `value` es un string no vacío y de longitud razonable. */
function isValidText(value, { maxLength = MAX_TEXT_LENGTH } = {}) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLength;
}

/** true si `value` es un monto numérico finito y positivo. */
function isValidAmount(value) {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 && amount <= 1e12;
}

/**
 * Serializa un valor como campo CSV: siempre entrecomillado y con las comillas
 * internas duplicadas. Los valores que empiezan con =, +, -, @, TAB o CR se
 * prefijan con una comilla simple para que Excel/Sheets no los interprete como
 * fórmulas (CSV injection).
 */
function csvField(value) {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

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
    console.error('❌ Fallo al ejecutar backup:', error);
    res.status(500).json({ error: 'Fallo al ejecutar backup.', status: getLastBackupStatus() });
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
      return sendServerError(res, err);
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

  if (!isValidText(name, { maxLength: 100 })) {
    return res.status(400).json({ error: 'El campo "name" es obligatorio (texto, máx. 100 caracteres).' });
  }
  if (!['income', 'expense'].includes(type)) {
    return res.status(400).json({ error: 'El campo "type" debe ser "income" o "expense".' });
  }
  if (icon !== undefined && icon !== null && !isValidText(icon, { maxLength: 50 })) {
    return res.status(400).json({ error: 'El campo "icon" debe ser texto de máx. 50 caracteres.' });
  }

  const sql = 'INSERT INTO categories (name, type, icon) VALUES (?, ?, ?);';

  db.run(sql, [name.trim(), type, icon || null], function (err) {
    if (err) {
      return sendServerError(res, err);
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
  const id = parseId(req.params.id);
  if (id === null) {
    return res.status(400).json({ error: 'El id debe ser un entero positivo.' });
  }

  const sql = 'DELETE FROM categories WHERE id = ?;';

  db.run(sql, [id], function (err) {
    if (err) {
      if (err.message.includes('FOREIGN KEY constraint failed')) {
        return res.status(400).json({
          error: 'No se puede eliminar la categoría porque tiene transacciones asociadas.',
        });
      }
      return sendServerError(res, err);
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
  const id = parseId(req.params.id);
  if (id === null) {
    return res.status(400).json({ error: 'El id debe ser un entero positivo.' });
  }
  const { budget_limit } = req.body;

  if (budget_limit !== null && budget_limit !== undefined) {
    if (typeof budget_limit !== 'number' || !Number.isFinite(budget_limit) || budget_limit < 0) {
      return res.status(400).json({ error: 'El campo "budget_limit" debe ser un número >= 0 o null.' });
    }
  }

  // Convert to cents if it's a number, otherwise null
  const limitInCents = typeof budget_limit === 'number' ? Math.round(budget_limit * 100) : null;

  const sql = 'UPDATE categories SET budget_limit = ? WHERE id = ?;';

  db.run(sql, [limitInCents, id], function (err) {
    if (err) {
      return sendServerError(res, err);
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
    const pageNum = parseId(page);
    const limitNum = parseId(limit);
    if (pageNum === null || limitNum === null) {
      return res.status(400).json({ error: '"page" y "limit" deben ser enteros positivos.' });
    }
    // Techo en el tamaño de página: un `limit` arbitrario permite pedir la
    // base de datos completa en una sola respuesta.
    const pageSize = Math.min(limitNum, MAX_PAGE_SIZE);
    const offsetNum = (pageNum - 1) * pageSize;

    // Get total count first
    const countSql = `SELECT COUNT(*) as count ${baseSql}`;
    db.get(countSql, params, (errCount, rowCount) => {
      if (errCount) return sendServerError(res, errCount);

      let dataSql = `
        SELECT
          t.id, t.amount, (t.amount / 100.0) AS amount_decimal, t.type,
          t.description, t.tags, t.date,
          c.id AS category_id, c.name AS category_name, c.icon AS category_icon
        ${baseSql}
        ORDER BY t.date DESC, t.id DESC
        LIMIT ? OFFSET ?;
      `;
      const dataParams = [...params, pageSize, offsetNum];

      db.all(dataSql, dataParams, (errData, rows) => {
        if (errData) return sendServerError(res, errData);
        res.status(200).json({
          data: rows,
          total: rowCount.count,
          page: pageNum,
          totalPages: Math.ceil(rowCount.count / pageSize)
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
      if (err) return sendServerError(res, err);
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
      return sendServerError(res, err);
    }

    const csvLines = [];
    // Header
    csvLines.push('Fecha,Descripción,Etiquetas,Categoría,Tipo,Monto');
    
    rows.forEach(row => {
      const typeStr = row.type === 'income' ? 'Ingreso' : 'Gasto';
      csvLines.push([
        row.date,
        row.description,
        row.tags,
        row.category_name,
        typeStr,
        row.amount_decimal,
      ].map(csvField).join(','));
    });

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="transacciones.csv"');
    res.status(200).send(csvLines.join('\r\n'));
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
      return sendServerError(res, err);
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
      return sendServerError(res, err);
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
  if (typeof start !== 'string' || typeof end !== 'string' || !DATE_RE.test(start) || !DATE_RE.test(end)) {
    return res.status(400).json({ error: 'start y end requeridos (YYYY-MM-DD).' });
  }

  const summarySql = `
    SELECT type, SUM(amount) AS total_cents
    FROM transactions
    WHERE date BETWEEN ? AND ?
    GROUP BY type;
  `;
  
  db.all(summarySql, [start, end], (err, rows) => {
    if (err) return sendServerError(res, err);
    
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
      if (errCat) return sendServerError(res, errCat);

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

  if (year !== undefined && !/^\d{4}$/.test(String(year))) {
    return res.status(400).json({ error: 'El parámetro "year" debe tener formato YYYY.' });
  }
  if (month !== undefined && !/^\d{2}$/.test(String(month))) {
    return res.status(400).json({ error: 'El parámetro "month" debe tener formato MM.' });
  }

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
      return sendServerError(res, err);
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
  if (!isValidAmount(amount)) {
    return res.status(400).json({ error: 'El campo "amount" debe ser un número mayor a 0.' });
  }
  if (parseId(category_id) === null) {
    return res.status(400).json({ error: 'El campo "category_id" debe ser un entero positivo.' });
  }
  if (typeof date !== 'string' || !DATE_RE.test(date)) {
    return res.status(400).json({ error: 'El campo "date" debe tener formato YYYY-MM-DD.' });
  }
  if (description !== undefined && description !== null && typeof description !== 'string') {
    return res.status(400).json({ error: 'El campo "description" debe ser texto.' });
  }
  if (tags !== undefined && tags !== null && typeof tags !== 'string') {
    return res.status(400).json({ error: 'El campo "tags" debe ser texto.' });
  }
  if ((description || '').length > MAX_TEXT_LENGTH || (tags || '').length > MAX_TEXT_LENGTH) {
    return res.status(400).json({ error: `"description" y "tags" admiten máx. ${MAX_TEXT_LENGTH} caracteres.` });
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
      console.error('❌ Error al crear transacción:', err);
      return res.status(400).json({ error: 'No se pudo crear la transacción; revisa los datos enviados.' });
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
  const id = parseId(req.params.id);
  if (id === null) {
    return res.status(400).json({ error: 'El id debe ser un entero positivo.' });
  }
  const { amount, category_id, description, tags, date } = req.body;
  if (amount === undefined || !category_id || !date) {
    return res.status(400).json({ error: 'Campos requeridos faltantes.' });
  }
  if (!isValidAmount(amount)) {
    return res.status(400).json({ error: 'El campo "amount" debe ser un número mayor a 0.' });
  }
  if (parseId(category_id) === null) {
    return res.status(400).json({ error: 'El campo "category_id" debe ser un entero positivo.' });
  }
  if (typeof date !== 'string' || !DATE_RE.test(date)) {
    return res.status(400).json({ error: 'El campo "date" debe tener formato YYYY-MM-DD.' });
  }
  if ((description || '').length > MAX_TEXT_LENGTH || (tags || '').length > MAX_TEXT_LENGTH) {
    return res.status(400).json({ error: `"description" y "tags" admiten máx. ${MAX_TEXT_LENGTH} caracteres.` });
  }

  const amountInCents = Math.round(Number(amount) * 100);
  const sql = `
    UPDATE transactions 
    SET amount = ?, category_id = ?, description = ?, tags = ?, date = ?
    WHERE id = ?;
  `;

  db.run(sql, [amountInCents, category_id, description || null, tags || null, date, id], function (err) {
    if (err) return sendServerError(res, err);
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
  const sql = "SELECT tags FROM transactions WHERE tags IS NOT NULL AND tags != '';";
  db.all(sql, [], (err, rows) => {
    if (err) return sendServerError(res, err);
    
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
  const id = parseId(req.params.id);
  if (id === null) {
    return res.status(400).json({ error: 'El id debe ser un entero positivo.' });
  }

  const sql = 'DELETE FROM transactions WHERE id = ?;';

  db.run(sql, [id], function (err) {
    if (err) {
      return sendServerError(res, err);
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
    if (err) return sendServerError(res, err);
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
  if (!isValidText(name, { maxLength: 100 })) {
    return res.status(400).json({ error: 'El campo "name" admite máx. 100 caracteres.' });
  }
  if (!isValidAmount(amount)) {
    return res.status(400).json({ error: 'El campo "amount" debe ser un número mayor a 0.' });
  }
  if (!['income', 'expense'].includes(type)) {
    return res.status(400).json({ error: 'El campo "type" debe ser "income" o "expense".' });
  }
  if (parseId(category_id) === null) {
    return res.status(400).json({ error: 'El campo "category_id" debe ser un entero positivo.' });
  }
  if (!['weekly', 'biweekly', 'monthly', 'yearly'].includes(frequency)) {
    return res.status(400).json({ error: 'El campo "frequency" debe ser weekly, biweekly, monthly o yearly.' });
  }
  if (typeof next_date !== 'string' || !DATE_RE.test(next_date)) {
    return res.status(400).json({ error: 'El campo "next_date" debe tener formato YYYY-MM-DD.' });
  }

  const amountInCents = Math.round(Number(amount) * 100);
  const sql = `
    INSERT INTO subscriptions (name, amount, type, category_id, frequency, next_date)
    VALUES (?, ?, ?, ?, ?, ?);
  `;
  db.run(sql, [name.trim(), amountInCents, type, category_id, frequency, next_date], function(err) {
    if (err) return sendServerError(res, err);
    res.status(201).json({ id: this.lastID });
  });
});

/**
 * PUT /api/subscriptions/:id
 * Actualiza una suscripción (toggle active).
 */
app.put('/api/subscriptions/:id', (req, res) => {
  const id = parseId(req.params.id);
  if (id === null) {
    return res.status(400).json({ error: 'El id debe ser un entero positivo.' });
  }
  const { active } = req.body;
  if (typeof active !== 'boolean' && active !== 0 && active !== 1) {
    return res.status(400).json({ error: 'El campo "active" debe ser booleano.' });
  }
  const sql = 'UPDATE subscriptions SET active = ? WHERE id = ?;';
  db.run(sql, [active ? 1 : 0, id], function(err) {
    if (err) return sendServerError(res, err);
    if (this.changes === 0) return res.status(404).json({ error: 'Suscripción no encontrada.' });
    res.status(200).json({ message: 'Actualizado' });
  });
});

/**
 * DELETE /api/subscriptions/:id
 * Elimina una suscripción.
 */
app.delete('/api/subscriptions/:id', (req, res) => {
  const id = parseId(req.params.id);
  if (id === null) {
    return res.status(400).json({ error: 'El id debe ser un entero positivo.' });
  }
  const sql = 'DELETE FROM subscriptions WHERE id = ?;';
  db.run(sql, [id], function(err) {
    if (err) return sendServerError(res, err);
    if (this.changes === 0) return res.status(404).json({ error: 'Suscripción no encontrada.' });
    res.status(200).json({ message: 'Eliminado' });
  });
});

/**
 * POST /api/subscriptions/process
 * Procesa las suscripciones pendientes y genera transacciones.
 */
app.post('/api/subscriptions/process', (req, res) => {
  const today = new Date().toISOString().split('T')[0];
  
  const selectSql = 'SELECT * FROM subscriptions WHERE active = 1 AND next_date <= ?;';
  db.all(selectSql, [today], (err, subs) => {
    if (err) return sendServerError(res, err);
    if (subs.length === 0) return res.status(200).json({ processed: 0 });

    let processedCount = 0;
    let errors = [];

    subs.forEach(sub => {
      // Create transaction
      const txSql = `
        INSERT INTO transactions (amount, type, category_id, description, tags, date)
        VALUES (?, ?, ?, ?, ?, ?);
      `;
      const desc = `${sub.name} (Auto)`;
      const tags = 'suscripcion';
      
      db.run(txSql, [sub.amount, sub.type, sub.category_id, desc, tags, sub.next_date], (txErr) => {
        if (txErr) {
          errors.push(txErr.message);
        } else {
          // Calculate next date
          const dateObj = new Date(sub.next_date);
          if (sub.frequency === 'monthly') dateObj.setMonth(dateObj.getMonth() + 1);
          else if (sub.frequency === 'yearly') dateObj.setFullYear(dateObj.getFullYear() + 1);
          else if (sub.frequency === 'weekly') dateObj.setDate(dateObj.getDate() + 7);
          else if (sub.frequency === 'biweekly') dateObj.setDate(dateObj.getDate() + 14);
          
          const newNextDate = dateObj.toISOString().split('T')[0];
          
          const updateSql = 'UPDATE subscriptions SET next_date = ? WHERE id = ?;';
          db.run(updateSql, [newNextDate, sub.id]);
          processedCount++;
        }
      });
    });

    // Wait a bit for callbacks to finish (quick and dirty since sqlite3 runs in series generally if not parallelized, 
    // but better to use promises in production. For this small app it's fine).
    setTimeout(() => {
      res.status(200).json({ processed: processedCount, errors });
    }, 500);
  });
});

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
    if (err) return sendServerError(res, err);
    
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
  if (!isValidText(name, { maxLength: 100 })) {
    return res.status(400).json({ error: 'El campo "name" admite máx. 100 caracteres.' });
  }
  if (!isValidAmount(target_amount)) {
    return res.status(400).json({ error: 'El campo "target_amount" debe ser un número mayor a 0.' });
  }
  if (icon !== undefined && icon !== null && !isValidText(icon, { maxLength: 50 })) {
    return res.status(400).json({ error: 'El campo "icon" debe ser texto de máx. 50 caracteres.' });
  }
  if (deadline !== undefined && deadline !== null && deadline !== '' && !DATE_RE.test(String(deadline))) {
    return res.status(400).json({ error: 'El campo "deadline" debe tener formato YYYY-MM-DD.' });
  }

  const targetCents = Math.round(Number(target_amount) * 100);
  const sql = 'INSERT INTO savings_goals (name, target_amount, icon, deadline) VALUES (?, ?, ?, ?)';
  db.run(sql, [name.trim(), targetCents, icon || null, deadline || null], function(err) {
    if (err) return sendServerError(res, err);
    res.status(201).json({ id: this.lastID });
  });
});

/**
 * PUT /api/goals/:id
 * Actualiza el estado de la meta (is_pinned)
 */
app.put('/api/goals/:id', (req, res) => {
  const { is_pinned } = req.body;
  const goalId = parseId(req.params.id);
  if (goalId === null) {
    return res.status(400).json({ error: 'El id debe ser un entero positivo.' });
  }

  if (typeof is_pinned !== 'boolean' && is_pinned !== 0 && is_pinned !== 1) {
    return res.status(400).json({ error: 'Campo is_pinned requerido (booleano)' });
  }

  const sql = 'UPDATE savings_goals SET is_pinned = ? WHERE id = ?';
  db.run(sql, [is_pinned ? 1 : 0, goalId], function(err) {
    if (err) return sendServerError(res, err);
    if (this.changes === 0) return res.status(404).json({ error: 'Meta no encontrada' });
    res.status(200).json({ message: 'Meta actualizada' });
  });
});

/**
 * DELETE /api/goals/:id
 * Borra una meta de ahorro. Si tiene dinero acumulado, lo devuelve al balance como "income".
 */
app.delete('/api/goals/:id', (req, res) => {
  const goalId = parseId(req.params.id);
  if (goalId === null) {
    return res.status(400).json({ error: 'El id debe ser un entero positivo.' });
  }

  db.get('SELECT name, current_amount FROM savings_goals WHERE id = ?', [goalId], (err, goal) => {
    if (err) return sendServerError(res, err);
    if (!goal) return res.status(404).json({ error: 'Meta no encontrada' });

    const refundAmount = goal.current_amount;

    if (refundAmount > 0) {
      db.get("SELECT id FROM categories WHERE name = 'Ahorro'", (errCat, cat) => {
        if (errCat || !cat) {
          return res.status(500).json({ error: 'Categoría Ahorro no encontrada para reembolso' });
        }
        
        const categoryId = cat.id;
        const today = new Date().toISOString().split('T')[0];

        db.run('BEGIN TRANSACTION');

        db.run('DELETE FROM savings_goals WHERE id = ?', [goalId], (err3) => {
          if (err3) {
            db.run('ROLLBACK');
            return sendServerError(res, err3);
          }

          const txSql = `
            INSERT INTO transactions (amount, type, category_id, description, tags, date)
            VALUES (?, 'income', ?, ?, 'meta_ahorro_reembolso', ?)
          `;
          const desc = `Reembolso por borrar meta: ${goal.name}`;
          db.run(txSql, [refundAmount, categoryId, desc, today], (err4) => {
            if (err4) {
              db.run('ROLLBACK');
              return sendServerError(res, err4);
            }

            db.run('COMMIT');
            res.status(200).json({ message: 'Meta eliminada y saldo reembolsado', refunded: true });
          });
        });
      });
    } else {
      db.run('DELETE FROM savings_goals WHERE id = ?', [goalId], (err2) => {
        if (err2) return sendServerError(res, err2);
        res.status(200).json({ message: 'Meta eliminada' });
      });
    }
  });
});

/**
 * POST /api/goals/:id/contribute
 * Aporta dinero a la meta: suma a current_amount y crea un gasto en la cuenta principal
 * bajo la categoría "Ahorro".
 */
app.post('/api/goals/:id/contribute', (req, res) => {
  const { amount } = req.body;
  const goalId = parseId(req.params.id);
  if (goalId === null) {
    return res.status(400).json({ error: 'El id debe ser un entero positivo.' });
  }
  if (!isValidAmount(amount)) {
    return res.status(400).json({ error: 'Monto inválido' });
  }

  const amountCents = Math.round(Number(amount) * 100);
  const today = new Date().toISOString().split('T')[0];

  // Necesitamos el id de la categoría "Ahorro"
  db.get("SELECT id FROM categories WHERE name = 'Ahorro'", (err, cat) => {
    if (err || !cat) return res.status(500).json({ error: 'Categoría Ahorro no encontrada' });
    const categoryId = cat.id;

    // Obtener nombre de la meta para la descripción de la transacción
    db.get("SELECT name FROM savings_goals WHERE id = ?", [goalId], (err2, goal) => {
      if (err2 || !goal) return res.status(404).json({ error: 'Meta no encontrada' });

      // Iniciar "transacción" manual en sqlite (muy básico)
      db.run('BEGIN TRANSACTION');

      // 1. Añadir a la meta (y desanclar automáticamente si se completa)
      const updateGoalSql = `
        UPDATE savings_goals 
        SET current_amount = current_amount + ?,
            is_pinned = CASE WHEN (current_amount + ?) >= target_amount THEN 0 ELSE is_pinned END
        WHERE id = ?
      `;
      db.run(updateGoalSql, [amountCents, amountCents, goalId], (err3) => {
        if (err3) {
          db.run('ROLLBACK');
          return sendServerError(res, err3);
        }

        // 2. Crear gasto asociado
        const txSql = `
          INSERT INTO transactions (amount, type, category_id, description, tags, date)
          VALUES (?, 'expense', ?, ?, 'meta_ahorro', ?)
        `;
        const desc = `Aporte a: ${goal.name}`;
        db.run(txSql, [amountCents, categoryId, desc, today], (err4) => {
          if (err4) {
            db.run('ROLLBACK');
            return sendServerError(res, err4);
          }

          db.run('COMMIT');
          res.status(200).json({ message: 'Aporte realizado' });
        });
      });
    });
  });
});

// =======================================================================
// Manejo de rutas no encontradas
// =======================================================================
app.use((req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada.' });
});

// =======================================================================
// INICIO DEL SERVIDOR
// =======================================================================
app.listen(PORT, HOST, () => {
  console.log(`✅ Backend corriendo en http://${HOST}:${PORT}`);
  if (HOST !== '127.0.0.1' && HOST !== 'localhost' && !API_TOKEN) {
    console.warn(
      '⚠  El backend escucha fuera de localhost sin API_TOKEN: cualquier equipo ' +
      'de la red puede leer y modificar tus finanzas.'
    );
  }
});
