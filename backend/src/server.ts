import { buildApp } from './app.js';
import { env } from './env.js';
import { startJobs } from './jobs.js';
import { prisma } from './prisma.js';

async function main() {
  const app = await buildApp();

  try {
    await prisma.$connect();
    app.log.info('Database connected');
  } catch (err) {
    app.log.error({ err }, 'Database connection failed');
  }

  startJobs();

  try {
    await app.listen({ port: env.APP_PORT, host: '0.0.0.0' });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }

  const shutdown = async (signal: string) => {
    app.log.info(`Received ${signal}, shutting down`);
    await app.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

void main();
