import * as THREE from 'three';
import { GAME_CONSTANTS } from '../game/types';
import type { ModelLoader } from '../assets/ModelLoader';

const TRAIL_SEGMENTS = 18;

/**
 * 3D Soccer Ball with classic pentagon/hexagon pattern, physical rolling rotation,
 * ground shadow, and the iconic tapered white shot trail seen in the reference screenshot.
 */
export class BallVisual {
  public readonly group = new THREE.Group();
  private readonly ballMesh: THREE.Object3D;
  private readonly shadowMesh: THREE.Mesh;
  private readonly trailMesh: THREE.Mesh;
  private readonly trailHistory: THREE.Vector3[] = [];
  private trailActive = false;

  private readonly rollAxis = new THREE.Vector3();
  private readonly upAxis = new THREE.Vector3(0, 1, 0);
  private readonly lastPos = new THREE.Vector3();

  constructor(ballMesh: THREE.Object3D) {
    this.ballMesh = ballMesh;
    this.group.add(this.ballMesh);

    // Dynamic contact shadow
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 128;
    shadowCanvas.height = 128;
    const ctx = shadowCanvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 58);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.5)');
    grad.addColorStop(0.6, 'rgba(0, 0, 0, 0.22)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);

    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    this.shadowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.55, 1.55).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    );
    this.shadowMesh.position.y = 0.03;
    this.group.add(this.shadowMesh);

    // Tapered white shot ribbon mesh
    const trailGeo = new THREE.BufferGeometry();
    const positions = new Float32Array(TRAIL_SEGMENTS * 2 * 3);
    const alphas = new Float32Array(TRAIL_SEGMENTS * 2);
    const indices: number[] = [];
    for (let i = 0; i < TRAIL_SEGMENTS - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    trailGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    trailGeo.setAttribute('alpha', new THREE.BufferAttribute(alphas, 1));
    trailGeo.setIndex(indices);

    const trailMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.trailMesh = new THREE.Mesh(trailGeo, trailMat);
    this.trailMesh.visible = false;
    this.trailMesh.frustumCulled = false;
    this.trailMesh.renderOrder = 8;
    this.group.add(this.trailMesh);
  }

  public static async create(modelLoader: ModelLoader): Promise<BallVisual> {
    const external = await modelLoader.createInstance('ball');
    if (external) {
      return new BallVisual(external.scene);
    }

    const tex = createSoccerBallTexture();
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(GAME_CONSTANTS.BALL_RADIUS, 24, 20),
      new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.35,
        metalness: 0.05,
      })
    );
    mesh.castShadow = true;
    return new BallVisual(mesh);
  }

  public reset(x: number, y: number, z: number): void {
    this.ballMesh.position.set(x, y, z);
    this.shadowMesh.position.set(x, 0.03, z);
    this.shadowMesh.scale.setScalar(1);
    this.lastPos.set(x, y, z);
    this.clearTrail();
  }

  /** Current ball position and whether the speed trail is on (for the replay recorder). */
  public getReplayState(): { x: number; y: number; z: number; trail: boolean } {
    const p = this.ballMesh.position;
    return { x: p.x, y: p.y, z: p.z, trail: this.trailActive };
  }

  public setTrailActive(active: boolean): void {
    this.trailActive = active;
    if (!active) {
      this.clearTrail();
    }
  }

  public clearTrail(): void {
    this.trailHistory.length = 0;
    this.trailMesh.visible = false;
  }

  public updatePosition(x: number, y: number, z: number): void {
    const dx = x - this.lastPos.x;
    const dz = z - this.lastPos.z;
    const dist = Math.hypot(dx, dz);

    // Physical ball roll around axis perpendicular to travel
    if (dist > 0.001) {
      const moveDir = new THREE.Vector3(dx / dist, 0, dz / dist);
      this.rollAxis.crossVectors(this.upAxis, moveDir).normalize();
      const angle = dist / GAME_CONSTANTS.BALL_RADIUS;
      this.ballMesh.rotateOnWorldAxis(this.rollAxis, angle);
    }

    this.ballMesh.position.set(x, y, z);
    this.lastPos.set(x, y, z);

    // Shadow stays on ground and softens with height
    this.shadowMesh.position.set(x, 0.03, z);
    const heightFactor = Math.max(0.45, 1.0 - (y - GAME_CONSTANTS.BALL_RADIUS) * 0.22);
    this.shadowMesh.scale.setScalar(heightFactor);
    (this.shadowMesh.material as THREE.MeshBasicMaterial).opacity = heightFactor;

    if (this.trailActive) {
      this.pushTrailPoint(x, Math.max(0.22, y * 0.85), z);
    }
  }

  private pushTrailPoint(x: number, y: number, z: number): void {
    this.trailHistory.unshift(new THREE.Vector3(x, y, z));
    if (this.trailHistory.length > TRAIL_SEGMENTS) {
      this.trailHistory.pop();
    }
    if (this.trailHistory.length < 2) {
      this.trailMesh.visible = false;
      return;
    }

    const posAttr = this.trailMesh.geometry.attributes.position as THREE.BufferAttribute;
    const count = this.trailHistory.length;
    const perp = new THREE.Vector3();
    const tangent = new THREE.Vector3();

    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
      const idx = Math.min(i, count - 1);
      const curr = this.trailHistory[idx];
      const next = this.trailHistory[Math.min(idx + 1, count - 1)];
      const prev = this.trailHistory[Math.max(idx - 1, 0)];

      tangent.subVectors(prev, next);
      if (tangent.lengthSq() < 1e-6) {
        tangent.set(0, 0, -1);
      } else {
        tangent.normalize();
      }
      perp.set(-tangent.z, 0, tangent.x).normalize();

      // Taper from ball width near head down to needle point at tail (matches reference image!)
      const t = i / (TRAIL_SEGMENTS - 1);
      const halfWidth = GAME_CONSTANTS.BALL_RADIUS * 0.92 * Math.pow(1 - t, 1.35);

      posAttr.setXYZ(i * 2, curr.x + perp.x * halfWidth, curr.y, curr.z + perp.z * halfWidth);
      posAttr.setXYZ(i * 2 + 1, curr.x - perp.x * halfWidth, curr.y, curr.z - perp.z * halfWidth);
    }

    posAttr.needsUpdate = true;
    this.trailMesh.visible = true;
  }
}

function createSoccerBallTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Crisp white leather base
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 512, 256);

  // Subtle panel seam lines
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3;

  // Classic black pentagons arranged cleanly in equirectangular projection
  const drawPentagon = (cx: number, cy: number, rx: number, ry: number) => {
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
      const px = cx + Math.cos(a) * rx;
      const py = cy + Math.sin(a) * ry;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#111827';
    ctx.fill();
    ctx.stroke();
  };

  // Polar caps
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, 512, 22);
  ctx.fillRect(0, 234, 512, 22);

  // Upper & lower pentagon rings
  const cols = 5;
  for (let i = 0; i < cols; i++) {
    const x1 = (i + 0.5) * (512 / cols);
    drawPentagon(x1, 78, 28, 25);

    const x2 = ((i + 1) % cols) * (512 / cols);
    drawPentagon(x2, 178, 28, 25);
    if (x2 === 0) {
      drawPentagon(512, 178, 28, 25);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
