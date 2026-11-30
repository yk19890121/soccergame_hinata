import * as THREE from 'three';
import { PITCH } from '../game/types';

/**
 * Dynamically frames the 3D PerspectiveCamera so 100% of the entire half-court
 * (both touchlines, center circle + player at bottom, goal + perimeter boards at top)
 * fits comfortably on screen across every aspect ratio (desktop widescreen, tablet, portrait phone).
 */
export class CameraRig {
  public readonly camera: THREE.PerspectiveCamera;

  private readonly target = new THREE.Vector3(0, 0, -1.2);
  private readonly basePosition = new THREE.Vector3(0, 42, 46);
  private shakeTimer = 0;
  private shakeStrength = 0;

  constructor() {
    this.camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.5, 260);
    this.fitHalfCourt(window.innerWidth, window.innerHeight, false);
  }

  /**
   * Mathematically solves for the exact camera distance along an elevated broadcast pitch angle
   * so all 8 corners of the half-court bounding box stay cleanly inside the visible viewport,
   * accounting for top HUD bar and bottom touch controls when on mobile/touch viewports.
   */
  public fitHalfCourt(viewportW: number, viewportH: number, reserveTouchBottom: boolean): void {
    const aspect = Math.max(0.35, viewportW / Math.max(1, viewportH));
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 0.9 ? 44 : 38;
    this.camera.updateProjectionMatrix();

    // Slightly steeper viewing angle on narrow portrait phones so the full width & depth read crisply
    const elevationDeg = aspect < 0.85 ? 55 : 49;
    const elevRad = THREE.MathUtils.degToRad(elevationDeg);
    const dir = new THREE.Vector3(0, Math.sin(elevRad), Math.cos(elevRad)).normalize();

    // Target slightly forward of geometric center to leave breathing room for top stands & bottom bar
    this.target.set(0, 0, reserveTouchBottom ? 2.4 : 0.6);

    // Full half-court bounding corners (includes left/right touchlines, goal + net + boards + front stands, center circle)
    const minX = -(PITCH.HALF_WIDTH + 1.8);
    const maxX = PITCH.HALF_WIDTH + 1.8;
    const minZ = PITCH.GOAL_LINE_Z - 6.8;
    const maxZ = PITCH.HALFWAY_LINE_Z + 2.2;
    const corners = [
      new THREE.Vector3(minX, 0, minZ),
      new THREE.Vector3(maxX, 0, minZ),
      new THREE.Vector3(minX, 0, maxZ),
      new THREE.Vector3(maxX, 0, maxZ),
      new THREE.Vector3(-PITCH.GOAL_HALF_WIDTH, PITCH.GOAL_HEIGHT + 0.8, PITCH.GOAL_LINE_Z),
      new THREE.Vector3(PITCH.GOAL_HALF_WIDTH, PITCH.GOAL_HEIGHT + 0.8, PITCH.GOAL_LINE_Z),
    ];

    // Safe viewport NDC margins (reserve top for HUD bar, bottom for kickoff/touch controls)
    const maxAbsX = 0.94;
    const maxTopY = 0.82;
    const minBottomY = reserveTouchBottom ? -0.64 : -0.78;

    // Binary search for the tightest distance that keeps every corner inside safe NDC bounds
    let lo = 25;
    let hi = 170;
    const testCam = this.camera.clone();
    const projected = new THREE.Vector3();

    for (let iter = 0; iter < 24; iter++) {
      const mid = (lo + hi) * 0.5;
      testCam.position.copy(this.target).addScaledVector(dir, mid);
      testCam.lookAt(this.target);
      testCam.updateMatrixWorld();

      let fits = true;
      for (const c of corners) {
        projected.copy(c).project(testCam);
        if (
          Math.abs(projected.x) > maxAbsX ||
          projected.y > maxTopY ||
          projected.y < minBottomY ||
          projected.z < -1 ||
          projected.z > 1
        ) {
          fits = false;
          break;
        }
      }

      if (fits) {
        hi = mid;
      } else {
        lo = mid;
      }
    }

    this.basePosition.copy(this.target).addScaledVector(dir, hi);
    this.camera.position.copy(this.basePosition);
    this.camera.lookAt(this.target);
  }

  public triggerShake(strength = 0.35, duration = 0.25): void {
    this.shakeStrength = strength;
    this.shakeTimer = duration;
  }

  public update(dt: number): void {
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const mag = this.shakeStrength * (this.shakeTimer / 0.25);
      this.camera.position.set(
        this.basePosition.x + (Math.random() - 0.5) * mag * 2,
        this.basePosition.y + (Math.random() - 0.5) * mag,
        this.basePosition.z + (Math.random() - 0.5) * mag
      );
      this.camera.lookAt(this.target);
    } else {
      this.camera.position.copy(this.basePosition);
      this.camera.lookAt(this.target);
    }
  }
}
