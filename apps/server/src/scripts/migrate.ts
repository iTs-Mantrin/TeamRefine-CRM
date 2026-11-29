import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../config/db';
import { migrations } from '../migrations';

function hasFlag(args: string[], name: string): boolean {
  return args.includes(`--${name}`);
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = hasFlag(args, 'dry-run');
  const direction = hasFlag(args, 'down') ? 'down' : 'up';

  await connectDB();
  try {
    const collection = mongoose.connection.collection('schema_migrations');
    if (!dryRun) await collection.createIndex({ migrationId: 1 }, { unique: true, name: 'migrationId_unique' });

    const applied = (await collection.find({}, { projection: { migrationId: 1, _id: 0 } }).toArray())
      .map((doc) => String(doc.migrationId));
    const prefix = dryRun ? '[migrate:dry]' : '[migrate]';

    if (direction === 'up') {
      for (const migration of migrations) {
        if (applied.includes(migration.id)) {
          console.log(`${prefix} skip ${migration.id} (already applied)`);
          continue;
        }
        console.log(`${prefix} ${dryRun ? 'would apply' : 'applying'} ${migration.id}`);
        if (dryRun) continue;
        await migration.up();
        await collection.insertOne({ migrationId: migration.id, name: migration.name, appliedAt: new Date() });
      }
    } else {
      for (const migration of [...migrations].reverse()) {
        if (!applied.includes(migration.id)) {
          console.log(`${prefix} skip ${migration.id} (not applied)`);
          continue;
        }
        console.log(`${prefix} ${dryRun ? 'would revert' : 'reverting'} ${migration.id}`);
        if (dryRun) continue;
        await migration.down();
        await collection.deleteOne({ migrationId: migration.id });
      }
    }

    console.log(dryRun ? 'Dry run complete; no changes made.' : `${direction} migrations complete.`);
  } finally {
    await disconnectDB();
  }
}

main().catch((error) => {
  console.error('Migration failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
