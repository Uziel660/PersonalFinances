/**
 * authMiddleware.js
 * -----------------------------------------------------------------------
 * Middleware JWT para el backend de Finanzas. Verifica el token emitido por
 * el Dashboard (Paso 2 de implementation_plan_v2.md) y adjunta
 * `req.user = { sub, username, role, name }` a la petición.
 *
 * `req.user.sub` es el id del usuario dueño de los datos: se usa en todas
 * las consultas SQL de este backend para filtrar por `user_id` (Paso 5).
 *
 * ⚠️ JWT_SECRET debe ser EXACTAMENTE igual al configurado en
 * Dashboard/backend/.env, o la verificación de firma fallará aquí.
 * -----------------------------------------------------------------------
 */

const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
  throw new Error(
    '[Finanzas] JWT_SECRET es obligatorio. Configura el mismo secreto fuerte en los 4 backends.'
  );
}

const EFFECTIVE_SECRET = JWT_SECRET;

/**
 * Middleware Express: exige un JWT válido en `Authorization: Bearer <token>`.
 */
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const hubDbPath = path.resolve(__dirname, '../../Dashboard/backend/database.sqlite');
const hubDb = new sqlite3.Database(hubDbPath, sqlite3.OPEN_READONLY);

function requireAuth(req, res, next) {
  const header = req.headers['authorization'] || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Token de autenticación faltante.' });
  }

  const secret = process.env.JWT_SECRET || EFFECTIVE_SECRET;

  try {
    req.user = jwt.verify(token, secret);
    
    // Verificar contra la lista negra global del Dashboard
    hubDb.get('SELECT token FROM token_blacklist WHERE token = ?', [token], (err, row) => {
      if (row) {
        return res.status(401).json({ error: 'Sesión terminada (token revocado).' });
      }
      next();
    });
  } catch (err) {
    return res.status(401).json({ error: 'Token inválido o expirado.' });
  }
}

/**
 * Middleware Express: exige que el usuario autenticado tenga rol 'admin'.
 * Debe usarse DESPUÉS de requireAuth (necesita `req.user` ya adjuntado).
 * Usado para proteger operaciones sensibles como el backup manual a
 * Google Drive (Paso 5, implementation_plan_v2.md — ver CAMBIOS_checkpoint8.md).
 */
function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Requiere rol de administrador.' });
  }
  next();
}

module.exports = { requireAuth, requireAdmin };
