import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { circuitOrganizerLayout } from '../src/scene/circuitOrganizer.ts';

const scratch = mkdtempSync(join(tmpdir(), 'ecmo-organizer-'));
try {
  const layout = join(scratch, 'mounts.json');
  writeFileSync(layout, JSON.stringify(circuitOrganizerLayout()));
  const script = fileURLToPath(new URL('./blender/circuit_organizer.py', import.meta.url));
  const render = spawnSync(process.env.BLENDER ?? 'blender', ['-b', '--python-exit-code', '1', '--python', script, '--', layout], { stdio: 'inherit' });
  if (render.error) throw render.error;
  process.exitCode = render.status ?? 1;
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
