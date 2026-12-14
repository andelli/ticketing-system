export type AppEnv = 'development' | 'staging' | 'production';

function normalize(value: string | undefined): AppEnv | null {
  const v = (value || '').trim().toLowerCase();
  if (v === 'development' || v === 'dev') return 'development';
  if (v === 'staging' || v === 'stage') return 'staging';
  if (v === 'production' || v === 'prod') return 'production';
  return null;
}

export const appEnv: AppEnv =
  normalize(import.meta.env.VITE_APP_ENV as string | undefined) ??
  (import.meta.env.DEV ? 'development' : 'production');

export const isProduction = appEnv === 'production';

export const envLabel: string | null = isProduction ? null : appEnv;
