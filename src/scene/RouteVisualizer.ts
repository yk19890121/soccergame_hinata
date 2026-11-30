import * as THREE from 'three';
import { PITCH } from '../game/types';
import type { DribbleRoute, Vec2 } from '../game/types';

/**
 * Renders 3D tactical guidance on the grass:
 * 1. Mouse/touch drawn dribble path (glowing golden ribbon + directional markers)
 * 2. Pulsing Shoot Point target beacon where the player automatically fires
 * 3. Shot lane preview line toward the goal (cyan when clear, coral-red when blocked by a defender)
 * 4. Manual control aim arrow directly ahead of the player so kids clearly see their shot course
 */
export class RouteVisualizer {
  public readonly group = new THREE.Group();

  private routeLineMesh: THREE.Mesh | null = null;
  private shotPreviewRibbon: THREE.Mesh | null = null;
  private readonly shootPointGroup = new THREE.Group();
  private readonly shootRingOuter: THREE.Mesh;
  private readonly shootRingInner: THREE.Mesh;
  private readonly shootBeacon: THREE.Mesh;

  private readonly goalTargetMarker: THREE.Mesh;

  private readonly manualAimGroup = new THREE.Group();
  private readonly manualAimShaft: THREE.Mesh;
  private readonly manualAimHead: THREE.Mesh;
  private readonly manualAimMat: THREE.MeshBasicMaterial;

  constructor() {
    this.group.name = 'RouteVisualizer';

    // --- Shoot Point pulsing bullseye marker ---
    const outerGeo = new THREE.RingGeometry(1.05, 1.48, 32);
    outerGeo.rotateX(-Math.PI / 2);
    this.shootRingOuter = new THREE.Mesh(
      outerGeo,
      new THREE.MeshBasicMaterial({
        color: 0xff5722,
        transparent: true,
        opacity: 0.94,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.shootRingOuter.position.y = 0.06;

    const innerGeo = new THREE.CircleGeometry(0.62, 24);
    innerGeo.rotateX(-Math.PI / 2);
    this.shootRingInner = new THREE.Mesh(
      innerGeo,
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      })
    );
    this.shootRingInner.position.y = 0.07;

    // Floating octahedron diamond beacon above shoot point
    this.shootBeacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.52, 0),
      new THREE.MeshStandardMaterial({
        color: 0xff6b2b,
        emissive: 0xff4500,
        emissiveIntensity: 0.5,
        roughness: 0.25,
      })
    );
    this.shootBeacon.position.y = 1.6;

    this.shootPointGroup.add(this.shootRingOuter, this.shootRingInner, this.shootBeacon);
    this.shootPointGroup.visible = false;
    this.group.add(this.shootPointGroup);

    // --- Goal aim target ring ---
    const goalTargetGeo = new THREE.RingGeometry(0.55, 0.85, 24);
    goalTargetGeo.rotateX(-Math.PI / 2);
    this.goalTargetMarker = new THREE.Mesh(
      goalTargetGeo,
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.goalTargetMarker.position.y = 0.09;
    this.goalTargetMarker.visible = false;
    this.group.add(this.goalTargetMarker);

    // --- Manual aim arrow ahead of player ---
    this.manualAimMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const shaftGeo = new THREE.PlaneGeometry(0.45, 3.8);
    shaftGeo.rotateX(-Math.PI / 2);
    this.manualAimShaft = new THREE.Mesh(shaftGeo, this.manualAimMat);
    this.manualAimShaft.position.set(0, 0.055, -2.9);

    const headShape = new THREE.Shape();
    headShape.moveTo(0, 0.82);
    headShape.lineTo(-0.72, -0.45);
    headShape.lineTo(0.72, -0.45);
    headShape.closePath();
    const headGeo = new THREE.ShapeGeometry(headShape);
    headGeo.rotateX(-Math.PI / 2);
    this.manualAimHead = new THREE.Mesh(headGeo, this.manualAimMat);
    this.manualAimHead.position.set(0, 0.056, -5.0);

    this.manualAimGroup.add(this.manualAimShaft, this.manualAimHead);
    this.manualAimGroup.visible = false;
    this.group.add(this.manualAimGroup);
  }

  public setRoute(
    route: DribbleRoute | null,
    playerPos: Vec2,
    laneBlocked: boolean,
    hideBeacon = false
  ): void {
    // Clean old ribbons
    if (this.routeLineMesh) {
      this.group.remove(this.routeLineMesh);
      this.routeLineMesh.geometry.dispose();
      (this.routeLineMesh.material as THREE.Material).dispose();
      this.routeLineMesh = null;
    }
    if (this.shotPreviewRibbon) {
      this.group.remove(this.shotPreviewRibbon);
      this.shotPreviewRibbon.geometry.dispose();
      (this.shotPreviewRibbon.material as THREE.Material).dispose();
      this.shotPreviewRibbon = null;
    }

    if (!route || route.points.length === 0) {
      this.shootPointGroup.visible = false;
      this.goalTargetMarker.visible = false;
      return;
    }

    // Build smooth ribbon geometry on grass from player through remaining waypoints
    if (!hideBeacon) {
      const pts: Vec2[] = [playerPos, ...route.points];
      if (pts.length >= 2) {
        this.routeLineMesh = buildFlatRibbonMesh(pts, 0.44, 0xffcb05);
        this.group.add(this.routeLineMesh);
      }
    }

    if (route.shootPoint) {
      this.shootPointGroup.visible = !hideBeacon;
      this.shootPointGroup.position.set(route.shootPoint.x, 0, route.shootPoint.z);

      const previewColor = laneBlocked ? 0xff4d4f : 0xffffff;
      this.shotPreviewRibbon = buildDashedShotRibbon(
        route.shootPoint,
        { x: route.goalTargetX, z: PITCH.GOAL_LINE_Z + 0.35 },
        0.26,
        previewColor
      );
      this.group.add(this.shotPreviewRibbon);

      this.goalTargetMarker.position.set(route.goalTargetX, 0.09, PITCH.GOAL_LINE_Z + 0.25);
      (this.goalTargetMarker.material as THREE.MeshBasicMaterial).color.setHex(
        laneBlocked ? 0xff4d4f : 0x00e5ff
      );
      this.goalTargetMarker.visible = !hideBeacon;
    } else {
      this.shootPointGroup.visible = false;
      this.goalTargetMarker.visible = false;
    }
  }

  public setManualAim(
    visible: boolean,
    origin: Vec2,
    dirX: number,
    dirZ: number,
    laneBlocked: boolean
  ): void {
    this.manualAimGroup.visible = visible;
    if (!visible) return;
    this.manualAimGroup.position.set(origin.x, 0, origin.z);
    // Arrow points along -Z in local space; rotate to match (dirX, dirZ)
    const angle = Math.atan2(-dirX, -dirZ);
    this.manualAimGroup.rotation.y = angle;
    this.manualAimMat.color.setHex(laneBlocked ? 0xff6b6b : 0xffffff);
    this.manualAimMat.opacity = laneBlocked ? 0.72 : 0.6;
  }

  public update(elapsed: number): void {
    if (this.shootPointGroup.visible) {
      const pulse = 1.0 + Math.sin(elapsed * 6.5) * 0.14;
      this.shootRingOuter.scale.set(pulse, pulse, 1);
      this.shootBeacon.position.y = 1.15 + Math.sin(elapsed * 4.5) * 0.22;
      this.shootBeacon.rotation.y = elapsed * 2.4;
    }
    if (this.goalTargetMarker.visible) {
      const gPulse = 1.0 + Math.cos(elapsed * 5.0) * 0.12;
      this.goalTargetMarker.scale.set(gPulse, gPulse, 1);
    }
  }
}

function buildFlatRibbonMesh(points: Vec2[], halfWidth: number, colorHex: number): THREE.Mesh {
  const n = points.length;
  const positions = new Float32Array(n * 2 * 3);
  const indices: number[] = [];

  for (let i = 0; i < n; i++) {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(n - 1, i + 1)];
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const len = Math.hypot(tx, tz);
    if (len < 1e-5) {
      tx = 0;
      tz = -1;
    } else {
      tx /= len;
      tz /= len;
    }
    // Perpendicular on XZ plane
    const px = -tz;
    const pz = tx;
    const curr = points[i];

    positions[i * 6] = curr.x + px * halfWidth;
    positions[i * 6 + 1] = 0.065;
    positions[i * 6 + 2] = curr.z + pz * halfWidth;

    positions[i * 6 + 3] = curr.x - px * halfWidth;
    positions[i * 6 + 4] = 0.065;
    positions[i * 6 + 5] = curr.z - pz * halfWidth;

    if (i < n - 1) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);

  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 6;
  return mesh;
}

function buildDashedShotRibbon(
  from: Vec2,
  to: Vec2,
  halfWidth: number,
  colorHex: number
): THREE.Mesh {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const totalLen = Math.hypot(dx, dz);
  const ux = totalLen > 1e-4 ? dx / totalLen : 0;
  const uz = totalLen > 1e-4 ? dz / totalLen : -1;
  const px = -uz;
  const pz = ux;

  const dashLen = 1.15;
  const gapLen = 0.75;
  const stride = dashLen + gapLen;

  const positions: number[] = [];
  const indices: number[] = [];
  let vertOffset = 0;

  for (let dist = 0.6; dist < Math.max(0.6, totalLen - 1.3); dist += stride) {
    const start = dist;
    const end = Math.min(totalLen - 1.25, dist + dashLen);
    if (end - start < 0.2) break;

    const sx = from.x + ux * start;
    const sz = from.z + uz * start;
    const ex = from.x + ux * end;
    const ez = from.z + uz * end;

    positions.push(
      sx + px * halfWidth, 0.1, sz + pz * halfWidth,
      sx - px * halfWidth, 0.1, sz - pz * halfWidth,
      ex + px * halfWidth, 0.1, ez + pz * halfWidth,
      ex - px * halfWidth, 0.1, ez - pz * halfWidth
    );

    const a = vertOffset;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    vertOffset += 4;
  }

  // Crisp arrowhead triangle pointing right into the goal target
  if (totalLen > 1.6) {
    const baseDist = totalLen - 1.35;
    const bx = from.x + ux * baseDist;
    const bz = from.z + uz * baseDist;
    const tipX = to.x;
    const tipZ = to.z;
    const headHW = halfWidth * 3.1;
    positions.push(
      bx + px * headHW, 0.105, bz + pz * headHW,
      bx - px * headHW, 0.105, bz - pz * headHW,
      tipX, 0.105, tipZ
    );
    indices.push(vertOffset, vertOffset + 1, vertOffset + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);

  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.94,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 7;
  return mesh;
}

