import * as THREE from 'three';
import { ModelLoader } from '../assets/ModelLoader';
import { buildPitchVisuals } from '../scene/PitchBuilder';
import type { PitchVisuals } from '../scene/PitchBuilder';
import { createCharacterActor } from '../scene/CharacterFactory';
import type { CharacterActor } from '../scene/CharacterFactory';
import { BallVisual } from '../scene/BallVisual';
import { RouteVisualizer } from '../scene/RouteVisualizer';
import { EffectsManager } from '../scene/EffectsManager';
import { CameraRig } from '../scene/CameraRig';
import { getFormationPositions } from './formations';
import { SoundManager } from './SoundManager';
import { InputController } from './InputController';
import { TEXTS } from './texts';
import {
  DEFAULT_SETTINGS,
  GAME_CONSTANTS,
  PITCH,
} from './types';
import type {
  DribbleRoute,
  GamePhase,
  GameSettings,
  RoundOutcome,
  RoundRecord,
  Vec2,
} from './types';

interface DefenderEntity {
  actor: CharacterActor;
  x: number;
  z: number;
  vx: number;
  vz: number;
  facing: number;
}

interface GoalkeeperEntity {
  actor: CharacterActor;
  x: number;
  z: number;
  facing: number;
  diveState: 'none' | 'left' | 'right';
  diveTimer: number;
  reactionDelay: number;
  targetX: number;
}

export interface FlashTelopEvent {
  id: number;
  text: string;
  tone: 'kickoff' | 'shoot' | 'goal';
}

export interface EngineSnapshot {
  phase: GamePhase;
  roundIndex: number;
  totalRounds: number;
  records: RoundRecord[];
  lastOutcome: RoundOutcome | null;
  settings: GameSettings;
  hasRoute: boolean;
  isTouchLayout: boolean;
  cutInLaneBlocked: boolean;
  flashTelop: FlashTelopEvent | null;
}

export interface EngineListeners {
  onStateChange: (snapshot: EngineSnapshot) => void;
}

/**
 * Core 3D Soccer Dribble Challenge Engine.
 * Orchestrates Three.js rendering, fixed-step physics, defender chase AI,
 * goalkeeper tracking/diving, swept shot collisions, mouse route-following,
 * pre-shot cut-in decision, and 10-round challenge progression.
 */
export class GameEngine {
  private readonly container: HTMLElement;
  private readonly listeners: EngineListeners;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly cameraRig: CameraRig;
  private readonly modelLoader = new ModelLoader();
  private readonly sound = new SoundManager();
  private readonly routeVisualizer = new RouteVisualizer();
  private readonly effects = new EffectsManager();

  private pitchVisuals!: PitchVisuals;
  private ballVisual!: BallVisual;
  private input!: InputController;

  // Entities
  private playerActor!: CharacterActor;
  private defenders: DefenderEntity[] = [];
  private goalkeeper!: GoalkeeperEntity;
  private readonly defendersGroup = new THREE.Group();

  // Player & Ball Physics State
  private playerX: number = GAME_CONSTANTS.PLAYER_START_X;
  private playerZ: number = GAME_CONSTANTS.PLAYER_START_Z;
  private playerVx = 0;
  private playerVz = 0;
  private playerFacing = Math.PI; // Facing -Z (toward goal; local +Z is character front)
  private ballSideBias = 0.44; // Keeps ball visible beside/ahead of player's chibi head (03_player_game_camera)

  private ballX = 0;
  private ballY: number = GAME_CONSTANTS.BALL_RADIUS;
  private ballZ: number = GAME_CONSTANTS.PLAYER_START_Z - GAME_CONSTANTS.BALL_DRIBBLE_OFFSET;
  private ballVx = 0;
  private ballVy = 0;
  private ballVz = 0;
  private ballPostHit = false;
  private shotFlightTimer = 0;
  private kickWindupTimer = 0;
  private pendingLaunchTarget: Vec2 | null = null;

  // Active mouse/touch route & pending pre-shot cut-in state
  private activeRoute: DribbleRoute | null = null;
  private pendingShotTarget: Vec2 | null = null;
  private cutInLaneBlocked = false;
  private cutInOpenedAtMs = 0;
  private flashTelopSeq = 0;
  private flashTelop: FlashTelopEvent | null = null;

  // Session & Phase State
  private settings: GameSettings = { ...DEFAULT_SETTINGS };
  private phase: GamePhase = 'TITLE';
  private roundIndex = 0;
  private records: RoundRecord[] = [];
  private lastOutcome: RoundOutcome | null = null;
  private roundResultGuardTimer = 0;
  private isTouchLayout = false;
  private defenderRebuildToken = 0;

  // Animation loop state
  private lastFrameTime = 0;
  private elapsed = 0;
  private rafId = 0;

  constructor(container: HTMLElement, listeners: EngineListeners) {
    this.container = container;
    this.listeners = listeners;

    // Renderer configured for bright daytime crisp cartoon visuals
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.domElement.id = 'game-canvas';
    this.container.appendChild(this.renderer.domElement);

    // Bright daytime stadium sky (far fog keeps mobile portrait cameras 100% crisp & vivid)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x6ec5f8);
    this.scene.fog = new THREE.Fog(0x7fd0fa, 220, 420);

    this.cameraRig = new CameraRig();
    this.setupLighting();

    this.scene.add(this.routeVisualizer.group);
    this.scene.add(this.effects.group);
    this.scene.add(this.defendersGroup);
  }

  public async init(): Promise<void> {
    await this.modelLoader.preloadEnabledAssets();

    this.pitchVisuals = await buildPitchVisuals(this.modelLoader);
    this.scene.add(this.pitchVisuals.group);

    this.ballVisual = await BallVisual.create(this.modelLoader);
    this.scene.add(this.ballVisual.group);

    this.playerActor = await createCharacterActor(
      { role: 'player', label: TEXTS.TAG_PLAYER, jerseyNumber: 10 },
      this.modelLoader
    );
    this.scene.add(this.playerActor.root);

    const gkActor = await createCharacterActor(
      { role: 'goalkeeper', label: TEXTS.TAG_GK, jerseyNumber: 1 },
      this.modelLoader
    );
    this.scene.add(gkActor.root);
    this.goalkeeper = {
      actor: gkActor,
      x: 0,
      z: GAME_CONSTANTS.GK_BASE_Z,
      facing: 0, // Facing +Z (toward player)
      diveState: 'none',
      diveTimer: 0,
      reactionDelay: 0,
      targetX: 0,
    };

    await this.rebuildDefenders(this.settings.enemyCount);

    this.input = new InputController(
      this.renderer.domElement,
      this.cameraRig.camera,
      this.pitchVisuals.groundPlane,
      {
        canDrawRoute: () =>
          this.phase === 'READY' || this.phase === 'PLAYING' || this.phase === 'PAUSED',
        getPlayerPosition: () => ({ x: this.playerX, z: this.playerZ }),
        getCurrentRoute: () => this.activeRoute,
        onRouteChange: (route) => {
          const hadRoute = this.activeRoute !== null && this.activeRoute.points.length > 0;
          this.activeRoute = route;
          const hasRouteNow = this.activeRoute !== null && this.activeRoute.points.length > 0;
          this.refreshRouteVisual();
          if (hadRoute !== hasRouteNow) {
            this.emitState();
          }
        },
        onManualOverride: () => {
          if (this.phase === 'PLAYING' && this.activeRoute) {
            this.activeRoute = null;
            this.refreshRouteVisual();
            this.emitState();
          }
        },
        onShootPressed: () => {
          if (this.phase === 'PLAYING') {
            this.requestManualShootCutIn();
          } else if (this.phase === 'SHOOT_CUTIN' && this.isCutInInputReady()) {
            this.confirmCutInShoot();
          }
        },
        onPrimaryActionPressed: () => {
          if (this.phase === 'READY') {
            this.kickoff();
          } else if (this.phase === 'PAUSED') {
            this.resumeFromPause();
          } else if (this.phase === 'SHOOT_CUTIN' && this.isCutInInputReady()) {
            this.confirmCutInShoot();
          } else if (this.phase === 'ROUND_RESULT' && this.roundResultGuardTimer <= 0) {
            this.nextRoundOrFinish();
          }
        },
        onTogglePause: () => {
          if (this.phase === 'SHOOT_CUTIN' && this.isCutInInputReady()) {
            this.cancelCutInToPause();
          } else {
            this.togglePause();
          }
        },
        onUserInteraction: () => {
          this.sound.unlock();
        },
      }
    );

    this.resetRoundEntities(0);
    this.handleResize();
    window.addEventListener('resize', this.handleResize);

    this.emitState();
    this.lastFrameTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public bindTouchControls(
    joystickBase: HTMLElement,
    joystickKnob: HTMLElement,
    shootButton: HTMLElement
  ): void {
    this.input.bindTouchControls(joystickBase, joystickKnob, shootButton);
  }

  public updateSettings(partial: Partial<GameSettings>, restartSession = false): void {
    const countChanged =
      partial.enemyCount !== undefined && partial.enemyCount !== this.settings.enemyCount;

    this.settings = {
      ...this.settings,
      ...partial,
      enemyCount: Math.max(1, Math.min(5, Math.round(partial.enemyCount ?? this.settings.enemyCount))),
      enemySpeedPercent: Math.max(
        50,
        Math.min(130, Math.round(partial.enemySpeedPercent ?? this.settings.enemySpeedPercent))
      ),
    };
    this.sound.setEnabled(this.settings.soundEnabled);

    if (countChanged) {
      void this.rebuildDefenders(this.settings.enemyCount).then(() => {
        if (this.phase === 'TITLE' || this.phase === 'READY') {
          this.resetRoundEntities(this.roundIndex);
        }
      });
    }

    if (restartSession) {
      this.startSession();
      return;
    }

    this.emitState();
  }

  public startSession(): void {
    this.sound.unlock();
    this.sound.playClick();
    this.roundIndex = 0;
    this.records = [];
    this.lastOutcome = null;
    this.pendingShotTarget = null;
    this.flashTelop = null;
    this.phase = 'READY';
    this.activeRoute = null;
    this.input.clearMovementState();
    this.resetRoundEntities(this.roundIndex);
    this.emitState();
  }

  public openTitle(): void {
    this.sound.playClick();
    this.phase = 'TITLE';
    this.activeRoute = null;
    this.pendingShotTarget = null;
    this.flashTelop = null;
    this.input.clearMovementState();
    this.resetRoundEntities(0);
    this.emitState();
  }

  public kickoff(): void {
    if (this.phase !== 'READY') return;
    this.sound.unlock();
    this.sound.playWhistle();
    this.phase = 'PLAYING';
    this.triggerFlashTelop(TEXTS.FLASH_KICKOFF, 'kickoff');
    this.emitState();
  }

  /**
   * Freezes gameplay right where everyone is standing so the child can redraw
   * a brand-new escape dribble line starting from their current position!
   */
  public pauseForRedraw(): void {
    if (this.phase !== 'PLAYING') return;
    this.enterPausedRedrawState();
  }

  public resumeFromPause(): void {
    if (this.phase !== 'PAUSED') return;
    this.sound.unlock();
    this.sound.playWhistle();
    this.phase = 'PLAYING';
    this.emitState();
  }

  public togglePause(): void {
    if (this.phase === 'PLAYING') {
      this.pauseForRedraw();
    } else if (this.phase === 'PAUSED') {
      this.resumeFromPause();
    }
  }

  private isCutInInputReady(): boolean {
    return performance.now() - this.cutInOpenedAtMs >= 320;
  }

  /** Called when the user selects "シュートを うつ" on the cut-in overlay. */
  public confirmCutInShoot(): void {
    if (this.phase !== 'SHOOT_CUTIN' || !this.pendingShotTarget || !this.isCutInInputReady()) return;
    this.sound.unlock();
    const target = this.pendingShotTarget;
    this.pendingShotTarget = null;
    this.startKickImpactSequence(target.x, target.z);
  }

  /**
   * Called when the user selects "まだ うたない" on the cut-in overlay.
   * Behaves identically to pressing Stop: freezes in place so a new dribble line
   * can be drawn from the current position without losing score, round, or position!
   */
  public cancelCutInToPause(): void {
    if (this.phase !== 'SHOOT_CUTIN' || !this.isCutInInputReady()) return;
    this.pendingShotTarget = null;
    this.enterPausedRedrawState();
  }

  public clearDrawnRoute(): void {
    if (!this.activeRoute) return;
    this.sound.playClick();
    this.activeRoute = null;
    this.refreshRouteVisual();
    this.emitState();
  }

  public triggerManualShoot(): void {
    if (this.phase === 'PLAYING') {
      this.sound.unlock();
      this.requestManualShootCutIn();
    }
  }

  private enterPausedRedrawState(): void {
    this.sound.unlock();
    this.sound.playClick();
    this.phase = 'PAUSED';
    this.input.clearMovementState();
    // Clear the previous route so drawing/clicking immediately starts fresh from current position
    // and never immediately re-triggers the previous shoot point upon resuming!
    this.activeRoute = null;
    this.refreshRouteVisual();
    this.routeVisualizer.setManualAim(false, { x: 0, z: 0 }, 0, -1, false);

    // Freeze actors cleanly in alert idle pose
    this.playerActor.setAnimState('idle', 0);
    for (const d of this.defenders) {
      d.actor.setAnimState('idle', 0);
    }
    this.goalkeeper.actor.setAnimState('idle', 0);
    this.emitState();
  }

  private triggerFlashTelop(text: string, tone: 'kickoff' | 'shoot' | 'goal'): void {
    this.flashTelop = {
      id: ++this.flashTelopSeq,
      text,
      tone,
    };
  }

  public nextRoundOrFinish(): void {
    if (this.phase !== 'ROUND_RESULT') return;
    this.sound.playClick();
    if (this.roundIndex + 1 >= GAME_CONSTANTS.TOTAL_ROUNDS) {
      this.phase = 'FINAL_RESULT';
      this.routeVisualizer.setRoute(null, { x: this.playerX, z: this.playerZ }, false);
      this.routeVisualizer.setManualAim(false, { x: 0, z: 0 }, 0, -1, false);
      this.sound.playFinalFanfare();
      this.emitState();
      return;
    }

    this.roundIndex += 1;
    this.lastOutcome = null;
    this.phase = 'READY';
    this.activeRoute = null;
    this.input.clearMovementState();
    this.resetRoundEntities(this.roundIndex);
    this.emitState();
  }

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.dispose();
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0xdff5ff, 0x3b8f36, 1.15);
    hemi.position.set(0, 50, 0);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffbeb, 1.55);
    sun.position.set(22, 46, 26);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 1024;
    sun.shadow.mapSize.height = 1024;
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 130;
    sun.shadow.camera.left = -36;
    sun.shadow.camera.right = 36;
    sun.shadow.camera.top = 38;
    sun.shadow.camera.bottom = -38;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    // Subtle cool rim light from behind goal to give cartoon figures lively pop
    const rim = new THREE.DirectionalLight(0xbae6fd, 0.42);
    rim.position.set(-18, 22, -32);
    this.scene.add(rim);
  }

  private async rebuildDefenders(count: number): Promise<void> {
    const token = ++this.defenderRebuildToken;
    const built: DefenderEntity[] = [];

    for (let i = 0; i < count; i++) {
      const actor = await createCharacterActor(
        {
          role: 'enemy',
          label: `${TEXTS.TAG_ENEMY_PREFIX}${i + 1}`,
          jerseyNumber: i + 2,
          variantIndex: i,
        },
        this.modelLoader
      );
      if (token !== this.defenderRebuildToken) {
        return;
      }
      built.push({
        actor,
        x: 0,
        z: 0,
        vx: 0,
        vz: 0,
        facing: 0,
      });
    }

    while (this.defendersGroup.children.length > 0) {
      this.defendersGroup.remove(this.defendersGroup.children[0]);
    }
    this.defenders = built;
    for (const d of this.defenders) {
      this.defendersGroup.add(d.actor.root);
    }
  }

  private resetRoundEntities(roundIdx: number): void {
    this.effects.clear();
    this.ballPostHit = false;
    this.shotFlightTimer = 0;
    this.kickWindupTimer = 0;
    this.pendingLaunchTarget = null;
    this.ballSideBias = 0.72;

    // Player starts at center circle at the bottom of the half-court facing the goal (-Z)
    this.playerX = GAME_CONSTANTS.PLAYER_START_X;
    this.playerZ = GAME_CONSTANTS.PLAYER_START_Z;
    this.playerVx = 0;
    this.playerVz = 0;
    this.playerFacing = Math.PI; // Local +Z rotated by PI points toward -Z (goal!)
    this.playerActor.setPosition(this.playerX, this.playerZ);
    this.playerActor.setFacingAngle(this.playerFacing);
    this.playerActor.setAnimState('idle');

    // Ball rests clearly ahead & beside right cleat so player's chibi head never hides it
    this.ballX = this.playerX + this.ballSideBias;
    this.ballY = GAME_CONSTANTS.BALL_RADIUS;
    this.ballZ = this.playerZ - (GAME_CONSTANTS.BALL_DRIBBLE_OFFSET + 0.44);
    this.ballVx = 0;
    this.ballVy = 0;
    this.ballVz = 0;
    this.ballVisual.reset(this.ballX, this.ballY, this.ballZ);

    // Position 1..5 defenders in tactical formation facing the player (+Z)
    const positions = getFormationPositions(this.defenders.length, roundIdx);
    for (let i = 0; i < this.defenders.length; i++) {
      const d = this.defenders[i];
      const pos = positions[i] ?? { x: 0, z: 0 };
      d.x = pos.x;
      d.z = pos.z;
      d.vx = 0;
      d.vz = 0;
      d.facing = Math.atan2(this.playerX - d.x, this.playerZ - d.z);
      d.actor.setPosition(d.x, d.z);
      d.actor.setFacingAngle(d.facing);
      d.actor.setAnimState('idle');
      d.actor.setDangerHighlight(0);
    }

    // Position Goalkeeper centered in front of the goal line
    this.goalkeeper.x = 0;
    this.goalkeeper.z = GAME_CONSTANTS.GK_BASE_Z;
    this.goalkeeper.facing = 0;
    this.goalkeeper.diveState = 'none';
    this.goalkeeper.diveTimer = 0;
    this.goalkeeper.reactionDelay = 0;
    this.goalkeeper.targetX = 0;
    this.goalkeeper.actor.setPosition(this.goalkeeper.x, this.goalkeeper.z);
    this.goalkeeper.actor.setFacingAngle(this.goalkeeper.facing);
    this.goalkeeper.actor.setAnimState('idle');

    this.refreshRouteVisual();
    this.routeVisualizer.setManualAim(false, { x: 0, z: 0 }, 0, -1, false);
    this.cameraRig.snapToWide();
  }

  private readonly handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);

    const hasCoarsePointer = window.matchMedia('(pointer: coarse)').matches;
    const nextTouchLayout = hasCoarsePointer || w <= 860;
    const layoutChanged = nextTouchLayout !== this.isTouchLayout;
    this.isTouchLayout = nextTouchLayout;

    this.cameraRig.fitHalfCourt(w, h, this.isTouchLayout);
    if (layoutChanged) {
      this.emitState();
    }
  };

  private readonly loop = (now: number): void => {
    const rawDt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    const dt = Math.min(0.1, Math.max(0.001, rawDt));
    this.elapsed += dt;

    if (this.roundResultGuardTimer > 0) {
      this.roundResultGuardTimer = Math.max(0, this.roundResultGuardTimer - dt);
    }

    // Fixed physics substeps for rock-solid collision detection even at high ball speed
    const subSteps = 4;
    const subDt = dt / subSteps;
    for (let s = 0; s < subSteps; s++) {
      this.stepSimulation(subDt);
    }

    // Visual & animation updates
    const celebrating = this.phase === 'ROUND_RESULT' && this.lastOutcome === 'GOAL';
    this.pitchVisuals.update(dt, this.elapsed, celebrating);
    this.playerActor.update(dt, this.elapsed);
    for (const d of this.defenders) {
      d.actor.update(dt, this.elapsed);
    }
    this.goalkeeper.actor.update(dt, this.elapsed);
    this.routeVisualizer.update(this.elapsed);
    this.effects.update(dt);

    // Dynamic camera work: zooms in smoothly as you approach the goal, pulls back when farther away
    const dynamicActive =
      this.settings.cameraDynamicZoom &&
      (this.phase === 'PLAYING' ||
        this.phase === 'PAUSED' ||
        this.phase === 'SHOOT_CUTIN' ||
        this.phase === 'SHOT_IN_FLIGHT' ||
        this.phase === 'ROUND_RESULT');

    const focusPos: Vec2 =
      this.phase === 'SHOT_IN_FLIGHT' || this.phase === 'ROUND_RESULT'
        ? { x: this.ballX, z: this.ballZ }
        : { x: this.playerX, z: this.playerZ };

    this.cameraRig.setDynamicFocus(focusPos, dynamicActive, this.phase === 'PAUSED');
    this.cameraRig.update(dt);

    this.renderer.render(this.scene, this.cameraRig.camera);
    this.rafId = requestAnimationFrame(this.loop);
  };

  private stepSimulation(dt: number): void {
    if (this.phase === 'PLAYING') {
      this.stepPlaying(dt);
    } else if (this.phase === 'SHOT_IN_FLIGHT') {
      this.stepShotInFlight(dt);
    }
  }

  private stepPlaying(dt: number): void {
    // 1. Determine player movement vector (manual input OR drawn route)
    let moveX = 0;
    let moveZ = 0;
    let reachedShootPoint = false;

    const manual = this.input.getManualMoveVector();
    if (Math.hypot(manual.x, manual.z) > 0.04) {
      moveX = manual.x;
      moveZ = manual.z;
    } else if (this.activeRoute && this.activeRoute.points.length > 0) {
      // Consume reached waypoints cleanly
      while (this.activeRoute.points.length > 1) {
        const wp = this.activeRoute.points[0];
        if (Math.hypot(wp.x - this.playerX, wp.z - this.playerZ) <= GAME_CONSTANTS.ROUTE_REACH_THRESHOLD) {
          this.activeRoute.points.shift();
        } else {
          break;
        }
      }

      const target = this.activeRoute.points[0];
      const dx = target.x - this.playerX;
      const dz = target.z - this.playerZ;
      const dist = Math.hypot(dx, dz);

      const isFinalPoint = this.activeRoute.points.length === 1;
      if (isFinalPoint && this.activeRoute.shootPoint && dist <= GAME_CONSTANTS.SHOOT_POINT_REACH_THRESHOLD) {
        reachedShootPoint = true;
      } else if (dist > 0.05) {
        moveX = dx / dist;
        moveZ = dz / dist;
      }
    }

    // 2. Move player
    const speed = GAME_CONSTANTS.PLAYER_SPEED;
    this.playerVx = moveX * speed;
    this.playerVz = moveZ * speed;
    this.playerX += this.playerVx * dt;
    this.playerZ += this.playerVz * dt;

    const moveMag = Math.hypot(moveX, moveZ);
    if (moveMag > 0.05) {
      const desiredFacing = Math.atan2(moveX, moveZ);
      this.playerFacing = lerpAngle(this.playerFacing, desiredFacing, Math.min(1, dt * 15));
      this.playerActor.setAnimState('run', moveMag);
    } else {
      this.playerActor.setAnimState('idle', 0);
    }

    this.playerActor.setPosition(this.playerX, this.playerZ);
    this.playerActor.setFacingAngle(this.playerFacing);

    // 3. Ball stays smoothly ahead & beside kicking cleat so chibi head never hides it (03_player_game_camera)
    const forwardX = Math.sin(this.playerFacing);
    const forwardZ = Math.cos(this.playerFacing);
    const rightX = -forwardZ;
    const rightZ = forwardX;
    const desiredBias = moveX < -0.35 ? -0.58 : 0.72;
    this.ballSideBias += (desiredBias - this.ballSideBias) * Math.min(1, dt * 8);
    const fwdDist = GAME_CONSTANTS.BALL_DRIBBLE_OFFSET + 0.44;
    this.ballX = this.playerX + forwardX * fwdDist + rightX * this.ballSideBias;
    this.ballZ = this.playerZ + forwardZ * fwdDist + rightZ * this.ballSideBias;
    this.ballY = GAME_CONSTANTS.BALL_RADIUS;
    this.ballVisual.updatePosition(this.ballX, this.ballY, this.ballZ);

    // 4. Update visual aids (route ribbon OR manual shot aim arrow)
    if (this.activeRoute) {
      this.refreshRouteVisual();
      this.routeVisualizer.setManualAim(false, { x: 0, z: 0 }, 0, -1, false);
    } else {
      const aimDir = this.computeManualShotDirection();
      const targetPt = {
        x: this.ballX + aimDir.x * 26,
        z: this.ballZ + aimDir.z * 26,
      };
      const blocked = this.isShotLaneBlocked({ x: this.ballX, z: this.ballZ }, targetPt);
      this.routeVisualizer.setManualAim(
        true,
        { x: this.ballX, z: this.ballZ },
        aimDir.x,
        aimDir.z,
        blocked
      );
    }

    // 5. Check if player reached the mouse-placed Shoot Point -> open shoot cut-in decision!
    if (reachedShootPoint && this.activeRoute && this.activeRoute.shootPoint) {
      this.openShootCutIn(this.activeRoute.goalTargetX, PITCH.GOAL_LINE_Z);
      return;
    }

    // 6. Check Out of Bounds while dribbling
    if (
      Math.abs(this.playerX) > PITCH.HALF_WIDTH + 0.15 ||
      this.playerZ > PITCH.HALFWAY_LINE_Z + 0.65 ||
      this.playerZ < PITCH.GOAL_LINE_Z + 0.15
    ) {
      this.finishRound('OUT_OF_BOUNDS');
      return;
    }

    // 7. Update Defenders: immediately pursue the ball!
    this.updateDefenders(dt);

    // 8. Update Goalkeeper lateral tracking
    this.updateGoalkeeperTracking(dt);

    // 9. Check if any defender stole the ball
    for (const d of this.defenders) {
      const distBall = Math.hypot(d.x - this.ballX, d.z - this.ballZ);
      const distPlayer = Math.hypot(d.x - this.playerX, d.z - this.playerZ);
      if (distBall < GAME_CONSTANTS.TACKLE_DISTANCE || distPlayer < GAME_CONSTANTS.PLAYER_RADIUS + GAME_CONSTANTS.ENEMY_RADIUS - 0.12) {
        d.actor.setAnimState('kick', 1);
        this.effects.spawnImpactBurst(this.ballX, this.ballZ, 0xff5252);
        this.cameraRig.triggerShake(0.32, 0.22);
        this.finishRound('STOLEN', d);
        return;
      }
    }

    // 10. Check if Goalkeeper claimed the ball (player dribbled right into keeper)
    const gkDist = Math.hypot(this.goalkeeper.x - this.ballX, this.goalkeeper.z - this.ballZ);
    if (gkDist < GAME_CONSTANTS.GK_TACKLE_DISTANCE) {
      this.effects.spawnImpactBurst(this.ballX, this.ballZ, 0xfacc15);
      this.cameraRig.triggerShake(0.28, 0.2);
      this.finishRound('STOLEN_GK');
    }
  }

  private updateDefenders(dt: number): void {
    const enemySpeed = GAME_CONSTANTS.PLAYER_SPEED * (this.settings.enemySpeedPercent / 100);

    for (let i = 0; i < this.defenders.length; i++) {
      const d = this.defenders[i];

      // Primary vector directly chasing the ball (with tiny anticipation when far)
      const dxBall = this.ballX - d.x;
      const dzBall = this.ballZ - d.z;
      const distToBall = Math.hypot(dxBall, dzBall);

      const leadFactor = Math.min(0.22, distToBall * 0.012);
      const targetX = this.ballX + this.playerVx * leadFactor;
      const targetZ = this.ballZ + this.playerVz * leadFactor;

      let dirX = targetX - d.x;
      let dirZ = targetZ - d.z;
      const len = Math.hypot(dirX, dirZ);
      if (len > 0.001) {
        dirX /= len;
        dirZ /= len;
      }

      // Gentle teammate separation so multiple defenders stay clearly readable and don't stack on top of each other
      let sepX = 0;
      let sepZ = 0;
      const minSpacing = 2.15;
      for (let j = 0; j < this.defenders.length; j++) {
        if (i === j) continue;
        const other = this.defenders[j];
        const ox = d.x - other.x;
        const oz = d.z - other.z;
        const oDist = Math.hypot(ox, oz);
        if (oDist > 0.001 && oDist < minSpacing) {
          const push = (minSpacing - oDist) / minSpacing;
          sepX += (ox / oDist) * push * 0.65;
          sepZ += (oz / oDist) * push * 0.65;
        }
      }

      dirX += sepX;
      dirZ += sepZ;
      const finalLen = Math.hypot(dirX, dirZ);
      if (finalLen > 0.001) {
        dirX /= finalLen;
        dirZ /= finalLen;
      }

      d.vx = dirX * enemySpeed;
      d.vz = dirZ * enemySpeed;
      d.x = Math.max(-(PITCH.HALF_WIDTH - 0.5), Math.min(PITCH.HALF_WIDTH - 0.5, d.x + d.vx * dt));
      d.z = Math.max(PITCH.GOAL_LINE_Z + 1.0, Math.min(PITCH.HALFWAY_LINE_Z - 0.5, d.z + d.vz * dt));

      const desiredFacing = Math.atan2(dirX, dirZ);
      d.facing = lerpAngle(d.facing, desiredFacing, Math.min(1, dt * 12));
      d.actor.setPosition(d.x, d.z);
      d.actor.setFacingAngle(d.facing);
      d.actor.setAnimState('run', this.settings.enemySpeedPercent / 100);

      // Visual proximity tension ring when defender gets close to the ball
      const proximity = Math.max(0, 1 - (distToBall - 1.2) / 5.5);
      d.actor.setDangerHighlight(proximity);
    }
  }

  private updateGoalkeeperTracking(dt: number): void {
    const gk = this.goalkeeper;
    const speedRatio = 0.56 + (this.settings.enemySpeedPercent / 100) * 0.44;
    const gkSpeed = 5.4 * speedRatio;

    // Smoothly track ball X to guard central angles while leaving well-worked far-post corners open
    const desiredX = Math.max(
      -4.2,
      Math.min(4.2, this.ballX * 0.54)
    );
    const dx = desiredX - gk.x;
    if (Math.abs(dx) > 0.08) {
      const step = Math.sign(dx) * Math.min(Math.abs(dx), gkSpeed * dt);
      gk.x += step;
      gk.actor.setAnimState('run', 0.72);
    } else {
      gk.actor.setAnimState('idle', 0);
    }

    // Gentle step-out inside the box (never aggressively rushing out to steal every close dribble)
    const desiredZ =
      this.ballZ < -9 ? GAME_CONSTANTS.GK_BASE_Z + 1.0 : GAME_CONSTANTS.GK_BASE_Z;
    gk.z += (desiredZ - gk.z) * Math.min(1, dt * 3.8);

    gk.facing = Math.atan2(this.ballX - gk.x, this.ballZ - gk.z);
    gk.actor.setPosition(gk.x, gk.z);
    gk.actor.setFacingAngle(gk.facing);
  }

  private computeManualShotDirection(): Vec2 {
    const fx = Math.sin(this.playerFacing);
    const fz = Math.cos(this.playerFacing);

    // If facing toward goal (-Z), project facing ray onto goal line with responsive corner precision
    if (fz < -0.15) {
      const distZ = Math.max(1.0, this.ballZ - PITCH.GOAL_LINE_Z);
      const rawIntersectX = this.ballX + (fx / -fz) * distZ;
      const goalClampedX = Math.max(
        -(PITCH.GOAL_HALF_WIDTH - 0.7),
        Math.min(PITCH.GOAL_HALF_WIDTH - 0.7, rawIntersectX)
      );
      const assistedX = rawIntersectX * 0.65 + goalClampedX * 0.35;
      const dx = assistedX - this.ballX;
      const dz = PITCH.GOAL_LINE_Z - this.ballZ;
      const len = Math.hypot(dx, dz);
      return { x: dx / len, z: dz / len };
    }

    // If running sideways/downward when hitting Shoot, aim toward the open far corner away from the keeper
    const awayFromGk = this.goalkeeper.x >= 0 ? -4.5 : 4.5;
    const targetX = Math.max(
      -(PITCH.GOAL_HALF_WIDTH - 0.85),
      Math.min(PITCH.GOAL_HALF_WIDTH - 0.85, awayFromGk + fx * 1.1)
    );
    const dx = targetX - this.ballX;
    const dz = PITCH.GOAL_LINE_Z - this.ballZ;
    const len = Math.hypot(dx, dz);
    return { x: dx / len, z: dz / len };
  }

  private requestManualShootCutIn(): void {
    const dir = this.computeManualShotDirection();
    const targetX =
      this.ballX + dir.x * Math.max(4, (this.ballZ - PITCH.GOAL_LINE_Z) / Math.max(0.2, -dir.z));
    this.openShootCutIn(targetX, PITCH.GOAL_LINE_Z);
  }

  private openShootCutIn(targetX: number, targetZ: number): void {
    this.pendingShotTarget = { x: targetX, z: targetZ };
    this.cutInLaneBlocked = this.isShotLaneBlocked(
      { x: this.ballX, z: this.ballZ },
      { x: targetX, z: targetZ }
    );
    // Input separation guard (matches Stage 1 0.2-0.35s entry) so key-hold or pointer-up bleed cannot confirm/fire
    this.cutInOpenedAtMs = performance.now();
    this.phase = 'SHOOT_CUTIN';
    this.input.clearMovementState();

    // Face the shot target & freeze everyone cleanly so player can judge the live shot lane
    const dx = targetX - this.ballX;
    const dz = targetZ - this.ballZ;
    if (Math.hypot(dx, dz) > 0.001) {
      this.playerFacing = Math.atan2(dx, dz);
      this.playerActor.setFacingAngle(this.playerFacing);
    }
    this.playerActor.setAnimState('idle', 0);
    for (const d of this.defenders) {
      d.actor.setAnimState('idle', 0);
    }
    this.goalkeeper.actor.setAnimState('idle', 0);

    // Show crisp dashed shot preview arrow from ball to goal during the cut-in (without beacon clutter)!
    this.routeVisualizer.setManualAim(false, { x: 0, z: 0 }, 0, -1, false);
    this.routeVisualizer.setRoute(
      {
        points: [{ x: this.ballX, z: this.ballZ }],
        shootPoint: { x: this.ballX, z: this.ballZ },
        goalTargetX: Math.max(-PITCH.GOAL_HALF_WIDTH, Math.min(PITCH.GOAL_HALF_WIDTH, targetX)),
      },
      { x: this.playerX, z: this.playerZ },
      this.cutInLaneBlocked,
      true
    );

    this.sound.playCutIn();
    this.emitState();
  }

  /**
   * Starts the player's Kick animation immediately and launches the ball right at
   * cleat-to-ball impact (~0.20s into the Kick clip), flashing "シュート！" on impact!
   */
  private startKickImpactSequence(targetX: number, targetZ: number): void {
    const dx = targetX - this.ballX;
    const dz = targetZ - this.ballZ;
    if (Math.hypot(dx, dz) < 0.001) return;

    this.playerFacing = Math.atan2(dx, dz);
    this.playerActor.setFacingAngle(this.playerFacing);
    this.playerActor.setAnimState('kick', 1);

    this.routeVisualizer.setRoute(null, { x: this.playerX, z: this.playerZ }, false);
    this.routeVisualizer.setManualAim(false, { x: 0, z: 0 }, 0, -1, false);
    this.activeRoute = null;

    this.ballVx = 0;
    this.ballVy = 0;
    this.ballVz = 0;
    this.ballPostHit = false;
    this.shotFlightTimer = 0;
    this.kickWindupTimer = 0.2;
    this.pendingLaunchTarget = { x: targetX, z: targetZ };
    this.goalkeeper.diveState = 'none';

    this.phase = 'SHOT_IN_FLIGHT';
    this.emitState();
  }

  private launchShotAtImpact(targetX: number, targetZ: number): void {
    const dx = targetX - this.ballX;
    const dz = targetZ - this.ballZ;
    const len = Math.hypot(dx, dz);
    if (len < 0.001) return;

    const dirX = dx / len;
    const dirZ = dz / len;

    this.ballVx = dirX * GAME_CONSTANTS.SHOT_SPEED;
    this.ballVz = dirZ * GAME_CONSTANTS.SHOT_SPEED;
    // Crisp low-rising arc that stays well beneath the 3.4m crossbar
    const estFlightTime = Math.max(0.25, Math.min(1.6, len / GAME_CONSTANTS.SHOT_SPEED));
    this.ballVy = Math.min(4.6, 2.3 + estFlightTime * 1.45);

    this.ballVisual.setTrailActive(true);
    this.effects.spawnKickBurst(this.ballX, this.ballZ);
    this.sound.playKick();
    this.triggerFlashTelop(TEXTS.FLASH_SHOOT, 'shoot');

    // Compute Goalkeeper dive target (balanced reflexes: saves long-range/central shots, fair on close corner shots!)
    const tToGk = (this.goalkeeper.z - this.ballZ) / Math.min(-0.1, this.ballVz);
    const predictedX = tToGk > 0 ? this.ballX + this.ballVx * tToGk : targetX;
    this.goalkeeper.targetX = Math.max(
      -GAME_CONSTANTS.GK_MAX_X,
      Math.min(GAME_CONSTANTS.GK_MAX_X, predictedX)
    );
    this.goalkeeper.reactionDelay = Math.max(
      0.09,
      0.18 - (this.settings.enemySpeedPercent / 100) * 0.055
    );
    this.goalkeeper.diveState = 'none';

    this.emitState();
  }

  private stepShotInFlight(dt: number): void {
    // Wait briefly until kicking cleat strikes the ball!
    if (this.kickWindupTimer > 0) {
      this.kickWindupTimer -= dt;
      if (this.kickWindupTimer <= 0 && this.pendingLaunchTarget) {
        const tgt = this.pendingLaunchTarget;
        this.pendingLaunchTarget = null;
        this.launchShotAtImpact(tgt.x, tgt.z);
      }
      return;
    }

    this.shotFlightTimer += dt;

    // Defenders slow gently after shot is released but remain solid obstacles
    for (const d of this.defenders) {
      d.vx *= Math.max(0, 1 - dt * 2.2);
      d.vz *= Math.max(0, 1 - dt * 2.2);
      d.x += d.vx * dt;
      d.z += d.vz * dt;
      d.actor.setPosition(d.x, d.z);
      d.actor.setDangerHighlight(0);
    }

    // Goalkeeper balanced reaction & diving save toward the shot
    const gk = this.goalkeeper;
    if (gk.reactionDelay > 0) {
      gk.reactionDelay -= dt;
    } else {
      const speedScale = 0.56 + (this.settings.enemySpeedPercent / 100) * 0.44;
      const diveSpeed = 7.2 * speedScale;
      const dxGk = gk.targetX - gk.x;
      if (Math.abs(dxGk) > 0.08) {
        gk.x += Math.sign(dxGk) * Math.min(Math.abs(dxGk), diveSpeed * dt);
        if (Math.abs(dxGk) > 0.52 && gk.diveState === 'none') {
          gk.diveState = dxGk < 0 ? 'left' : 'right';
          gk.actor.setAnimState(gk.diveState === 'left' ? 'dive_left' : 'dive_right', 1);
        }
      }
      gk.actor.setPosition(gk.x, gk.z);
    }

    // Advance ball with swept segment collision
    const prevX = this.ballX;
    const prevZ = this.ballZ;

    this.ballVy -= 7.8 * dt;
    this.ballX += this.ballVx * dt;
    this.ballY += this.ballVy * dt;
    this.ballZ += this.ballVz * dt;

    if (this.ballY < GAME_CONSTANTS.BALL_RADIUS) {
      this.ballY = GAME_CONSTANTS.BALL_RADIUS;
      this.ballVy = Math.abs(this.ballVy) * 0.42;
    }
    // Keep ball realistic below crossbar height during normal shot
    if (this.ballY > PITCH.GOAL_HEIGHT - 0.55) {
      this.ballY = PITCH.GOAL_HEIGHT - 0.55;
      this.ballVy = Math.min(0, this.ballVy);
    }

    this.ballVisual.updatePosition(this.ballX, this.ballY, this.ballZ);

    // 1. Check swept collision against every defender
    for (const d of this.defenders) {
      if (
        segmentCircleIntersect(
          prevX,
          prevZ,
          this.ballX,
          this.ballZ,
          d.x,
          d.z,
          GAME_CONSTANTS.SHOT_BLOCK_RADIUS
        )
      ) {
        d.actor.setAnimState('kick', 1);
        this.effects.spawnImpactBurst(d.x, d.z, 0xff5252);
        this.cameraRig.triggerShake(0.3, 0.2);
        this.ballVisual.setTrailActive(false);
        this.finishRound('BLOCKED', d);
        return;
      }
    }

    // 2. Check swept collision against Goalkeeper
    const gkReach =
      gk.diveState !== 'none'
        ? GAME_CONSTANTS.GK_SAVE_RADIUS_DIVING
        : GAME_CONSTANTS.GK_SAVE_RADIUS_STANDING;
    if (
      segmentCircleIntersect(prevX, prevZ, this.ballX, this.ballZ, gk.x, gk.z, gkReach)
    ) {
      this.effects.spawnImpactBurst(gk.x, gk.z, 0xfacc15);
      this.cameraRig.triggerShake(0.28, 0.18);
      this.ballVisual.setTrailActive(false);
      this.finishRound('SAVED');
      return;
    }

    // 3. Check Goalpost hits (x = ±6.2, z = -24.0)
    if (!this.ballPostHit) {
      for (const side of [-1, 1]) {
        const postX = side * PITCH.GOAL_HALF_WIDTH;
        const postZ = PITCH.GOAL_LINE_Z;
        if (
          segmentCircleIntersect(
            prevX,
            prevZ,
            this.ballX,
            this.ballZ,
            postX,
            postZ,
            PITCH.POST_RADIUS + GAME_CONSTANTS.BALL_RADIUS * 0.72
          )
        ) {
          this.ballPostHit = true;
          this.sound.playPostClang();
          this.effects.spawnImpactBurst(postX, postZ, 0xffffff);
          this.cameraRig.triggerShake(0.35, 0.2);
          // Bounce ball off post
          const nx = this.ballX - postX;
          const nz = this.ballZ - postZ;
          const nLen = Math.hypot(nx, nz) || 1;
          const ux = nx / nLen;
          const uz = nz / nLen;
          const dot = this.ballVx * ux + this.ballVz * uz;
          this.ballVx = (this.ballVx - 2 * dot * ux) * 0.55;
          this.ballVz = (this.ballVz - 2 * dot * uz) * 0.55;
          if (this.ballVz > 0) {
            this.ballVisual.setTrailActive(false);
            this.finishRound('POST_MISS');
            return;
          }
        }
      }
    }

    // 4. Check Goal Line crossing!
    if (this.ballZ <= PITCH.GOAL_LINE_Z - 0.35) {
      if (Math.abs(this.ballX) < PITCH.GOAL_HALF_WIDTH - 0.18) {
        // Clamp ball neatly inside the back net for clean visuals
        this.ballZ = PITCH.GOAL_LINE_Z - PITCH.GOAL_DEPTH * 0.72;
        this.ballVisual.updatePosition(this.ballX, Math.max(0.55, this.ballY), this.ballZ);
        this.ballVisual.setTrailActive(false);
        this.pitchVisuals.triggerNetRipple(this.ballX);
        this.effects.spawnGoalConfetti(this.ballX, PITCH.GOAL_LINE_Z - 0.5);
        this.cameraRig.triggerShake(0.25, 0.22);
        this.finishRound('GOAL');
        return;
      }
      // Crossed goal line outside the posts -> missed wide!
      this.ballVisual.setTrailActive(false);
      this.finishRound(this.ballPostHit ? 'POST_MISS' : 'SHOT_MISSED');
      return;
    }

    // 5. Check out of side/bottom bounds or timeout
    if (
      Math.abs(this.ballX) > PITCH.HALF_WIDTH + 1.0 ||
      this.ballZ > PITCH.HALFWAY_LINE_Z + 1.5 ||
      this.shotFlightTimer > 3.2
    ) {
      this.ballVisual.setTrailActive(false);
      this.finishRound(this.ballPostHit ? 'POST_MISS' : 'SHOT_MISSED');
    }
  }

  private finishRound(outcome: RoundOutcome, activeDefender?: DefenderEntity): void {
    const isGoal = outcome === 'GOAL';
    this.lastOutcome = outcome;
    this.phase = 'ROUND_RESULT';
    this.roundResultGuardTimer = 0.35;

    this.records.push({
      roundIndex: this.roundIndex,
      success: isGoal,
      outcome,
    });

    this.input.clearMovementState();
    this.routeVisualizer.setRoute(null, { x: this.playerX, z: this.playerZ }, false);
    this.routeVisualizer.setManualAim(false, { x: 0, z: 0 }, 0, -1, false);

    if (isGoal) {
      this.playerActor.setAnimState('celebrate');
      for (const d of this.defenders) {
        d.actor.setAnimState('sad');
        d.actor.setDangerHighlight(0);
      }
      this.triggerFlashTelop(TEXTS.TELOP_GOAL, 'goal');
      this.sound.playGoal();
    } else {
      this.playerActor.setAnimState('sad');
      for (const d of this.defenders) {
        if (d !== activeDefender) {
          d.actor.setAnimState('idle');
        }
        d.actor.setDangerHighlight(0);
      }
      this.sound.playFail();
    }

    this.emitState();
  }

  private refreshRouteVisual(): void {
    if (!this.activeRoute) {
      this.routeVisualizer.setRoute(null, { x: this.playerX, z: this.playerZ }, false);
      return;
    }

    let blocked = false;
    if (this.activeRoute.shootPoint) {
      blocked = this.isShotLaneBlocked(
        this.activeRoute.shootPoint,
        { x: this.activeRoute.goalTargetX, z: PITCH.GOAL_LINE_Z }
      );
    }

    this.routeVisualizer.setRoute(
      this.activeRoute,
      { x: this.playerX, z: this.playerZ },
      blocked
    );
  }

  private isShotLaneBlocked(from: Vec2, to: Vec2): boolean {
    for (const d of this.defenders) {
      if (
        segmentCircleIntersect(
          from.x,
          from.z,
          to.x,
          to.z,
          d.x,
          d.z,
          GAME_CONSTANTS.SHOT_BLOCK_RADIUS + 0.15
        )
      ) {
        return true;
      }
    }
    return false;
  }

  private emitState(): void {
    this.listeners.onStateChange({
      phase: this.phase,
      roundIndex: this.roundIndex,
      totalRounds: GAME_CONSTANTS.TOTAL_ROUNDS,
      records: [...this.records],
      lastOutcome: this.lastOutcome,
      settings: { ...this.settings },
      hasRoute: this.activeRoute !== null && this.activeRoute.points.length > 0,
      isTouchLayout: this.isTouchLayout,
      cutInLaneBlocked: this.cutInLaneBlocked,
      flashTelop: this.flashTelop,
    });
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + diff * t;
}

function segmentCircleIntersect(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  radius: number
): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-8) {
    return Math.hypot(cx - ax, cz - az) <= radius;
  }
  const t = Math.max(0, Math.min(1, ((cx - ax) * dx + (cz - az) * dz) / lenSq));
  const nearX = ax + t * dx;
  const nearZ = az + t * dz;
  return Math.hypot(cx - nearX, cz - nearZ) <= radius;
}
