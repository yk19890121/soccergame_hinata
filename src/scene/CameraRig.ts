import * as THREE from 'three';
import { PITCH } from '../game/types';
import type { Vec2 } from '../game/types';

/**
 * Dynamically frames the 3D PerspectiveCamera:
 * - Wide establishing mode: guarantees 100% of the entire half-court fits cleanly on every viewport.
 * - Dynamic goal-proximity mode: smoothly zooms IN and lowers the pitch angle slightly as the
 *   player/ball approaches the goal, and smoothly pulls BACK toward full half-court when moving away!
 */
export class CameraRig {
  public readonly camera: THREE.PerspectiveCamera;

  // Solved wide half-court framing baseline
  private readonly wideTarget = new THREE.Vector3(0, 0, 0.6);
  private wideDistance = 68;
  private wideElevationDeg = 49;

  // Live smoothly interpolated camera state
  private readonly currentTarget = new THREE.Vector3(0, 0, 0.6);
  private readonly desiredTarget = new THREE.Vector3(0, 0, 0.6);
  private readonly currentPosition = new THREE.Vector3(0, 42, 46);
  private readonly desiredPosition = new THREE.Vector3(0, 42, 46);
  private readonly dirScratch = new THREE.Vector3();

  private currentZoomT = 0;
  private desiredZoomT = 0;
  private shakeTimer = 0;
  private shakeStrength = 0;

  constructor() {
    this.camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.5, 320);
    this.fitHalfCourt(window.innerWidth, window.innerHeight, false);
    this.snapToWide();
  }

  /**
   * Mathematically solves for the tightest baseline distance along an elevated pitch angle
   * so all corners of the half-court bounding box stay cleanly inside the visible viewport.
   */
  public fitHalfCourt(viewportW: number, viewportH: number, reserveTouchBottom: boolean): void {
    const aspect = Math.max(0.35, viewportW / Math.max(1, viewportH));
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 0.9 ? 44 : 38;
    this.camera.updateProjectionMatrix();

    this.wideElevationDeg = aspect < 0.85 ? 55 : 49;
    const elevRad = THREE.MathUtils.degToRad(this.wideElevationDeg);
    const dir = new THREE.Vector3(0, Math.sin(elevRad), Math.cos(elevRad)).normalize();

    this.wideTarget.set(0, 0, reserveTouchBottom ? 2.4 : 0.6);

    const minX = -(PITCH.HALF_WIDTH + 1.8);
    const maxX = PITCH.HALF_WIDTH + 1.8;
    const minZ = PITCH.GOAL_LINE_Z - 7.3;
    const maxZ = PITCH.HALFWAY_LINE_Z + 2.2;
    const corners = [
      new THREE.Vector3(minX, 0, minZ),
      new THREE.Vector3(maxX, 0, minZ),
      new THREE.Vector3(minX, 0, maxZ),
      new THREE.Vector3(maxX, 0, maxZ),
      new THREE.Vector3(-PITCH.GOAL_HALF_WIDTH, PITCH.GOAL_HEIGHT + 0.8, PITCH.GOAL_LINE_Z),
      new THREE.Vector3(PITCH.GOAL_HALF_WIDTH, PITCH.GOAL_HEIGHT + 0.8, PITCH.GOAL_LINE_Z),
    ];

    const maxAbsX = 0.94;
    const maxTopY = 0.82;
    const minBottomY = reserveTouchBottom ? -0.64 : -0.78;

    let lo = 25;
    let hi = 175;
    const testCam = this.camera.clone();
    const projected = new THREE.Vector3();

    for (let iter = 0; iter < 24; iter++) {
      const mid = (lo + hi) * 0.5;
      testCam.position.copy(this.wideTarget).addScaledVector(dir, mid);
      testCam.lookAt(this.wideTarget);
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

    this.wideDistance = hi;
    this.recomputeDesiredPose(this.wideTarget, this.currentZoomT);
    this.currentTarget.copy(this.desiredTarget);
    this.currentPosition.copy(this.desiredPosition);
    this.applyCameraTransform(0, 0, 0);
  }

  /** Immediately resets camera to full half-court overview (used on round start / title). */
  public snapToWide(): void {
    this.currentZoomT = 0;
    this.desiredZoomT = 0;
    this.recomputeDesiredPose(this.wideTarget, 0);
    this.currentTarget.copy(this.desiredTarget);
    this.currentPosition.copy(this.desiredPosition);
    this.applyCameraTransform(0, 0, 0);
  }

  /**
   * Sets the dynamic camera focus point (typically player/ball position).
   * - Moving closer to the goal smoothly zooms in & pans to frame player + wide goal.
   * - Moving away from the goal smoothly pulls back to the full half-court view.
   */
  public setDynamicFocus(focusPos: Vec2, allowZoom: boolean, isPaused = false): void {
    if (!allowZoom) {
      this.desiredZoomT = 0;
      this.recomputeDesiredPose(this.wideTarget, 0);
      return;
    }

    // Distance from focus point to goal mouth center (starts at ~46m from center spot)
    const distToGoal = Math.hypot(focusPos.x * 0.68, focusPos.z - PITCH.GOAL_LINE_Z);
    // Begin smoothly zooming in as soon as you advance from midfield; peak zoom around the penalty box!
    const rawT = THREE.MathUtils.clamp((44 - distToGoal) / 34, 0, 1);
    const smoothT = rawT * rawT * (3 - 2 * rawT);

    // When paused to redraw route near goal, relax zoom slightly so escape space stays comfortable
    this.desiredZoomT = isPaused ? smoothT * 0.72 : smoothT;
    this.recomputeDesiredPose(focusPos, this.desiredZoomT);
  }

  public triggerShake(strength = 0.35, duration = 0.25): void {
    this.shakeStrength = strength;
    this.shakeTimer = duration;
  }

  public update(dt: number): void {
    // Critically-damped smooth follow for silky zoom-in & pull-back transitions
    const smoothAlpha = 1 - Math.exp(-dt * 4.8);
    this.currentZoomT += (this.desiredZoomT - this.currentZoomT) * smoothAlpha;
    this.currentTarget.lerp(this.desiredTarget, smoothAlpha);
    this.currentPosition.lerp(this.desiredPosition, smoothAlpha);

    let sx = 0;
    let sy = 0;
    let sz = 0;
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const mag = this.shakeStrength * (this.shakeTimer / 0.25);
      sx = (Math.random() - 0.5) * mag * 2;
      sy = (Math.random() - 0.5) * mag;
      sz = (Math.random() - 0.5) * mag;
    }

    this.applyCameraTransform(sx, sy, sz);
  }

  public getCurrentZoomFactor(): number {
    return this.currentZoomT;
  }

  private recomputeDesiredPose(focus: Vec2 | THREE.Vector3, zoomT: number): void {
    const fx = focus.x;
    const fz = focus.z;

    // Close-up target frames both the player/ball AND the wide 12.4m goal harmoniously
    const closeTargetX = THREE.MathUtils.clamp(fx * 0.5, -10.5, 10.5);
    const closeTargetZ = THREE.MathUtils.clamp(
      fz * 0.48 + (PITCH.GOAL_LINE_Z + 2.4) * 0.52,
      -20.5,
      6.0
    );

    this.desiredTarget.set(
      THREE.MathUtils.lerp(this.wideTarget.x, closeTargetX, zoomT),
      0,
      THREE.MathUtils.lerp(this.wideTarget.z, closeTargetZ, zoomT)
    );

    // Zoom distance reduces smoothly up to ~48% closer near the goal, pulling cleanly back when farther away
    const dist = THREE.MathUtils.lerp(this.wideDistance, this.wideDistance * 0.52, zoomT);
    // Slightly lower camera pitch angle near goal for dramatic, reference-style 3D depth
    const elevDeg = THREE.MathUtils.lerp(this.wideElevationDeg, this.wideElevationDeg - 9.0, zoomT);
    const elevRad = THREE.MathUtils.degToRad(elevDeg);

    this.dirScratch.set(0, Math.sin(elevRad), Math.cos(elevRad)).normalize();
    this.desiredPosition.copy(this.desiredTarget).addScaledVector(this.dirScratch, dist);
  }

  private applyCameraTransform(sx: number, sy: number, sz: number): void {
    this.camera.position.set(
      this.currentPosition.x + sx,
      this.currentPosition.y + sy,
      this.currentPosition.z + sz
    );
    this.camera.lookAt(this.currentTarget);
    this.camera.updateMatrixWorld();
  }
}
