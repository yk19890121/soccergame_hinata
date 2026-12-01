export interface Vec2 {
  x: number;
  z: number;
}

export type GamePhase =
  | 'TITLE'
  | 'READY'
  | 'PLAYING'
  | 'PAUSED'
  | 'SHOOT_CUTIN'
  | 'SHOT_IN_FLIGHT'
  | 'ROUND_RESULT'
  | 'REPLAY'
  | 'FINAL_RESULT';

export type RoundOutcome =
  | 'GOAL'
  | 'STOLEN'
  | 'STOLEN_GK'
  | 'PASS_CUT'
  | 'KEEP_LOST'
  | 'BLOCKED'
  | 'SAVED'
  | 'POST_MISS'
  | 'OUT_OF_BOUNDS'
  | 'SHOT_MISSED';

export interface GameSettings {
  /** Number of outfield defenders (1 to 5). Goalkeeper is always added separately. */
  enemyCount: number;
  /** Enemy movement speed as a percentage of player speed (50 to 130). */
  enemySpeedPercent: number;
  /** Whether camera dynamically zooms in near the goal and pulls back when farther away. */
  cameraDynamicZoom: boolean;
  /** Whether synthesized Web Audio sound effects are enabled. */
  soundEnabled: boolean;
  /** Whether the teammate ("みかた") joins the round, enabling passes. */
  allyEnabled: boolean;
}

/** Who currently has the ball. Passes are in flight between PLAYER and ALLY. */
export type BallMode = 'PLAYER' | 'ALLY' | 'PASS_TO_ALLY' | 'PASS_TO_PLAYER';

export interface RoundRecord {
  roundIndex: number;
  success: boolean;
  outcome: RoundOutcome;
}

export interface DribbleRoute {
  points: Vec2[];
  shootPoint: Vec2 | null;
  goalTargetX: number;
}

/**
 * Half-court dimensions in meters (Y-up right-handed metric coordinate system,
 * matching glTF 2.0 / Blender export conventions).
 *
 * - Touchlines: x = -HALF_WIDTH (-21m) to +HALF_WIDTH (+21m) => 42m wide
 * - Goal line:  z = -HALF_LENGTH (-24m)
 * - Halfway:    z = +HALF_LENGTH (+24m) => 48m deep
 */
export const PITCH = {
  WIDTH: 42,
  LENGTH: 48,
  HALF_WIDTH: 21,
  HALF_LENGTH: 24,
  GOAL_LINE_Z: -24,
  HALFWAY_LINE_Z: 24,
  CENTER_CIRCLE_RADIUS: 6.5,
  PENALTY_WIDTH: 25,
  PENALTY_DEPTH: 11.5,
  GOAL_AREA_WIDTH: 16,
  GOAL_AREA_DEPTH: 4.8,
  PENALTY_SPOT_Z: -16.5,
  GOAL_WIDTH: 12.4,
  GOAL_HALF_WIDTH: 6.2,
  GOAL_HEIGHT: 3.4,
  GOAL_DEPTH: 3.0,
  POST_RADIUS: 0.16,
  APRON_SIDE: 5.5,
  APRON_BACK: 6.5,
  APRON_FRONT: 4.5,
} as const;

export const GAME_CONSTANTS = {
  TOTAL_ROUNDS: 10,
  PLAYER_START_X: 0,
  PLAYER_START_Z: 22.2,
  PLAYER_SPEED: 8.6,
  PLAYER_RADIUS: 0.72,
  ENEMY_RADIUS: 0.74,
  GK_RADIUS: 0.84,
  BALL_RADIUS: 0.56,
  BALL_DRIBBLE_OFFSET: 1.28,
  SHOT_SPEED: 26.5,
  TACKLE_DISTANCE: 1.25,
  GK_TACKLE_DISTANCE: 1.42,
  SHOT_BLOCK_RADIUS: 0.96,
  GK_SAVE_RADIUS_STANDING: 1.08,
  GK_SAVE_RADIUS_DIVING: 1.42,
  GK_BASE_Z: -22.5,
  GK_MAX_X: 4.75,
  ROUTE_WAYPOINT_SPACING: 0.75,
  ROUTE_REACH_THRESHOLD: 0.72,
  SHOOT_POINT_REACH_THRESHOLD: 0.82,
  /** Teammate ("みかた") and pass tuning */
  ALLY_RADIUS: 0.72,
  PASS_SPEED: 30,
  PASS_BLOCK_RADIUS: 1.0,
  PASS_RECEIVE_DISTANCE: 0.9,
  /** Defenders sent to watch the teammate hover this far from him (they never take the ball). */
  ALLY_WATCH_RADIUS: 4.6,
  /** The teammate can keep the ball safely this long; then the defenders take it (round over). */
  ALLY_KEEP_SECONDS: 3,
  /** Enemy velocity follows its desired velocity at this rate (1/s): small inertia so cut-backs work. */
  ENEMY_INERTIA_RATE: 5.0,
} as const;

export const DEFAULT_SETTINGS: GameSettings = {
  enemyCount: 5,
  enemySpeedPercent: 75,
  cameraDynamicZoom: true,
  soundEnabled: true,
  allyEnabled: true,
};
