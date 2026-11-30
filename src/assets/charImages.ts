import type { RoundOutcome } from '../game/types';

/**
 * Character illustrations used across the menu, HUD panels and cut-ins.
 * Source: the transparent toy-character renders supplied by the project owner, trimmed and
 * converted to WebP (public/images/chars/*.webp, ~60KB each).
 */
export type CharKey =
  | 'blue_dribble'
  | 'blue_celebrate'
  | 'blue_shoot'
  | 'blue_ball_wave'
  | 'blue_kick'
  | 'blue_pull'
  | 'red_arms'
  | 'red_slide'
  | 'red_chase'
  | 'red_run'
  | 'red_block'
  | 'red_bow'
  | 'gk_spread'
  | 'gk_throw'
  | 'gk_jump'
  | 'gk_proud'
  | 'gk_dive'
  | 'gk_roll';

export const ALL_CHAR_KEYS: CharKey[] = [
  'blue_dribble',
  'blue_celebrate',
  'blue_shoot',
  'blue_ball_wave',
  'blue_kick',
  'blue_pull',
  'red_arms',
  'red_slide',
  'red_chase',
  'red_run',
  'red_block',
  'red_bow',
  'gk_spread',
  'gk_throw',
  'gk_jump',
  'gk_proud',
  'gk_dive',
  'gk_roll',
];

export function charUrl(key: CharKey): string {
  return `${import.meta.env.BASE_URL}images/chars/${key}.webp`;
}

export function charImg(key: CharKey, className = ''): string {
  return `<img class="${className}" src="${charUrl(key)}" alt="" draggable="false" decoding="async" />`;
}

/** Warm the browser cache so cut-ins never pop in late. */
export function preloadCharImages(): void {
  for (const key of ALL_CHAR_KEYS) {
    const img = new Image();
    img.decoding = 'async';
    img.src = charUrl(key);
  }
}

export type OutcomeSide = 'goal' | 'red' | 'yellow' | 'miss';

/** Which illustration (and which colour theme) the round-result cut-in uses for each outcome. */
export const OUTCOME_CUTIN: Record<RoundOutcome, { side: OutcomeSide; chars: CharKey[] }> = {
  GOAL: { side: 'goal', chars: ['blue_celebrate', 'blue_ball_wave'] },
  STOLEN: { side: 'red', chars: ['red_slide', 'red_chase', 'red_run'] },
  BLOCKED: { side: 'red', chars: ['red_block', 'red_arms'] },
  KEEP_LOST: { side: 'red', chars: ['red_chase', 'red_run', 'red_slide'] },
  PASS_CUT: { side: 'red', chars: ['red_block', 'red_slide', 'red_arms'] },
  STOLEN_GK: { side: 'yellow', chars: ['gk_proud', 'gk_throw', 'gk_spread'] },
  SAVED: { side: 'yellow', chars: ['gk_dive', 'gk_jump', 'gk_spread'] },
  POST_MISS: { side: 'miss', chars: ['blue_kick'] },
  OUT_OF_BOUNDS: { side: 'miss', chars: ['blue_pull'] },
  SHOT_MISSED: { side: 'miss', chars: ['blue_dribble'] },
};

export function pickOutcomeCutin(outcome: RoundOutcome): { side: OutcomeSide; char: CharKey } {
  const spec = OUTCOME_CUTIN[outcome];
  return { side: spec.side, char: spec.chars[Math.floor(Math.random() * spec.chars.length)] };
}
