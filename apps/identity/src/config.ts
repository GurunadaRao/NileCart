import 'dotenv/config';

export const config = {
  port: parseInt(process.env.PORT || '3001', 10),
  host: process.env.HOST || '0.0.0.0',
  databaseUrl: process.env.DATABASE_URL || 'postgres://nilecaer:password123@localhost:5432/nilecaer_db',
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  jwtIss: process.env.JWT_ISS || 'nilecaer',
  jwtAud: process.env.JWT_AUD || 'nilecaer-api',
  accessTtl: process.env.ACCESS_TTL || '15m',
  refreshTtl: process.env.REFRESH_TTL || '30d',
  pepper: process.env.PEPPER || 'dev-pepper-change-me',
  nodeEnv: process.env.NODE_ENV || 'development',
  privateKeyPem: process.env.JWT_PRIVATE_KEY_PEM || '',
  publicKeyPem: process.env.JWT_PUBLIC_KEY_PEM || '',
  isProd: process.env.NODE_ENV === 'production',
};

export function parseTtlToSeconds(ttl: string): number {
  const m = ttl.match(/^(\d+)(s|m|h|d)$/);
  if (!m) return 900; // 15m
  const n = parseInt(m[1], 10);
  const unit = m[2];
  if (unit === 's') return n;
  if (unit === 'm') return n * 60;
  if (unit === 'h') return n * 3600;
  if (unit === 'd') return n * 86400;
  return 900;
}
