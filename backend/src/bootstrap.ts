import bcrypt from 'bcryptjs';
import { prisma } from './prisma.js';

async function main() {
  const email = process.env.BOOTSTRAP_MANAGER_EMAIL?.trim().toLowerCase();
  const password = process.env.BOOTSTRAP_MANAGER_PASSWORD;
  const name = process.env.BOOTSTRAP_MANAGER_NAME?.trim() || 'IP Core Manager';

  if (!email || !password) {
    console.log('[bootstrap] BOOTSTRAP_MANAGER_EMAIL/PASSWORD is not set — skipped.');
    return;
  }
  if (password.length < 8) {
    throw new Error('BOOTSTRAP_MANAGER_PASSWORD must be at least 8 characters');
  }

  const activeManagers = await prisma.user.count({ where: { role: 'MANAGER', active: true } });
  if (activeManagers > 0) {
    console.log('[bootstrap] An active MANAGER already exists — bootstrap skipped.');
    return;
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`[bootstrap] User ${email} already exists but is not an active MANAGER — bootstrap skipped.`);
    return;
  }

  const user = await prisma.user.create({
    data: {
      name,
      email,
      passwordHash: await bcrypt.hash(password, 10),
      role: 'MANAGER',
      division: 'NOC IP Core',
      active: true,
    },
    select: { id: true, name: true, email: true, role: true },
  });

  console.log(`[bootstrap] Initial manager created: ${user.name} <${user.email}>`);
}

main()
  .catch((err) => {
    console.error('[bootstrap] Failed to create initial manager:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
