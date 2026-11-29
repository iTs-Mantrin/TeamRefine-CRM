import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { env } from '../config/env';

function optionValue(args: string[], name: string): string | undefined {
  const inline = args.find((arg) => arg.startsWith(`--${name}=`));
  if (inline) return inline.slice(name.length + 3);
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
}

function runCommand(command: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'inherit' });
    child.on('error', (error) => reject(new Error(`Failed to start ${command}: ${error.message}`)));
    child.on('exit', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} exited with ${signal ?? code}`));
    });
  });
}

function pruneBackups(directory: string, retentionDays: number): number {
  const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  let removed = 0;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isDirectory() || !entry.name.startsWith('backup-')) continue;
    const backupPath = path.join(directory, entry.name);
    if (fs.statSync(backupPath).mtimeMs < cutoff) {
      fs.rmSync(backupPath, { recursive: true, force: true });
      removed += 1;
    }
  }
  return removed;
}

async function main() {
  const args = process.argv.slice(2);
  const retentionRaw = optionValue(args, 'retention-days');
  const retentionDays = retentionRaw === undefined ? env.BACKUP_RETENTION_DAYS : Number(retentionRaw);
  if (!Number.isInteger(retentionDays) || retentionDays < 0) throw new Error('--retention-days must be a non-negative integer');

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const destination = path.resolve(env.BACKUP_DIR, `backup-${stamp}`);
  fs.mkdirSync(destination, { recursive: true });

  console.log(`Creating MongoDB backup in ${destination}`);
  await runCommand(process.env.MONGODUMP_BIN ?? 'mongodump', [`--uri=${env.MONGODB_URI}`, `--out=${destination}`]);
  const removed = pruneBackups(env.BACKUP_DIR, retentionDays);
  console.log(`Backup complete. Removed ${removed} expired backup(s) older than ${retentionDays} day(s).`);
}

main().catch((error) => {
  console.error('Backup failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
