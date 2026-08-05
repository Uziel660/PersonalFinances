/**
 * driveBackup.js
 * -----------------------------------------------------------------------
 * Módulo responsable de respaldar el archivo `database.sqlite` en una
 * carpeta específica de Google Drive, usando autenticación por
 * Service Account (sin intervención manual de login/OAuth).
 *
 * Flujo:
 *  1. Se autentica con las credenciales del Service Account (credentials.json).
 *  2. Busca si ya existe un archivo con el mismo nombre dentro de la
 *     carpeta de destino (DRIVE_FOLDER_ID).
 *     - Si existe -> lo SOBRESCRIBE (files.update), manteniendo el mismo
 *       fileId (así no acumulas copias infinitas en Drive).
 *     - Si no existe -> lo CREA (files.create) dentro de esa carpeta.
 *
 * Requisitos:
 *  - Archivo `credentials.json` en la raíz del proyecto (Service Account key).
 *  - La carpeta de Drive debe estar COMPARTIDA con el correo del
 *    Service Account (client_email dentro de credentials.json), con
 *    permiso de "Editor". De lo contrario dará error 403/404.
 * -----------------------------------------------------------------------
 */

const https = require('https');
const http = require('http');

// Workaround for Node.js 24.17.0 keepAlive bug: Re-create global agents with keepAlive disabled
https.globalAgent = new https.Agent({ keepAlive: false });
http.globalAgent = new http.Agent({ keepAlive: false });

// ES6 Monkeypatch to force keepAlive: false on all custom agents instantiated by any library
const OriginalHttpsAgent = https.Agent;
https.Agent = class extends OriginalHttpsAgent {
  constructor(opts) {
    if (opts) opts.keepAlive = false;
    super(opts);
  }
};

const OriginalHttpAgent = http.Agent;
http.Agent = class extends OriginalHttpAgent {
  constructor(opts) {
    if (opts) opts.keepAlive = false;
    super(opts);
  }
};

// 1. Cargamos las variables de entorno al inicio del archivo
require('dotenv').config();

const fs = require('fs');
const path = require('path');
const { google } = require('googleapis');

// ---------------------------------------------------------------------
// Configuración
// ---------------------------------------------------------------------
const KEY_FILE_PATH = path.join(__dirname, 'credentials.json');
const DB_FILE_PATH = path.join(__dirname, 'database.sqlite');
const DB_FILE_NAME = 'database.sqlite';

// ID de la carpeta de Google Drive donde se guardará el backup.
const DRIVE_FOLDER_ID = process.env.GOOGLE_DRIVE_FOLDER_ID;

console.log(`El ID de la carpeta donde se hará el backup es: ${DRIVE_FOLDER_ID}`);

const SCOPES = ['https://www.googleapis.com/auth/drive'];

const { execSync } = require('child_process');

let driveClient = null;

function getDriveClient() {
  if (driveClient) return driveClient;

  if (!fs.existsSync(KEY_FILE_PATH)) {
    throw new Error(
      `No se encontró credentials.json en ${KEY_FILE_PATH}. ` +
      'Genera una Service Account Key en Google Cloud Console y colócala ahí.'
    );
  }

  const agentOptions = { keepAlive: false };
  const httpAgent = new http.Agent(agentOptions);
  const httpsAgent = new https.Agent(agentOptions);

  const auth = new google.auth.GoogleAuth({
    keyFile: KEY_FILE_PATH,
    scopes: SCOPES,
    clientOptions: {
      httpAgent,
      httpsAgent,
    }
  });

  driveClient = google.drive({
    version: 'v3',
    auth,
    requestOptions: {
      agent: httpsAgent
    }
  });
  return driveClient;
}

// Variables para rastrear el estado del backup
let lastBackupStatus = {
  success: null,
  date: null,
  error: null
};

function checkpointDatabase(fullDbPath) {
  return new Promise((resolve) => {
    try {
      const sqlite3 = require('sqlite3');
      const db = new sqlite3.Database(fullDbPath, (err) => {
        if (err) return resolve();
        db.run('PRAGMA wal_checkpoint(TRUNCATE);', () => {
          db.close(() => resolve());
        });
      });
    } catch (e) {
      resolve();
    }
  });
}

/**
 * Función principal exportada: empaqueta todas las bases de datos de App Hub
 * en un archivo comprimido .tar.gz y lo sube directamente a Google Drive.
 */
async function backupDatabaseToDrive() {
  const os = require('os');
  const baseDir = path.resolve(__dirname, '../../');
  const backupDir = path.join(os.tmpdir(), 'apphub_backups');
  
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }

  const actualPath = path.join(backupDir, 'actual.tar.gz');
  const oldPath = path.join(backupDir, 'old.tar.gz');
  const oldOldPath = path.join(backupDir, 'old_old.tar.gz');
  const finalTarPath = path.join(os.tmpdir(), 'apphub_backups_combined.tar.gz');

  // 0. Ejecutar checkpoint WAL en todas las bases de datos antes de archivar
  const dbsToCheckpoint = [
    'NotesApp/backend/database.sqlite',
    'Finanzas/backend/database.sqlite',
    'Dashboard/backend/database.sqlite',
    'Task/backend/database.sqlite'
  ];
  for (const relDb of dbsToCheckpoint) {
    const fullDbPath = path.join(baseDir, relDb);
    if (fs.existsSync(fullDbPath)) {
      await checkpointDatabase(fullDbPath);
    }
  }

  // Buscar qué bases de datos y archivos WAL/SHM existen realmente
  const filesToArchive = [
    'NotesApp/backend/database.sqlite',
    'NotesApp/backend/database.sqlite-wal',
    'NotesApp/backend/database.sqlite-shm',
    'Finanzas/backend/database.sqlite',
    'Finanzas/backend/database.sqlite-wal',
    'Finanzas/backend/database.sqlite-shm',
    'Dashboard/backend/database.sqlite',
    'Dashboard/backend/database.sqlite-wal',
    'Dashboard/backend/database.sqlite-shm',
    'Task/backend/database.sqlite',
    'Task/backend/database.sqlite-wal',
    'Task/backend/database.sqlite-shm'
  ].filter(relPath => fs.existsSync(path.join(baseDir, relPath)));

  if (filesToArchive.length === 0) {
    console.warn('⚠️ No se encontró ninguna base de datos para respaldar.');
    return { success: false, error: 'No databases found' };
  }

  console.log(`📦 Empaquetando bases de datos: ${filesToArchive.join(', ')}...`);
  try {
    // 1. Rotación local
    if (fs.existsSync(oldOldPath)) fs.unlinkSync(oldOldPath);
    if (fs.existsSync(oldPath)) fs.renameSync(oldPath, oldOldPath);
    if (fs.existsSync(actualPath)) fs.renameSync(actualPath, oldPath);

    // 2. Crear nuevo 'actual.tar.gz'
    // 🔧 FIX: los paths se pasan entre comillas (evita romperse si baseDir
    // o actualPath tienen espacios, ej. "Mi Carpeta"), y se captura stderr
    // real de tar en el catch de abajo en vez de perder el motivo del
    // fallo (antes err.message solo decía "Command failed: tar ..." sin
    // explicar por qué).
    const cmdActual = `tar -czf "${actualPath}" -C "${baseDir}" ${filesToArchive.map((f) => `"${f}"`).join(' ')}`;
    execSync(cmdActual, { stdio: ['ignore', 'pipe', 'pipe'] });

    // 3. Crear el archivo combinado final
    const filesToCombine = [];
    if (fs.existsSync(actualPath)) filesToCombine.push('actual.tar.gz');
    if (fs.existsSync(oldPath)) filesToCombine.push('old.tar.gz');
    if (fs.existsSync(oldOldPath)) filesToCombine.push('old_old.tar.gz');

    const cmdFinal = `tar -czf "${finalTarPath}" -C "${backupDir}" ${filesToCombine.map((f) => `"${f}"`).join(' ')}`;
    execSync(cmdFinal, { stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (err) {
    // execSync no incluye la salida real del comando en err.message por
    // defecto — la trae en err.stderr/err.stdout como Buffer. La agregamos
    // para que el error mostrado en el Dashboard sea accionable.
    const stderrText = err.stderr ? err.stderr.toString('utf8').trim() : '';
    const detail = stderrText || err.message;
    console.error('❌ Falló la compresión local:', detail);
    lastBackupStatus = { success: false, date: new Date().toISOString(), error: `Compresión fallida: ${detail}` };
    throw new Error(`Compresión fallida: ${detail}`);
  }

  const drive = getDriveClient();
  const media = {
    mimeType: 'application/gzip',
    body: fs.createReadStream(finalTarPath),
  };

  try {
    const directFileId = process.env.GOOGLE_DRIVE_FILE_ID;
    if (!directFileId || directFileId === 'TU_FILE_ID_AQUI') {
      throw new Error("GOOGLE_DRIVE_FILE_ID no está configurado. Se requiere un ID de archivo existente para evitar problemas de cuota de la cuenta de servicio.");
    }

    console.log(`☁️  Subiendo respaldo escalonado a Google Drive (fileId: ${directFileId})...`);
    await drive.files.update({
      fileId: directFileId,
      media,
      requestBody: {
        name: 'apphub_backups_3versions.tar.gz'
      }
    });
    console.log(`✅ Respaldo de 3 versiones actualizado correctamente en Drive.`);

    // Limpiar el archivo final (mantenemos los locales en tmp para la próxima rotación)
    if (fs.existsSync(finalTarPath)) {
      fs.unlinkSync(finalTarPath);
    }

    const successMsg = `Respaldado con éxito (3 versiones rotativas en 1 archivo).`;
    lastBackupStatus = { success: true, date: new Date().toISOString(), error: null };
    return { success: true, message: successMsg };
  } catch (error) {
    if (fs.existsSync(finalTarPath)) fs.unlinkSync(finalTarPath);

    // 🔧 FIX: los errores de la librería googleapis suelen traer el detalle
    // real (permisos, cuota, fileId inexistente) en error.response.data /
    // error.code, no en error.message (que a veces es genérico tipo
    // "Bad Request"). Se arma un mensaje más específico para diagnosticar
    // sin tener que mirar los logs del servidor.
    const httpStatus = error.code || error.response?.status;
    const googleMsg = error.response?.data?.error?.message || error.errors?.[0]?.message;
    let hint = '';
    if (httpStatus === 404) {
      hint = ' (el fileId de GOOGLE_DRIVE_FILE_ID no existe o el Service Account no tiene acceso a él)';
    } else if (httpStatus === 403) {
      hint = ' (el Service Account no tiene permiso de Editor sobre ese archivo/carpeta en Drive)';
    }
    const fullMessage = `${googleMsg || error.message}${hint}${httpStatus ? ` [HTTP ${httpStatus}]` : ''}`;

    console.error('❌ Falló la subida a Google Drive:', fullMessage);
    lastBackupStatus = { success: false, date: new Date().toISOString(), error: fullMessage };
    throw new Error(fullMessage);
  }
}

function getLastBackupStatus() {
  return lastBackupStatus;
}

module.exports = { backupDatabaseToDrive, getLastBackupStatus };
