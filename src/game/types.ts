export interface Vec2 {
  x: number;
  z: number;
}

export type GamePhase =
  | 'TITLE'
  | 'READY'
  | 'PLAYING'
  | 'SHOT_IN_FLIGHT'
  | 'ROUND_RESULT'
  | 'FINAL_RESULT';

export type RoundOutcome =
  | 'GOAL'
  | 'STOLEN'
  | 'STOLEN_GK'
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
  /** Whether synthesized Web Audio sound effects are enabled. */
  soundEnabled: boolean;
}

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
  PENALTY_WIDTH: 22,
  PENALTY_DEPTH: 11.5,
  GOAL_AREA_WIDTH: 11,
  GOAL_AREA_DEPTH: 4.5,
  PENALTY_SPOT_Z: -16.5,
  GOAL_WIDTH: 8.0,
  GOAL_HALF_WIDTH: 4.0,
  GOAL_HEIGHT: 2.8,
  GOAL_DEPTH: 2.4,
  POST_RADIUS: 0.14,
  APRON_SIDE: 5.5,
  APRON_BACK: 6.0,
  APRON_FRONT: 4.5,
} as const;

export const GAME_CONSTANTS = {
  TOTAL_ROUNDS: 10,
  PLAYER_START_X: 0,
  PLAYER_START_Z: 22.2,
  PLAYER_SPEED: 8.6,
  PLAYER_RADIUS: 0.72,
  ENEMY_RADIUS: 0.74,
  GK_RADIUS: 0.80,
  BALL_RADIUS: 0.56,
  BALL_DRIBBLE_OFFSET: 1.28,
  SHOT_SPEED: 26.0,
  TACKLE_DISTANCE: 1.25,
  GK_TACKLE_DISTANCE: 1.35,
  SHOT_BLOCK_RADIUS: 0.96,
  GK_SAVE_RADIUS_STANDING: 1.02,
  GK_SAVE_RADIUS_DIVING: 1.32,
  GK_BASE_Z: -22.5,
  GK_MAX_X: 3.45,
  ROUTE_WAYPOINT_SPACING: 0.75,
  ROUTE_REACH_THRESHOLD: 0.72,
  SHOOT_POINT_REACH_THRESHOLD: 0.82,
} as const;

export const DEFAULT_SETTINGS: GameSettings = {
  enemyCount: 5,
  enemySpeedPercent: 75,
  soundEnabled: true,
};
