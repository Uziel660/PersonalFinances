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

// 🔧 Antes esto se cargaba solo como efecto colateral de requerir
// ./driveBackup.js (que llama a dotenv.config() internamente). Se hace
// explícito aquí porque ahora JWT_SECRET (Paso 5) debe estar disponible
// para ./authMiddleware.js desde el primer require.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const express = require('express');
const { google } = require('googleapis');
const BankHarvester = require('./bankHarvester');

// Initialize harvester
const cors = require('cors');
const db = require('./database');
const { getFinancialProducts, cardBelongsToUser } = require('./financialProducts');
console.log("BASE DE DATOS EN USO:", require('path').resolve(__dirname, 'database.sqlite'));
const { backupDatabaseToDrive, getLastBackupStatus } = require('./driveBackup');
const { requireAuth, requireAdmin } = require('./authMiddleware');

// Initialize harvester
const harvester = new BankHarvester();
harvester.startPolling();

const app = express();
const PORT = process.env.PORT || 3001;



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
// Backup automático a Google Drive (cada 30 minutos)
// =======================================================================
const BACKUP_INTERVAL_MS = 30 * 60 * 1000; // 30 minutos

// Función conservada para compatibilidad en llamadas de rutas, pero inactiva
function scheduleBackup() {
  // Las llamadas en peticiones HTTP individuales no disparan backup instantáneo;
  // el respaldo se ejecuta periódicamente cada 30 minutos.
}

// Iniciar temporizador de 30 minutos para respaldo a Google Drive
setInterval(() => {
  console.log('⏰ Ejecutando backup automático programado (cada 30 minutos)...');
  backupDatabaseToDrive()
    .then(() => console.log('✅ Backup automático de 30 minutos completado.'))
    .catch((err) => {
      console.error('❌ Error en backup automático de 30 min:', err.message);
      if (err.response && err.response.data) {
        console.error('Detalles del error de Google Drive:', JSON.stringify(err.response.data, null, 2));
      }
    });
}, BACKUP_INTERVAL_MS);

// =======================================================================
// RUTAS: BACKUPS
// =======================================================================
// 🔧 (Checkpoint 8, implementation_plan_v2.md): estas rutas operan sobre
// el archivo .sqlite completo (no datos por usuario), así que se protegen
// como admin-only en vez de con el filtro por user_id del resto de rutas.
// El Dashboard ahora reenvía el header Authorization al hacer proxy hacia
// aquí (ver Dashboard/backend/server.js), y el frontend del Dashboard
// adjunta el JWT en la petición (ver backup-settings-card.tsx).

app.get('/api/backup/status', requireAuth, requireAdmin, (req, res) => {
  res.status(200).json(getLastBackupStatus());
});

app.post('/api/backup/run', requireAuth, requireAdmin, async (req, res) => {
  try {
    const result = await backupDatabaseToDrive();
    res.status(200).json({ message: 'Backup completado exitosamente', status: getLastBackupStatus() });
  } catch (error) {
    res.status(500).json({ error: 'Fallo al ejecutar backup: ' + error.message, status: getLastBackupStatus() });
  }
});

// -----------------------------------------------------------------------
// Harvester: disparo manual (admin-only)
// POST /api/harvester/run — ejecuta pollEmails() inmediatamente sin
// esperar el intervalo de 15 minutos.
// -----------------------------------------------------------------------
app.post('/api/harvester/run', requireAuth, requireAdmin, async (req, res) => {
  try {
    await harvester.pollEmails();
    res.status(200).json({ success: true, message: 'Harvester ejecutado. Revisión de emails de banco completada.' });
  } catch (error) {
    console.error('[Harvester manual trigger] Error:', error);
    res.status(500).json({ success: false, error: 'Error al ejecutar el harvester: ' + error.message });
  }
});

// =======================================================================
// Paso 5 (implementation_plan_v2.md): a partir de aquí, todas las rutas
// de datos (categorías, transacciones, suscripciones, metas, tags) exigen
// un JWT válido. req.user.sub es el id del usuario dueño de los datos.
// =======================================================================
app.use('/api/categories', requireAuth);
app.use('/api/transactions', requireAuth);
app.use('/api/subscriptions', requireAuth);
app.use('/api/goals', requireAuth);
app.use('/api/tags', requireAuth);
app.use('/api/summary', requireAuth);
app.use('/api/email-integrations', (req, res, next) => {
  if (req.originalUrl.includes('/callback')) {
    return next();
  }
  requireAuth(req, res, next);
});
app.use('/api/bank-cards', requireAuth);

// =======================================================================
// RUTAS: CATEGORIES
// =======================================================================

/**
 * GET /api/categories
 * Devuelve las categorías globales (user_id IS NULL, las 9 por defecto)
 * más las privadas del usuario autenticado (decisión de diseño del
 * Checkpoint 4: ver CAMBIOS_checkpoint4.md).
 */
app.get('/api/categories', (req, res) => {
  const sql = 'SELECT id, name, type, icon, budget_limit, user_id FROM categories WHERE user_id = ? OR user_id IS NULL ORDER BY name ASC;';

  db.all(sql, [req.user.sub], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.status(200).json(rows);
  });
});

/**
 * POST /api/categories
 * Crea una nueva categoría PRIVADA para el usuario autenticado (las únicas
 * categorías globales son las 9 sembradas al inicio, con user_id NULL).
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

  const finalIcon = icon || 'sparkles';
  const sql = 'INSERT INTO categories (name, type, icon, user_id) VALUES (?, ?, ?, ?);';

  db.run(sql, [name, type, finalIcon, req.user.sub], function (err) {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    // "this.lastID" contiene el id autogenerado por SQLite.
    res.status(201).json({ id: this.lastID, name, type, icon: finalIcon, user_id: req.user.sub });
  });
});

/**
 * DELETE /api/categories/:id
 * Elimina una categoría específica por su id. Solo se pueden borrar
 * categorías PRIVADAS propias; las 9 globales (user_id IS NULL) no se
 * pueden borrar desde aquí.
 * La restricción de llave foránea ON DELETE RESTRICT evita que se borre si tiene transacciones.
 */
app.delete('/api/categories/:id', (req, res) => {
  const { id } = req.params;

  const sql = 'DELETE FROM categories WHERE id = ? AND user_id = ?;';

  db.run(sql, [id, req.user.sub], function (err) {
    if (err) {
      if (err.message.includes('FOREIGN KEY constraint failed')) {
        return res.status(400).json({
          error: 'No se puede eliminar la categoría porque tiene transacciones asociadas.',
        });
      }
      return res.status(500).json({ error: err.message });
    }
    if (this.changes === 0) {
      return res.status(404).json({ error: `No existe una categoría propia con id ${id} (las categorías globales no se pueden eliminar).` });
    }
    res.status(200).json({ message: `Categoría ${id} eliminada correctamente.` });
  });
});

/**
 * PUT /api/categories/:id
 * Actualiza una categoría (específicamente su budget_limit).
 * Permitido sobre categorías globales o privadas propias (el límite de
 * presupuesto no es un dato sensible por sí solo).
 * Body esperado: { budget_limit: number | null }
 */
app.put('/api/categories/:id', (req, res) => {
  const { id } = req.params;
  const { name, budget_limit } = req.body;

  if (name !== undefined) {
    const checkSql = 'SELECT user_id FROM categories WHERE id = ?';
    db.get(checkSql, [id], (err, row) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!row) return res.status(404).json({ error: 'Categoría no encontrada.' });
      if (row.user_id === null) {
        return res.status(403).json({ error: 'No se pueden renombrar categorías globales.' });
      }
      if (row.user_id !== req.user.sub) {
        return res.status(403).json({ error: 'No tienes permiso para modificar esta categoría.' });
      }
      updateCategory(name, budget_limit);
    });
  } else {
    updateCategory(undefined, budget_limit);
  }

  function updateCategory(newName, newBudgetLimit) {
    const updates = [];
    const params = [];
    if (newName !== undefined) {
      updates.push('name = ?');
      params.push(newName.trim());
    }
    if (newBudgetLimit !== undefined) {
      const limitInCents = typeof newBudgetLimit === 'number' ? Math.round(newBudgetLimit * 100) : null;
      updates.push('budget_limit = ?');
      params.push(limitInCents);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No se enviaron campos para actualizar.' });
    }

    params.push(id);
    const userCond = newName !== undefined ? 'AND user_id = ?' : 'AND (user_id = ? OR user_id IS NULL)';
    params.push(req.user.sub);

    const sql = `UPDATE categories SET ${updates.join(', ')} WHERE id = ? ${userCond};`;
    db.run(sql, params, function (errUpdate) {
      if (errUpdate) return res.status(500).json({ error: errUpdate.message });
      res.status(200).json({ message: `Categoría ${id} actualizada correctamente.` });
    });
  }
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
    LEFT JOIN bank_cards bc ON bc.id = t.card_id
    WHERE t.user_id = ?
  `;
  const params = [req.user.sub];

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
          t.description, t.tags, t.date, t.card_id,
          c.id AS category_id, c.name AS category_name, c.icon AS category_icon,
          bc.bank_name AS card_name, bc.last_4_digits AS card_last_4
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
        t.description, t.tags, t.date, t.card_id,
        c.id AS category_id, c.name AS category_name, c.icon AS category_icon,
        bc.bank_name AS card_name, bc.last_4_digits AS card_last_4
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
    WHERE t.user_id = ?
  `;
  const params = [req.user.sub];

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
  const userId = req.user.sub;
  const targetMonth = req.query.month || new Date().toISOString().slice(0, 7);

  // 1. Balance general acumulado histórico (para el saldo disponible en la tarjeta principal)
  const cumulativeSql = `
    SELECT
      SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END) -
      SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END) AS net_balance
    FROM transactions
    WHERE user_id = ?;
  `;

  // 2. Ingresos y Gastos ESTRICTAMENTE DEL MES (mes actual o mes filtrado)
  const monthSql = `
    SELECT
      type,
      SUM(amount) AS total_cents
    FROM transactions
    WHERE user_id = ? AND strftime('%Y-%m', date) = ?
    GROUP BY type;
  `;

  db.get(cumulativeSql, [userId], (err, cumulativeRow) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }

    const cumulativeBalance = ((cumulativeRow && cumulativeRow.net_balance) || 0) / 100;

    db.all(monthSql, [userId, targetMonth], (err2, rows) => {
      if (err2) {
        return res.status(500).json({ error: err2.message });
      }

      const totals = { income: 0, expense: 0 };
      (rows || []).forEach((row) => {
        totals[row.type] = row.total_cents;
      });

      const monthIncome = totals.income / 100;
      const monthExpense = totals.expense / 100;

      return res.status(200).json({
        total_income: monthIncome,    // Ingresos estrictamente DEL MES
        total_expense: monthExpense,  // Gastos estrictamente DEL MES
        balance: cumulativeBalance,   // Balance general disponible
      });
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
    WHERE user_id = ?
    GROUP BY month
    ORDER BY month ASC;
  `;

  db.all(sql, [req.user.sub], (err, rows) => {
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
    WHERE date BETWEEN ? AND ? AND user_id = ?
    GROUP BY type;
  `;
  
  db.all(summarySql, [start, end, req.user.sub], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    
    const totals = { income: 0, expense: 0 };
    rows.forEach((r) => { totals[r.type] = r.total_cents; });

    const categorySql = `
      SELECT c.id, c.name, c.icon, c.budget_limit, SUM(t.amount) AS total_cents
      FROM transactions t
      INNER JOIN categories c ON c.id = t.category_id
      WHERE t.type = 'expense' AND t.date BETWEEN ? AND ? AND t.user_id = ?
      GROUP BY c.id
      ORDER BY total_cents DESC;
    `;

    db.all(categorySql, [start, end, req.user.sub], (errCat, catRows) => {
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
    WHERE t.type = 'expense' AND t.user_id = ?
  `;
  const params = [req.user.sub];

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
app.post('/api/transactions', async (req, res) => {
  const { amount, type, category_id, description, tags, date, card_id } = req.body;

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
  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    return res.status(400).json({ error: 'El monto debe ser un número mayor que cero.' });
  }
  const amountInCents = Math.round(numericAmount * 100);
  let cardId = null;
  if (card_id !== null && card_id !== undefined) {
    cardId = Number(card_id);
    if (!Number.isInteger(cardId) || cardId <= 0) {
      return res.status(400).json({ error: 'La tarjeta seleccionada no es válida.' });
    }
    try {
      if (!await cardBelongsToUser(db, cardId, req.user.sub)) {
        return res.status(400).json({ error: 'La tarjeta seleccionada no existe o no te pertenece.' });
      }
    } catch (error) {
      return res.status(500).json({ error: error.message });
    }
  }

  const sql = `
    INSERT INTO transactions (amount, type, category_id, description, tags, date, user_id, card_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?);
  `;

  db.run(sql, [amountInCents, type, category_id, description || null, tags || null, date, req.user.sub, cardId], function (err) {
    if (err) {
      // Error típico aquí: FOREIGN KEY constraint failed (category_id inexistente).
      return res.status(400).json({ error: err.message });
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
app.put('/api/transactions/:id', async (req, res) => {
  const { id } = req.params;
  const { amount, category_id, description, tags, date, card_id } = req.body;
  if (amount === undefined || !category_id || !date) {
    return res.status(400).json({ error: 'Campos requeridos faltantes.' });
  }

  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    return res.status(400).json({ error: 'El monto debe ser un número mayor que cero.' });
  }
  const amountInCents = Math.round(numericAmount * 100);
  let cardId = card_id;
  if (card_id !== undefined && card_id !== null) {
    cardId = Number(card_id);
    if (!Number.isInteger(cardId) || cardId <= 0) {
      return res.status(400).json({ error: 'La tarjeta seleccionada no es válida.' });
    }
    try {
      if (!await cardBelongsToUser(db, cardId, req.user.sub)) {
        return res.status(400).json({ error: 'La tarjeta seleccionada no existe o no te pertenece.' });
      }
    } catch (error) {
      return res.status(500).json({ error: error.message });
    }
  }
  // card_id: número (tarjeta existente) o null (desvincular). Si viene undefined
  // (cargas viejas del frontend que no envían el campo) se preserva el valor actual.
  const sql = `
    UPDATE transactions
    SET amount = ?, category_id = ?, description = ?, tags = ?, date = ?,
        card_id = ${card_id === undefined ? 'card_id' : '?'}
    WHERE id = ? AND user_id = ?;
  `;

  const params = [amountInCents, category_id, description || null, tags || null, date];
  if (card_id !== undefined) params.push(cardId);
  params.push(id, req.user.sub);

  db.run(sql, params, function (err) {
    if (err) return res.status(500).json({ error: err.message });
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
  const sql = 'SELECT tags FROM transactions WHERE tags IS NOT NULL AND tags != "" AND user_id = ?;';
  db.all(sql, [req.user.sub], (err, rows) => {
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

  const sql = 'DELETE FROM transactions WHERE id = ? AND user_id = ?;';

  db.run(sql, [id, req.user.sub], function (err) {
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
    WHERE s.user_id = ?
    ORDER BY s.next_date ASC;
  `;
  db.all(sql, [req.user.sub], (err, rows) => {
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
    INSERT INTO subscriptions (name, amount, type, category_id, frequency, next_date, user_id)
    VALUES (?, ?, ?, ?, ?, ?, ?);
  `;
  db.run(sql, [name, amountInCents, type, category_id, frequency, next_date, req.user.sub], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.status(201).json({ id: this.lastID });
  });
});

/**
 * PUT /api/subscriptions/:id
 * Actualiza una suscripción (toggle active).
 */
app.put('/api/subscriptions/:id', (req, res) => {
  const { active } = req.body;
  const sql = 'UPDATE subscriptions SET active = ? WHERE id = ? AND user_id = ?;';
  db.run(sql, [active ? 1 : 0, req.params.id, req.user.sub], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.status(200).json({ message: 'Actualizado' });
  });
});

/**
 * DELETE /api/subscriptions/:id
 * Elimina una suscripción.
 */
app.delete('/api/subscriptions/:id', (req, res) => {
  const sql = 'DELETE FROM subscriptions WHERE id = ? AND user_id = ?;';
  db.run(sql, [req.params.id, req.user.sub], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.status(200).json({ message: 'Eliminado' });
  });
});

/**
 * POST /api/subscriptions/process
 * Procesa las suscripciones pendientes y genera transacciones.
 */
app.post('/api/subscriptions/process', (req, res) => {
  const today = new Date().toISOString().split('T')[0];
  
  const selectSql = 'SELECT * FROM subscriptions WHERE active = 1 AND next_date <= ? AND user_id = ?;';
  db.all(selectSql, [today, req.user.sub], (err, subs) => {
    if (err) return res.status(500).json({ error: err.message });
    if (subs.length === 0) return res.status(200).json({ processed: 0 });

    let processedCount = 0;
    let errors = [];

    subs.forEach(sub => {
      // Create transaction
      const txSql = `
        INSERT INTO transactions (amount, type, category_id, description, tags, date, user_id)
        VALUES (?, ?, ?, ?, ?, ?, ?);
      `;
      const desc = `${sub.name} (Auto)`;
      const tags = 'suscripcion';
      
      db.run(txSql, [sub.amount, sub.type, sub.category_id, desc, tags, sub.next_date, req.user.sub], (txErr) => {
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
          
          const updateSql = 'UPDATE subscriptions SET next_date = ? WHERE id = ? AND user_id = ?;';
          db.run(updateSql, [newNextDate, sub.id, req.user.sub], (updateErr) => {
            if (updateErr) {
              console.error(`[CRÍTICO] Fallo al actualizar next_date de la suscripción ${sub.id}:`, updateErr.message);
            }
          });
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
  const sql = 'SELECT * FROM savings_goals WHERE user_id = ? ORDER BY deadline ASC;';
  db.all(sql, [req.user.sub], (err, rows) => {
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

  const targetCents = Math.round(Number(target_amount) * 100);
  const sql = 'INSERT INTO savings_goals (name, target_amount, icon, deadline, user_id) VALUES (?, ?, ?, ?, ?)';
  db.run(sql, [name, targetCents, icon || null, deadline || null, req.user.sub], function(err) {
    if (err) return res.status(500).json({ error: err.message });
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

  const sql = 'UPDATE savings_goals SET is_pinned = ? WHERE id = ? AND user_id = ?';
  db.run(sql, [is_pinned ? 1 : 0, goalId, req.user.sub], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.status(200).json({ message: 'Meta actualizada' });
  });
});

/**
 * DELETE /api/goals/:id
 * Borra una meta de ahorro. Si tiene dinero acumulado, lo devuelve al balance como "income".
 */
app.delete('/api/goals/:id', (req, res) => {
  const goalId = req.params.id;

  db.get('SELECT name, current_amount FROM savings_goals WHERE id = ? AND user_id = ?', [goalId, req.user.sub], (err, goal) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!goal) return res.status(404).json({ error: 'Meta no encontrada' });

    const refundAmount = goal.current_amount;

    if (refundAmount > 0) {
      db.get("SELECT id FROM categories WHERE name = 'Ahorro' AND (user_id IS NULL OR user_id = ?)", [req.user.sub], (errCat, cat) => {
        if (errCat || !cat) {
          return res.status(500).json({ error: 'Categoría Ahorro no encontrada para reembolso' });
        }
        
        const categoryId = cat.id;
        const today = new Date().toISOString().split('T')[0];

        db.run('BEGIN TRANSACTION');

        db.run('DELETE FROM savings_goals WHERE id = ? AND user_id = ?', [goalId, req.user.sub], (err3) => {
          if (err3) {
            db.run('ROLLBACK');
            return res.status(500).json({ error: err3.message });
          }

          const txSql = `
            INSERT INTO transactions (amount, type, category_id, description, tags, date, user_id)
            VALUES (?, 'income', ?, ?, 'meta_ahorro_reembolso', ?, ?)
          `;
          const desc = `Reembolso por borrar meta: ${goal.name}`;
          db.run(txSql, [refundAmount, categoryId, desc, today, req.user.sub], (err4) => {
            if (err4) {
              db.run('ROLLBACK');
              return res.status(500).json({ error: err4.message });
            }

            db.run('COMMIT');
            res.status(200).json({ message: 'Meta eliminada y saldo reembolsado', refunded: true });
          });
        });
      });
    } else {
      db.run('DELETE FROM savings_goals WHERE id = ? AND user_id = ?', [goalId, req.user.sub], (err2) => {
        if (err2) return res.status(500).json({ error: err2.message });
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
  const goalId = req.params.id;
  if (!amount || Number(amount) <= 0) {
    return res.status(400).json({ error: 'Monto inválido' });
  }

  const amountCents = Math.round(Number(amount) * 100);
  const today = new Date().toISOString().split('T')[0];

  // Necesitamos el id de la categoría "Ahorro"
  db.get("SELECT id FROM categories WHERE name = 'Ahorro' AND (user_id IS NULL OR user_id = ?)", [req.user.sub], (err, cat) => {
    if (err || !cat) return res.status(500).json({ error: 'Categoría Ahorro no encontrada' });
    const categoryId = cat.id;

    // Obtener nombre de la meta para la descripción de la transacción
    db.get("SELECT name FROM savings_goals WHERE id = ? AND user_id = ?", [goalId, req.user.sub], (err2, goal) => {
      if (err2 || !goal) return res.status(404).json({ error: 'Meta no encontrada' });

      // Iniciar "transacción" manual en sqlite (muy básico)
      db.run('BEGIN TRANSACTION');

      // 1. Añadir a la meta (y desanclar automáticamente si se completa)
      const updateGoalSql = `
        UPDATE savings_goals 
        SET current_amount = current_amount + ?,
            is_pinned = CASE WHEN (current_amount + ?) >= target_amount THEN 0 ELSE is_pinned END
        WHERE id = ? AND user_id = ?
      `;
      db.run(updateGoalSql, [amountCents, amountCents, goalId, req.user.sub], (err3) => {
        if (err3) {
          db.run('ROLLBACK');
          return res.status(500).json({ error: err3.message });
        }

        // 2. Crear gasto asociado
        const txSql = `
          INSERT INTO transactions (amount, type, category_id, description, tags, date, user_id)
          VALUES (?, 'expense', ?, ?, 'meta_ahorro', ?, ?)
        `;
        const desc = `Aporte a: ${goal.name}`;
        db.run(txSql, [amountCents, categoryId, desc, today, req.user.sub], (err4) => {
          if (err4) {
            db.run('ROLLBACK');
            return res.status(500).json({ error: err4.message });
          }

          db.run('COMMIT');
          res.status(200).json({ message: 'Aporte realizado' });
        });
      });
    });
  });
});

// =======================================================================
// INTEGRACIONES DE CORREO (email_integrations)
// =======================================================================

/**
 * GET /api/email-integrations
 * Lista todas las integraciones de correo del usuario.
 */
app.get('/api/email-integrations', (req, res) => {
  const sql = `SELECT id, provider, email_address, status, created_at, updated_at
               FROM email_integrations
               WHERE user_id = ?
               ORDER BY created_at DESC`;
  db.all(sql, [req.user.sub], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows || []);
  });
});

/**
 * POST /api/email-integrations
 * Registra una nueva integración de correo (Gmail / Outlook).
 * Body: { provider: 'gmail'|'outlook', email_address: string }
 */
app.post('/api/email-integrations', (req, res) => {
  const { provider, email_address } = req.body;

  if (!provider || !email_address) {
    return res.status(400).json({ error: 'Los campos "provider" y "email_address" son obligatorios.' });
  }
  if (!['gmail', 'outlook'].includes(provider)) {
    return res.status(400).json({ error: 'El proveedor debe ser "gmail" o "outlook".' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email_address)) {
    return res.status(400).json({ error: 'Dirección de correo inválida.' });
  }

  // Verificar que no exista ya una integración para este correo del mismo usuario
  const checkSql = 'SELECT id FROM email_integrations WHERE email_address = ? AND user_id = ?';
  db.get(checkSql, [email_address, req.user.sub], (errCheck, existing) => {
    if (errCheck) return res.status(500).json({ error: errCheck.message });
    if (existing) {
      return res.status(409).json({ error: 'Ya existe una integración registrada para este correo.' });
    }

    const sql = `INSERT INTO email_integrations (user_id, provider, email_address, status)
                 VALUES (?, ?, ?, 'pending')`;
    db.run(sql, [req.user.sub, provider, email_address], function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.status(201).json({ id: this.lastID, provider, email_address, status: 'pending' });
    });
  });
});

/**
 * PUT /api/email-integrations/:id
 * Actualiza el estado de una integración (por ejemplo, marcar error tras fallar la conexión).
 */
app.put('/api/email-integrations/:id', (req, res) => {
  const { status } = req.body;
  const id = req.params.id;

  if (!status || !['active', 'error'].includes(status)) {
    return res.status(400).json({ error: 'El campo "status" debe ser "active" o "error".' });
  }

  const sql = 'UPDATE email_integrations SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?';
  db.run(sql, [status, id, req.user.sub], function (err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Integración no encontrada.' });
    res.json({ message: 'Integración actualizada.' });
  });
});

/**
 * DELETE /api/email-integrations/:id
 * Elimina una integración de correo.
 */
app.delete('/api/email-integrations/:id', (req, res) => {
  const id = req.params.id;
  const sql = 'DELETE FROM email_integrations WHERE id = ? AND user_id = ?';
  db.run(sql, [id, req.user.sub], function (err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Integración no encontrada.' });
    res.json({ message: 'Integración eliminada.' });
  });
});

/**
 * POST /api/email-integrations/:id/test
 * Prueba la conexión de una integración de correo verificando credenciales.
 * Simula una conexión IMAP/SMTP ligera para validar que el token OAuth funciona.
 */
app.post('/api/email-integrations/:id/test', (req, res) => {
  const id = req.params.id;

  const sql = 'SELECT id, provider, email_address, refresh_token, access_token FROM email_integrations WHERE id = ? AND user_id = ?';
  db.get(sql, [id, req.user.sub], async (err, integration) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!integration) return res.status(404).json({ error: 'Integración no encontrada.' });

    // Si no hay refresh_token, no se puede probar la conexión
    if (!integration.refresh_token) {
      return res.status(400).json({ error: 'La integración no tiene autorización OAuth.' });
    }

    // Probar integración de Outlook / Microsoft
    if (integration.provider === 'outlook') {
      try {
        const accessToken = await harvester.refreshOutlookToken(integration.refresh_token);
        const graphRes = await fetch('https://graph.microsoft.com/v1.0/me', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!graphRes.ok) throw new Error(`Microsoft Graph status: ${graphRes.status}`);

        db.run('UPDATE email_integrations SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
          ['active', id], () => {});
        return res.json({ success: true, message: 'Conexión exitosa con Microsoft Graph API.' });
      } catch (e) {
        db.run('UPDATE email_integrations SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
          ['error', id], () => {});
        return res.status(500).json({ error: `Error de conexión con Outlook: ${e.message}` });
      }
    }

    // Probar integración de Gmail API
    const { google } = require('googleapis');
    const oauth2Client = new google.auth.OAuth2(
      process.env.GOOGLE_CLIENT_ID,
      process.env.GOOGLE_CLIENT_SECRET,
      process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3001/api/email-integrations/auth/google/callback'
    );
    oauth2Client.setCredentials({ refresh_token: integration.refresh_token });

    const gmail = google.gmail({ version: 'v1', auth: oauth2Client });
    gmail.users.getProfile({ userId: 'me' })
      .then(() => {
        db.run('UPDATE email_integrations SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
          ['active', id], () => {});
        res.json({ success: true, message: 'Conexión exitosa con Gmail API.' });
      })
      .catch((e) => {
        db.run('UPDATE email_integrations SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
          ['error', id], () => {});
        res.status(500).json({ error: `Error de conexión: ${e.message}` });
      });
  });
});

/**
 * POST /api/email-integrations/:id/import
 * Dispara manualmente la recolección de emails (harvester) para esta integración.
 */
app.post('/api/email-integrations/:id/import', requireAuth, (req, res) => {
  const id = req.params.id;
  const sql = 'SELECT id, user_id, provider, email_address, refresh_token FROM email_integrations WHERE id = ? AND user_id = ?';
  db.get(sql, [id, req.user.sub], async (err, integration) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!integration) return res.status(404).json({ error: 'Integración no encontrada.' });
    if (!integration.refresh_token) {
      return res.status(400).json({ error: 'La integración no tiene autorización OAuth.' });
    }

    try {
      // Disparamos el polling específicamente para esta integración
      const newCount = await harvester.pollIntegration(integration);
      // Procesamos la cola inmediatamente en lugar de esperar 30s
      await harvester.processQueue();
      if (newCount > 0) {
        res.json({ success: true, message: `¡Éxito! Se encontraron y procesaron ${newCount} correo(s) nuevo(s).` });
      } else {
        res.json({ success: true, message: 'Búsqueda finalizada. No se encontraron correos nuevos que coincidan con la búsqueda.' });
      }
    } catch (e) {
      // A Graph API / $search query failure (e.g. 400 Bad Request) is a client-side
      // issue, not a server crash. Map it to 400 so the shield + frontend can surface
      // actionable feedback instead of a misleading 500.
      const isGraphError = /Graph API|400|Bad Request|Unable to parse/i.test(e.message);
      if (isGraphError) {
        return res.status(400).json({
          success: false,
          error: 'No se pudo consultar Outlook/Microsoft Graph.',
          details: { graph: e.message }
        });
      }
      res.status(500).json({ error: `Error al importar: ${e.message}` });
    }
  });
});

function getRedirectUri(req) {
  if (process.env.GOOGLE_REDIRECT_URI) return process.env.GOOGLE_REDIRECT_URI;
  const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.get('host') || `localhost:${PORT}`;
  return `${protocol}://${host}/api/email-integrations/auth/google/callback`;
}

// -----------------------------------------------------------------------
// OAuth2 Gmail Integration
// -----------------------------------------------------------------------

/**
 * GET /api/email-integrations/auth/google
 * Initiates OAuth2 flow with Google for Gmail read-only access.
 */
app.get('/api/email-integrations/auth/google', requireAuth, (req, res) => {
  const redirectUri = getRedirectUri(req);
  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    redirectUri
  );

  const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: ['https://www.googleapis.com/auth/gmail.readonly'],
    prompt: 'consent',
    state: req.user.sub  // Pass user_id securely through state param
  });

  res.json({ authUrl });
});

/**
 * GET /api/email-integrations/auth/google/callback
 * OAuth2 callback from Google. Exchanges code for tokens and stores them.
 */
app.get('/api/email-integrations/auth/google/callback', async (req, res) => {
  const { code, state: userId } = req.query;

  if (!code || !userId) {
    return res.status(400).json({ error: 'Missing authorization code or state.' });
  }

  const redirectUri = getRedirectUri(req);
  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    redirectUri
  );

  const renderResultHtml = (success, message) => `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>Autenticación con Google</title>
      <style>
        body { font-family: system-ui, sans-serif; display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100vh; margin: 0; background: #0f172a; color: #f8fafc; text-align: center; }
        .card { background: #1e293b; padding: 2rem; border-radius: 1rem; border: 1px solid #334155; max-width: 360px; }
        .icon { font-size: 3rem; margin-bottom: 1rem; }
        h2 { margin: 0 0 0.5rem 0; font-size: 1.25rem; }
        p { margin: 0; font-size: 0.875rem; color: #94a3b8; }
      </style>
    </head>
    <body>
      <div class="card">
        <div class="icon">${success ? '✅' : '❌'}</div>
        <h2>${success ? '¡Conexión Exitosa!' : 'Error de Autenticación'}</h2>
        <p>${message}</p>
        <p style="margin-top: 1rem; font-size: 0.75rem;">Esta ventana se cerrará automáticamente...</p>
      </div>
      <script>
        setTimeout(() => { window.close(); }, 2000);
      </script>
    </body>
    </html>
  `;

  try {
    const { tokens } = await oauth2Client.getToken(code);
    const { access_token, refresh_token } = tokens;

    // Get user email from Gmail API
    oauth2Client.setCredentials({ access_token });
    const gmail = google.gmail({ version: 'v1', auth: oauth2Client });
    const profile = await gmail.users.getProfile({ userId: 'me' });
    const email_address = profile.data.emailAddress;

    // Upsert integration record
    const checkSql = 'SELECT id FROM email_integrations WHERE email_address = ? AND user_id = ?';
    db.get(checkSql, [email_address, userId], (errCheck, existing) => {
      if (errCheck) {
        console.error('OAuth callback error checking existing:', errCheck);
        return res.send(renderResultHtml(false, 'Error al consultar la base de datos.'));
      }

      if (existing) {
        // Update existing integration with new tokens
        const updateSql = `UPDATE email_integrations
                           SET access_token = ?, refresh_token = ?, status = 'active', updated_at = CURRENT_TIMESTAMP
                           WHERE id = ? AND user_id = ?`;
        db.run(updateSql, [access_token, refresh_token, existing.id, userId], (err) => {
          if (err) {
            console.error('OAuth callback error updating:', err);
            return res.send(renderResultHtml(false, 'Error al actualizar la integración.'));
          }
          res.send(renderResultHtml(true, `Cuenta ${email_address} vinculada correctamente.`));
        });
      } else {
        // Create new integration
        const insertSql = `INSERT INTO email_integrations (user_id, provider, email_address, access_token, refresh_token, status)
                           VALUES (?, 'gmail', ?, ?, ?, 'active')`;
        db.run(insertSql, [userId, email_address, access_token, refresh_token], function (err) {
          if (err) {
            console.error('OAuth callback error inserting:', err);
            return res.send(renderResultHtml(false, 'Error al guardar la integración.'));
          }
          res.send(renderResultHtml(true, `Cuenta ${email_address} vinculada correctamente.`));
        });
      }
    });
  } catch (error) {
    console.error('OAuth callback error:', error);
    res.send(renderResultHtml(false, error.message || 'Fallo en la autenticación.'));
  }
});

// -----------------------------------------------------------------------
// OAuth2 Outlook / Microsoft Integration (MSAL)
// -----------------------------------------------------------------------

function getOutlookRedirectUri(req) {
  if (process.env.MICROSOFT_REDIRECT_URI) return process.env.MICROSOFT_REDIRECT_URI;
  const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.get('host') || `localhost:${PORT}`;
  return `${protocol}://${host}/api/email-integrations/auth/outlook/callback`;
}

/**
 * GET /api/email-integrations/auth/outlook
 * Initiates OAuth2 flow with Microsoft using MSAL.
 */
app.get('/api/email-integrations/auth/outlook', requireAuth, (req, res) => {
  const msal = require('@azure/msal-node');

  const redirectUri = getOutlookRedirectUri(req);

  const msalConfig = {
    auth: {
      clientId: process.env.MICROSOFT_CLIENT_ID,
      authority: `https://login.microsoftonline.com/${process.env.MICROSOFT_TENANT_ID || 'common'}`,
      clientSecret: process.env.MICROSOFT_CLIENT_SECRET,
    },
  };

  const pca = new msal.ConfidentialClientApplication(msalConfig);

  const authUrlParameters = {
    scopes: ['User.Read', 'Mail.Read', 'offline_access'],
    redirectUri,
    state: req.user.sub,
    prompt: 'consent',
  };

  pca.getAuthCodeUrl(authUrlParameters)
    .then((authUrl) => res.json({ authUrl }))
    .catch((error) => {
      console.error('MSAL auth URL error:', error);
      res.status(500).json({ error: 'Error al generar URL de autenticación de Microsoft.' });
    });
});

/**
 * GET /api/email-integrations/auth/outlook/callback
 * OAuth2 callback from Microsoft. Exchanges code for tokens and stores them.
 */
app.get('/api/email-integrations/auth/outlook/callback', async (req, res) => {
  const { code, state: userId } = req.query;

  if (!code || !userId) {
    return res.status(400).json({ error: 'Missing authorization code or state.' });
  }

  const redirectUri = getOutlookRedirectUri(req);
  const msal = require('@azure/msal-node');

  const msalConfig = {
    auth: {
      clientId: process.env.MICROSOFT_CLIENT_ID,
      authority: `https://login.microsoftonline.com/${process.env.MICROSOFT_TENANT_ID || 'common'}`,
      clientSecret: process.env.MICROSOFT_CLIENT_SECRET,
    },
  };

  const pca = new msal.ConfidentialClientApplication(msalConfig);

  const renderResultHtml = (success, message) => `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>Autenticación con Microsoft</title>
      <style>
        body { font-family: system-ui, sans-serif; display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100vh; margin: 0; background: #0f172a; color: #f8fafc; text-align: center; }
        .card { background: #1e293b; padding: 2rem; border-radius: 1rem; border: 1px solid #334155; max-width: 360px; }
        .icon { font-size: 3rem; margin-bottom: 1rem; }
        h2 { margin: 0 0 0.5rem 0; font-size: 1.25rem; }
        p { margin: 0; font-size: 0.875rem; color: #94a3b8; }
      </style>
    </head>
    <body>
      <div class="card">
        <div class="icon">${success ? '✅' : '❌'}</div>
        <h2>${success ? '¡Conexión Exitosa!' : 'Error de Autenticación'}</h2>
        <p>${message}</p>
        <p style="margin-top: 1rem; font-size: 0.75rem;">Esta ventana se cerrará automáticamente...</p>
      </div>
      <script>
        setTimeout(() => { window.close(); }, 2000);
      </script>
    </body>
    </html>
  `;

  try {
    const tokenRequest = {
      code,
      scopes: ['User.Read', 'Mail.Read', 'offline_access'],
      redirectUri,
    };

    const response = await pca.acquireTokenByCode(tokenRequest);
    const accessToken = response.accessToken;

    // Extract refreshToken from MSAL's internal TokenCache (MSAL AuthenticationResult omits refreshToken by design)
    let refreshToken = null;
    try {
      const cacheData = JSON.parse(pca.getTokenCache().serialize());
      const refreshTokenEntities = Object.values(cacheData.RefreshToken || {});
      if (refreshTokenEntities.length > 0) {
        refreshToken = refreshTokenEntities[0].secret;
      }
    } catch (cacheErr) {
      console.warn('Outlook OAuth: Failed to extract refreshToken from cache:', cacheErr.message);
    }

    // Get user email from Microsoft Graph API
    const graphRes = await fetch('https://graph.microsoft.com/v1.0/me', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!graphRes.ok) {
      throw new Error('No se pudo obtener el perfil de Microsoft Graph.');
    }

    const profile = await graphRes.json();
    const email_address = profile.mail || profile.userPrincipalName;

    if (!email_address) {
      throw new Error('No se pudo obtener el correo del perfil de Microsoft.');
    }

    // Upsert integration record (same pattern as Google)
    const checkSql = 'SELECT id FROM email_integrations WHERE email_address = ? AND user_id = ?';
    db.get(checkSql, [email_address, userId], (errCheck, existing) => {
      if (errCheck) {
        console.error('Outlook OAuth callback error checking existing:', errCheck);
        return res.send(renderResultHtml(false, 'Error al consultar la base de datos.'));
      }

      if (existing) {
        const updateSql = `UPDATE email_integrations
                           SET access_token = ?, refresh_token = ?, status = 'active', updated_at = CURRENT_TIMESTAMP
                           WHERE id = ? AND user_id = ?`;
        db.run(updateSql, [accessToken, refreshToken, existing.id, userId], (err) => {
          if (err) {
            console.error('Outlook OAuth callback error updating:', err);
            return res.send(renderResultHtml(false, 'Error al actualizar la integración.'));
          }
          res.send(renderResultHtml(true, `Cuenta ${email_address} vinculada correctamente.`));
        });
      } else {
        const insertSql = `INSERT INTO email_integrations (user_id, provider, email_address, access_token, refresh_token, status)
                           VALUES (?, 'outlook', ?, ?, ?, 'active')`;
        db.run(insertSql, [userId, email_address, accessToken, refreshToken], function (err) {
          if (err) {
            console.error('Outlook OAuth callback error inserting:', err);
            return res.send(renderResultHtml(false, 'Error al guardar la integración.'));
          }
          res.send(renderResultHtml(true, `Cuenta ${email_address} vinculada correctamente.`));
        });
      }
    });
  } catch (error) {
    console.error('Outlook OAuth callback error:', error);
    res.send(renderResultHtml(false, error.message || 'Fallo en la autenticación.'));
  }
});

// =======================================================================
// TARJETAS BANCARIAS (bank_cards)
// =======================================================================

/**
 * GET /api/bank-cards
 * Lista todas las tarjetas registradas del usuario.
 */
app.get('/api/bank-cards', (req, res) => {
  getFinancialProducts(db, req.user.sub)
    .then((products) => res.json(products))
    .catch((error) => res.status(500).json({ error: error.message }));
});

/**
 * POST /api/bank-cards
 * Registra una nueva tarjeta bancaria.
 * Body: { bank_name: string, last_4_digits: string, card_type?: 'debit'|'credit' }
 */
app.post('/api/bank-cards', (req, res) => {
  const { bank_name, last_4_digits, card_type, initial_balance, product_name, currency, credit_limit, brand } = req.body;

  if (!bank_name || !last_4_digits) {
    return res.status(400).json({ error: 'Los campos "bank_name" y "last_4_digits" son obligatorios.' });
  }
  if (!/^\d{4}$/.test(last_4_digits)) {
    return res.status(400).json({ error: '"last_4_digits" debe contener exactamente 4 dígitos.' });
  }
  if (card_type && !['debit', 'credit', 'savings'].includes(card_type)) {
    return res.status(400).json({ error: '"card_type" debe ser "debit", "credit" o "savings".' });
  }
  if (currency !== undefined && (typeof currency !== 'string' || currency.trim().length === 0)) {
    return res.status(400).json({ error: '"currency" debe ser un texto no vacío.' });
  }
  if (credit_limit !== undefined && (!Number.isFinite(Number(credit_limit)) || Number(credit_limit) < 0)) {
    return res.status(400).json({ error: '"credit_limit" debe ser un número mayor o igual a cero.' });
  }

  const type = card_type || 'debit';
  const balanceCents = initial_balance ? Math.round(Number(initial_balance) * 100) : 0;
  const creditLimitCents = credit_limit === undefined || credit_limit === null ? null : Math.round(Number(credit_limit) * 100);

  const sql = `INSERT INTO bank_cards (user_id, bank_name, last_4_digits, card_type, initial_balance, product_name, currency, credit_limit, brand)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`;
  db.run(sql, [req.user.sub, bank_name.trim(), last_4_digits, type, balanceCents, product_name?.trim() || null, currency?.trim() || 'RD$', creditLimitCents, brand?.trim() || 'N/A'], function (err) {
    if (err) return res.status(500).json({ error: err.message });
    res.status(201).json({ id: this.lastID, bank_name: bank_name.trim(), last_4_digits, card_type: type, initial_balance: balanceCents, product_name: product_name?.trim() || null, currency: currency?.trim() || 'RD$', credit_limit: creditLimitCents, brand: brand?.trim() || 'N/A', balance: balanceCents });
  });
});

/**
 * PUT /api/bank-cards/:id
 * Edita una tarjeta bancaria registrada.
 */
app.put('/api/bank-cards/:id', (req, res) => {
  const { id } = req.params;
  const { bank_name, last_4_digits, card_type, initial_balance, product_name, currency, credit_limit, brand } = req.body;

  if (last_4_digits && !/^\d{4}$/.test(last_4_digits)) {
    return res.status(400).json({ error: '"last_4_digits" debe contener exactamente 4 dígitos.' });
  }
  if (card_type && !['debit', 'credit', 'savings'].includes(card_type)) {
    return res.status(400).json({ error: '"card_type" debe ser "debit", "credit" o "savings".' });
  }
  if (currency !== undefined && (typeof currency !== 'string' || currency.trim().length === 0)) {
    return res.status(400).json({ error: '"currency" debe ser un texto no vacío.' });
  }
  if (credit_limit !== undefined && (credit_limit !== null && (!Number.isFinite(Number(credit_limit)) || Number(credit_limit) < 0))) {
    return res.status(400).json({ error: '"credit_limit" debe ser un número mayor o igual a cero.' });
  }

  const updates = [];
  const params = [];

  if (bank_name !== undefined) {
    updates.push('bank_name = ?');
    params.push(bank_name.trim());
  }
  if (last_4_digits !== undefined) {
    updates.push('last_4_digits = ?');
    params.push(last_4_digits);
  }
  if (card_type !== undefined) {
    updates.push('card_type = ?');
    params.push(card_type);
  }
  if (initial_balance !== undefined) {
    updates.push('initial_balance = ?');
    params.push(Math.round(Number(initial_balance) * 100));
  }
  if (product_name !== undefined) {
    updates.push('product_name = ?');
    params.push(product_name?.trim() || null);
  }
  if (currency !== undefined) {
    updates.push('currency = ?');
    params.push(currency.trim());
  }
  if (credit_limit !== undefined) {
    updates.push('credit_limit = ?');
    params.push(credit_limit === null ? null : Math.round(Number(credit_limit) * 100));
  }
  if (brand !== undefined) {
    updates.push('brand = ?');
    params.push(brand?.trim() || 'N/A');
  }

  if (updates.length === 0) {
    return res.status(400).json({ error: 'No hay datos para actualizar.' });
  }

  params.push(id, req.user.sub);
  const sql = `UPDATE bank_cards SET ${updates.join(', ')} WHERE id = ? AND user_id = ?`;

  db.run(sql, params, function (err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Tarjeta no encontrada.' });
    res.json({ message: 'Tarjeta actualizada correctamente.' });
  });
});

/**
 * DELETE /api/bank-cards/:id
 * Elimina una tarjeta bancaria registrada.
 */
app.delete('/api/bank-cards/:id', (req, res) => {
  const id = req.params.id;
  const sql = 'DELETE FROM bank_cards WHERE id = ? AND user_id = ?';
  db.run(sql, [id, req.user.sub], function (err) {
    if (err) {
      if (err.message.includes('FOREIGN KEY constraint failed')) {
        return res.status(400).json({
          error: 'No se puede eliminar la tarjeta porque tiene transacciones asociadas. Elimina o desvincula esas transacciones primero.',
        });
      }
      return res.status(500).json({ error: err.message });
    }
    if (this.changes === 0) return res.status(404).json({ error: 'Tarjeta no encontrada.' });
    res.json({ message: 'Tarjeta eliminada.' });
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
const { startServer } = require('./httpsServer');
startServer(app, PORT, 'Finanzas');

// También arranca un servidor HTTP plano en el puerto interno 3009
// para que los Route Handlers de Next.js (SSR) puedan hacer fetch
// sin problemas de TLS. Solo escucha en loopback (no expuesto a red).
const http = require('http');
const INTERNAL_PORT = process.env.INTERNAL_PORT || 3009;
http.createServer(app).listen(INTERNAL_PORT, '127.0.0.1', () => {
  console.log(`🔧 [Finanzas] HTTP interno corriendo en http://127.0.0.1:${INTERNAL_PORT} (solo SSR)`);
});
