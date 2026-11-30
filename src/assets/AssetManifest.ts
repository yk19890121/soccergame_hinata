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
    dive?: string;
  };
}

/**
 * Central manifest bridging Phase 1 (procedural 3D placeholders) and
 * Phase 2 (Blender-crafted glTF/GLB assets).
 *
 * See docs/BLENDER_ASSET_GUIDE.md for exact dimensions, pivot rules, and export settings.
 */
export const ASSET_MANIFEST: Record<AssetKey, ExternalAssetSpec> = {
  player: {
    url: '/models/player.glb',
    enabled: false,
    scale: 1.0,
    rotationY: 0,
    clips: {
      idle: 'Idle',
      run: 'Run',
      kick: 'Kick',
      celebrate: 'Celebrate',
    },
  },
  enemy: {
    url: '/models/enemy.glb',
    enabled: false,
    scale: 1.0,
    rotationY: 0,
    clips: {
      idle: 'Idle',
      run: 'Run',
      kick: 'Kick',
    },
  },
  goalkeeper: {
    url: '/models/goalkeeper.glb',
    enabled: false,
    scale: 1.0,
    rotationY: 0,
    clips: {
      idle: 'Idle',
      run: 'Run',
      dive: 'Dive',
    },
  },
  ball: {
    url: '/models/ball.glb',
    enabled: false,
    scale: 1.0,
    rotationY: 0,
  },
  stadium: {
    url: '/models/stadium.glb',
    enabled: false,
    scale: 1.0,
    rotationY: 0,
  },
};

/**
 * Swappable 2D/rendered character close-up portrait shown inside the shoot cut-in strip.
 * Place the custom portrait at public/images/cutin_player.png and flip enabled: true
 * once the character reference artwork is finalized.
 */
export const CUTIN_PORTRAIT_ASSET = {
  url: '/images/cutin_player.png',
  enabled: false,
} as const;
