const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');

function startServer(requestHandler, port, label) {
  const CERT_DIR = process.env.TS_CERT_DIR || '/etc/apphub/certs';
  const HOSTNAME = process.env.TS_HOSTNAME || 'localhost';
  const CERT_PATH = path.join(CERT_DIR, `${HOSTNAME}.crt`);
  const KEY_PATH = path.join(CERT_DIR, `${HOSTNAME}.key`);

  const certsExist = fs.existsSync(CERT_PATH) && fs.existsSync(KEY_PATH);

  if (certsExist) {
    try {
      const certContent = fs.readFileSync(CERT_PATH).toString();
      const certs = certContent.split('-----END CERTIFICATE-----');
      const leafCert = certs[0] + '-----END CERTIFICATE-----';
      const intermediateCAs = certs.slice(1)
        .map(c => c.trim())
        .filter(c => c.length > 0)
        .map(c => c + '\n-----END CERTIFICATE-----');

      const httpsOptions = {
        cert: leafCert,
        key: fs.readFileSync(KEY_PATH),
        ca: intermediateCAs
      };
      https.createServer(httpsOptions, (req, res) => {
        res.setHeader('Content-Security-Policy', 'upgrade-insecure-requests');
        requestHandler(req, res);
      }).listen(port, () => {
        console.log(`🔐 [${label}] HTTPS corriendo en https://${HOSTNAME}:${port}`);
      });
    } catch (err) {
      console.error(`❌ Error al inicializar HTTPS en [${label}]:`, err.message);
      console.log(`🚀 Fallback: [${label}] arrancando en HTTP plano por error...`);
      http.createServer(requestHandler).listen(port, () => {
        console.log(`🚀 [${label}] HTTP corriendo en http://localhost:${port}`);
      });
    }
  } else {
    console.warn(
      `⚠️  [${label}] Certificados Tailscale no encontrados en ${CERT_DIR} ` +
      `(esperaba ${HOSTNAME}.crt / .key). Arrancando en HTTP plano — ` +
      `WebAuthn/Passkeys NO funcionará salvo acceso por 'localhost' exacto.`
    );
    http.createServer(requestHandler).listen(port, () => {
      console.log(`🚀 [${label}] HTTP corriendo en http://localhost:${port}`);
    });
  }
}

module.exports = { startServer };
