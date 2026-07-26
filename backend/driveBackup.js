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
// Se obtiene de la URL de la carpeta en Drive:
// https://drive.google.com/drive/folders/<ESTE_ES_EL_ID>
const DRIVE_FOLDER_ID = process.env.GOOGLE_DRIVE_FOLDER_ID;

console.log(`El ID de la carpeta donde se hará el backup es: ${DRIVE_FOLDER_ID}`);

// Scope necesario: acceso a archivos y carpetas compartidas con la cuenta
// (necesario para ver la carpeta creada por el usuario).
const SCOPES = ['https://www.googleapis.com/auth/drive'];

/**
 * Crea y devuelve un cliente autenticado de la API de Drive.
 * Se instancia una sola vez y se reutiliza (evita releer el archivo
 * de credenciales en cada backup).
 */
let driveClient = null;

function getDriveClient() {
  if (driveClient) return driveClient;

  if (!fs.existsSync(KEY_FILE_PATH)) {
    throw new Error(
      `No se encontró credentials.json en ${KEY_FILE_PATH}. ` +
      'Genera una Service Account Key en Google Cloud Console y colócala ahí.'
    );
  }

  const auth = new google.auth.GoogleAuth({
    keyFile: KEY_FILE_PATH,
    scopes: SCOPES,
  });

  driveClient = google.drive({ version: 'v3', auth });
  return driveClient;
}

/**
 * Busca el archivo de backup existente dentro de la carpeta destino.
 * Devuelve el fileId si lo encuentra, o null si no existe todavía.
 */
async function findExistingBackupFileId(drive) {
  // Primero intentamos buscar restringido a la carpeta
  let query = `name = '${DB_FILE_NAME}' and trashed = false`;
  if (DRIVE_FOLDER_ID && DRIVE_FOLDER_ID !== 'TU_FOLDER_ID_AQUI') {
    query += ` and '${DRIVE_FOLDER_ID}' in parents`;
  }

  try {
    const response = await drive.files.list({
      q: query,
      fields: 'files(id, name)',
      spaces: 'drive',
    });
    const files = response.data.files;
    if (files && files.length > 0) {
      return files[0].id;
    }
  } catch (err) {
    console.warn('⚠️ Búsqueda de backup por carpeta falló:', err.message);
  }

  // Fallback: Buscamos globalmente cualquier archivo 'database.sqlite' que esté compartido con el robot.
  // Esto permite que el usuario simplemente cree un archivo en su Drive, se lo comparta al robot,
  // y el sistema lo detecte automáticamente sin requerir IDs manuales.
  // Si esta búsqueda también falla no se puede saber si el archivo existe, así
  // que el error se propaga en vez de devolver null (que llevaría a crear un
  // duplicado o a fallar más adelante con un mensaje engañoso).
  const responseGlobal = await drive.files.list({
    q: `name = '${DB_FILE_NAME}' and trashed = false`,
    fields: 'files(id, name)',
    spaces: 'drive',
  });
  const filesGlobal = responseGlobal.data.files;
  return filesGlobal && filesGlobal.length > 0 ? filesGlobal[0].id : null;
}

// Variables para rastrear el estado del backup
let lastBackupStatus = {
  success: null,
  date: null,
  error: null
};

/**
 * Función principal exportada: sube (o sobrescribe) el backup en Drive.
 * Es "fire and forget" desde el punto de vista de las rutas del server:
 * se recomienda invocarla sin `await` bloqueante (ver instrucciones en
 * server.js) para no demorar la respuesta HTTP al cliente.
 */
async function backupDatabaseToDrive() {
  if (!fs.existsSync(DB_FILE_PATH)) {
    // Antes se devolvía sin más y el estado quedaba como el del último backup
    // exitoso, ocultando que ya no se está respaldando nada.
    const err = new Error(`No se encontró la base de datos en ${DB_FILE_PATH}, no hay nada que respaldar.`);
    lastBackupStatus = { success: false, date: new Date().toISOString(), error: err.message };
    throw err;
  }

  try {
    // Dentro del try para que un credentials.json ausente o inválido también
    // quede reflejado en lastBackupStatus.
    const drive = getDriveClient();

    const media = {
      mimeType: 'application/x-sqlite3',
      body: fs.createReadStream(DB_FILE_PATH),
    };

    // Método 1: Si especificaron un ID de archivo directo
    const directFileId = process.env.GOOGLE_DRIVE_FILE_ID;
    let directUpdateError = null;
    if (directFileId && directFileId !== 'TU_FILE_ID_AQUI') {
      try {
        await drive.files.update({ fileId: directFileId, media });
        console.log(`☁️  Backup actualizado directamente en Drive (fileId: ${directFileId}).`);
        lastBackupStatus = { success: true, date: new Date().toISOString(), error: null };
        return { success: true };
      } catch (err) {
        console.error(`❌ Falló la actualización directa usando GOOGLE_DRIVE_FILE_ID:`, err.message);
        // Fallback al método 2 (búsqueda en carpeta) si falla la actualización directa
        directUpdateError = err;
      }
    }

    // Método 2: Buscar en la carpeta
    const existingFileId = await findExistingBackupFileId(drive);

    const fileMetadata = { name: DB_FILE_NAME, parents: [DRIVE_FOLDER_ID] };

    if (!existingFileId && !DRIVE_FOLDER_ID) {
      // Crear sin carpeta destino dejaría el backup en un lugar impredecible.
      throw new Error(
        'No existe un backup previo y falta GOOGLE_DRIVE_FOLDER_ID: define la carpeta destino en el .env.' +
          (directUpdateError ? ` La actualización directa falló con: ${directUpdateError.message}` : '')
      );
    }

    if (existingFileId) {
      // Sobrescribe el contenido del archivo ya existente
      await drive.files.update({ fileId: existingFileId, requestBody: fileMetadata, media });
      console.log(`☁️  Backup actualizado en Drive (fileId: ${existingFileId}).`);
    } else {
      // Primera vez: crea el archivo dentro de la carpeta destino.
      const created = await drive.files.create({ requestBody: fileMetadata, media, fields: 'id' });
      console.log(`☁️  Backup creado en Drive (fileId: ${created.data.id}).`);
    }

    lastBackupStatus = { success: true, date: new Date().toISOString(), error: null };
    return { success: true };
  } catch (error) {
    lastBackupStatus = { success: false, date: new Date().toISOString(), error: error.message };
    throw error;
  }
}

function getLastBackupStatus() {
  return lastBackupStatus;
}

module.exports = { backupDatabaseToDrive, getLastBackupStatus };
