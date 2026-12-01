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

  // Menu (Pawapuro-style) wording
  MENU_CAPTION: 'ゲームの じゅんびを しよう！',
  MENU_SECTION_COUNT: 'てきの かず',
  MENU_SECTION_SPEED: 'てきの スピード',
  MENU_SECTION_CAMERA: 'カメラの うごき',
  MENU_HINT_DEFAULT: 'てきの かずと スピードを えらんで、スタートを おそう！',
  MENU_HINT_COUNT: (n: number) => `てきを ${n}にん に します。（キーパーは べつに 1にん）`,
  MENU_HINT_SPEED: (label: string, percent: number) => `てきの スピードを 「${label}」（${percent}%）に します。`,
  MENU_HINT_CAMERA_ON: 'ゴールの ちかくで カメラが ぐっと よります。',
  MENU_HINT_CAMERA_OFF: 'カメラは ずっと ぜんたいを うつします。',
  MENU_HINT_START: 'さあ、10かい チャレンジの はじまり！',
  CAMERA_CARD_ON: 'ゴールで よる',
  CAMERA_CARD_OFF: 'ずっと ぜんたい',
  CAMERA_CARD_ON_NOTE: 'おすすめ',
  CAMERA_CARD_OFF_NOTE: 'ひろく みえる',
  PANEL_ME: 'じぶん',
  PANEL_ENEMY: 'てき',
  PANEL_GOALS: 'ゴール',

  // Primary buttons
  BTN_START: 'スタート',
  BTN_KICKOFF: 'キックオフ！',
  BTN_STOP: 'ストップ！',
  BTN_RESUME: 'つづける！',
  BTN_SHOOT: 'シュート！',
  BTN_PASS: 'パス！',
  BTN_NEXT_ROUND: 'つぎの チャレンジへ',
  BTN_SEE_RESULT: 'けっかを みる！',
  BTN_WATCH_REPLAY: 'リプレイを みる',
  BTN_REPLAY_PLAY: 'さいせい',
  BTN_REPLAY_STOP: 'ストップ',
  BTN_REPLAY_AGAIN: 'もういちど みる',
  REPLAY_BADGE: 'リプレイ',
  BTN_PLAY_AGAIN: 'もういちど あそぶ',
  BTN_CHANGE_SETTINGS: 'せっていを かえる',
  BTN_SETTINGS_SHORT: 'せってい',
  BTN_CLEAR_LINE: 'せんを けす',
  BTN_CLOSE: 'とじる',
  BTN_APPLY_AND_RESTART: 'この せっていで やりなおす',
  BTN_SOUND_ON: 'おと',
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

  // Controls guide (shown cleanly on title screen)
  CONTROLS_TITLE: 'そうさの しかた',
  CONTROL_PC_MOVE: 'やじるしキー：じぶんを うごかす',
  CONTROL_PC_SHOOT: 'スペースキー：シュートの はんだんへ',
  CONTROL_MOUSE_DRAW: 'せんを ひく：みちと シュートちてんを かけるよ',
  CONTROL_TOUCH: 'スマホ：スティックと ボタン、ゆびで せんも かけるよ',

  // Single-action concise hints (one clear action per phase)
  READY_HINT_PC: 'せんを ひいてみよう',
  READY_HINT_TOUCH: 'ゆびで せんを ひいてみよう',
  READY_ROUTE_SET: 'キックオフを おそう',
  PLAYING_HINT_MANUAL: 'あいてる スペースへ ドリブルしよう',
  PLAYING_HINT_MANUAL_TOUCH: 'あいてる スペースへ ドリブルしよう',
  PLAYING_HINT_ROUTE: 'あぶない ときは ストップを おそう',
  PAUSED_BADGE: 'ストップちゅう',
  PAUSED_BADGE_PASS: 'パスの じゅんび',
  BTN_PASS_AND_GO: 'パスを だして つづける',
  PAUSED_HINT_PASS_EMPTY: 'パスと いっしょに はしる せんを ひこう',
  PAUSED_HINT_PASS_SET: 'パスを だして つづける！を おそう',
  PAUSED_HINT_EMPTY: 'ここから せんを ひこう',
  PAUSED_HINT_ROUTE_SET: 'つづける！を おそう',

  // Shoot Cut-In & 4 Telops (matching ui/02 & ui/03 references!)
  CUTIN_TELOP: 'シュートチャンス！',
  CUTIN_BTN_SHOOT: 'シュートを うつ',
  CUTIN_BTN_WAIT: 'まだ うたない',
  CUTIN_BTN_PASS: 'パスを だす',
  CUTIN_BTN_PASS_RISKY: 'パス（きけん！）',
  PASS_LANE_OPEN: 'パスコースが あいてるよ',
  PASS_LANE_BLOCKED: 'パスコースが ふさがってる',
  PLAYING_HINT_ALLY_BALL: '3びょうで うばわれるよ！ てきの いない コースで パスを もらおう！',
  PLAYING_HINT_ALLY_BALL_TOUCH: '3びょうで うばわれるよ！ パスを もらおう！',
  KEEP_TIMER_LABEL: 'のこり',
  KEEP_TIMER_UNIT: 'びょう',
  MENU_SECTION_ALLY: 'みかた',
  ALLY_CARD_ON: 'いる',
  ALLY_CARD_ON_NOTE: 'パスが つかえる',
  ALLY_CARD_OFF: 'いない',
  ALLY_CARD_OFF_NOTE: 'ひとりで ドリブル',
  MENU_HINT_ALLY_ON: 'みかたが 1にん でてきて、パスが つかえます。',
  MENU_HINT_ALLY_OFF: 'みかたは でてきません。ひとりで ドリブルします。',
  PLAYING_HINT_PASSING: 'パスが とんでるよ！',
  CONTROL_PC_PASS: 'エックスキー：みかたに パス',
  CUTIN_LANE_CLEAR: 'コースが あいてるよ',
  CUTIN_LANE_BLOCKED: 'てきが まえに いるよ',
  FLASH_KICKOFF: 'キックオフ！',
  FLASH_SHOOT: 'シュート！',
  FLASH_PASS: 'パス！',
  TELOP_GOAL: 'ゴール！',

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
  TAG_ALLY: 'みかた',
  BANNER_LEFT: 'がんばれ',
  BANNER_RIGHT: 'シュート！',
  BANNER_SIDE: 'ナイス！',

  // Final result screen
  FINAL_HEADER: 'けっか はっぴょう！',
  FINAL_SCORE_UNIT: 'かい ゴール！',
  FINAL_TITLE_LABEL: 'もらえた しょうごう',
  FINAL_SETTING_SUMMARY: (count: number, speed: number) =>
    `てき ${count}にん ＋ キーパー1にん ／ てきの スピード ${speed}%`,

  // Round outcome messages (distinct labels for steal vs save!)
  OUTCOMES: {
    GOAL: {
      headline: 'ゴール！',
      sub: 'ナイス コース＆シュート！',
      isSuccess: true,
    },
    STOLEN: {
      headline: 'とられた！',
      sub: 'てきの いない ほうへ せんを ひいてみよう',
      isSuccess: false,
    },
    KEEP_LOST: {
      headline: 'みかたが うばわれた！',
      sub: '3びょうの うちに パスを もらおう',
      isSuccess: false,
    },
    PASS_CUT: {
      headline: 'パスを カットされた！',
      sub: 'てきが いない コースを えらんで パスしよう',
      isSuccess: false,
    },
    STOLEN_GK: {
      headline: 'とられた！',
      sub: 'キーパーの まえで シュートを うとう',
      isSuccess: false,
    },
    BLOCKED: {
      headline: 'てきに あたった！',
      sub: 'コースが あいてから シュートしよう',
      isSuccess: false,
    },
    SAVED: {
      headline: 'とめられた！',
      sub: 'キーパーの いない すみを ねらおう',
      isSuccess: false,
    },
    POST_MISS: {
      headline: 'ポストに あたった！',
      sub: 'あと すこし うちがわを ねらおう',
      isSuccess: false,
    },
    OUT_OF_BOUNDS: {
      headline: 'そとに でた！',
      sub: 'しろい せんの なかで ドリブルしよう',
      isSuccess: false,
    },
    SHOT_MISSED: {
      headline: 'わくの そと！',
      sub: 'ゴールの なかを ねらって うとう',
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
