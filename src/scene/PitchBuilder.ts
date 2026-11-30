import * as THREE from 'three';
import { PITCH } from '../game/types';
import { TEXTS } from '../game/texts';
import type { ModelLoader } from '../assets/ModelLoader';

export interface PitchVisuals {
  group: THREE.Group;
  groundPlane: THREE.Mesh;
  update: (dt: number, elapsed: number, celebrating: boolean) => void;
  triggerNetRipple: (hitX: number) => void;
}

interface SpectatorEntry {
  mesh: THREE.Group;
  baseY: number;
  phase: number;
  speed: number;
}

/**
 * Builds the vibrant daytime 3D soccer half-court environment:
 * - Striped lush green turf with crisp white pitch lines (halfway line, center semicircle,
 *   penalty area, 6-yard goal box, penalty spot & arc, touchlines, goal line, corner arcs)
 * - 3D white goal frame with reactive rippling mesh net
 * - Sky-blue & white stadium ad boards with Japanese Hiragana/Katakana banners
 * - Tiered stadium stands & animated colorful cartoon spectators behind the goal
 *
 * If ASSET_MANIFEST.stadium.enabled is true and /models/stadium.glb exists, loads that
 * Blender model instead while keeping an invisible raycast plane for pointer controls.
 */
export async function buildPitchVisuals(modelLoader: ModelLoader): Promise<PitchVisuals> {
  const group = new THREE.Group();
  group.name = 'HalfCourtStadium';

  // Invisible accurate raycast plane at y = 0 covering the pitch & apron
  const raycastGeo = new THREE.PlaneGeometry(
    PITCH.WIDTH + PITCH.APRON_SIDE * 2,
    PITCH.LENGTH + PITCH.APRON_BACK + PITCH.APRON_FRONT
  );
  raycastGeo.rotateX(-Math.PI / 2);
  const groundPlane = new THREE.Mesh(
    raycastGeo,
    new THREE.MeshBasicMaterial({ visible: false })
  );
  groundPlane.position.set(0, 0, (PITCH.APRON_FRONT - PITCH.APRON_BACK) * 0.5);
  groundPlane.name = 'PitchRaycastPlane';
  group.add(groundPlane);

  const externalStadium = await modelLoader.createInstance('stadium');
  if (externalStadium) {
    let goalNetObj: THREE.Object3D | null = null;
    externalStadium.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        const lowerName = obj.name.toLowerCase();
        // The old baked "pile of spheres" trees are replaced by the procedural forest (ForestBuilder).
        if (lowerName.includes('backgroundtrees')) {
          obj.visible = false;
          return;
        }
        const castsPitchShadow =
          lowerName.includes('goalframe') ||
          lowerName.includes('cornerflags') ||
          lowerName.includes('perimeterboards');
        mesh.castShadow = castsPitchShadow;
        mesh.receiveShadow =
          lowerName.includes('pitchturf') ||
          lowerName.includes('surroundlawn') ||
          lowerName.includes('goalframe');
        if (lowerName.includes('goalnet')) {
          goalNetObj = mesh;
        }
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          const std = m as THREE.MeshStandardMaterial;
          if (std && std.map) {
            std.map.anisotropy = 4;
          }
        }
      }
    });

    group.add(externalStadium.scene);

    let rippleStrength = 0;
    const baseNetPosZ = goalNetObj ? (goalNetObj as THREE.Object3D).position.z : 0;

    return {
      group,
      groundPlane,
      update: (dt: number, elapsed: number) => {
        if (goalNetObj && rippleStrength > 0.005) {
          rippleStrength = Math.max(0, rippleStrength - dt * 1.6);
          const kickZ = Math.sin(elapsed * 26) * 0.14 * rippleStrength;
          goalNetObj.position.z = baseNetPosZ - Math.abs(kickZ);
        } else if (goalNetObj && goalNetObj.position.z !== baseNetPosZ) {
          goalNetObj.position.z = baseNetPosZ;
        }
      },
      triggerNetRipple: () => {
        rippleStrength = 1.0;
      },
    };
  }

  // --- 1. Full stadium ground expanse (eliminates floating tile edges) ---
  const surroundGeo = new THREE.PlaneGeometry(320, 320);
  surroundGeo.rotateX(-Math.PI / 2);
  const surroundMat = new THREE.MeshStandardMaterial({
    color: 0x359632,
    roughness: 0.94,
    metalness: 0.0,
  });
  const surroundMesh = new THREE.Mesh(surroundGeo, surroundMat);
  surroundMesh.position.set(0, -0.04, 0);
  surroundMesh.receiveShadow = true;
  group.add(surroundMesh);

  // Sleek stadium concrete/track apron frame around the pitch boards
  const apronFrameW = PITCH.WIDTH + PITCH.APRON_SIDE * 2 + 12;
  const apronFrameL = PITCH.LENGTH + PITCH.APRON_BACK + PITCH.APRON_FRONT + 12;
  const apronFrame = new THREE.Mesh(
    new THREE.PlaneGeometry(apronFrameW, apronFrameL).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x2d7f2c, roughness: 0.92 })
  );
  apronFrame.position.set(0, -0.02, (PITCH.APRON_FRONT - PITCH.APRON_BACK) * 0.5);
  apronFrame.receiveShadow = true;
  group.add(apronFrame);

  // --- 2. Striped half-court turf + crisp white markings ---
  const turfW = PITCH.WIDTH + PITCH.APRON_SIDE * 2;
  const turfL = PITCH.LENGTH + PITCH.APRON_BACK + PITCH.APRON_FRONT;
  const pitchTexture = createPitchCanvasTexture(turfW, turfL);
  const pitchGeo = new THREE.PlaneGeometry(turfW, turfL);
  pitchGeo.rotateX(-Math.PI / 2);
  const pitchMat = new THREE.MeshStandardMaterial({
    map: pitchTexture,
    roughness: 0.88,
    metalness: 0.0,
  });
  const pitchMesh = new THREE.Mesh(pitchGeo, pitchMat);
  pitchMesh.position.set(0, 0, (PITCH.APRON_FRONT - PITCH.APRON_BACK) * 0.5);
  pitchMesh.receiveShadow = true;
  group.add(pitchMesh);

  // --- 3. 3D Soccer Goal with reactive mesh net ---
  const { goalGroup, netMesh, baseNetPositions } = buildGoalMesh();
  group.add(goalGroup);

  // --- 4. Stadium perimeter boards (Japanese Hiragana/Katakana banners) ---
  const boardsGroup = buildPerimeterBoards();
  group.add(boardsGroup);

  // --- 5. Behind-the-goal stadium stands & cheerful cartoon spectators ---
  const { standsGroup, spectators } = buildStandsAndCrowd();
  group.add(standsGroup);

  // --- 6. Corner flags at top two corners of the half-court ---
  const flagsGroup = buildCornerFlags();
  group.add(flagsGroup);

  // Net ripple animation state
  let rippleStrength = 0;
  let rippleCenterX = 0;

  const triggerNetRipple = (hitX: number) => {
    rippleStrength = 1.0;
    rippleCenterX = hitX;
  };

  const update = (dt: number, elapsed: number, celebrating: boolean) => {
    // Animate crowd cheering
    for (let i = 0; i < spectators.length; i++) {
      const s = spectators[i];
      const amp = celebrating ? 0.36 : 0.07;
      const spd = celebrating ? s.speed * 2.5 : s.speed;
      const wave = Math.abs(Math.sin(elapsed * spd + s.phase));
      s.mesh.position.y = s.baseY + wave * amp;
    }

    // Animate goal net ripple after a goal
    if (rippleStrength > 0.005) {
      rippleStrength = Math.max(0, rippleStrength - dt * 1.4);
      const posAttr = netMesh.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        const bx = baseNetPositions[i * 3];
        const by = baseNetPositions[i * 3 + 1];
        const bz = baseNetPositions[i * 3 + 2];
        // Keep posts edge anchored
        const distFromFront = Math.max(0, -bz / PITCH.GOAL_DEPTH);
        const distFromHit = Math.abs(bx - rippleCenterX);
        const falloff = Math.exp(-distFromHit * 0.35) * distFromFront;
        const bulge =
          Math.sin(elapsed * 22 - distFromHit * 1.6) *
          0.32 *
          rippleStrength *
          falloff;
        posAttr.setXYZ(i, bx, by + bulge * 0.25, bz - Math.abs(bulge) * 1.15);
      }
      posAttr.needsUpdate = true;
    }
  };

  return {
    group,
    groundPlane,
    update,
    triggerNetRipple,
  };
}

function createPitchCanvasTexture(turfW: number, turfL: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 2048;
  const ctx = canvas.getContext('2d')!;

  const worldZMin = -PITCH.HALF_LENGTH - PITCH.APRON_BACK;
  const worldXMin = -turfW / 2;

  const toCanvasX = (wx: number) => ((wx - worldXMin) / turfW) * canvas.width;
  const toCanvasY = (wz: number) => ((wz - worldZMin) / turfL) * canvas.height;
  const scaleX = canvas.width / turfW;
  const scaleY = canvas.height / turfL;

  // Base bright grass
  ctx.fillStyle = '#47be40';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Horizontal striped mowed turf bands (matching the bright cartoon look in reference image)
  const stripeCount = 12;
  const stripeWorldDepth = PITCH.LENGTH / stripeCount;
  for (let i = -2; i < stripeCount + 2; i++) {
    const z0 = PITCH.GOAL_LINE_Z + i * stripeWorldDepth;
    const y0 = toCanvasY(z0);
    const y1 = toCanvasY(z0 + stripeWorldDepth);
    ctx.fillStyle = i % 2 === 0 ? '#57d14b' : '#45ba3c';
    ctx.fillRect(0, y0, canvas.width, y1 - y0 + 1);
  }

  // Subtle organic turf grain speckle so the pitch feels tactile and rich
  ctx.save();
  ctx.globalAlpha = 0.045;
  for (let i = 0; i < 6500; i++) {
    const gx = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const gy = (Math.sin(i * 78.233) * 19341.231) % 1;
    const px = Math.abs(gx) * canvas.width;
    const py = Math.abs(gy) * canvas.height;
    ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#14532d';
    ctx.fillRect(px, py, 3, 3);
  }
  ctx.restore();

  // Subtle soft darkening outside the active half-court touchlines for extra figure-ground clarity
  ctx.save();
  ctx.fillStyle = 'rgba(18, 82, 24, 0.14)';
  const leftLine = toCanvasX(-PITCH.HALF_WIDTH);
  const rightLine = toCanvasX(PITCH.HALF_WIDTH);
  const topLine = toCanvasY(PITCH.GOAL_LINE_Z);
  const bottomLine = toCanvasY(PITCH.HALFWAY_LINE_Z);
  ctx.fillRect(0, 0, canvas.width, topLine);
  ctx.fillRect(0, bottomLine, canvas.width, canvas.height - bottomLine);
  ctx.fillRect(0, topLine, leftLine, bottomLine - topLine);
  ctx.fillRect(rightLine, topLine, canvas.width - rightLine, bottomLine - topLine);
  ctx.restore();

  // Crisp bright white field markings
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.lineWidth = Math.max(8, 0.24 * scaleX);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Outer half-court rectangle (touchlines, goal line, halfway line)
  ctx.strokeRect(
    leftLine,
    topLine,
    rightLine - leftLine,
    bottomLine - topLine
  );

  // Penalty area (18-yard box)
  const penW = PITCH.PENALTY_WIDTH * scaleX;
  const penH = PITCH.PENALTY_DEPTH * scaleY;
  ctx.strokeRect(
    toCanvasX(-PITCH.PENALTY_WIDTH / 2),
    topLine,
    penW,
    penH
  );

  // Goal area (6-yard box)
  const gaW = PITCH.GOAL_AREA_WIDTH * scaleX;
  const gaH = PITCH.GOAL_AREA_DEPTH * scaleY;
  ctx.strokeRect(
    toCanvasX(-PITCH.GOAL_AREA_WIDTH / 2),
    topLine,
    gaW,
    gaH
  );

  // Penalty spot
  const penSpotX = toCanvasX(0);
  const penSpotY = toCanvasY(PITCH.PENALTY_SPOT_Z);
  ctx.beginPath();
  ctx.arc(penSpotX, penSpotY, 0.34 * scaleX, 0, Math.PI * 2);
  ctx.fill();

  // Penalty arc outside the penalty box
  const penArcRadiusX = 5.5 * scaleX;
  const penArcRadiusY = 5.5 * scaleY;
  const penBoxBottomZ = PITCH.GOAL_LINE_Z + PITCH.PENALTY_DEPTH;
  const dzToBox = penBoxBottomZ - PITCH.PENALTY_SPOT_Z; // 4.0m
  const arcHalfAngle = Math.acos(Math.min(1, dzToBox / 5.5));
  ctx.beginPath();
  ctx.ellipse(
    penSpotX,
    penSpotY,
    penArcRadiusX,
    penArcRadiusY,
    0,
    Math.PI / 2 - arcHalfAngle,
    Math.PI / 2 + arcHalfAngle
  );
  ctx.stroke();

  // Center semicircle at the bottom halfway line (facing up into our half-court)
  const centerX = toCanvasX(0);
  const centerY = bottomLine;
  ctx.beginPath();
  ctx.ellipse(
    centerX,
    centerY,
    PITCH.CENTER_CIRCLE_RADIUS * scaleX,
    PITCH.CENTER_CIRCLE_RADIUS * scaleY,
    0,
    Math.PI,
    Math.PI * 2
  );
  ctx.stroke();

  // Center kickoff spot
  ctx.beginPath();
  ctx.arc(centerX, centerY, 0.45 * scaleX, 0, Math.PI * 2);
  ctx.fill();

  // Top left & top right corner quarter-arcs
  const cornerR = 1.4;
  ctx.beginPath();
  ctx.ellipse(leftLine, topLine, cornerR * scaleX, cornerR * scaleY, 0, 0, Math.PI / 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(rightLine, topLine, cornerR * scaleX, cornerR * scaleY, 0, Math.PI / 2, Math.PI);
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function buildGoalMesh(): {
  goalGroup: THREE.Group;
  netMesh: THREE.Mesh;
  baseNetPositions: Float32Array;
} {
  const goalGroup = new THREE.Group();
  goalGroup.position.set(0, 0, PITCH.GOAL_LINE_Z);

  const postMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.28,
    metalness: 0.15,
  });

  const backSupportMat = new THREE.MeshStandardMaterial({
    color: 0xdce7f3,
    roughness: 0.4,
    metalness: 0.25,
  });

  const hw = PITCH.GOAL_HALF_WIDTH;
  const h = PITCH.GOAL_HEIGHT;
  const d = PITCH.GOAL_DEPTH;
  const r = PITCH.POST_RADIUS;

  // Left & Right front goalposts
  const postGeo = new THREE.CylinderGeometry(r, r, h, 16);
  const leftPost = new THREE.Mesh(postGeo, postMat);
  leftPost.position.set(-hw, h / 2, 0);
  leftPost.castShadow = true;
  goalGroup.add(leftPost);

  const rightPost = new THREE.Mesh(postGeo, postMat);
  rightPost.position.set(hw, h / 2, 0);
  rightPost.castShadow = true;
  goalGroup.add(rightPost);

  // Crossbar
  const barGeo = new THREE.CylinderGeometry(r, r, PITCH.GOAL_WIDTH + r * 2, 16);
  barGeo.rotateZ(Math.PI / 2);
  const crossbar = new THREE.Mesh(barGeo, postMat);
  crossbar.position.set(0, h, 0);
  crossbar.castShadow = true;
  goalGroup.add(crossbar);

  // Corner spheres for smooth rounded joins
  const cornerGeo = new THREE.SphereGeometry(r * 1.05, 12, 12);
  const leftCorner = new THREE.Mesh(cornerGeo, postMat);
  leftCorner.position.set(-hw, h, 0);
  goalGroup.add(leftCorner);
  const rightCorner = new THREE.Mesh(cornerGeo, postMat);
  rightCorner.position.set(hw, h, 0);
  goalGroup.add(rightCorner);

  // Back frame base bar & angled stanchions
  const slimR = r * 0.55;
  const backGroundBar = new THREE.Mesh(
    new THREE.CylinderGeometry(slimR, slimR, PITCH.GOAL_WIDTH, 10).rotateZ(Math.PI / 2),
    backSupportMat
  );
  backGroundBar.position.set(0, slimR, -d);
  goalGroup.add(backGroundBar);

  const backTopBar = new THREE.Mesh(
    new THREE.CylinderGeometry(slimR, slimR, PITCH.GOAL_WIDTH, 10).rotateZ(Math.PI / 2),
    backSupportMat
  );
  backTopBar.position.set(0, h - 0.15, -d * 0.72);
  goalGroup.add(backTopBar);

  for (const side of [-1, 1]) {
    const x = side * hw;
    // Top side bar
    const topSide = new THREE.Mesh(
      new THREE.CylinderGeometry(slimR, slimR, d * 0.75, 10).rotateX(Math.PI / 2),
      backSupportMat
    );
    topSide.position.set(x, h - 0.08, -d * 0.36);
    goalGroup.add(topSide);

    // Bottom side bar
    const botSide = new THREE.Mesh(
      new THREE.CylinderGeometry(slimR, slimR, d, 10).rotateX(Math.PI / 2),
      backSupportMat
    );
    botSide.position.set(x, slimR, -d * 0.5);
    goalGroup.add(botSide);

    // Diagonal rear post
    const diagLen = Math.hypot(h - 0.15, d * 0.28);
    const diagPost = new THREE.Mesh(
      new THREE.CylinderGeometry(slimR, slimR, diagLen, 10),
      backSupportMat
    );
    diagPost.position.set(x, (h - 0.15) * 0.5, -d * 0.86);
    diagPost.rotation.x = Math.atan2(d * 0.28, h - 0.15);
    goalGroup.add(diagPost);
  }

  // White woven net texture
  const netTex = createNetTexture();
  const netMat = new THREE.MeshStandardMaterial({
    map: netTex,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    roughness: 0.7,
    depthWrite: false,
  });

  // Back sloped net panel (subdivided for goal ripple!)
  const backNetGeo = new THREE.PlaneGeometry(PITCH.GOAL_WIDTH, h, 16, 8);
  const pos = backNetGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const yLocal = pos.getY(i) + h / 2; // 0..h
    const t = yLocal / h; // 0 at ground, 1 at crossbar
    const zVal = -d + t * (d * 0.28);
    pos.setY(i, yLocal);
    pos.setZ(i, zVal);
  }
  backNetGeo.computeVertexNormals();
  const netMesh = new THREE.Mesh(backNetGeo, netMat);
  goalGroup.add(netMesh);
  const baseNetPositions = new Float32Array((backNetGeo.attributes.position as THREE.BufferAttribute).array);

  // Top roof net
  const roofNetGeo = new THREE.PlaneGeometry(PITCH.GOAL_WIDTH, d * 0.72, 10, 4);
  roofNetGeo.rotateX(Math.PI / 2);
  const roofNet = new THREE.Mesh(roofNetGeo, netMat);
  roofNet.position.set(0, h - 0.05, -d * 0.36);
  goalGroup.add(roofNet);

  // Left & Right side nets
  for (const side of [-1, 1]) {
    const sideNetGeo = new THREE.PlaneGeometry(d, h, 6, 6);
    sideNetGeo.rotateY(Math.PI / 2);
    const sideNet = new THREE.Mesh(sideNetGeo, netMat);
    sideNet.position.set(side * hw, h / 2, -d * 0.5);
    goalGroup.add(sideNet);
  }

  return { goalGroup, netMesh, baseNetPositions };
}

function createNetTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.lineWidth = 4;

  const step = 32;
  for (let i = 0; i <= 256; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5.2, 1.8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBannerTexture(label: string, primaryHex: string, accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  // Sky-blue & crisp white graphic panel (matching reference screenshot board style!)
  ctx.fillStyle = primaryHex;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Diagonal dynamic graphic stripe
  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(150, 0);
  ctx.lineTo(95, canvas.height);
  ctx.lineTo(0, canvas.height);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(canvas.width - 110, 0);
  ctx.lineTo(canvas.width, 0);
  ctx.lineTo(canvas.width, canvas.height);
  ctx.lineTo(canvas.width - 165, canvas.height);
  ctx.closePath();
  ctx.fill();

  // Top white trim
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, 10);

  // Bold rounded Hiragana/Katakana cheer text
  ctx.font = '900 64px "M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.strokeText(label, canvas.width / 2, canvas.height / 2 + 4);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, canvas.width / 2, canvas.height / 2 + 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function buildPerimeterBoards(): THREE.Group {
  const boards = new THREE.Group();
  const boardH = 1.35;
  const boardDepth = 0.38;
  const backZ = PITCH.GOAL_LINE_Z - 4.1;

  // Left & Right boards behind the goal line (leaving clean space directly behind the goal mouth)
  const leftSpan = PITCH.HALF_WIDTH + 3.5 - PITCH.GOAL_HALF_WIDTH - 0.8;
  const leftCenterX = -(PITCH.GOAL_HALF_WIDTH + 0.8 + leftSpan / 2);

  const leftTex = createBannerTexture(TEXTS.BANNER_LEFT, '#2296f3', '#0ea5e9');
  const rightTex = createBannerTexture(TEXTS.BANNER_RIGHT, '#2296f3', '#0284c7');
  const sideTex = createBannerTexture(TEXTS.BANNER_SIDE, '#1d82dc', '#38bdf8');
  const backMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6 });

  const makeBoard = (width: number, tex: THREE.CanvasTexture) => {
    const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 });
    const mats = [backMat, backMat, backMat, backMat, faceMat, backMat];
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, boardH, boardDepth), mats);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  const leftBackBoard = makeBoard(leftSpan, leftTex);
  leftBackBoard.position.set(leftCenterX, boardH / 2, backZ);
  boards.add(leftBackBoard);

  const rightBackBoard = makeBoard(leftSpan, rightTex);
  rightBackBoard.position.set(-leftCenterX, boardH / 2, backZ);
  boards.add(rightBackBoard);

  // Subtle lower board directly behind the goal net
  const behindGoalBoard = new THREE.Mesh(
    new THREE.BoxGeometry(PITCH.GOAL_WIDTH + 1.6, boardH, boardDepth),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.5 })
  );
  behindGoalBoard.position.set(0, boardH / 2, backZ - 0.25);
  boards.add(behindGoalBoard);

  // Side boards left and right along touchlines
  const sideLength = PITCH.LENGTH + 4.1;
  const sideBoardX = PITCH.HALF_WIDTH + 3.6;
  const sideCenterZ = (PITCH.HALFWAY_LINE_Z + backZ) * 0.5;

  const leftSideBoard = makeBoard(sideLength, sideTex);
  leftSideBoard.rotation.y = Math.PI / 2;
  leftSideBoard.position.set(-sideBoardX, boardH / 2, sideCenterZ);
  boards.add(leftSideBoard);

  const rightSideBoard = makeBoard(sideLength, sideTex);
  rightSideBoard.rotation.y = -Math.PI / 2;
  rightSideBoard.position.set(sideBoardX, boardH / 2, sideCenterZ);
  boards.add(rightSideBoard);

  return boards;
}

function buildStandsAndCrowd(): { standsGroup: THREE.Group; spectators: SpectatorEntry[] } {
  const standsGroup = new THREE.Group();
  const spectators: SpectatorEntry[] = [];

  const standWidth = PITCH.WIDTH + 10;
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 });
  const stepFrontMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.8 });

  // 3 stepped concrete tiers behind the goal
  const tierDepth = 1.9;
  const tierHeight = 0.85;
  const startZ = PITCH.GOAL_LINE_Z - 5.3;

  for (let row = 0; row < 3; row++) {
    const h = (row + 1) * tierHeight + 0.5;
    const z = startZ - row * tierDepth;
    const tier = new THREE.Mesh(
      new THREE.BoxGeometry(standWidth, h, tierDepth),
      [concreteMat, concreteMat, concreteMat, concreteMat, stepFrontMat, concreteMat]
    );
    tier.position.set(0, h / 2, z - tierDepth / 2);
    tier.receiveShadow = true;
    standsGroup.add(tier);
  }

  // Cheerful cartoon spectators sitting/standing on the stands (matching reference screenshot!)
  const shirtPalette = [0xef4444, 0x3b82f6, 0xfacc15, 0x22c55e, 0xf97316, 0xffffff, 0x06b6d4];
  const skinPalette = [0xffdbac, 0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524];
  const hairPalette = [0x1e293b, 0x78350f, 0xd97706, 0x451a03, 0xfbbf24];

  const torsoGeo = new THREE.CylinderGeometry(0.32, 0.28, 0.72, 10);
  const headGeo = new THREE.SphereGeometry(0.28, 12, 10);
  const hairGeo = new THREE.SphereGeometry(0.295, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58);
  const armGeo = new THREE.CapsuleGeometry(0.085, 0.36, 4, 6);

  const skinMats = skinPalette.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.65 }));
  const hairMats = hairPalette.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75 }));
  const shirtMats = shirtPalette.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 }));

  let idx = 0;
  for (let row = 0; row < 3; row++) {
    const baseY = (row + 1) * tierHeight + 0.5;
    const rowZ = startZ - row * tierDepth - tierDepth * 0.45;
    const count = 22;
    for (let c = 0; c < count; c++) {
      // Leave slight organic gaps
      if ((c + row * 3) % 7 === 0) continue;

      const x = -standWidth * 0.46 + (c / (count - 1)) * standWidth * 0.92 + Math.sin(idx * 2.1) * 0.35;
      const fan = new THREE.Group();
      const sScale = 0.85 + ((idx * 17) % 10) * 0.03;
      fan.scale.setScalar(sScale);

      const torso = new THREE.Mesh(torsoGeo, shirtMats[idx % shirtMats.length]);
      torso.position.y = 0.52;
      fan.add(torso);

      const head = new THREE.Mesh(headGeo, skinMats[(idx * 3) % skinMats.length]);
      head.position.y = 1.12;
      fan.add(head);

      const hair = new THREE.Mesh(hairGeo, hairMats[(idx * 5) % hairMats.length]);
      hair.position.y = 1.16;
      fan.add(hair);

      // Raised cheering arms on some fans
      const cheerPose = idx % 3 === 0 ? 2.5 : 0.45;
      for (const side of [-1, 1]) {
        const arm = new THREE.Mesh(armGeo, shirtMats[idx % shirtMats.length]);
        arm.position.set(side * 0.4, cheerPose > 1 ? 0.96 : 0.56, 0.05);
        arm.rotation.z = side * (cheerPose > 1 ? 0.55 : 0.25);
        fan.add(arm);
      }

      fan.position.set(x, baseY, rowZ);
      standsGroup.add(fan);

      spectators.push({
        mesh: fan,
        baseY,
        phase: idx * 0.9,
        speed: 2.2 + (idx % 5) * 0.35,
      });

      idx++;
    }
  }

  return { standsGroup, spectators };
}

function buildCornerFlags(): THREE.Group {
  const group = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 });
  const flagMat = new THREE.MeshStandardMaterial({
    color: 0xffd60a,
    roughness: 0.5,
    side: THREE.DoubleSide,
  });

  const corners = [
    { x: -PITCH.HALF_WIDTH, z: PITCH.GOAL_LINE_Z },
    { x: PITCH.HALF_WIDTH, z: PITCH.GOAL_LINE_Z },
  ];

  for (const c of corners) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.8, 8), poleMat);
    pole.position.set(c.x, 0.9, c.z);
    pole.castShadow = true;
    group.add(pole);

    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(0.75, 0.22);
    shape.lineTo(0, 0.44);
    shape.closePath();
    const flag = new THREE.Mesh(new THREE.ShapeGeometry(shape), flagMat);
    flag.position.set(c.x, 1.32, c.z);
    group.add(flag);
  }

  return group;
}
