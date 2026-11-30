export type AssetKey = 'player' | 'enemy' | 'goalkeeper' | 'ball' | 'stadium';

export interface ExternalAssetSpec {
  /** Relative URL under public/, e.g. '/models/player.glb' */
  url: string;
  /** Flip to true once the corresponding Blender .glb has been exported to public/models/ */
  enabled: boolean;
  /** Uniform scale multiplier applied after loading (1.0 when exported in meters) */
  scale: number;
  /** Optional Y-axis rotation offset in radians (e.g. Math.PI if exported facing -Z) */
  rotationY: number;
  /** Expected Blender NLA / Action clip names */
  clips?: {
    idle?: string;
    run?: string;
    kick?: string;
    celebrate?: string;
    sad?: string;
    dive?: string;
    diveLeft?: string;
    diveRight?: string;
  };
}

/** In-game size of the chibi characters (1.0 = exported size, ~2.6 m tall). */
const CHARACTER_SCALE = 1.0;

const CHARACTER_CLIPS: NonNullable<ExternalAssetSpec['clips']> = {
  idle: 'Idle',
  run: 'Run',
  kick: 'Kick',
  celebrate: 'Celebrate',
  sad: 'Sad',
  dive: 'Dive',
  diveLeft: 'DiveLeft',
  diveRight: 'DiveRight',
};

/**
 * Central manifest bridging Phase 1 (procedural 3D placeholders) and
 * Phase 2 (Blender-crafted glTF/GLB assets).
 *
 * See docs/BLENDER_ASSET_GUIDE.md for exact dimensions, pivot rules, and export settings.
 */
export const ASSET_MANIFEST: Record<AssetKey, ExternalAssetSpec> = {
  // The three characters share one chibi rig (blender/scripts/build_chibi_characters.py) and are
  // authored in metres (~2.6 m tall incl. hair), so scale stays 1.0. Clip names are identical.
  player: {
    url: './models/player.glb',
    enabled: true,
    scale: CHARACTER_SCALE,
    rotationY: 0,
    clips: CHARACTER_CLIPS,
  },
  enemy: {
    url: './models/enemy.glb',
    enabled: true,
    scale: CHARACTER_SCALE,
    rotationY: 0,
    clips: CHARACTER_CLIPS,
  },
  goalkeeper: {
    url: './models/goalkeeper.glb',
    enabled: true,
    scale: CHARACTER_SCALE,
    rotationY: 0,
    clips: CHARACTER_CLIPS,
  },
  ball: {
    url: './models/ball.glb',
    enabled: true,
    scale: 1.12,
    rotationY: 0,
  },
  stadium: {
    url: './models/stadium.glb',
    enabled: true,
    scale: 1.0,
    rotationY: 0,
  },
};

/**
 * Custom striker portrait extracted cleanly from the user's transparent striker artwork
 * and displayed inside the top-left shoot cut-in strip.
 */
export const CUTIN_PORTRAIT_ASSET = {
  url: './images/cutin_player.png',
  enabled: true,
} as const;
