import 'dotenv/config';

function num(v: string | undefined, d: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
}

export const env = {
  APP_ENV: (process.env.APP_ENV || 'development').toLowerCase(),
  APP_PORT: num(process.env.APP_PORT, 4000),
  DATABASE_URL: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/ipcore?schema=public',
  JWT_SECRET: process.env.JWT_SECRET || 'dev-insecure-secret-change-me',
  JWT_EXPIRES: process.env.JWT_EXPIRES || '12h',
  UPLOAD_DIR: process.env.UPLOAD_DIR || './uploads',
  ENABLE_SEEDER: (process.env.ENABLE_SEEDER || 'true') === 'true',
  CORS_ORIGIN: process.env.CORS_ORIGIN || '*',
  PUBLIC_BASE_URL: process.env.PUBLIC_BASE_URL || '',
  MAX_UPLOAD_BYTES: num(process.env.MAX_UPLOAD_BYTES, 25 * 1024 * 1024),
};

export const isStaging = env.APP_ENV === 'staging';
export const isDev = env.APP_ENV === 'development';
export const demoEnabled = isStaging || isDev;
