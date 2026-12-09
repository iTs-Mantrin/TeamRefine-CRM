import bcrypt from 'bcryptjs';
import { DEFAULT_WORKSPACE_ID } from '@teamrefine/shared';
import { env } from '../config/env';
import { connectDB, disconnectDB } from '../config/db';
import { logger } from '../config/logger';
import { AdminUser } from '../models';

async function seedSuperUser() {
  const [name = 'Manish', rawEmail = 'manish@teamrefinesolutions.com', password = 'Manish@12345'] = process.argv.slice(2);
  const email = rawEmail.trim().toLowerCase();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error(`Invalid email: ${rawEmail}`);
  if (password.length < 8) throw new Error('Password must be at least 8 characters');

  await connectDB();

  const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
  const user = await AdminUser.findOneAndUpdate(
    { email },
    {
      $set: {
        name: name.trim(),
        email,
        passwordHash,
        role: 'Super Admin',
        permissions: [],
        dataScopes: {},
        workspaceId: DEFAULT_WORKSPACE_ID,
        isActive: true,
        isDemo: false,
        deletedAt: null,
        mfaEnabled: false,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
      $inc: { sessionVersion: 1 },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );

  await disconnectDB();

  logger.info('Super user seeded successfully');
  console.log('\n=== SUPER USER CREDENTIALS ===');
  console.log(`Name:     ${user.name}`);
  console.log(`Email:    ${user.email}`);
  console.log(`Password: ${password}`);
  console.log('==============================\n');
}

seedSuperUser().catch(async (error) => {
  logger.error('Super user seed failed', { error: String(error) });
  await disconnectDB().catch(() => undefined);
  process.exit(1);
});
