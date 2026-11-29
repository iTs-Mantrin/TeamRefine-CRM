import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { env } from '../config/env';

function hasFlag(args: string[], name: string): boolean {
  return args.includes(`--${name}`);
}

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

function redactUri(uri: string): string {
  return uri.replace(/\/\/([^:/@]+):([^@]*)@/, '//$1:***@');
}

function resolveSource(args: string[]): string {
  const from = optionValue(args, 'from') ?? args.find((arg) => !arg.startsWith('--'));
  if (from) return path.resolve(from);

  const backups = fs.existsSync(env.BACKUP_DIR)
    ? fs.readdirSync(env.BACKUP_DIR, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name.startsWith('backup-'))
      .map((entry) => entry.name)
      .sort()
      .reverse()
    : [];
  if (!backups.length) throw new Error('No backup found; pass --from=<path> or create one with npm run backup');
  return path.resolve(env.BACKUP_DIR, backups[0]);
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = hasFlag(args, 'dry-run');
  const drop = hasFlag(args, 'drop');
  const source = resolveSource(args);
  if (!fs.existsSync(source) || !fs.statSync(source).isDirectory()) throw new Error(`Backup directory not found: ${source}`);

  const command = process.env.MONGORESTORE_BIN ?? 'mongorestore';
  const commandArgs = [`--uri=${env.MONGODB_URI}`, ...(drop ? ['--drop'] : []), source];

  if (dryRun) {
    console.log(`DRY RUN: ${command} --uri=${redactUri(env.MONGODB_URI)} ${drop ? '--drop ' : ''}${source}`);
    return;
  }

  if (optionValue(args, 'confirm') !== 'RESTORE') throw new Error('Refusing to restore without --confirm=RESTORE');

  console.log(`Restoring ${source} into MongoDB${drop ? ' with --drop' : ''}`);
  await runCommand(command, commandArgs);
  console.log('Restore complete.');
}

main().catch((error) => {
  console.error('Restore failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
