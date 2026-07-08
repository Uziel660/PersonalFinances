/**
 * install-service.js
 * -----------------------------------------------------------------------
 * Script de instalación para registrar el backend de finanzas personales
 * como un SERVICIO NATIVO de Windows, usando el paquete `node-windows`.
 *
 * Una vez instalado, el servicio:
 *  - Arranca automáticamente cuando enciende la PC (sin necesidad de
 *    abrir una terminal ni dejar una consola abierta).
 *  - Corre en segundo plano (silencioso), gestionado por el
 *    Administrador de Servicios de Windows.
 *  - Se reinicia solo si el proceso llega a fallar o cerrarse
 *    inesperadamente (ver configuración de `maxRestarts` y `wait` abajo).
 *
 * IMPORTANTE: Este script NO es el servidor en sí. Es un instalador que
 * se ejecuta UNA SOLA VEZ para registrar server.js como servicio.
 * -----------------------------------------------------------------------
 */

const path = require('path');
const Service = require('node-windows').Service;

// ---------------------------------------------------------------------
// Definición del servicio
// ---------------------------------------------------------------------
const svc = new Service({
  name: 'FinanzasPersonalesBackend',
  description: 'Backend local del portal de finanzas personales (Node.js + Express + SQLite3).',

  // Ruta absoluta al script que Windows ejecutará como servicio.
  script: path.join(__dirname, 'server.js'),

  // Argumentos que se le pasan al proceso de node al arrancar (opcional).
  nodeOptions: [],

  // -----------------------------------------------------------------
  // Configuración de reinicio automático ante fallos
  // -----------------------------------------------------------------
  // maxRestarts: número máximo de reintentos ante caídas consecutivas.
  //              -1 = intentos ilimitados (recomendado para un servicio
  //              que debe mantenerse vivo siempre).
  // wait:        segundos de espera ANTES del primer reintento.
  // grow:        factor de crecimiento del tiempo de espera entre cada
  //              reintento fallido (evita "martillar" el sistema si el
  //              proceso está fallando en loop).
  // maxRetries:  cuántas veces se aplica el backoff creciente antes de
  //              quedarse fijo en el último valor de espera.
  maxRestarts: -1,
  wait: 2,
  grow: 0.5,
  maxRetries: 10,

  // Variables de entorno que necesita el proceso (ej. el folder de Drive
  // para el backup). Se pueden agregar más según lo que uses en .env.
  env: [
    {
      name: 'NODE_ENV',
      value: 'production',
    },
    // Descomenta y ajusta si usas el backup a Drive vía variable de entorno:
    // {
    //   name: 'DRIVE_FOLDER_ID',
    //   value: 'tu_id_de_carpeta_aqui',
    // },
  ],
});

// ---------------------------------------------------------------------
// Eventos del ciclo de vida de la instalación
// ---------------------------------------------------------------------

// Se dispara cuando el servicio queda instalado correctamente.
svc.on('install', () => {
  console.log('✅ Servicio "FinanzasPersonalesBackend" instalado correctamente.');
  console.log('   Iniciando el servicio por primera vez...');
  svc.start();
});

// Se dispara cuando el servicio arranca (ya sea tras instalar o manualmente).
svc.on('start', () => {
  console.log('🚀 Servicio "FinanzasPersonalesBackend" está corriendo.');
  console.log('   Verifícalo en services.msc buscando ese mismo nombre.');
});

// Se dispara si ya existía un servicio con ese nombre.
svc.on('alreadyinstalled', () => {
  console.log('⚠️  El servicio ya estaba instalado previamente.');
});

// Se dispara ante cualquier error durante la instalación.
svc.on('error', (err) => {
  console.error('❌ Error al instalar/iniciar el servicio:', err);
});

// ---------------------------------------------------------------------
// Ejecutar la instalación
// ---------------------------------------------------------------------
console.log('📦 Instalando servicio de Windows para el backend de finanzas...');
svc.install();
