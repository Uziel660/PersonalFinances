/**
 * server.js
 * -----------------------------------------------------------------------
 * Servidor custom de Next.js para producción (`npm run start` ahora invoca
 * este archivo en vez de `next start`). Sirve la app compilada (`next
 * build`) sobre HTTPS con el certificado de Tailscale, igual que los 4
 * backends Express desde el Checkpoint anterior. Ver implementation_plan_v2.md
 * - Paso 0 (mitad de frontends).
 *
 * IMPORTANTE: esto solo aplica a producción (`next build && node server.js`).
 * `npm run dev` sigue usando `next dev` normal en HTTP — WebAuthn en modo
 * dev solo funciona si se accede por 'localhost' exacto, que Next.js dev
 * server ya cumple.
 * -----------------------------------------------------------------------
 */

const { parse } = require('url');
const http = require('http');
const next = require('next');
const { startServer } = require('./httpsServer');

const PORT = process.env.PORT || 3004;
const BACKEND_PORT = process.env.BACKEND_PORT || 3001;
const dev = process.env.NODE_ENV !== 'production';

// id que esta app declara en su manifiesto .well-known/eco-services.
// Debe coincidir con el `id` de la fila correspondiente en la tabla `apps`
// del Dashboard, para que el discovery multi-sitio la asocie correctamente.
const ECO_ID = process.env.APP_ECO_ID || 'finances';

const app = next({ dev });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const requestHandler = (req, res) => {
    const parsedUrl = parse(req.url, true);

    // Proxy interno para /api/* hacia el backend Express local
    if (parsedUrl.pathname.startsWith('/api/')) {
      const proxyReq = http.request({
        hostname: '127.0.0.1',
        port: BACKEND_PORT,
        path: req.url,
        method: req.method,
        headers: { ...req.headers, host: `127.0.0.1:${BACKEND_PORT}` }
      }, (proxyRes) => {
        res.writeHead(proxyRes.statusCode, proxyRes.headers);
        proxyRes.pipe(res, { end: true });
      });

      proxyReq.on('error', (err) => {
        console.error('Error en proxy API:', err.message);
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: 'Backend inalcanzable' }));
      });

      req.pipe(proxyReq, { end: true });
      return;
    }

    // Manifiesto del ecosistema (público, lo usa el discovery multi-sitio
    // del Dashboard para saber qué apps corre este equipo y en qué puerto).
    if (parsedUrl.pathname === '/.well-known/eco-services') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({
        success: true,
        data: {
          services: [{ id: ECO_ID, port: Number(PORT), scheme: 'http' }],
        },
      }));
      return;
    }

    handle(req, res, parsedUrl);
  };

  startServer(requestHandler, PORT, 'Finanzas');
}).catch((err) => {
  console.error('Error preparando la app Next.js:', err);
  process.exit(1);
});
