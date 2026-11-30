import * as THREE from 'three';
import { GAME_CONSTANTS, PITCH } from './types';
import type { DribbleRoute, Vec2 } from './types';

export interface InputCallbacks {
  canDrawRoute: () => boolean;
  getPlayerPosition: () => Vec2;
  getCurrentRoute: () => DribbleRoute | null;
  onRouteChange: (route: DribbleRoute | null) => void;
  onManualOverride: () => void;
  onShootPressed: () => void;
  onPassPressed: () => void;
  onPrimaryActionPressed: () => void;
  onTogglePause: () => void;
  onUserInteraction: () => void;
}

/**
 * Unified input handler supporting:
 * 1. PC Keyboard: Arrow keys (plus silent WASD) to dribble, Space to shoot, Enter for Kickoff/Next
 * 2. Smartphone Touch: Virtual analog joystick + dedicated Shoot button
 * 3. Mouse & Touch Pitch Drawing: Drag on grass to draw dribble line + click/release to place Shoot Point
 *    (plus clicking inside the goal adjusts the target corner!)
 */
export class InputController {
  private readonly canvas: HTMLCanvasElement;
  private readonly camera: THREE.Camera;
  private readonly groundPlane: THREE.Object3D;
  private readonly callbacks: InputCallbacks;

  private readonly keysDown = new Set<string>();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();

  // Virtual joystick state
  private joyX = 0;
  private joyZ = 0;
  private joyPointerId: number | null = null;
  private joyBaseEl: HTMLElement | null = null;
  private joyKnobEl: HTMLElement | null = null;
  private joyMaxRadius = 42;

  // Pitch route-drawing pointer state
  private drawPointerId: number | null = null;
  private downClientX = 0;
  private downClientY = 0;
  private hasDragged = false;
  private draftPoints: Vec2[] = [];

  constructor(
    canvas: HTMLCanvasElement,
    camera: THREE.Camera,
    groundPlane: THREE.Object3D,
    callbacks: InputCallbacks
  ) {
    this.canvas = canvas;
    this.camera = camera;
    this.groundPlane = groundPlane;
    this.callbacks = callbacks;

    this.bindKeyboard();
    this.bindCanvasPointer();
  }

  public bindTouchControls(
    joystickBase: HTMLElement,
    joystickKnob: HTMLElement,
    shootButton: HTMLElement
  ): void {
    this.joyBaseEl = joystickBase;
    this.joyKnobEl = joystickKnob;

    const updateStickFromEvent = (e: PointerEvent) => {
      if (!this.joyBaseEl || !this.joyKnobEl) return;
      const rect = this.joyBaseEl.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      this.joyMaxRadius = Math.max(28, rect.width * 0.38);

      let dx = e.clientX - cx;
      let dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > this.joyMaxRadius) {
        dx = (dx / dist) * this.joyMaxRadius;
        dy = (dy / dist) * this.joyMaxRadius;
      }

      this.joyKnobEl.style.transform = `translate(${dx}px, ${dy}px)`;

      const normDist = dist / this.joyMaxRadius;
      if (normDist < 0.14) {
        this.joyX = 0;
        this.joyZ = 0;
      } else {
        this.joyX = dx / this.joyMaxRadius;
        this.joyZ = dy / this.joyMaxRadius;
        this.callbacks.onManualOverride();
      }
    };

    const resetStick = () => {
      this.joyPointerId = null;
      this.joyX = 0;
      this.joyZ = 0;
      if (this.joyKnobEl) {
        this.joyKnobEl.style.transform = 'translate(0px, 0px)';
      }
    };

    joystickBase.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onUserInteraction();
      this.joyPointerId = e.pointerId;
      joystickBase.setPointerCapture(e.pointerId);
      updateStickFromEvent(e);
    });

    joystickBase.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      e.preventDefault();
      updateStickFromEvent(e);
    });

    joystickBase.addEventListener('pointerup', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      e.preventDefault();
      resetStick();
    });

    joystickBase.addEventListener('pointercancel', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      resetStick();
    });

    shootButton.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.callbacks.onUserInteraction();
      this.callbacks.onShootPressed();
    });
  }

  /**
   * Returns current manual movement vector in world XZ space (length 0..1).
   * Combines PC keyboard arrow keys and smartphone virtual joystick.
   */
  public getManualMoveVector(): Vec2 {
    let kx = 0;
    let kz = 0;

    if (this.keysDown.has('ArrowLeft') || this.keysDown.has('KeyA')) kx -= 1;
    if (this.keysDown.has('ArrowRight') || this.keysDown.has('KeyD')) kx += 1;
    if (this.keysDown.has('ArrowUp') || this.keysDown.has('KeyW')) kz -= 1;
    if (this.keysDown.has('ArrowDown') || this.keysDown.has('KeyS')) kz += 1;

    if (kx !== 0 || kz !== 0) {
      const len = Math.hypot(kx, kz);
      return { x: kx / len, z: kz / len };
    }

    if (Math.hypot(this.joyX, this.joyZ) > 0.05) {
      const len = Math.hypot(this.joyX, this.joyZ);
      const clamped = Math.min(1, len);
      return {
        x: (this.joyX / len) * clamped,
        z: (this.joyZ / len) * clamped,
      };
    }

    return { x: 0, z: 0 };
  }

  public clearMovementState(): void {
    this.keysDown.clear();
    this.joyX = 0;
    this.joyZ = 0;
    this.drawPointerId = null;
    if (this.joyKnobEl) {
      this.joyKnobEl.style.transform = 'translate(0px, 0px)';
    }
  }

  private bindKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      const moveCodes = new Set([
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
        'KeyW',
        'KeyA',
        'KeyS',
        'KeyD',
      ]);

      if (moveCodes.has(e.code)) {
        e.preventDefault();
        this.callbacks.onUserInteraction();
        this.keysDown.add(e.code);
        this.callbacks.onManualOverride();
        return;
      }

      if (e.code === 'Space') {
        const active = document.activeElement as HTMLElement | null;
        if (active && active.tagName === 'INPUT' && active.offsetParent !== null) {
          return;
        }
        e.preventDefault();
        this.callbacks.onUserInteraction();
        if (!e.repeat) {
          if (this.drawPointerId !== null && this.draftPoints.length > 0) {
            // Pressing Space while drawing drops the Shoot Point right at cursor!
            this.finalizeDraftAsShootPoint();
          } else {
            this.callbacks.onShootPressed();
          }
        }
        return;
      }

      if (e.code === 'Enter' && !e.repeat) {
        const active = document.activeElement as HTMLElement | null;
        if (active && (active.tagName === 'INPUT' || active.tagName === 'BUTTON') && active.offsetParent !== null) {
          return;
        }
        this.callbacks.onUserInteraction();
        this.callbacks.onPrimaryActionPressed();
        return;
      }

      if (e.code === 'KeyX' && !e.repeat) {
        this.callbacks.onUserInteraction();
        this.callbacks.onPassPressed();
        return;
      }

      if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) {
        this.callbacks.onUserInteraction();
        this.callbacks.onTogglePause();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keysDown.clear();
    });
  }

  private bindCanvasPointer(): void {
    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.callbacks.canDrawRoute()) return;
      // Ignore right-click except to drop a shoot point cleanly
      if (e.button === 2) {
        e.preventDefault();
        const hit = this.raycastPitch(e.clientX, e.clientY);
        if (hit) {
          this.handleSingleClickAt(hit);
        }
        return;
      }
      if (e.button !== 0) return;

      this.callbacks.onUserInteraction();
      const hit = this.raycastPitch(e.clientX, e.clientY);
      if (!hit) return;

      this.drawPointerId = e.pointerId;
      this.downClientX = e.clientX;
      this.downClientY = e.clientY;
      this.hasDragged = false;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic mouse events may not have an active pointer capture target
      }

      // Prepare draft path anchored smoothly from player toward pointer
      const clamped = clampInsidePitch(hit);
      this.draftPoints = [clamped];
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.drawPointerId) return;
      if (!this.callbacks.canDrawRoute()) {
        this.drawPointerId = null;
        return;
      }

      const moveDistPx = Math.hypot(e.clientX - this.downClientX, e.clientY - this.downClientY);
      if (!this.hasDragged && moveDistPx >= 10) {
        this.hasDragged = true;
      }

      if (!this.hasDragged) return;

      const hit = this.raycastPitch(e.clientX, e.clientY);
      if (!hit) return;

      const clamped = clampInsidePitch(hit);
      const last = this.draftPoints[this.draftPoints.length - 1];
      if (!last || Math.hypot(clamped.x - last.x, clamped.z - last.z) >= GAME_CONSTANTS.ROUTE_WAYPOINT_SPACING) {
        this.draftPoints.push(clamped);
        const targetX = computeSmartGoalTargetX(clamped);
        this.callbacks.onRouteChange({
          points: [...this.draftPoints],
          shootPoint: { ...clamped },
          goalTargetX: targetX,
        });
      }
    });

    const finishPointer = (e: PointerEvent) => {
      if (e.pointerId !== this.drawPointerId) return;
      this.drawPointerId = null;
      if (!this.callbacks.canDrawRoute()) return;

      const hit = this.raycastPitch(e.clientX, e.clientY);
      if (this.hasDragged) {
        if (hit) {
          const clamped = clampInsidePitch(hit);
          const last = this.draftPoints[this.draftPoints.length - 1];
          if (!last || Math.hypot(clamped.x - last.x, clamped.z - last.z) > 0.35) {
            this.draftPoints.push(clamped);
          }
        }
        this.finalizeDraftAsShootPoint();
      } else if (hit) {
        this.handleSingleClickAt(hit);
      }
    };

    this.canvas.addEventListener('pointerup', finishPointer);
    this.canvas.addEventListener('pointercancel', () => {
      this.drawPointerId = null;
    });
  }

  private finalizeDraftAsShootPoint(): void {
    if (this.draftPoints.length === 0) return;
    const endPt = this.draftPoints[this.draftPoints.length - 1];
    this.callbacks.onRouteChange({
      points: [...this.draftPoints],
      shootPoint: { ...endPt },
      goalTargetX: computeSmartGoalTargetX(endPt),
    });
    this.drawPointerId = null;
  }

  private handleSingleClickAt(worldHit: Vec2): void {
    const existing = this.callbacks.getCurrentRoute();

    // Clicking inside/near the goal adjusts the shot aim corner inside the goal!
    const isNearGoal =
      worldHit.z <= PITCH.GOAL_LINE_Z + 2.5 &&
      worldHit.z >= PITCH.GOAL_LINE_Z - PITCH.GOAL_DEPTH - 2.0 &&
      Math.abs(worldHit.x) <= PITCH.GOAL_HALF_WIDTH + 1.5;

    if (isNearGoal && existing && existing.shootPoint) {
      const clampedGoalX = Math.max(
        -(PITCH.GOAL_HALF_WIDTH - 0.95),
        Math.min(PITCH.GOAL_HALF_WIDTH - 0.95, worldHit.x)
      );
      this.callbacks.onRouteChange({
        points: [...existing.points],
        shootPoint: { ...existing.shootPoint },
        goalTargetX: clampedGoalX,
      });
      return;
    }

    // Otherwise, clicking on the field sets/extends the path to that spot and puts the Shoot Point there!
    const clamped = clampInsidePitch(worldHit);
    if (existing && existing.points.length > 0) {
      const nextPoints = [...existing.points];
      const last = nextPoints[nextPoints.length - 1];
      if (Math.hypot(clamped.x - last.x, clamped.z - last.z) > 0.6) {
        nextPoints.push(clamped);
      }
      this.callbacks.onRouteChange({
        points: nextPoints,
        shootPoint: { ...clamped },
        goalTargetX: computeSmartGoalTargetX(clamped),
      });
    } else {
      const playerPos = this.callbacks.getPlayerPosition();
      const mid: Vec2 = {
        x: (playerPos.x + clamped.x) * 0.5,
        z: (playerPos.z + clamped.z) * 0.5,
      };
      this.callbacks.onRouteChange({
        points: [mid, clamped],
        shootPoint: { ...clamped },
        goalTargetX: computeSmartGoalTargetX(clamped),
      });
    }
  }

  private raycastPitch(clientX: number, clientY: number): Vec2 | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObject(this.groundPlane, false);
    if (hits.length === 0) return null;

    const pt = hits[0].point;
    return { x: pt.x, z: pt.z };
  }
}

function clampInsidePitch(p: Vec2): Vec2 {
  const margin = 1.1;
  return {
    x: Math.max(-(PITCH.HALF_WIDTH - margin), Math.min(PITCH.HALF_WIDTH - margin, p.x)),
    z: Math.max(PITCH.GOAL_LINE_Z + 1.8, Math.min(PITCH.HALFWAY_LINE_Z - 0.8, p.z)),
  };
}

/**
 * Picks a natural initial goal target X from the shoot point (slightly toward the far post
 * for angled approaches, or center when dead-on). Kids can also click inside the goal to override.
 */
function computeSmartGoalTargetX(shootPoint: Vec2): number {
  const maxCorner = PITCH.GOAL_HALF_WIDTH - 1.05;
  // Aim toward the open far corner so well-dribbled box shots naturally beat the goalkeeper
  const sideBias =
    Math.abs(shootPoint.x) < 1.2
      ? 3.8
      : -Math.sign(shootPoint.x) * Math.min(maxCorner, 3.6 + Math.abs(shootPoint.x) * 0.16);
  return Math.max(-maxCorner, Math.min(maxCorner, sideBias));
}
