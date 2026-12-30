/**
 * Cabeceras de seguridad del panel (auditorias 2026-12-22 y 2026-12-30, punto 4).
 *
 * Por defecto emite `Content-Security-Policy-Report-Only` para probar en vivo
 * (incluido inicio de sesion con Google, RTDB y Cloudflare Web Analytics) antes
 * de bloquear recursos. Cuando pase sin violaciones, compilar y desplegar con
 * `CSP_ENFORCE=true` para activar `Content-Security-Policy`.
 *
 * Se aplican aca porque el repositorio no versiona nginx ni Cloudflare: si el
 * despliegue esta detras de Cloudflare, replicar esta misma lista en una
 * Transform Rule / Response Header Rule del borde, que es la unica capa que ve
 * las respuestas de `/_next/static` antes de que salgan.
 */
const isDev = process.env.NODE_ENV !== 'production';
const enforceCsp = process.env.CSP_ENFORCE === 'true';

const contentSecurityPolicy = [
  "default-src 'self'",
  [
    "script-src 'self' 'unsafe-inline'",
    isDev ? "'unsafe-eval'" : '',
    'https://maps.googleapis.com https://maps.gstatic.com https://*.googleapis.com',
    'https://*.gstatic.com https://apis.google.com',
    'https://static.cloudflareinsights.com https://*.firebaseio.com',
  ]
    .filter(Boolean)
    .join(' '),
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  [
    "connect-src 'self'",
    'https://*.googleapis.com https://*.google.com https://*.gstatic.com',
    'https://*.firebaseio.com wss://*.firebaseio.com',
    'https://*.cloudfunctions.net https://*.run.app',
    'https://*.firebaseapp.com https://*.googleusercontent.com',
    'https://cloudflareinsights.com',
  ].join(' '),
  "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com https://*.google.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  enforceCsp ? "frame-ancestors 'none'" : '',
  enforceCsp && !isDev ? 'upgrade-insecure-requests' : '',
]
  .filter(Boolean)
  .join('; ');

const securityHeaders = [
  {
    key: enforceCsp
      ? 'Content-Security-Policy'
      : 'Content-Security-Policy-Report-Only',
    value: contentSecurityPolicy,
  },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains; preload' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  images: { unoptimized: true },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
    ];
  },
};

module.exports = nextConfig;
