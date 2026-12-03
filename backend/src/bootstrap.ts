import bcrypt from 'bcryptjs';
import { prisma } from './prisma.js';

async function main() {
  const email = process.env.BOOTSTRAP_MANAGER_EMAIL?.trim().toLowerCase();
  const password = process.env.BOOTSTRAP_MANAGER_PASSWORD;
  const name = process.env.BOOTSTRAP_MANAGER_NAME?.trim() || 'IP Core Manager';

  if (!email || !password) {
    console.log('[bootstrap] BOOTSTRAP_MANAGER_EMAIL/PASSWORD tidak diisi — dilewati.');
    return;
  }
  if (password.length < 8) {
    throw new Error('BOOTSTRAP_MANAGER_PASSWORD minimal 8 karakter');
  }

  const activeManagers = await prisma.user.count({ where: { role: 'MANAGER', active: true } });
  if (activeManagers > 0) {
    console.log('[bootstrap] Sudah ada MANAGER aktif — bootstrap dilewati.');
    return;
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`[bootstrap] User ${email} sudah ada tetapi bukan MANAGER aktif — bootstrap dilewati.`);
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

  console.log(`[bootstrap] Manager awal dibuat: ${user.name} <${user.email}>`);
}

main()
  .catch((err) => {
    console.error('[bootstrap] Gagal membuat manager awal:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
