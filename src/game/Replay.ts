import type { CharacterAnimState } from '../scene/CharacterFactory';
import type { DribbleRoute, Vec2 } from './types';

/**
 * Replay of the last round (kickoff → goal / ball lost).
 *
 * Every rendered frame of the round is stored as a plain snapshot of what was on screen: the
 * characters, the ball, the drawn line, the shot arrow, the pass arrow and the camera. Things that
 * happen once (effects, sounds, telops) are stored as timed events. Only the latest round is kept:
 * the next kickoff overwrites it.
 *
 * While the game is frozen (cut-in decision, "ストップ" to redraw, "パスの じゅんび") each moment is kept
 * short, so the replay does not sit still for as long as the child was thinking. The held frame is
 * updated with the line that was finally drawn, so every line and arrow still shows up in the replay.
 */

export interface ActorFrame {
  x: number;
  z: number;
  /** Facing angle (radians). */
  f: number;
  /** Animation state. */
  s: CharacterAnimState;
  /** Run-speed ratio. */
  sp: number;
  /** Clip start counter: a change means the clip (re)started on this frame. */
  q: number;
  /** Danger ring intensity. */
  d: number;
}

export interface RouteVisState {
  route: DribbleRoute | null;
  playerPos: Vec2;
  blocked: boolean;
  hideBeacon: boolean;
}

export interface AimVisState {
  visible: boolean;
  origin: Vec2;
  dirX: number;
  dirZ: number;
  blocked: boolean;
}

export interface PassVisState {
  from: Vec2;
  to: Vec2;
  visible: boolean;
  open: boolean;
}

export interface ReplayFrame {
  /** Replay time (seconds from kickoff, with long pauses shortened). */
  t: number;
  player: ActorFrame;
  ally: ActorFrame;
  gk: ActorFrame;
  defs: ActorFrame[];
  ball: { x: number; y: number; z: number; trail: boolean };
  /** Camera position + quaternion. */
  cam: [number, number, number, number, number, number, number];
  /** Shared (not copied) between frames while unchanged, so a change is a cheap reference check. */
  route: RouteVisState;
  aim: AimVisState;
  pass: PassVisState;
  celebrate: boolean;
}

export type ReplayEventKind = 'fx' | 'sfx' | 'telop' | 'net';

export interface ReplayEvent {
  t: number;
  kind: ReplayEventKind;
  name: string;
  args: unknown[];
}

/** How long a frozen moment (cut-in / stop) is shown in the replay. */
export const REPLAY_FROZEN_HOLD_SEC = 1.1;
/** How long the replay keeps rolling after the round ends (goal celebration, ball in the net). */
export const REPLAY_TAIL_SEC = 1.8;
/** Safety cap (~2 minutes at 60 fps). */
export const REPLAY_MAX_FRAMES = 7200;

export class ReplayRecorder {
  public frames: ReplayFrame[] = [];
  public events: ReplayEvent[] = [];
  /** True between kickoff and the end of the tail after the round result. */
  public active = false;
  /** Seconds still to record after the round ended (< 0 while the round is still going). */
  public tailLeft = -1;
  /** Kind of the current frozen moment ('cutin', 'pause', 'pass') or null while the game is running. */
  private frozenKey: string | null = null;
  /** Real seconds spent in the current frozen moment. */
  private frozenAcc = 0;
  /** The single frame that stands for the current frozen moment (kept up to date with the lines). */
  private heldFrame: ReplayFrame | null = null;

  public start(): void {
    this.frames = [];
    this.events = [];
    this.active = true;
    this.tailLeft = -1;
    this.frozenKey = null;
    this.frozenAcc = 0;
    this.heldFrame = null;
  }

  public stop(): void {
    this.active = false;
  }

  public clear(): void {
    this.stop();
    this.frames = [];
    this.events = [];
  }

  public get duration(): number {
    return this.frames.length > 0 ? this.frames[this.frames.length - 1].t : 0;
  }

  /** Replay time the next stored frame will get. */
  private nextTime(dt: number): number {
    if (this.frames.length === 0) return 0;
    if (this.heldFrame) {
      // A frozen moment lasts as long as it really did, but never more than REPLAY_FROZEN_HOLD_SEC
      return this.heldFrame.t + Math.max(dt, Math.min(this.frozenAcc, REPLAY_FROZEN_HOLD_SEC));
    }
    return this.duration + dt;
  }

  /** Event time: together with the next stored frame (after a frozen moment has been shown). */
  public addEvent(kind: ReplayEventKind, name: string, args: unknown[]): void {
    if (!this.active) return;
    const t = this.frames.length === 0 ? 0 : this.heldFrame ? this.nextTime(0) : this.duration + 1e-4;
    this.events.push({ t, kind, name, args });
  }

  /**
   * Stores one rendered frame. `frozenKey` is set while the game waits for the child (cut-in / stop /
   * pass preparation): each such moment is kept as ONE frame, refreshed every tick so it ends up showing
   * the line and arrows the child finally drew, and it is shown for at most REPLAY_FROZEN_HOLD_SEC.
   */
  public addFrame(dt: number, frozenKey: string | null, build: (t: number) => ReplayFrame): void {
    if (!this.active) return;
    if (frozenKey !== null && frozenKey === this.frozenKey && this.heldFrame) {
      const fresh = build(this.heldFrame.t);
      this.heldFrame.route = fresh.route;
      this.heldFrame.aim = fresh.aim;
      this.heldFrame.pass = fresh.pass;
      this.heldFrame.cam = fresh.cam;
      this.frozenAcc += dt;
      return;
    }
    if (this.frames.length >= REPLAY_MAX_FRAMES) return;
    const frame = build(this.nextTime(dt));
    this.frames.push(frame);
    this.frozenKey = frozenKey;
    this.frozenAcc = 0;
    this.heldFrame = frozenKey !== null ? frame : null;
  }
}

export function cloneRoute(route: DribbleRoute | null): DribbleRoute | null {
  if (!route) return null;
  return {
    points: route.points.map((p) => ({ x: p.x, z: p.z })),
    shootPoint: route.shootPoint ? { x: route.shootPoint.x, z: route.shootPoint.z } : null,
    goalTargetX: route.goalTargetX,
  };
}
