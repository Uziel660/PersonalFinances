const Service = require('node-windows').Service;
const path = require('path');

// Crea un nuevo objeto de servicio
const svc = new Service({
  name: 'FinanzasPersonalesBackend',
  description: 'Servidor local Node.js para el portal de finanzas personales.',
  // path.join(__dirname) detecta automáticamente la ruta actual (E:\Finanzas\backend)
  script: path.join(__dirname, 'server.js'),
  
  // Opciones de reinicio en caso de fallo
  wait: 2,
  grow: .5,
  maxRestarts: -1 // Reintentos ilimitados
});

// Escucha el evento "install", que indica que el proceso terminó
svc.on('install', function() {
  console.log('✅ Servicio instalado correctamente.');
  console.log('🚀 Iniciando el servicio por primera vez...');
  svc.start();
});

// Instala el script como un servicio
console.log('📦 Instalando servicio de Windows para el backend de finanzas...');
svc.install();