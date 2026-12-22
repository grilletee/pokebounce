import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/**
 * The rules version (sprint 6A, ADR-061 §4): a hash of every file that decides how a run plays and
 * what it is worth (`src/domain`, `src/data`, `src/meta`, `src/online`). The game and the server
 * built from the same sources get the same one; a change of the interface does not change it. Line
 * ends do not count (a Windows checkout and the CI agree). Read only: it never writes anything.
 */
export const RULES_DIRS = ['src/domain', 'src/data', 'src/meta', 'src/online'] as const;

function filesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...filesUnder(path));
    else if (/\.(ts|json)$/.test(name)) out.push(path);
  }
  return out;
}

export function rulesVersion(root = process.cwd()): string {
  const hash = createHash('sha256');
  const files = RULES_DIRS.flatMap((dir) => filesUnder(join(root, dir)))
    .map((path) => relative(root, path).split(sep).join('/'))
    .sort();
  for (const file of files) {
    hash.update(file);
    hash.update('\0');
    hash.update(readFileSync(join(root, file), 'utf8').replace(/\r\n/g, '\n'));
    hash.update('\0');
  }
  return hash.digest('hex').slice(0, 12);
}
