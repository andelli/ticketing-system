import 'dotenv/config';

function num(v: string | undefined, d: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
}

function bool(v: string | undefined, d: boolean): boolean {
  if (v === undefined || v.trim() === '') return d;
  return ['1', 'true', 'yes', 'on'].includes(v.trim().toLowerCase());
}

const APP_ENV = (process.env.APP_ENV || 'development').toLowerCase();

export const isProd = APP_ENV === 'production';
export const isStaging = APP_ENV === 'staging';
export const isDev = APP_ENV === 'development';

const INSECURE_JWT_DEFAULT = 'dev-insecure-secret-change-me';
const jwtSecret = process.env.JWT_SECRET?.trim();

if (isProd && (!jwtSecret || jwtSecret === INSECURE_JWT_DEFAULT || jwtSecret.length < 32)) {
  throw new Error(
    'JWT_SECRET must be set to a strong, random value (>= 32 chars) when APP_ENV=production',
  );
}

export const env = {
  APP_ENV,
  APP_PORT: num(process.env.APP_PORT, 4000),
  DATABASE_URL: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/ipcore?schema=public',
  JWT_SECRET: jwtSecret || INSECURE_JWT_DEFAULT,
  JWT_EXPIRES: process.env.JWT_EXPIRES || '12h',
  UPLOAD_DIR: process.env.UPLOAD_DIR || './uploads',
  ENABLE_SEEDER: bool(process.env.ENABLE_SEEDER, true),
  CORS_ORIGIN: process.env.CORS_ORIGIN ?? '',
  PUBLIC_BASE_URL: process.env.PUBLIC_BASE_URL || '',
  MAX_UPLOAD_BYTES: num(process.env.MAX_UPLOAD_BYTES, 25 * 1024 * 1024),
};

export const demoEnabled = bool(process.env.ENABLE_DEMO_LOGIN, false) && !isProd;
