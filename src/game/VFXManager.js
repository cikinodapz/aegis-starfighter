import * as THREE from 'three';
import { ORBITAL_SPEED } from './environment/EnvironmentConfig.js';
import { buildAsteroidMesh } from './ShipBuilder.js';
import { InstancedBatch, discTexture, glowMaterial, softGlowTexture } from './InstancedBatch.js';

function makeGlowTexture(colorHex) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const col = new THREE.Color(colorHex);
  const r = Math.round(col.r * 255);
  const g = Math.round(col.g * 255);
  const b = Math.round(col.b * 255);

  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, `rgba(${r},${g},${b},0.65)`);
  grad.addColorStop(0.35, `rgba(${r},${g},${b},0.28)`);
  grad.addColorStop(0.7, `rgba(${r},${g},${b},0.08)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

const NO_ROTATION = { x: 0, y: 0, z: 0 };

export class VFXManager {
  constructor(scene) {
    this.scene = scene;
    this.particles = [];
    this.shockwaves = [];
    this.flashes = [];
    this.queued = [];
    this.lightningArcs = [];
    this.nebulaSprites = [];
    this.nebulaTextures = [];
    this.asteroids = [];
    this.starPoints = null;
    this.starSpeed = 1.0;
    this.cinematicAmbient = false;
    this.shakeIntensity = 0;
    this.graphicsQuality = 'high';

    this.sharedSparkGeo = new THREE.OctahedronGeometry(0.18, 0);
    this.sharedRingGeo = new THREE.RingGeometry(0.4, 0.72, 64);
    this.sharedRingGeo.rotateX(-Math.PI / 2);

    // Everything short-lived renders through three instanced draws instead of one mesh + material each.
    const flash = new THREE.PlaneGeometry(1, 1);
    flash.rotateX(-Math.PI / 2);
    this.sparkBatch = new InstancedBatch(scene, this.sharedSparkGeo, glowMaterial(), 1200, 3);
    this.ringBatch = new InstancedBatch(scene, this.sharedRingGeo, glowMaterial({ side: THREE.DoubleSide }), 64, 2);
    this.flashBatch = new InstancedBatch(scene, flash, glowMaterial({ map: softGlowTexture }), 128, 2);

    this._initStarfield();
  }

  setGraphicsQuality(quality) {
    this.graphicsQuality = quality || 'high';
  }

  setCinematicAmbient(enabled) {
    if (this.cinematicAmbient === enabled) return;
    this.cinematicAmbient = enabled;
    this.starPoints.material.size = enabled ? 0.25 : 0.42;
    this.starPoints.material.opacity = enabled ? 0.46 : 0.9;
    for (const s of this.nebulaSprites) s.material.opacity = s.userData.baseOpacity * (enabled ? 0.65 : 1);
    if (!enabled) for (const ast of this.asteroids) ast.mesh.scale.setScalar(1);
  }

  _initStarfield() {
    if (this.starPoints) {
      this.scene.remove(this.starPoints);
      this.starPoints.geometry.dispose();
    }
    const count = 1350;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 160;
      positions[i * 3 + 1] = -32 + Math.random() * 44;
      positions[i * 3 + 2] = -140 + Math.random() * 190;

      const tint = 0.72 + Math.random() * 0.28;
      colors[i * 3] = tint;
      colors[i * 3 + 1] = tint * (0.9 + Math.random() * 0.1);
      colors[i * 3 + 2] = 1.0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.42,
      map: discTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    this.starPoints = new THREE.Points(geo, mat);
    this.scene.add(this.starPoints);
  }

  applyTheme(theme) {
    this.starSpeed = theme.starSpeed || 1.0;

    for (const s of this.nebulaSprites) {
      this.scene.remove(s);
      s.material.dispose();
    }
    for (const tex of this.nebulaTextures) {
      tex.dispose();
    }
    this.nebulaSprites = [];
    this.nebulaTextures = [];

    const tex1 = makeGlowTexture(theme.nebulaPrimary || 0x265cff);
    const tex2 = makeGlowTexture(theme.nebulaSecondary || 0x9b2cff);
    this.nebulaTextures.push(tex1, tex2);
    const cloudCount = this.graphicsQuality === 'low' ? 6 : 12;

    for (let i = 0; i < cloudCount; i++) {
      const usePrimary = i % 2 === 0;
      const baseOpacity = 0.28 + Math.random() * 0.24;
      const mat = new THREE.SpriteMaterial({
        map: usePrimary ? tex1 : tex2,
        transparent: true,
        opacity: baseOpacity * (this.cinematicAmbient ? 0.65 : 1),
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const sprite = new THREE.Sprite(mat);
      sprite.userData.baseOpacity = baseOpacity;
      const scale = 32 + Math.random() * 46;
      sprite.scale.set(scale, scale, 1);
      sprite.position.set(
        (Math.random() - 0.5) * 90,
        -18 - Math.random() * 24,
        -110 + Math.random() * 145
      );
      sprite.userData.speed = 3.2 + Math.random() * 3.5;
      this.scene.add(sprite);
      this.nebulaSprites.push(sprite);
    }

    for (const ast of this.asteroids) {
      this.scene.remove(ast.mesh);
      ast.mesh.geometry.dispose();
      ast.mesh.material.dispose();
    }
    this.asteroids = [];

    const astCount =
      this.graphicsQuality === 'low'
        ? Math.max(4, Math.floor((theme.asteroidCount || 12) * 0.5))
        : theme.asteroidCount || 14;

    for (let i = 0; i < astCount; i++) {
      const radius = 0.8 + Math.random() * 2.2;
      const mesh = buildAsteroidMesh(theme.asteroidColor || 0x565c6b, radius);
      const sideBias = Math.random() < 0.65 ? -4.5 - Math.random() * 12 : -2.5 - Math.random() * 6;
      mesh.position.set(
        (Math.random() - 0.5) * 65,
        sideBias,
        -100 + Math.random() * 135
      );
      this.scene.add(mesh);
      this.asteroids.push({
        mesh,
        rotX: (Math.random() - 0.5) * 0.9,
        rotY: (Math.random() - 0.5) * 0.9,
        speed: 8 + Math.random() * 12
      });
    }
  }

  addShake(amount) {
    this.shakeIntensity = Math.min(2.0, this.shakeIntensity + amount);
  }

  getShakeOffset(dt, enabled = true) {
    if (this.shakeIntensity <= 0.005) {
      this.shakeIntensity = 0;
      return { x: 0, y: 0 };
    }
    const mag = enabled ? this.shakeIntensity : 0;
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 3.8);
    return {
      x: (Math.random() - 0.5) * mag * 1.1,
      y: (Math.random() - 0.5) * mag * 1.1
    };
  }

  spawnExplosion(position, color = 0xff7722, scale = 1.0) {
    const countBase = this.graphicsQuality === 'low' ? 10 : this.graphicsQuality === 'medium' ? 18 : 26;
    const count = Math.round(countBase * Math.min(2.4, scale));

    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.5) * Math.PI;
      const spd = (6 + Math.random() * 16) * (0.7 + scale * 0.4);
      this._addParticle(
        position,
        i % 3 === 0 ? 0xffffff : color,
        Math.cos(theta) * Math.cos(phi) * spd,
        Math.sin(phi) * spd * 0.6,
        Math.sin(theta) * Math.cos(phi) * spd,
        (0.55 + Math.random() * 1.15) * scale,
        0.35 + Math.random() * 0.4,
        0.75,
        6 + Math.random() * 6
      );
    }

    this.spawnFlash(position, color, 4.2 * scale, 0.2);
    this.spawnShockwave(position, color, scale * 1.85);
  }

  spawnHitSparks(position, color = 0x55eeff) {
    const count = this.graphicsQuality === 'low' ? 3 : 6;
    for (let i = 0; i < count; i++) {
      this._addParticle(
        position,
        color,
        (Math.random() - 0.5) * 12,
        (Math.random() - 0.5) * 6,
        (Math.random() - 0.5) * 12,
        0.45,
        0.16 + Math.random() * 0.12,
        0.28,
        10
      );
    }
  }

  _addParticle(position, color, vx, vy, vz, scale, life, maxLife, rotSpeed) {
    if (this.particles.length >= this.sparkBatch.capacity) return;
    this.particles.push({
      pos: new THREE.Vector3().copy(position),
      vel: new THREE.Vector3(vx, vy, vz),
      rotation: { x: 0, y: 0, z: 0 },
      color,
      scale,
      life,
      maxLife,
      rotSpeed
    });
  }

  spawnShockwave(position, color = 0x00e5ff, maxScale = 3.5) {
    if (this.shockwaves.length >= this.ringBatch.capacity) this.shockwaves.shift();
    this.shockwaves.push({
      pos: new THREE.Vector3(position.x, position.y + 0.15, position.z),
      color,
      life: 0.38,
      maxLife: 0.38,
      maxScale
    });
  }

  /** Soft additive bloom: muzzle flashes, impacts, and the heart of every explosion. */
  spawnFlash(position, color, size, life = 0.07) {
    if (this.flashes.length >= this.flashBatch.capacity) this.flashes.shift();
    this.flashes.push({
      pos: new THREE.Vector3(position.x, position.y + 0.1, position.z),
      color,
      size,
      life,
      maxLife: life
    });
  }

  /** Runs `effect` after `delay` seconds of game time, so big kills can build up instead of landing on one frame. */
  queue(delay, effect) {
    this.queued.push({ delay, effect });
  }

  /**
   * Renders a jagged 3D glowing Chain-Lightning Tesla Arc between two world positions!
   */
  spawnLightningArc(startPos, endPos, color = 0xbb6bff) {
    const segments = 7;
    const pts = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const p = new THREE.Vector3().lerpVectors(startPos, endPos, t);
      if (i > 0 && i < segments) {
        p.x += (Math.random() - 0.5) * 1.4;
        p.y += (Math.random() - 0.5) * 0.9;
        p.z += (Math.random() - 0.5) * 1.1;
      }
      pts.push(p);
    }

    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending
    });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);

    // Second inner white core arc
    const coreMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending
    });
    const coreLine = new THREE.Line(geo.clone(), coreMat);
    coreLine.position.y += 0.08;
    this.scene.add(coreLine);

    this.lightningArcs.push({
      lines: [line, coreLine],
      life: 0.22,
      maxLife: 0.22
    });
  }

  update(dt, warpFactor = 1.0, ambientActivity = 1) {
    const cinematic = this.cinematicAmbient;
    if (this.starPoints) {
      const pos = this.starPoints.geometry.attributes.position;
      const moveZ = 34 * this.starSpeed * (cinematic ? ORBITAL_SPEED.stars : warpFactor) * dt;
      for (let i = 0; i < pos.count; i++) {
        let z = pos.getZ(i) + moveZ;
        if (cinematic) {
          if (z > 72) z -= 252;
        } else if (z > 48) {
          z = -142;
          pos.setX(i, (Math.random() - 0.5) * 160);
        }
        pos.setZ(i, z);
      }
      pos.needsUpdate = true;
    }

    for (const s of this.nebulaSprites) {
      s.position.z += s.userData.speed * (cinematic ? ORBITAL_SPEED.nebula : warpFactor) * dt;
      if (cinematic) {
        if (s.position.z > 87) s.position.z -= 270;
        // Large soft sprites fade out before either camera can see their wrap.
        const edge = THREE.MathUtils.smoothstep(s.position.z, -183, -143) * (1 - THREE.MathUtils.smoothstep(s.position.z, 24, 64));
        s.material.opacity = s.userData.baseOpacity * 0.65 * edge;
      } else if (s.position.z > 45) {
        s.position.z = -115;
        s.position.x = (Math.random() - 0.5) * 90;
      }
    }

    const asteroidScale = 0.34 + 0.51 * ambientActivity;
    for (const ast of this.asteroids) {
      ast.mesh.position.z += ast.speed * (cinematic ? 1 : warpFactor) * dt;
      ast.mesh.rotation.x += ast.rotX * dt;
      ast.mesh.rotation.y += ast.rotY * dt;
      if (cinematic) {
        if (ast.mesh.position.z > 69) ast.mesh.position.z -= 213;
        const edge = THREE.MathUtils.smoothstep(ast.mesh.position.z, -144, -120) * (1 - THREE.MathUtils.smoothstep(ast.mesh.position.z, 50, 69));
        ast.mesh.scale.setScalar(edge * asteroidScale);
      } else if (ast.mesh.position.z > 36) {
        ast.mesh.position.z = -105;
        ast.mesh.position.x = (Math.random() - 0.5) * 68;
      }
    }

    for (let i = this.queued.length - 1; i >= 0; i--) {
      const item = this.queued[i];
      item.delay -= dt;
      if (item.delay > 0) continue;
      this.queued.splice(i, 1);
      item.effect();
    }

    // Frame-rate independent equivalents of the old per-frame 0.95 / 0.96 damping at 60 fps.
    const drag = Math.pow(0.95, dt * 60);
    const shrink = Math.pow(0.96, dt * 60);
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles[i] = this.particles[this.particles.length - 1];
        this.particles.pop();
        continue;
      }
      p.pos.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(drag);
      p.rotation.x += p.rotSpeed * dt;
      p.rotation.y += p.rotSpeed * dt;
      p.scale *= shrink;
    }

    for (const list of [this.shockwaves, this.flashes]) {
      for (let i = list.length - 1; i >= 0; i--) {
        list[i].life -= dt;
        if (list[i].life <= 0) list.splice(i, 1);
      }
    }

    for (let i = this.lightningArcs.length - 1; i >= 0; i--) {
      const arc = this.lightningArcs[i];
      arc.life -= dt;
      if (arc.life <= 0) {
        for (const l of arc.lines) {
          this.scene.remove(l);
          l.geometry.dispose();
          l.material.dispose();
        }
        this.lightningArcs.splice(i, 1);
        continue;
      }
      const ratio = arc.life / arc.maxLife;
      for (const l of arc.lines) {
        l.material.opacity = ratio;
      }
    }
  }

  /** Writes this frame's effects to the GPU. Call once, right before rendering. */
  syncVisuals() {
    this.sparkBatch.begin();
    for (const p of this.particles) {
      this.sparkBatch.add(p.pos, p.rotation, p.scale, p.scale, p.scale, p.color, Math.min(1, (p.life / p.maxLife) * 1.3));
    }
    this.sparkBatch.end();

    this.ringBatch.begin();
    for (const s of this.shockwaves) {
      const prog = 1 - s.life / s.maxLife;
      const scale = 0.3 + prog * s.maxScale;
      this.ringBatch.add(s.pos, NO_ROTATION, scale, scale, scale, s.color, (1 - prog) * 0.85);
    }
    this.ringBatch.end();

    this.flashBatch.begin();
    for (const f of this.flashes) {
      const left = f.life / f.maxLife;
      const size = f.size * (1.25 - left * 0.25);
      this.flashBatch.add(f.pos, NO_ROTATION, size, 1, size, f.color, left);
    }
    this.flashBatch.end();
  }

  clearEffects() {
    this.particles = [];
    this.shockwaves = [];
    this.flashes = [];
    this.queued = [];
    for (const arc of this.lightningArcs) {
      for (const l of arc.lines) {
        this.scene.remove(l);
        l.geometry.dispose();
        l.material.dispose();
      }
    }
    this.lightningArcs = [];
  }
}
