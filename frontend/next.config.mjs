/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  // Solo el host local puede pedir recursos internos del servidor de
  // desarrollo. Un comodín permitiría a cualquier sitio web que visites
  // hablar con tu servidor de desarrollo.
  allowedDevOrigins: (process.env.ALLOWED_DEV_ORIGINS || 'localhost,127.0.0.1')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
}

export default nextConfig
