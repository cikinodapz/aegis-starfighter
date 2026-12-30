import * as THREE from 'three';
import { SECTORS } from '../data/levels.js';
import { buildBossMesh } from './ShipBuilder.js';

/** The title poster: the chosen ship flying at the final boss, which is backlit by a dying star. */
export const TITLE_THEME = {
  bgTop: 0x0b090c,
  bgBottom: 0x0b090c,
  nebulaPrimary: 0x4a1a12,
  nebulaSecondary: 0x24121c,
  ambientColor: 0x8c8296,
  dirLightColor: 0xfff2e6,
  asteroidCount: 0,
  starSpeed: 1
};

// A long lens keeps both hulls undistorted and lets the boss loom.
const FOV = 34;
const BOSS_DISTANCE = 110;
const STAR_DISTANCE = 140;
// Slim hulls would otherwise fill the frame.
const MIN_HALF_SPAN = 3.4;
const LIGHTS = { ambient: 0.4, hemi: 0.5, dir: 1.8, rim: 5.5 };

function starTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const glow = ctx.createRadialGradient(256, 256, 0, 256, 256, 256);
  glow.addColorStop(0, 'rgba(255,176,104,1)');
  glow.addColorStop(0.12, 'rgba(255,112,42,0.8)');
  glow.addColorStop(0.3, 'rgba(196,52,18,0.42)');
  glow.addColorStop(0.6, 'rgba(96,20,14,0.15)');
  glow.addColorStop(1, 'rgba(40,8,10,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 512, 512);
  return new THREE.CanvasTexture(canvas);
}

/** Repaints a boss hull as a near-black silhouette: only the circuit lines and the reactor still burn. */
function silhouette(mesh, glowColor) {
  const repainted = new Map();
  mesh.traverse((part) => {
    if (!part.isMesh) return;
    if (!repainted.has(part.material)) {
      const { emissive, emissiveMap } = part.material;
      const core = emissive?.getHex() === 0xffffff && !emissiveMap;
      const circuit = emissiveMap && emissive.getHex() === glowColor;
      // Lambert has no highlights, so the hull stays a silhouette instead of a lit box.
      const mat = new THREE.MeshLambertMaterial({
        color: 0x1d100f,
        emissive: core || circuit ? 0xff4a18 : 0x0c0505,
        emissiveMap: circuit ? emissiveMap : null,
        emissiveIntensity: core ? 1.8 : 1.5
      });
      repainted.set(part.material, mat);
    }
    part.material = repainted.get(part.material);
  });
}

export class TitleScene {
  /** `lights` are the engine's own. Adding new ones would change the light count and recompile every lit shader. */
  constructor(scene, lights, stage) {
    this.scene = scene;
    this.lights = lights;
    this.stage = stage;
    this.active = false;
    this.view = null;
    this.backdrop = null;
  }

  show() {
    if (this.active) return;
    this.active = true;
    if (!this.backdrop) this._build();
    this.backdrop.visible = true;
    const { dir, rim } = this.lights;
    this.saved = Object.fromEntries(Object.entries(this.lights).map(([key, light]) => [key, light.intensity]));
    this.savedDir = dir.position.clone();
    this.savedRim = rim.position.clone();
    for (const [key, intensity] of Object.entries(LIGHTS)) this.lights[key].intensity = intensity;
    dir.position.set(-14, 18, 16);
    rim.position.set(8, 9, -20);
    rim.color.setHex(0xff7a45);
  }

  hide() {
    if (!this.active) return;
    this.active = false;
    this.backdrop.visible = false;
    for (const [key, intensity] of Object.entries(this.saved)) this.lights[key].intensity = intensity;
    this.lights.dir.position.copy(this.savedDir);
    this.lights.rim.position.copy(this.savedRim);
  }

  _build() {
    this.backdrop = new THREE.Group();
    const { boss } = SECTORS.at(-1);
    this.boss = buildBossMesh(boss);
    silhouette(this.boss, boss.glowColor);
    this.boss.scale.setScalar(1);
    this.bossSpan = new THREE.Box3().setFromObject(this.boss).getSize(new THREE.Vector3()).x;
    this.star = new THREE.Sprite(new THREE.SpriteMaterial({
      map: starTexture(),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      toneMapped: false
    }));
    this.backdrop.add(this.boss, this.star);
    this.scene.add(this.backdrop);
  }

  /** Fits the ship and the boss into the part of the screen the menu leaves free, at any aspect ratio. */
  frame(camera, ship, halfSpan, elapsed, still = false) {
    const rect = this.stage.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) this.view = rect;
    const view = this.view;
    if (!view) return;
    const t = still ? 0 : elapsed;
    const width = window.innerWidth;
    const height = window.innerHeight;
    if (camera.fov !== FOV) {
      camera.fov = FOV;
      camera.updateProjectionMatrix();
    }
    const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const ndc = (fx, fy) => ({
      x: ((view.left + view.width * fx) / width) * 2 - 1,
      y: 1 - ((view.top + view.height * fy) / height) * 2
    });

    ship.position.set(0, Math.sin(t * 0.9) * 0.1, 0);
    ship.rotation.set(0.05, -0.36, 0.18 + Math.sin(t * 0.6) * 0.04);

    const shipWidth = Math.min(view.width * 0.68, view.height * 0.95);
    const distance = (Math.max(halfSpan, MIN_HALF_SPAN) * height) / (tan * shipWidth);
    const orbit = -0.38 + Math.sin(t * 0.17) * 0.06;
    camera.position.set(Math.sin(orbit) * 0.95, 0.31, Math.cos(orbit) * 0.95).normalize().multiplyScalar(distance);
    camera.lookAt(0, 0, 0);
    const shipAt = ndc(0.53, 0.74);
    camera.rotateY(Math.atan(shipAt.x * tan * camera.aspect));
    camera.rotateX(Math.atan(-shipAt.y * tan));
    camera.updateMatrixWorld();

    // Wider than its frame, so one wing leaves the screen and the thing reads as huge.
    const bossWidth = Math.min(view.width * 1.14, view.height * 1.75);
    const bossAt = ndc(view.width < width ? 0.57 : 0.54, 0.29);
    const place = (object, dist, dy = 0) => object.position
      .set(bossAt.x * tan * camera.aspect * dist, (bossAt.y + dy) * tan * dist, -dist)
      .applyMatrix4(camera.matrixWorld);
    const worldPerPixel = (dist) => (2 * dist * tan) / height;
    place(this.boss, BOSS_DISTANCE);
    this.boss.scale.setScalar((bossWidth * worldPerPixel(BOSS_DISTANCE)) / this.bossSpan);
    this.boss.quaternion.copy(camera.quaternion);
    this.boss.rotateX(0.32);
    this.boss.rotateY(-0.12);
    this.boss.rotateZ(Math.sin(t * 0.2) * 0.02);
    place(this.star, STAR_DISTANCE, 0.02);
    this.star.scale.setScalar(bossWidth * 1.45 * worldPerPixel(STAR_DISTANCE));
  }
}
