import cors, { CorsOptions } from 'cors';
import { env } from './env';

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, '');
}

const allowedOrigins = new Set<string>(
  [env.FRONTEND_URL, ...env.corsOriginsList].map(normalizeOrigin).filter(Boolean)
);

export const corsOptions: CorsOptions = {
  origin(origin, callback) {
    // Allow non-browser clients (curl/tests with no Origin header) and allowlisted origins
    if (!origin || allowedOrigins.has(normalizeOrigin(origin))) {
      callback(null, true);
      return;
    }
    callback(new Error(`Origin ${origin} not allowed by CORS`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
  exposedHeaders: ['Content-Disposition'],
  maxAge: 86400,
};

export const corsMiddleware = cors(corsOptions);
export { allowedOrigins };
