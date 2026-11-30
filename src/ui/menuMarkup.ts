import { charImg } from '../assets/charImages';
import type { CharKey } from '../assets/charImages';
import { TEXTS } from '../game/texts';

/**
 * Card-style settings blocks shared by the title menu and the in-game settings modal.
 * Each option is a Pawapuro-style card: coloured frame, round number badge, halftone art panel with
 * a character illustration, and a white label plate.
 *
 * Element ids/classes consumed by UIController:
 *   #{prefix}-enemy-count .count-pill[data-count]
 *   #{prefix}-speed-slider, #{prefix}-speed-readout, #{prefix}-speed-presets .preset-pill[data-speed]
 *   #{prefix}-camera-mode .preset-pill[data-camera]
 */

const COUNT_ART: CharKey[] = ['red_arms', 'red_chase', 'red_run', 'red_block', 'red_slide'];
const SPEED_ART: CharKey[] = ['red_bow', 'red_arms', 'red_chase', 'red_run'];
const CAMERA_ART: Record<'dynamic' | 'fixed', CharKey> = { dynamic: 'blue_shoot', fixed: 'blue_dribble' };

function card(opts: {
  cls: string;
  attrs: string;
  badge: string;
  art: CharKey;
  label: string;
  note?: string;
  inlineNote?: boolean;
  hint: string;
  tone: number;
}): string {
  return `
    <button type="button" class="${opts.cls} pawa-card tone-${opts.tone}" ${opts.attrs} data-hint="${opts.hint}">
      <span class="pc-badge">${opts.badge}</span>
      <span class="pc-art">${charImg(opts.art)}</span>
      <span class="pc-label${opts.inlineNote ? ' is-inline' : ''}">${opts.label}${opts.note ? `<small>${opts.note}</small>` : ''}</span>
      <span class="pc-check" aria-hidden="true">✔</span>
    </button>`;
}

export function settingsBlocksMarkup(prefix: 'title' | 'modal'): string {
  const counts = [1, 2, 3, 4, 5]
    .map((n) =>
      card({
        cls: 'count-pill',
        attrs: `data-count="${n}"`,
        badge: String(n),
        art: COUNT_ART[n - 1],
        label: `${n}${TEXTS.UNIT_PEOPLE}`,
        hint: TEXTS.MENU_HINT_COUNT(n),
        tone: n,
      })
    )
    .join('');

  const speeds = TEXTS.SPEED_PRESETS.map((p, i) =>
    card({
      cls: 'preset-pill',
      attrs: `data-speed="${p.percent}"`,
      badge: String(i + 1),
      art: SPEED_ART[i],
      label: p.label,
      note: `${p.percent}%`,
      inlineNote: true,
      hint: TEXTS.MENU_HINT_SPEED(p.label, p.percent),
      tone: [1, 5, 3, 4][i],
    })
  ).join('');

  const cameras = (
    [
      ['dynamic', TEXTS.CAMERA_CARD_ON, TEXTS.CAMERA_CARD_ON_NOTE, TEXTS.MENU_HINT_CAMERA_ON],
      ['fixed', TEXTS.CAMERA_CARD_OFF, TEXTS.CAMERA_CARD_OFF_NOTE, TEXTS.MENU_HINT_CAMERA_OFF],
    ] as const
  )
    .map(
      ([mode, label, note, hint]) => `
    <button type="button" class="preset-pill pawa-pill" data-camera="${mode}" data-hint="${hint}">
      <span class="pp-icon">${charImg(CAMERA_ART[mode])}</span>
      <span class="pp-text">${label}<small>${note}</small></span>
      <span class="pp-check" aria-hidden="true">✔</span>
    </button>`
    )
    .join('');

  const allies = (
    [
      ['on', TEXTS.ALLY_CARD_ON, TEXTS.ALLY_CARD_ON_NOTE, TEXTS.MENU_HINT_ALLY_ON, 'blue_ball_wave'],
      ['off', TEXTS.ALLY_CARD_OFF, TEXTS.ALLY_CARD_OFF_NOTE, TEXTS.MENU_HINT_ALLY_OFF, 'blue_dribble'],
    ] as const
  )
    .map(
      ([mode, label, note, hint, art]) => `
    <button type="button" class="preset-pill pawa-pill" data-ally="${mode}" data-hint="${hint}">
      <span class="pp-icon">${charImg(art)}</span>
      <span class="pp-text">${label}<small>${note}</small></span>
      <span class="pp-check" aria-hidden="true">✔</span>
    </button>`
    )
    .join('');

  return `
    <div class="menu-block">
      <div class="menu-block-head">
        <span class="menu-chip">${TEXTS.MENU_SECTION_COUNT}</span>
        <span class="menu-note">${TEXTS.LABEL_ENEMY_COUNT_NOTE}</span>
      </div>
      <div id="${prefix}-enemy-count" class="card-row row-5">${counts}</div>
    </div>

    <div class="menu-block">
      <div class="menu-block-head">
        <span class="menu-chip">${TEXTS.MENU_SECTION_SPEED}</span>
        <span id="${prefix}-speed-readout" class="speed-readout"></span>
      </div>
      <div id="${prefix}-speed-presets" class="card-row row-4">${speeds}</div>
      <input id="${prefix}-speed-slider" class="speed-slider" type="range" min="50" max="130" step="5" value="75"
        aria-label="${TEXTS.LABEL_ENEMY_SPEED}" />
    </div>

    <div class="menu-pair">
      <div class="menu-block">
        <div class="menu-block-head">
          <span class="menu-chip">${TEXTS.MENU_SECTION_CAMERA}</span>
        </div>
        <div id="${prefix}-camera-mode" class="pill-row">${cameras}</div>
      </div>

      <div class="menu-block">
        <div class="menu-block-head">
          <span class="menu-chip">${TEXTS.MENU_SECTION_ALLY}</span>
        </div>
        <div id="${prefix}-ally-mode" class="pill-row">${allies}</div>
      </div>
    </div>`;
}

/** Whole title / menu screen. */
export function titleScreenMarkup(): string {
  return `
    <div class="menu-bg" aria-hidden="true"></div>

    <header class="menu-header">
      <div class="menu-logo-ball" aria-hidden="true">⚽</div>
      <div class="menu-title-wrap">
        <span class="menu-caption">${TEXTS.MENU_CAPTION}</span>
        <h1 class="menu-title">${TEXTS.APP_TITLE}</h1>
      </div>
      <span class="menu-badge">${TEXTS.TITLE_BADGE}</span>
    </header>

    <div class="menu-main">
      <div class="menu-art menu-art-left" aria-hidden="true">
        ${charImg('blue_celebrate', 'art-back')}
        ${charImg('blue_dribble', 'art-main')}
      </div>

      <main class="menu-panel">
        <div class="menu-panel-scroll">
          ${settingsBlocksMarkup('title')}
        </div>
        <div class="menu-start-row">
          <button type="button" id="btn-start-game" class="btn-primary btn-start" data-hint="${TEXTS.MENU_HINT_START}">
            <span class="btn-start-ball" aria-hidden="true">⚽</span>${TEXTS.BTN_START}
          </button>
        </div>
      </main>

      <div class="menu-art menu-art-right" aria-hidden="true">
        ${charImg('gk_proud', 'art-back')}
        ${charImg('red_run', 'art-main')}
      </div>
    </div>

    <div class="menu-chars-strip" aria-hidden="true">
      ${charImg('blue_dribble')}${charImg('red_run')}${charImg('gk_proud')}
    </div>

    <footer class="menu-footer">
      <span class="menu-footer-mark" aria-hidden="true"></span>
      <p id="menu-hint" class="menu-hint" data-default="${TEXTS.MENU_HINT_DEFAULT}">${TEXTS.MENU_HINT_DEFAULT}</p>
      <p class="menu-controls">${TEXTS.CONTROL_PC_MOVE}　／　${TEXTS.CONTROL_PC_SHOOT}　／　${TEXTS.CONTROL_PC_PASS}</p>
    </footer>
  `;
}
