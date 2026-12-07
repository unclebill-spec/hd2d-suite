// Glowlit's buff_aura_blue is kind "decal+billboard". Effects treats anything but kind "decal" as a
// billboard drawn over actors, so the ring painted across the hero. The glowlit spawn passes asDecal
// and is drawn before the actors (renderOrder -10) with its billboard depth unchanged; the same effect
// without that option stays a billboard drawn over actors.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const threeUrl = pathToFileURL(join(root, 'vendor/three.module.js')).href;
register('data:text/javascript,' + encodeURIComponent(
  `export async function resolve(specifier, context, nextResolve) {
     if (specifier === 'three') return { url: ${JSON.stringify(threeUrl)}, shortCircuit: true };
     return nextResolve(specifier, context);
   }`
));

const THREE = await import(threeUrl);
const { Effects } = await import(pathToFileURL(join(root, 'engine/effects.js')).href);

function world() {
  const img = { width: 48, height: 48 };
  const meta = {
    cell: 48,
    effects: {
      buff_aura_blue: { kind: 'decal+billboard', pivot: [24, 34], frames: 8, fps: 10, loop: true, duration: 0.8, row: 30, glow: true, lift: 0 },
      light_pool: { kind: 'decal', pivot: [24, 24], frames: 4, fps: 8, loop: true, duration: 1, row: 1, lift: 0 },
      glitter: { kind: 'billboard', pivot: [24, 24], frames: 4, fps: 8, loop: false, duration: 0.4, row: 2, lift: 0 },
    },
  };
  return new Effects({}, { add() {}, remove() {} }, img, meta, 0);
}

test('glowlit asDecal is a ground decal; other auras stay billboards', () => {
  const fx = world();
  const glow = fx.spawn('buff_aura_blue', -9.6, 1.2, 0.66, { duration: 1.2, asDecal: true });
  const plain = fx.spawn('buff_aura_blue', -9.6, 1.2, 0.66, { duration: 1.2 });
  const decal = fx.spawn('light_pool', 4, 0, -5);
  const bill = fx.spawn('glitter', 1, 0, 1);
  const cam = new THREE.PerspectiveCamera(24, 16 / 9, 0.1, 200);
  cam.position.set(-9.6, 18, 20);
  cam.lookAt(-9.6, 1, -4);
  cam.updateMatrixWorld(true);
  fx.sync(cam, 1280, 720, 4, new THREE.Color(1, 1, 1));

  assert.equal(glow.asDecal, true);
  assert.equal(glow.mesh.renderOrder, -10);   // drawn before the actors, so the hero covers the ring
  assert.equal(glow.mat.uniforms.uDecal.value, 0);   // billboard depth kept, so the ring is not hidden by the ground
  // same depth as the plain billboard spawn of the same effect
  assert.equal(glow.mat.uniforms.uZBottom.value, plain.mat.uniforms.uZBottom.value);
  assert.equal(glow.mat.uniforms.uZTop.value, plain.mat.uniforms.uZTop.value);
  assert.equal(glow.dur, 1.2);
  assert.deepEqual([glow.x, glow.y, glow.z], [-9.6, 1.2, 0.66]);
  assert.equal(glow.mat.uniforms.uAnchor.value.x, plain.mat.uniforms.uAnchor.value.x);
  assert.equal(glow.mat.uniforms.uAnchor.value.y, plain.mat.uniforms.uAnchor.value.y);
  assert.equal(glow.mat.uniforms.uFrame.value.y, 30 * 48);

  assert.equal(plain.asDecal, false);
  assert.equal(plain.mesh.renderOrder, 10);
  assert.equal(plain.mat.uniforms.uDecal.value, 0);

  assert.equal(decal.asDecal, false);
  assert.equal(decal.mesh.renderOrder, -10);
  assert.equal(decal.mat.uniforms.uDecal.value, 1);

  assert.equal(bill.mesh.renderOrder, 10);
  assert.equal(bill.mat.uniforms.uDecal.value, 0);
});
