import * as THREE from 'three';
import type { AssetKey } from '../assets/AssetManifest';
import { ASSET_MANIFEST } from '../assets/AssetManifest';
import type { ModelLoader } from '../assets/ModelLoader';

export type CharacterRole = 'player' | 'enemy' | 'goalkeeper' | 'ally';
export type CharacterAnimState = 'idle' | 'run' | 'kick' | 'celebrate' | 'dive_left' | 'dive_right' | 'sad';

export interface CharacterConfig {
  role: CharacterRole;
  label: string;
  jerseyNumber: number;
  variantIndex?: number;
}

interface ProceduralParts {
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
}

/**
 * Stylized 3D character actor with procedural cartoon animations (Phase 1)
 * and transparent Blender glTF AnimationMixer support (Phase 2).
 */
export class CharacterActor {
  public readonly root: THREE.Group;
  public readonly role: CharacterRole;

  private readonly visualRoot: THREE.Group;
  private readonly parts: ProceduralParts | null;
  private readonly mixer: THREE.AnimationMixer | null;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private readonly dangerRing: THREE.Mesh | null;
  private readonly selectionRing: THREE.Mesh | null;

  private animState: CharacterAnimState = 'idle';
  private animClock = 0;
  private kickTimer = 0;
  private currentSpeedRatio = 0;
  /** Bumped every time an animation clip (re)starts, so a replay can restart one-shot clips (kick, dive) exactly. */
  private animSeq = 0;
  private dangerLevel = 0;

  constructor(
    config: CharacterConfig,
    visualRoot: THREE.Group,
    parts: ProceduralParts | null,
    mixer: THREE.AnimationMixer | null,
    actions: Map<string, THREE.AnimationAction>,
    selectionRing: THREE.Mesh | null,
    dangerRing: THREE.Mesh | null
  ) {
    this.role = config.role;
    this.root = new THREE.Group();
    this.root.name = `Character_${config.role}_${config.jerseyNumber}`;
    this.visualRoot = visualRoot;
    this.parts = parts;
    this.mixer = mixer;
    this.actions = actions;
    this.selectionRing = selectionRing;
    this.dangerRing = dangerRing;

    this.root.add(this.visualRoot);
    if (this.selectionRing) {
      this.root.add(this.selectionRing);
    }
    if (this.dangerRing) {
      this.root.add(this.dangerRing);
    }

    // Contact drop shadow on the grass
    const shadow = createContactShadowMesh(config.role === 'goalkeeper' ? 1.35 : 1.15);
    this.root.add(shadow);

    // Overhead tag: big & crystal-clear for both 'じぶん' and 'てき' while staying clean above hair & ball
    const labelSprite = createFloatingTag(config.label, config.role);
    labelSprite.position.set(0, config.role === 'player' || config.role === 'ally' ? 4.2 : config.role === 'goalkeeper' ? 4.05 : 3.95, 0);
    this.root.add(labelSprite);

    // Immediately enter Idle pose on glTF rigs so characters never appear frozen in bind pose
    if (this.mixer && this.actions.size > 0) {
      this.playExternalClip('idle');
    }
  }

  public setPosition(x: number, z: number): void {
    this.root.position.set(x, 0, z);
  }

  public setFacingAngle(radians: number): void {
    this.visualRoot.rotation.y = radians;
  }

  public setAnimState(state: CharacterAnimState, speedRatio = 0): void {
    if (state === 'kick') {
      this.kickTimer = 0.55;
    }
    const forceRestart = state === 'kick' || state === 'dive_left' || state === 'dive_right';
    if (this.animState !== state || forceRestart) {
      this.animState = state;
      this.animSeq += 1;
      this.playExternalClip(state);
    }
    this.currentSpeedRatio = speedRatio;
  }

  /** Changes only the run-speed ratio (used by the replay between clip starts). */
  public setSpeedRatio(speedRatio: number): void {
    this.currentSpeedRatio = speedRatio;
  }

  /** Everything a replay needs to draw this character again in the same pose. */
  public getReplayState(): { x: number; z: number; f: number; s: CharacterAnimState; sp: number; q: number; d: number } {
    return {
      x: this.root.position.x,
      z: this.root.position.z,
      f: this.visualRoot.rotation.y,
      s: this.animState,
      sp: this.currentSpeedRatio,
      q: this.animSeq,
      d: this.dangerLevel,
    };
  }

  public setDangerHighlight(intensity: number): void {
    if (!this.dangerRing) return;
    const mat = this.dangerRing.material as THREE.MeshBasicMaterial;
    const clamped = Math.max(0, Math.min(1, intensity));
    this.dangerLevel = clamped;
    mat.opacity = clamped * 0.55;
    const scale = 1.0 + clamped * 0.18;
    this.dangerRing.scale.set(scale, scale, 1);
  }

  public update(dt: number, elapsed: number): void {
    this.animClock += dt;
    if (this.kickTimer > 0) {
      this.kickTimer = Math.max(0, this.kickTimer - dt);
    }

    // Gentle pulse on player's ground ring
    if (this.selectionRing) {
      const pulse = 1.0 + Math.sin(elapsed * 4.5) * 0.06;
      this.selectionRing.scale.set(pulse, pulse, 1);
    }

    // Phase 2 Blender AnimationMixer update
    if (this.mixer) {
      if (this.animState === 'run') {
        const runAction = this.actions.get('run');
        if (runAction) {
          runAction.timeScale = 0.8 + Math.max(0.35, Math.min(1.4, this.currentSpeedRatio)) * 0.55;
        }
      }
      this.mixer.update(dt);
      return;
    }

    // Phase 1 procedural cartoon character animation
    if (!this.parts) return;
    const p = this.parts;

    // Reset base transforms smoothly
    p.bodyGroup.rotation.set(0, 0, 0);
    p.bodyGroup.position.set(0, 0, 0);
    p.headGroup.rotation.set(0, 0, 0);

    if (this.kickTimer > 0) {
      const progress = 1 - this.kickTimer / 0.55;
      const swing = Math.sin(progress * Math.PI) * 1.45;
      p.rightLegPivot.rotation.x = -swing;
      p.leftLegPivot.rotation.x = swing * 0.35;
      p.leftArmPivot.rotation.x = -swing * 0.6;
      p.rightArmPivot.rotation.x = swing * 0.5;
      p.bodyGroup.rotation.x = -0.14;
      p.bodyGroup.position.y = Math.sin(progress * Math.PI) * 0.12;
      return;
    }

    if (this.animState === 'dive_left' || this.animState === 'dive_right') {
      const dir = this.animState === 'dive_left' ? 1 : -1;
      p.bodyGroup.rotation.z = dir * 1.15;
      p.bodyGroup.position.y = 0.42;
      p.leftArmPivot.rotation.z = dir * 0.4;
      p.rightArmPivot.rotation.z = dir * 0.4;
      p.leftArmPivot.rotation.x = -2.4;
      p.rightArmPivot.rotation.x = -2.4;
      p.leftLegPivot.rotation.x = 0.35;
      p.rightLegPivot.rotation.x = -0.25;
      return;
    }

    if (this.animState === 'celebrate') {
      const jump = Math.abs(Math.sin(this.animClock * 7.5));
      p.bodyGroup.position.y = jump * 0.55;
      p.leftArmPivot.rotation.x = -2.65;
      p.rightArmPivot.rotation.x = -2.65;
      p.leftArmPivot.rotation.z = 0.45 + Math.sin(this.animClock * 12) * 0.15;
      p.rightArmPivot.rotation.z = -0.45 - Math.sin(this.animClock * 12) * 0.15;
      p.leftLegPivot.rotation.x = jump * 0.35;
      p.rightLegPivot.rotation.x = -jump * 0.25;
      return;
    }

    if (this.animState === 'sad') {
      p.bodyGroup.rotation.x = 0.28;
      p.headGroup.rotation.x = 0.28;
      p.leftArmPivot.rotation.x = 0.25;
      p.rightArmPivot.rotation.x = 0.25;
      p.leftArmPivot.rotation.z = 0.08;
      p.rightArmPivot.rotation.z = -0.08;
      p.leftLegPivot.rotation.x = 0;
      p.rightLegPivot.rotation.x = 0;
      return;
    }

    if (this.animState === 'run') {
      const freq = 9.5 + this.currentSpeedRatio * 5.0;
      const phase = this.animClock * freq;
      const stride = 0.85 * Math.max(0.45, Math.min(1.25, this.currentSpeedRatio));

      p.leftLegPivot.rotation.x = Math.sin(phase) * stride;
      p.rightLegPivot.rotation.x = -Math.sin(phase) * stride;
      p.leftArmPivot.rotation.x = -Math.sin(phase) * stride * 0.85;
      p.rightArmPivot.rotation.x = Math.sin(phase) * stride * 0.85;
      p.leftArmPivot.rotation.z = 0.18;
      p.rightArmPivot.rotation.z = -0.18;

      p.bodyGroup.position.y = Math.abs(Math.cos(phase)) * 0.11;
      p.bodyGroup.rotation.x = 0.16;
      p.bodyGroup.rotation.z = Math.sin(phase) * 0.06;
      return;
    }

    // Idle gentle breathing
    const breath = Math.sin(this.animClock * 3.0);
    p.bodyGroup.position.y = breath * 0.03;
    p.leftLegPivot.rotation.x = 0;
    p.rightLegPivot.rotation.x = 0;
    p.leftArmPivot.rotation.x = breath * 0.06;
    p.rightArmPivot.rotation.x = -breath * 0.06;
    p.leftArmPivot.rotation.z = 0.16;
    p.rightArmPivot.rotation.z = -0.16;
  }

  private playExternalClip(state: CharacterAnimState): void {
    if (!this.mixer || this.actions.size === 0) return;

    let desired: THREE.AnimationAction | undefined;
    if (state === 'dive_left') {
      desired = this.actions.get('diveLeft') ?? this.actions.get('dive');
    } else if (state === 'dive_right') {
      desired = this.actions.get('diveRight') ?? this.actions.get('dive');
    } else if (state === 'sad') {
      desired = this.actions.get('sad') ?? this.actions.get('idle');
    } else {
      desired = this.actions.get(state) ?? this.actions.get('idle');
    }

    if (!desired) return;
    const isOneShot = state === 'kick' || state === 'dive_left' || state === 'dive_right';
    desired.setLoop(isOneShot ? THREE.LoopOnce : THREE.LoopRepeat, isOneShot ? 1 : Infinity);
    desired.clampWhenFinished = isOneShot;
    desired.timeScale = state === 'kick' ? 1.15 : 1.0;

    const fadeSec = isOneShot ? 0.06 : 0.12;
    this.actions.forEach((action) => {
      if (action !== desired) action.fadeOut(fadeSec);
    });
    desired.reset().fadeIn(fadeSec).play();
  }
}

/**
 * Creates a CharacterActor, preferring Blender glTF models if enabled in ASSET_MANIFEST,
 * otherwise constructing a high-clarity cartoon procedural 3D character.
 */
export async function createCharacterActor(
  config: CharacterConfig,
  modelLoader: ModelLoader
): Promise<CharacterActor> {
  const assetKey: AssetKey = config.role;
  const external = await modelLoader.createInstance(assetKey);

  const selectionRing =
    config.role === 'player' ? createPlayerSelectionRing() : config.role === 'ally' ? createPlayerSelectionRing(true) : null;
  const dangerRing = config.role === 'enemy' ? createEnemyDangerRing() : null;

  if (external) {
    const visualRoot = new THREE.Group();
    visualRoot.add(external.scene);
    const mixer = new THREE.AnimationMixer(external.scene);
    const actions = new Map<string, THREE.AnimationAction>();
    const clipMap = ASSET_MANIFEST[assetKey].clips ?? {};
    for (const [logicalName, clipName] of Object.entries(clipMap)) {
      if (!clipName) continue;
      const clip = external.animations.find((c) => c.name === clipName);
      if (clip) {
        actions.set(logicalName, mixer.clipAction(clip));
      }
    }
    return new CharacterActor(config, visualRoot, null, mixer, actions, selectionRing, dangerRing);
  }

  const { visualRoot, parts } = buildProceduralCharacter(config);
  return new CharacterActor(config, visualRoot, parts, null, new Map(), selectionRing, dangerRing);
}

function buildProceduralCharacter(config: CharacterConfig): {
  visualRoot: THREE.Group;
  parts: ProceduralParts;
} {
  const visualRoot = new THREE.Group();
  const bodyGroup = new THREE.Group();
  bodyGroup.scale.setScalar(1.45);
  visualRoot.add(bodyGroup);

  const variant = config.variantIndex ?? 0;

  // Palette closely echoing the reference screenshot's vibrant cartoon teams
  const palette = getUniformPalette(config.role, variant);

  const jerseyTex = createJerseyTexture(
    palette.jerseyHex,
    palette.trimHex,
    String(config.jerseyNumber)
  );
  const jerseyMat = new THREE.MeshStandardMaterial({ map: jerseyTex, roughness: 0.55 });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: palette.jerseyColor, roughness: 0.55 });
  const shortsMat = new THREE.MeshStandardMaterial({ color: palette.shortsColor, roughness: 0.65 });
  const sockMat = new THREE.MeshStandardMaterial({ color: palette.sockColor, roughness: 0.6 });
  const bootMat = new THREE.MeshStandardMaterial({ color: palette.bootColor, roughness: 0.45 });
  const skinMat = new THREE.MeshStandardMaterial({ color: palette.skinColor, roughness: 0.65 });
  const hairMat = new THREE.MeshStandardMaterial({ color: palette.hairColor, roughness: 0.78 });
  const gloveMat = new THREE.MeshStandardMaterial({
    color: config.role === 'goalkeeper' ? 0x22c55e : palette.skinColor,
    roughness: 0.5,
  });

  // --- Torso (jersey) ---
  const torsoGeo = new THREE.CylinderGeometry(0.32, 0.29, 0.66, 16);
  const torso = new THREE.Mesh(torsoGeo, jerseyMat);
  torso.position.y = 1.05;
  torso.rotation.y = Math.PI; // Place jersey number neatly on the back (-Z -> +Z facing viewer!)
  torso.castShadow = true;
  bodyGroup.add(torso);

  // Pelvis / Shorts waist
  const waistGeo = new THREE.CylinderGeometry(0.29, 0.30, 0.24, 14);
  const waist = new THREE.Mesh(waistGeo, shortsMat);
  waist.position.y = 0.64;
  waist.castShadow = true;
  bodyGroup.add(waist);

  // --- Head & Hair ---
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.66, 0);
  bodyGroup.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.31, 18, 16), skinMat);
  head.castShadow = true;
  headGroup.add(head);

  // Hair cap + stylized top tuft for cute cartoon silhouette
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.328, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairMat
  );
  hairCap.position.y = 0.03;
  hairCap.rotation.x = -0.18;
  hairCap.castShadow = true;
  headGroup.add(hairCap);

  const hairTuft = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 10), hairMat);
  hairTuft.position.set(0, 0.27, 0.08);
  hairTuft.scale.set(1.25, 0.75, 1.2);
  headGroup.add(hairTuft);

  // Forward-facing eyes (+Z is character forward in local space)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
  const eyeGeo = new THREE.SphereGeometry(0.038, 8, 8);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(side * 0.105, 0.02, 0.285);
    headGroup.add(eye);
  }

  // --- Legs (Shorts thigh + skin knee + sock + cleat) ---
  const makeLeg = (side: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.15, 0.6, 0);

    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.105, 0.26, 10), shortsMat);
    upper.position.y = -0.13;
    upper.castShadow = true;
    pivot.add(upper);

    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.075, 0.28, 10), sockMat);
    lower.position.y = -0.38;
    lower.castShadow = true;
    pivot.add(lower);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.27), bootMat);
    boot.position.set(0, -0.54, 0.05);
    boot.castShadow = true;
    pivot.add(boot);

    return pivot;
  };

  const leftLegPivot = makeLeg(-1);
  const rightLegPivot = makeLeg(1);
  bodyGroup.add(leftLegPivot, rightLegPivot);

  // --- Arms (Sleeve + forearm + hand / GK glove) ---
  const makeArm = (side: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.36, 1.3, 0);

    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.085, 0.22, 10), sleeveMat);
    sleeve.position.y = -0.1;
    sleeve.castShadow = true;
    pivot.add(sleeve);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.068, 0.25, 10), skinMat);
    forearm.position.y = -0.3;
    forearm.castShadow = true;
    pivot.add(forearm);

    const handRadius = config.role === 'goalkeeper' ? 0.115 : 0.078;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(handRadius, 10, 10), gloveMat);
    hand.position.y = -0.45;
    pivot.add(hand);

    return pivot;
  };

  const leftArmPivot = makeArm(-1);
  const rightArmPivot = makeArm(1);
  bodyGroup.add(leftArmPivot, rightArmPivot);

  return {
    visualRoot,
    parts: {
      bodyGroup,
      headGroup,
      leftLegPivot,
      rightLegPivot,
      leftArmPivot,
      rightArmPivot,
    },
  };
}

function getUniformPalette(role: CharacterRole, variant: number) {
  if (role === 'player' || role === 'ally') {
    return {
      jerseyColor: 0xf8fafc,
      jerseyHex: '#f8fafc',
      trimHex: '#2563eb',
      shortsColor: 0x3b82f6,
      sockColor: 0xffffff,
      bootColor: 0x1e293b,
      skinColor: 0xffd5b0,
      hairColor: 0x5c3a21,
    };
  }
  if (role === 'goalkeeper') {
    return {
      jerseyColor: 0xfacc15,
      jerseyHex: '#facc15',
      trimHex: '#0f172a',
      shortsColor: 0x1e293b,
      sockColor: 0xfacc15,
      bootColor: 0x111827,
      skinColor: 0xf3c295,
      hairColor: 0x1f2937,
    };
  }

  // Defenders: crisp red team uniform with varied skin & hair tones
  const hairOptions = [0x2c1b10, 0x18181b, 0x6b3e1b, 0x3b2314, 0x8a5a2b];
  const skinOptions = [0xffd5b0, 0xe8b588, 0xd49664, 0xf2c59c, 0xc98b5b];
  return {
    jerseyColor: 0xdc2626,
    jerseyHex: '#dc2626',
    trimHex: '#ffffff',
    shortsColor: 0x991b1b,
    sockColor: 0xdc2626,
    bootColor: 0x18181b,
    skinColor: skinOptions[variant % skinOptions.length],
    hairColor: hairOptions[variant % hairOptions.length],
  };
}

function createJerseyTexture(bgHex: string, trimHex: string, numberText: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 256, 256);

  // Sporty collar & vertical side accent stripes
  ctx.fillStyle = trimHex;
  ctx.fillRect(0, 0, 256, 26);
  ctx.fillRect(0, 232, 256, 24);
  ctx.fillRect(58, 0, 12, 256);
  ctx.fillRect(186, 0, 12, 256);

  // Back jersey number centered cleanly
  ctx.font = '900 108px "M PLUS Rounded 1c", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = trimHex;
  ctx.fillText(numberText, 128, 134);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowMesh(radius: number): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(10, 32, 12, 0.48)');
  grad.addColorStop(0.65, 'rgba(10, 32, 12, 0.22)');
  grad.addColorStop(1, 'rgba(10, 32, 12, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
  );
  mesh.position.y = 0.025;
  return mesh;
}

function createPlayerSelectionRing(ally = false): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Translucent disc + bright outer halo matching "YOU" ring in reference screenshot
  const grad = ctx.createRadialGradient(128, 128, 20, 128, 128, 118);
  if (ally) {
    grad.addColorStop(0, 'rgba(110, 231, 183, 0.18)');
    grad.addColorStop(0.8, 'rgba(52, 211, 153, 0.36)');
    grad.addColorStop(0.92, 'rgba(236, 253, 245, 0.95)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  } else {
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
    grad.addColorStop(0.8, 'rgba(224, 242, 254, 0.34)');
    grad.addColorStop(0.92, 'rgba(255, 255, 255, 0.92)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(3.3, 3.3).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
  );
  mesh.position.y = 0.035;
  return mesh;
}

function createEnemyDangerRing(): THREE.Mesh {
  const geo = new THREE.RingGeometry(1.12, 1.48, 28);
  const mat = new THREE.MeshBasicMaterial({
    color: 0xff3b30,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.032;
  return mesh;
}

function createFloatingTag(text: string, role: CharacterRole): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 440;
  canvas.height = 136;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const padX = role === 'player' ? 24 : 30;
  const padY = 14;
  const w = canvas.width - padX * 2;
  const h = canvas.height - padY * 2;
  const radius = h / 2;

  const drawPillPath = (x: number, y: number, pw: number, ph: number, r: number) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + pw - r, y);
    ctx.quadraticCurveTo(x + pw, y, x + pw, y + r);
    ctx.lineTo(x + pw, y + ph - r);
    ctx.quadraticCurveTo(x + pw, y + ph, x + pw - r, y + ph);
    ctx.lineTo(x + r, y + ph);
    ctx.quadraticCurveTo(x, y + ph, x, y + ph - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  };

  ctx.save();
  drawPillPath(padX, padY + 6, w, h, radius);
  ctx.fillStyle = 'rgba(7, 20, 54, 0.45)';
  ctx.fill();
  ctx.restore();

  const grad = ctx.createLinearGradient(0, padY, 0, padY + h);
  if (role === 'player') {
    grad.addColorStop(0, '#0ea5e9');
    grad.addColorStop(1, '#082f6e');
  } else if (role === 'ally') {
    grad.addColorStop(0, '#34d399');
    grad.addColorStop(1, '#047857');
  } else if (role === 'goalkeeper') {
    grad.addColorStop(0, '#102454');
    grad.addColorStop(1, '#071436');
  } else {
    grad.addColorStop(0, '#ef4444');
    grad.addColorStop(1, '#b91c1c');
  }

  drawPillPath(padX, padY, w, h, radius);
  ctx.fillStyle = grad;
  ctx.fill();

  drawPillPath(padX, padY, w, h, radius);
  ctx.lineWidth = 9;
  ctx.strokeStyle =
    role === 'player' ? '#00e5ff' : role === 'ally' ? '#ecfdf5' : role === 'goalkeeper' ? '#ffcb05' : '#ffffff';
  ctx.stroke();

  const fontSize = role === 'player' ? 68 : role === 'ally' ? 62 : role === 'goalkeeper' ? 54 : 62;
  ctx.font = `900 ${fontSize}px "M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  if (role === 'goalkeeper') {
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#02081a';
    ctx.strokeText(text, canvas.width / 2, canvas.height / 2 + 2);
    ctx.fillStyle = '#ffe44d';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
  } else {
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#071436';
    ctx.strokeText(text, canvas.width / 2, canvas.height / 2 + 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: role !== 'player' && role !== 'ally',
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  const scale = role === 'player' ? 5.8 : role === 'ally' ? 5.0 : role === 'goalkeeper' ? 4.9 : 5.0;
  sprite.scale.set(scale, scale * (canvas.height / canvas.width), 1);
  sprite.renderOrder = role === 'player' || role === 'ally' ? 22 : 14;
  return sprite;
}
