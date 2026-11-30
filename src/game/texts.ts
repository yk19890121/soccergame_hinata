import type { RoundOutcome } from './types';

/**
 * All user-facing game text.
 * STRICT RULE: Use ONLY Japanese Hiragana, Katakana, numbers, and punctuation.
 * NO Kanji and NO English letters anywhere in user-facing UI!
 */
export const TEXTS = {
  APP_TITLE: 'ドリブル コース チャレンジ',
  APP_SUBTITLE: 'てきを かわして ゴールを きめよう！',
  TITLE_BADGE: '10かい チャレンジ！',

  // Primary buttons
  BTN_START: 'スタート',
  BTN_KICKOFF: 'キックオフ！',
  BTN_STOP: 'ストップ！',
  BTN_RESUME: 'つづける！',
  BTN_SHOOT: 'シュート！',
  BTN_NEXT_ROUND: 'つぎの チャレンジへ',
  BTN_SEE_RESULT: 'けっかを みる！',
  BTN_PLAY_AGAIN: 'もういちど あそぶ',
  BTN_CHANGE_SETTINGS: 'せっていを かえる',
  BTN_SETTINGS_SHORT: 'せってい',
  BTN_CLEAR_LINE: 'せんを けす',
  BTN_CLOSE: 'とじる',
  BTN_APPLY_AND_RESTART: 'この せっていで やりなおす',
  BTN_SOUND_ON: 'おと あり',
  BTN_SOUND_OFF: 'おと なし',

  // Settings labels
  SETTINGS_HEADER: 'あそびかた せってい',
  LABEL_ENEMY_COUNT: 'てきの かず',
  LABEL_ENEMY_COUNT_NOTE: '（キーパーは べつで 1にん います）',
  UNIT_PEOPLE: 'にん',
  LABEL_ENEMY_SPEED: 'てきの スピード',
  LABEL_ENEMY_SPEED_NOTE: 'じぶんの はやさ（100%）を きじゅんに えらべるよ',
  LABEL_CAMERA_WORK: 'カメラの うごき',
  CAMERA_DYNAMIC_ON: 'ゴールで よる（おすすめ）',
  CAMERA_DYNAMIC_OFF: 'ずっと ぜんたい',

  // Speed presets
  SPEED_PRESETS: [
    { percent: 65, label: 'ゆっくり' },
    { percent: 80, label: 'やや おそい' },
    { percent: 100, label: 'おなじ' },
    { percent: 115, label: 'はやい' },
  ] as const,

  // Controls guide (shown cleanly on title screen & subtle HUD)
  CONTROLS_TITLE: 'そうさの しかた',
  CONTROL_PC_MOVE: 'やじるしキー：じぶんを うごかす',
  CONTROL_PC_SHOOT: 'スペースキー：シュートを うつ',
  CONTROL_MOUSE_DRAW: 'マウスで せんを ひく：とおる みちを きめて シュート！あぶない ときは「ストップ！」で ひきなおせるよ',
  CONTROL_TOUCH: 'スマホ：ひだりスティックで うごかして、みぎボタンで シュート＆ストップ！',

  // Ready / in-game / paused hints
  READY_TITLE: 'コースを かんがえよう！',
  READY_HINT_PC: 'せんを ひいてから キックオフ しても いいし、キックオフ してから やじるしキーでも うごかせるよ！',
  READY_HINT_TOUCH: 'ゆびで せんを ひいてから キックオフ しても いいし、スティックでも うごかせるよ！',
  READY_ROUTE_SET: 'ルート せってい じゅんび オッケー！ キックオフを おそう！',
  PLAYING_HINT_MANUAL: 'てきから にげて、スペースキーか ボタンで シュート！ あぶない ときは「ストップ！」',
  PLAYING_HINT_MANUAL_TOUCH: 'てきから にげて、ボタンで シュート＆ストップ！',
  PLAYING_HINT_ROUTE: 'せんに そって ドリブルちゅう！ とられそうなら「ストップ！」を おそう！',
  PLAYING_HINT_AIM_GOAL: 'ゴールを クリックすると ねらう ばしょも かえられるよ！',
  PAUSED_BADGE: 'ストップちゅう',
  PAUSED_HINT_EMPTY: 'いまの ばしょから あたらしい せんを ひけるよ！ きめたら「つづける！」を おそう！',
  PAUSED_HINT_ROUTE_SET: 'あたらしい コース オッケー！「つづける！」で もういちど はしりだすよ！',

  // Shoot Cut-In action & Flash Telops (Power-Pro / PawaSaka arcade style)
  CUTIN_TELOP: 'シュート チャンス！！',
  CUTIN_BTN_SHOOT: 'シュートを うつ！',
  CUTIN_BTN_WAIT: 'まだ うたない',
  CUTIN_LANE_CLEAR: 'コースが あいてるよ！ いまが チャンス！',
  CUTIN_LANE_BLOCKED: 'てきが まえに いるよ！ ドリブルで かわそう！',
  FLASH_KICKOFF: 'キックオフ！！',
  FLASH_SHOOT: 'ドライブ シュート！！',

  // HUD
  HUD_CHALLENGE_PREFIX: 'チャレンジ',
  HUD_GOALS_LABEL: 'ゴール',
  HUD_ENEMIES_PREFIX: 'てき',
  HUD_SPEED_PREFIX: 'スピード',
  HUD_JOYSTICK_LABEL: 'うごかす',

  // 3D floating tags & stadium banners
  TAG_PLAYER: 'じぶん',
  TAG_ENEMY_PREFIX: 'てき',
  TAG_GK: 'キーパー',
  BANNER_LEFT: 'ドリブル チャレンジ！',
  BANNER_RIGHT: 'めざせ ゴール！',
  BANNER_SIDE: 'サッカー アリーナ！',

  // Final result screen
  FINAL_HEADER: 'けっか はっぴょう！',
  FINAL_SCORE_UNIT: 'かい ゴール！',
  FINAL_TITLE_LABEL: 'もらえた しょうごう',
  FINAL_SETTING_SUMMARY: (count: number, speed: number) =>
    `てき ${count}にん ＋ キーパー1にん ／ てきの スピード ${speed}%`,

  // Round outcome messages
  OUTCOMES: {
    GOAL: {
      headline: 'ゴール！！',
      sub: 'ナイス ドリブル＆シュート！ すごいぞ！',
      isSuccess: true,
    },
    STOLEN: {
      headline: 'てきに とられた！',
      sub: 'てきの いない ひろい コースへ にげてみよう！',
      isSuccess: false,
    },
    STOLEN_GK: {
      headline: 'キーパーに とられた！',
      sub: 'キーパーに ちかづく まえに シュートを うとう！',
      isSuccess: false,
    },
    BLOCKED: {
      headline: 'てきに あたった！',
      sub: 'シュートの みちに てきが いないか みてみよう！',
      isSuccess: false,
    },
    SAVED: {
      headline: 'キーパーに とめられた！',
      sub: 'キーパーの とどかない すみを ねらってみよう！',
      isSuccess: false,
    },
    POST_MISS: {
      headline: 'ポストに あたった！',
      sub: 'おしい！ あと すこし うちがわを ねらおう！',
      isSuccess: false,
    },
    OUT_OF_BOUNDS: {
      headline: 'コートの そとに でた！',
      sub: 'しろい せんの なかで ドリブル しよう！',
      isSuccess: false,
    },
    SHOT_MISSED: {
      headline: 'ゴールを はずれた！',
      sub: 'ゴールの ほうを むいて シュート しよう！',
      isSuccess: false,
    },
  } satisfies Record<RoundOutcome, { headline: string; sub: string; isSuccess: boolean }>,
} as const;

export function describeRelativeSpeed(percent: number): string {
  if (percent <= 60) {
    return `じぶんより かなり おそい（${percent}%）`;
  }
  if (percent < 85) {
    return `じぶんより おそい（${percent}%）`;
  }
  if (percent < 100) {
    return `じぶんより すこし おそい（${percent}%）`;
  }
  if (percent === 100) {
    return `じぶんと おなじ はやさ（${percent}%）`;
  }
  if (percent <= 115) {
    return `じぶんより すこし はやい（${percent}%）`;
  }
  return `じぶんより かなり はやい（${percent}%）`;
}
