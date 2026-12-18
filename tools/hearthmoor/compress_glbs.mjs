// Meshopt-compress every .glb under the given directories.
// Overwrites a file only when the compressed buffer is smaller and reads back cleanly.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { NodeIO } from 'file:///workspace/tools/game/node/node_modules/@gltf-transform/core/dist/index.js';
import { ALL_EXTENSIONS } from 'file:///workspace/tools/game/node/node_modules/@gltf-transform/extensions/dist/index.js';
import { dedup, prune, meshopt } from 'file:///workspace/tools/game/node/node_modules/@gltf-transform/functions/dist/index.js';
import { MeshoptDecoder, MeshoptEncoder } from 'file:///workspace/tools/game/node/node_modules/meshoptimizer/index.js';

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;

const dirs = process.argv.slice(2);
if (!dirs.length) {
  console.error('usage: node tools/hearthmoor/compress_glbs.mjs <dir> [dir...]');
  process.exit(2);
}

function walk(dir, out = []) {
  let names;
  try { names = readdirSync(dir); } catch { return out; }
  for (const name of names) {
    const p = join(dir, name);
    let st;
    try { st = statSync(p); } catch { continue; }
    if (st.isDirectory()) walk(p, out);
    else if (name.endsWith('.glb')) out.push(p);
  }
  return out;
}

const files = dirs.flatMap((d) => walk(d)).sort();
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    'meshopt.encoder': MeshoptEncoder,
    'meshopt.decoder': MeshoptDecoder,
  });

let processed = 0;
let compressed = 0;
let before = 0;
let after = 0;
let failed = 0;
const t0 = Date.now();

for (const file of files) {
  const orig = readFileSync(file);
  const origBytes = orig.byteLength;
  processed++;
  before += origBytes;
  let next = origBytes;
  try {
    const doc = await io.readBinary(orig);
    await doc.transform(dedup({ keepUniqueNames: true }), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    const buf = await io.writeBinary(doc);
    await io.readBinary(buf);
    if (buf.byteLength < origBytes) {
      writeFileSync(file, buf);
      next = buf.byteLength;
      compressed++;
    }
  } catch (err) {
    failed++;
    console.error(`compress fail ${file}: ${err && err.stack ? err.stack : err}`);
  }
  after += next;
  if (processed % 50 === 0 || processed === files.length) {
    const sec = ((Date.now() - t0) / 1000).toFixed(1);
    console.log(`compress progress ${processed}/${files.length} compressed ${compressed} ${sec}s`);
  }
}

const saved = before - after;
console.log(
  `glbs: processed ${processed}, compressed ${compressed}, before ${(before / 1e6).toFixed(2)} MB, after ${(after / 1e6).toFixed(2)} MB, saved ${saved} bytes` +
  (failed ? `, failures ${failed}` : ''),
);
if (failed && compressed === 0) process.exitCode = 1;
