import * as THREE from 'three';
import type { Vec2 } from '../game/types';

/**
 * Flowing dashed ribbon + arrow head drawn on the grass between the passer and the receiver.
 * Green when the pass lane is open, faint red when an enemy is standing in the way.
 */
export class PassLineVisual {
  public readonly group = new THREE.Group();

  private readonly ribbon: THREE.Mesh;
  private readonly head: THREE.Mesh;
  private readonly ribbonMat: THREE.MeshBasicMaterial;
  private readonly headMat: THREE.MeshBasicMaterial;
  private readonly tex: THREE.CanvasTexture;

  constructor() {
    this.group.name = 'PassLine';
    this.group.visible = false;

    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 32;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 128, 32);
    ctx.fillStyle = '#ffffff';
    const r = 12;
    const x0 = 6;
    const w = 76;
    ctx.beginPath();
    ctx.moveTo(x0 + r, 4);
    ctx.lineTo(x0 + w - r, 4);
    ctx.quadraticCurveTo(x0 + w, 4, x0 + w, 4 + r);
    ctx.lineTo(x0 + w, 28 - r);
    ctx.quadraticCurveTo(x0 + w, 28, x0 + w - r, 28);
    ctx.lineTo(x0 + r, 28);
    ctx.quadraticCurveTo(x0, 28, x0, 28 - r);
    ctx.lineTo(x0, 4 + r);
    ctx.quadraticCurveTo(x0, 4, x0 + r, 4);
    ctx.fill();

    this.tex = new THREE.CanvasTexture(canvas);
    this.tex.wrapS = THREE.RepeatWrapping;
    this.tex.wrapT = THREE.ClampToEdgeWrapping;
    this.tex.colorSpace = THREE.SRGBColorSpace;

    this.ribbonMat = new THREE.MeshBasicMaterial({
      map: this.tex,
      color: 0x34d399,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      toneMapped: false,
    });
    this.ribbon = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.ribbonMat);
    this.ribbon.renderOrder = 6;
    this.group.add(this.ribbon);

    const tri = new THREE.Shape();
    tri.moveTo(1.1, 0);
    tri.lineTo(-0.5, 0.9);
    tri.lineTo(-0.5, -0.9);
    tri.closePath();
    const headGeo = new THREE.ShapeGeometry(tri).rotateX(-Math.PI / 2);
    this.headMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      toneMapped: false,
    });
    this.head = new THREE.Mesh(headGeo, this.headMat);
    this.head.renderOrder = 6;
    this.group.add(this.head);
  }

  public update(from: Vec2, to: Vec2, visible: boolean, open: boolean, elapsed: number): void {
    this.group.visible = visible;
    if (!visible) return;

    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.5) {
      this.group.visible = false;
      return;
    }
    const ux = dx / dist;
    const uz = dz / dist;
    const yaw = -Math.atan2(dz, dx);

    // keep a little clearance around both characters
    const startPad = 1.4;
    const endPad = 1.9;
    const len = Math.max(0.1, dist - startPad - endPad);
    const mx = from.x + ux * (startPad + len / 2);
    const mz = from.z + uz * (startPad + len / 2);

    this.ribbon.position.set(mx, 0.09, mz);
    this.ribbon.rotation.y = yaw;
    this.ribbon.scale.set(len, 1, 0.5);
    this.tex.repeat.set(len / 2.2, 1);
    this.tex.offset.x = -elapsed * (open ? 0.9 : 0.15);

    this.head.position.set(to.x - ux * (endPad - 0.6), 0.1, to.z - uz * (endPad - 0.6));
    this.head.rotation.y = yaw;

    const color = open ? 0x34d399 : 0xff5a5a;
    this.ribbonMat.color.setHex(color);
    this.headMat.color.setHex(color);
    const pulse = open ? 0.9 + Math.sin(elapsed * 6) * 0.08 : 0.5;
    this.ribbonMat.opacity = pulse;
    this.headMat.opacity = pulse;
  }
}
