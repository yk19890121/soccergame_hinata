import type { Vec2 } from './types';

/**
 * Curated soccer defensive formations for 1 to 5 defenders on the 42m x 48m half-court.
 * Goal line is at z = -24, halfway line at z = +24, player starts at (0, +22.2).
 *
 * Each formation presents a realistic dribbling puzzle so children learn to read spaces,
 * draw defenders to one side, and cut into open lanes before shooting.
 */
const FORMATIONS_BY_COUNT: Record<number, Vec2[][]> = {
  1: [
    [{ x: 0, z: 2 }],
    [{ x: -4.5, z: -2 }],
    [{ x: 4.5, z: -2 }],
    [{ x: 0, z: -7 }],
    [{ x: -2.5, z: 5 }],
    [{ x: 2.5, z: 5 }],
  ],
  2: [
    // Twin center-backs
    [{ x: -5.5, z: -2 }, { x: 5.5, z: -2 }],
    // Staggered vertical press
    [{ x: 0, z: 6 }, { x: 0, z: -7 }],
    // Left-shifted press
    [{ x: -7.5, z: 4 }, { x: 3.5, z: -6 }],
    // Right-shifted press
    [{ x: 7.5, z: 4 }, { x: -3.5, z: -6 }],
    // Wide wings leaving central corridor
    [{ x: -11, z: 1 }, { x: 11, z: 1 }],
  ],
  3: [
    // Triangle (1 front, 2 back)
    [{ x: 0, z: 7 }, { x: -7.5, z: -5 }, { x: 7.5, z: -5 }],
    // Inverted triangle (2 front, 1 sweeper)
    [{ x: -7, z: 6 }, { x: 7, z: 6 }, { x: 0, z: -8 }],
    // Flat back-3 wall
    [{ x: -10, z: -2 }, { x: 0, z: -1 }, { x: 10, z: -2 }],
    // Diagonal press right-to-left
    [{ x: 8, z: 8 }, { x: -1, z: 0 }, { x: -9, z: -9 }],
    // Diagonal press left-to-right
    [{ x: -8, z: 8 }, { x: 1, z: 0 }, { x: 9, z: -9 }],
  ],
  4: [
    // Classic 2-2 box
    [{ x: -7, z: 7 }, { x: 7, z: 7 }, { x: -6.5, z: -6 }, { x: 6.5, z: -6 }],
    // Diamond 1-2-1
    [{ x: 0, z: 9 }, { x: -10, z: 0 }, { x: 10, z: 0 }, { x: 0, z: -10 }],
    // 1-3 low block
    [{ x: 0, z: 7 }, { x: -10.5, z: -5 }, { x: 0, z: -6.5 }, { x: 10.5, z: -5 }],
    // 3-1 high press
    [{ x: -10, z: 6 }, { x: 0, z: 7.5 }, { x: 10, z: 6 }, { x: 0, z: -8 }],
    // Asymmetric side overload (left open)
    [{ x: 9, z: 7 }, { x: 2, z: 3 }, { x: 8, z: -6 }, { x: -5, z: -8 }],
  ],
  5: [
    // 1-2-2 balanced press
    [
      { x: 0, z: 9.5 },
      { x: -9.5, z: 2.5 },
      { x: 9.5, z: 2.5 },
      { x: -6, z: -8.5 },
      { x: 6, z: -8.5 },
    ],
    // 2-1-2 hourglass (big side lanes!)
    [
      { x: -7.5, z: 8 },
      { x: 7.5, z: 8 },
      { x: 0, z: 0 },
      { x: -7, z: -9 },
      { x: 7, z: -9 },
    ],
    // 2-3 solid defensive block
    [
      { x: -6.5, z: 7 },
      { x: 6.5, z: 7 },
      { x: -11.5, z: -5.5 },
      { x: 0, z: -6.5 },
      { x: 11.5, z: -5.5 },
    ],
    // 3-2 high press
    [
      { x: -11, z: 6.5 },
      { x: 0, z: 8.5 },
      { x: 11, z: 6.5 },
      { x: -6, z: -7.5 },
      { x: 6, z: -7.5 },
    ],
    // Diamond + sweeper
    [
      { x: 0, z: 10 },
      { x: -11.5, z: 1 },
      { x: 11.5, z: 1 },
      { x: -5, z: -7 },
      { x: 5, z: -10.5 },
    ],
    // Right-side overload (teaches switching play to left wing!)
    [
      { x: 4, z: 9 },
      { x: 12, z: 3 },
      { x: -4, z: 3 },
      { x: 6.5, z: -7 },
      { x: -6.5, z: -9.5 },
    ],
    // Left-side overload (teaches switching play to right wing!)
    [
      { x: -4, z: 9 },
      { x: -12, z: 3 },
      { x: 4, z: 3 },
      { x: -6.5, z: -7 },
      { x: 6.5, z: -9.5 },
    ],
  ],
};

/**
 * Returns defender starting coordinates for a given enemy count (1-5) and round index (0-9).
 * Adds gentle deterministic-safe variation while keeping every defender well inside the court
 * and leaving fair kickoff breathing room from the player at z = +22.2.
 */
export function getFormationPositions(enemyCount: number, roundIndex: number): Vec2[] {
  const clampedCount = Math.max(1, Math.min(5, Math.round(enemyCount)));
  const pool = FORMATIONS_BY_COUNT[clampedCount];
  const baseFormation = pool[roundIndex % pool.length];

  // Mirror horizontally on alternating cycles & add tiny organic offset
  const flipX = Math.floor(roundIndex / pool.length) % 2 === 1 ? -1 : 1;

  return baseFormation.map((pos, idx) => {
    const jitterX = Math.sin((roundIndex + 1) * 3.7 + idx * 1.9) * 1.1;
    const jitterZ = Math.cos((roundIndex + 1) * 2.3 + idx * 2.7) * 0.9;
    const x = Math.max(-17.5, Math.min(17.5, pos.x * flipX + jitterX));
    const z = Math.max(-14.0, Math.min(11.5, pos.z + jitterZ));
    return { x, z };
  });
}
