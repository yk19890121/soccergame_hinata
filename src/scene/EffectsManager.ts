import * as THREE from 'three';

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rotX: number;
  rotY: number;
  life: number;
  maxLife: number;
  gravity: number;
}

/**
 * Lightweight 3D particle system for joyful goal confetti, kick dust puffs,
 * and tackle/block impact sparks.
 */
export class EffectsManager {
  public readonly group = new THREE.Group();
  private readonly particles: Particle[] = [];

  private readonly confettiGeo = new THREE.PlaneGeometry(0.45, 0.28);
  private readonly puffGeo = new THREE.SphereGeometry(0.2, 8, 8);
  private readonly confettiColors = [0xfacc15, 0x38bdf8, 0xf97316, 0x22c55e, 0xec4899, 0xffffff];

  public spawnGoalConfetti(x: number, z: number): void {
    for (let i = 0; i < 65; i++) {
      const color = this.confettiColors[i % this.confettiColors.length];
      const mat = new THREE.MeshBasicMaterial({
        color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(this.confettiGeo, mat);
      mesh.position.set(
        x + (Math.random() - 0.5) * 7.5,
        1.2 + Math.random() * 1.8,
        z + (Math.random() - 0.5) * 1.6
      );
      this.group.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const spread = 2.0 + Math.random() * 6.5;
      this.particles.push({
        mesh,
        vx: Math.cos(angle) * spread,
        vy: 5.5 + Math.random() * 6.5,
        vz: Math.sin(angle) * spread + 1.5,
        rotX: (Math.random() - 0.5) * 12,
        rotY: (Math.random() - 0.5) * 12,
        life: 0,
        maxLife: 1.6 + Math.random() * 0.9,
        gravity: 9.2,
      });
    }
  }

  public spawnKickBurst(x: number, z: number): void {
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xffffff : 0xd9f99d,
        transparent: true,
        opacity: 0.85,
      });
      const mesh = new THREE.Mesh(this.puffGeo, mat);
      mesh.position.set(x, 0.35, z);
      this.group.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 3.0;
      this.particles.push({
        mesh,
        vx: Math.cos(angle) * spd,
        vy: 1.4 + Math.random() * 2.0,
        vz: Math.sin(angle) * spd,
        rotX: 0,
        rotY: 0,
        life: 0,
        maxLife: 0.42 + Math.random() * 0.2,
        gravity: 5.0,
      });
    }
  }

  public spawnImpactBurst(x: number, z: number, colorHex = 0xff5252): void {
    for (let i = 0; i < 18; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 3 === 0 ? 0xfef08a : colorHex,
        transparent: true,
        opacity: 0.95,
      });
      const mesh = new THREE.Mesh(this.puffGeo, mat);
      mesh.scale.setScalar(0.85);
      mesh.position.set(x, 0.75, z);
      this.group.add(mesh);

      const angle = Math.random() * Math.PI * 2;
      const spd = 2.2 + Math.random() * 4.8;
      this.particles.push({
        mesh,
        vx: Math.cos(angle) * spd,
        vy: 2.2 + Math.random() * 3.5,
        vz: Math.sin(angle) * spd,
        rotX: 0,
        rotY: 0,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.25,
        gravity: 8.5,
      });
    }
  }

  public clear(): void {
    for (const p of this.particles) {
      this.group.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
    this.particles.length = 0;
  }

  public update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.group.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }

      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.05, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += p.rotX * dt;
      p.mesh.rotation.y += p.rotY * dt;

      const remain = 1 - p.life / p.maxLife;
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.min(1, remain * 1.4);
    }
  }
}
