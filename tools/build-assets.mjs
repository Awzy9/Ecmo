// Automated asset pipeline: legacy bpy parts -> Forma-refined parts (Blender) -> preview renders.
// Forma geometry (tools/forma/out_*.glb) is produced through the `forma` MCP from tools/forma/ecmo_parts.forma and is committed.
// Usage: node tools/build-assets.mjs [--parts a,b] [--no-previews]
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const blender = process.env.BLENDER || ['C:/Program Files/Blender Foundation/Blender 5.3/blender.exe', 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe', 'blender'].find((p) => p === 'blender' || existsSync(p));
const args = process.argv.slice(2);
const pi = args.indexOf('--parts'); const parts = pi >= 0 ? args[pi + 1].split(',') : [];
const run = (script, extra = []) => {
  console.log(`\n== blender -b -P ${script} ${extra.join(' ')}`);
  const r = spawnSync(blender, ['-b', '-P', join(root, 'tools/blender', script), '--', ...extra], { stdio: 'inherit' });
  if (r.status !== 0) { console.error(`${script} failed (${r.status})`); process.exit(r.status ?? 1); }
};
if (!parts.length) run('build_assets.py');
run('refine_forma.py', parts);
if (!args.includes('--no-previews') && existsSync(join(root, 'tools/blender/render_previews.py'))) run('render_previews.py');
console.log('\nAssets written to public/models');
