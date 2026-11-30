import type { EngineSnapshot } from '../game/GameEngine';
import type { GameSettings } from '../game/types';
import { describeRelativeSpeed, TEXTS } from '../game/texts';
import { getTitleForScore } from '../game/titles';
import { renderCutInPortraitMarkup } from './CutInPortrait';

export interface UIActions {
  onStart: () => void;
  onKickoff: () => void;
  onPause: () => void;
  onResume: () => void;
  onCutInShoot: () => void;
  onCutInWait: () => void;
  onClearRoute: () => void;
  onShoot: () => void;
  onNextRound: () => void;
  onPlayAgain: () => void;
  onOpenTitle: () => void;
  onSettingsChange: (partial: Partial<GameSettings>, restartSession?: boolean) => void;
}

/**
 * Manages all HTML UI overlays strictly in Japanese Hiragana & Katakana
 * with PawaSaka-inspired broadcast scoreboard HUD, slanted outlined telops,
 * and diagonal anime shoot cut-in decision action.
 */
export class UIController {
  private readonly root: HTMLElement;
  private readonly actions: UIActions;

  private settingsModalOpen = false;
  private modalDraft: GameSettings = {
    enemyCount: 5,
    enemySpeedPercent: 75,
    cameraDynamicZoom: true,
    soundEnabled: true,
  };
  private lastSnapshot: EngineSnapshot | null = null;
  private lastFlashTelopId = 0;
  private flashHideTimer: number | null = null;

  // Cached DOM references
  private topHudEl!: HTMLElement;
  private hudRoundTextEl!: HTMLElement;
  private hudPipsEl!: HTMLElement;
  private hudGoalCountEl!: HTMLElement;
  private hudMetaEl!: HTMLElement;
  private btnSoundEl!: HTMLButtonElement;
  private pausedBadgeWrapEl!: HTMLElement;

  private flashTelopWrapEl!: HTMLElement;
  private flashTelopTextEl!: HTMLElement;

  private shootCutInEl!: HTMLElement;
  private cutInLanePillEl!: HTMLElement;

  private hintStripWrapEl!: HTMLElement;
  private hintStripEl!: HTMLElement;

  private readyBarEl!: HTMLElement;
  private btnClearRouteReadyEl!: HTMLButtonElement;

  private pausedBarEl!: HTMLElement;
  private btnClearRoutePausedEl!: HTMLButtonElement;

  private playControlsEl!: HTMLElement;
  private joystickAreaEl!: HTMLElement;
  private joystickBaseEl!: HTMLElement;
  private joystickKnobEl!: HTMLElement;
  private btnStopPlayEl!: HTMLButtonElement;
  private btnShootCircleEl!: HTMLButtonElement;
  private btnShootCompactEl!: HTMLButtonElement;
  private btnClearRoutePlayEl!: HTMLButtonElement;

  private titleOverlayEl!: HTMLElement;
  private titleCountBtns: HTMLButtonElement[] = [];
  private titleSpeedSliderEl!: HTMLInputElement;
  private titleSpeedReadoutEl!: HTMLElement;
  private titlePresetBtns: HTMLButtonElement[] = [];
  private titleCameraBtns: HTMLButtonElement[] = [];

  private roundResultWrapEl!: HTMLElement;
  private roundResultCardEl!: HTMLElement;
  private roundHeadlineEl!: HTMLElement;
  private roundSubEl!: HTMLElement;
  private btnNextRoundEl!: HTMLButtonElement;

  private finalOverlayEl!: HTMLElement;
  private finalBadgeEl!: HTMLElement;
  private finalScoreEl!: HTMLElement;
  private finalPipsEl!: HTMLElement;
  private finalTitleNameEl!: HTMLElement;
  private finalStarsEl!: HTMLElement;
  private finalCommentEl!: HTMLElement;
  private finalSummaryEl!: HTMLElement;

  private settingsModalEl!: HTMLElement;
  private modalCountBtns: HTMLButtonElement[] = [];
  private modalSpeedSliderEl!: HTMLInputElement;
  private modalSpeedReadoutEl!: HTMLElement;
  private modalPresetBtns: HTMLButtonElement[] = [];
  private modalCameraBtns: HTMLButtonElement[] = [];

  constructor(root: HTMLElement, actions: UIActions) {
    this.root = root;
    this.actions = actions;
    this.buildDOM();
  }

  public getTouchElements(): {
    joystickBase: HTMLElement;
    joystickKnob: HTMLElement;
    shootButton: HTMLElement;
  } {
    return {
      joystickBase: this.joystickBaseEl,
      joystickKnob: this.joystickKnobEl,
      shootButton: this.btnShootCircleEl,
    };
  }

  public render(snapshot: EngineSnapshot): void {
    this.lastSnapshot = snapshot;
    const {
      phase,
      roundIndex,
      totalRounds,
      records,
      lastOutcome,
      settings,
      hasRoute,
      isTouchLayout,
      cutInLaneBlocked,
      flashTelop,
    } = snapshot;

    // 1. Top Broadcast Scoreboard HUD
    const showHud = phase !== 'TITLE';
    this.topHudEl.classList.toggle('hidden', !showHud);
    if (showHud) {
      const displayRound = Math.min(totalRounds, roundIndex + 1);
      this.hudRoundTextEl.textContent = `${TEXTS.HUD_CHALLENGE_PREFIX} ${displayRound} / ${totalRounds}`;
      const goals = records.filter((r) => r.success).length;
      this.hudGoalCountEl.textContent = `${TEXTS.HUD_GOALS_LABEL} ${goals}`;
      this.hudMetaEl.textContent = `${TEXTS.HUD_ENEMIES_PREFIX} ${settings.enemyCount}${TEXTS.UNIT_PEOPLE} ・ ${TEXTS.HUD_SPEED_PREFIX} ${settings.enemySpeedPercent}%`;
      this.btnSoundEl.textContent = settings.soundEnabled
        ? `🔊 ${TEXTS.BTN_SOUND_ON}`
        : `🔇 ${TEXTS.BTN_SOUND_OFF}`;
      this.renderPips(this.hudPipsEl, totalRounds, records, phase === 'FINAL_RESULT' ? -1 : roundIndex);
    }

    // Paused status badge near top center
    this.pausedBadgeWrapEl.classList.toggle('hidden', phase !== 'PAUSED');

    // Flash action telop ("キックオフ！！" / "ドライブ シュート！！")
    if (flashTelop && flashTelop.id !== this.lastFlashTelopId) {
      this.lastFlashTelopId = flashTelop.id;
      this.showFlashTelop(flashTelop.text, flashTelop.tone);
    } else if (phase === 'TITLE' || phase === 'READY' || phase === 'PAUSED' || phase === 'SHOOT_CUTIN') {
      this.hideFlashTelop();
    }

    // 2. Shoot Cut-In Action Overlay (PawaSaka diagonal strip!)
    const showCutIn = phase === 'SHOOT_CUTIN';
    const wasCutInHidden = this.shootCutInEl.classList.contains('hidden');
    this.shootCutInEl.classList.toggle('hidden', !showCutIn);
    if (showCutIn) {
      this.cutInLanePillEl.textContent = cutInLaneBlocked
        ? `⚠ ${TEXTS.CUTIN_LANE_BLOCKED}`
        : `✨ ${TEXTS.CUTIN_LANE_CLEAR}`;
      this.cutInLanePillEl.classList.toggle('is-blocked', cutInLaneBlocked);
      this.cutInLanePillEl.classList.toggle('is-clear', !cutInLaneBlocked);

      // Re-trigger snappy slide-in animation every time the cut-in opens
      if (wasCutInHidden) {
        this.shootCutInEl.classList.remove('animate-in');
        void this.shootCutInEl.offsetWidth;
        this.shootCutInEl.classList.add('animate-in');
      }
    }

    // 3. Contextual hint strip
    const showHint = phase === 'READY' || phase === 'PLAYING' || phase === 'PAUSED';
    this.hintStripWrapEl.classList.toggle('hidden', !showHint);
    if (phase === 'READY') {
      if (hasRoute) {
        this.hintStripEl.textContent = `${TEXTS.READY_ROUTE_SET} ${TEXTS.PLAYING_HINT_AIM_GOAL}`;
        this.hintStripEl.classList.add('route-ready');
      } else {
        this.hintStripEl.textContent = isTouchLayout ? TEXTS.READY_HINT_TOUCH : TEXTS.READY_HINT_PC;
        this.hintStripEl.classList.remove('route-ready');
      }
    } else if (phase === 'PAUSED') {
      if (hasRoute) {
        this.hintStripEl.textContent = TEXTS.PAUSED_HINT_ROUTE_SET;
        this.hintStripEl.classList.add('route-ready');
      } else {
        this.hintStripEl.textContent = TEXTS.PAUSED_HINT_EMPTY;
        this.hintStripEl.classList.remove('route-ready');
      }
    } else if (phase === 'PLAYING') {
      this.hintStripEl.classList.remove('route-ready');
      this.hintStripEl.textContent = hasRoute
        ? TEXTS.PLAYING_HINT_ROUTE
        : isTouchLayout
          ? TEXTS.PLAYING_HINT_MANUAL_TOUCH
          : TEXTS.PLAYING_HINT_MANUAL;
    }

    // 4. Ready action bar (Kickoff + Clear Line)
    this.readyBarEl.classList.toggle('hidden', phase !== 'READY');
    this.btnClearRouteReadyEl.classList.toggle('hidden', !hasRoute);

    // 5. Paused action bar (Clear Line + Resume from current spot)
    this.pausedBarEl.classList.toggle('hidden', phase !== 'PAUSED');
    this.btnClearRoutePausedEl.classList.toggle('hidden', !hasRoute);

    // 6. Playing controls (Mobile stick + stop + shoot / Desktop stop + shoot)
    const showPlayControls = phase === 'PLAYING';
    this.playControlsEl.classList.toggle('hidden', !showPlayControls);
    if (showPlayControls) {
      this.joystickAreaEl.classList.toggle('hidden', !isTouchLayout);
      this.btnShootCircleEl.classList.toggle('hidden', !isTouchLayout);
      this.btnShootCompactEl.classList.toggle('hidden', isTouchLayout);
      this.btnClearRoutePlayEl.classList.toggle('hidden', !hasRoute);
      this.btnStopPlayEl.classList.remove('hidden');
    }

    // 7. Title overlay
    this.titleOverlayEl.classList.toggle('hidden', phase !== 'TITLE');
    if (phase === 'TITLE') {
      this.syncSettingsControls(
        settings,
        this.titleCountBtns,
        this.titleSpeedSliderEl,
        this.titleSpeedReadoutEl,
        this.titlePresetBtns,
        this.titleCameraBtns
      );
    }

    // 8. Round Result telop banner
    this.roundResultWrapEl.classList.toggle('hidden', phase !== 'ROUND_RESULT');
    if (phase === 'ROUND_RESULT' && lastOutcome) {
      const copy = TEXTS.OUTCOMES[lastOutcome];
      this.roundResultCardEl.classList.toggle('is-goal', copy.isSuccess);
      this.roundResultCardEl.classList.toggle('is-fail', !copy.isSuccess);
      this.roundHeadlineEl.textContent = copy.headline;
      this.roundSubEl.textContent = copy.sub;
      this.btnNextRoundEl.textContent =
        roundIndex + 1 >= totalRounds ? TEXTS.BTN_SEE_RESULT : TEXTS.BTN_NEXT_ROUND;
    }

    // 9. Final Result screen
    this.finalOverlayEl.classList.toggle('hidden', phase !== 'FINAL_RESULT');
    if (phase === 'FINAL_RESULT') {
      const goals = records.filter((r) => r.success).length;
      const award = getTitleForScore(goals);
      this.finalBadgeEl.textContent = award.badgeEmoji;
      this.finalScoreEl.innerHTML = `${totalRounds}かい ちゅう <span>${goals}</span>${TEXTS.FINAL_SCORE_UNIT}`;
      this.renderPips(this.finalPipsEl, totalRounds, records, -1);
      this.finalTitleNameEl.textContent = award.title;
      this.finalStarsEl.textContent = '⭐'.repeat(award.stars) + '☆'.repeat(5 - award.stars);
      this.finalCommentEl.textContent = award.comment;
      this.finalSummaryEl.textContent = TEXTS.FINAL_SETTING_SUMMARY(
        settings.enemyCount,
        settings.enemySpeedPercent
      );
    }

    // 10. In-game settings modal
    this.settingsModalEl.classList.toggle('hidden', !this.settingsModalOpen);
    if (this.settingsModalOpen) {
      this.syncSettingsControls(
        this.modalDraft,
        this.modalCountBtns,
        this.modalSpeedSliderEl,
        this.modalSpeedReadoutEl,
        this.modalPresetBtns,
        this.modalCameraBtns
      );
    }
  }

  private showFlashTelop(text: string, tone: 'kickoff' | 'shoot'): void {
    if (this.flashHideTimer !== null) {
      window.clearTimeout(this.flashHideTimer);
    }
    this.flashTelopTextEl.textContent = text;
    this.flashTelopWrapEl.classList.remove('hidden', 'tone-kickoff', 'tone-shoot', 'active');
    this.flashTelopWrapEl.classList.add(tone === 'shoot' ? 'tone-shoot' : 'tone-kickoff');
    void this.flashTelopWrapEl.offsetWidth;
    this.flashTelopWrapEl.classList.add('active');

    this.flashHideTimer = window.setTimeout(() => {
      this.hideFlashTelop();
    }, 1400);
  }

  private hideFlashTelop(): void {
    if (this.flashHideTimer !== null) {
      window.clearTimeout(this.flashHideTimer);
      this.flashHideTimer = null;
    }
    this.flashTelopWrapEl.classList.remove('active');
    this.flashTelopWrapEl.classList.add('hidden');
  }

  private renderPips(
    container: HTMLElement,
    total: number,
    records: EngineSnapshot['records'],
    activeIndex: number
  ): void {
    container.innerHTML = '';
    for (let i = 0; i < total; i++) {
      const pip = document.createElement('span');
      pip.className = 'pip';
      const rec = records[i];
      if (rec) {
        pip.classList.add(rec.success ? 'success' : 'fail');
        pip.textContent = rec.success ? '○' : '×';
      } else if (i === activeIndex) {
        pip.classList.add('current');
        pip.textContent = String(i + 1);
      } else {
        pip.textContent = String(i + 1);
      }
      container.appendChild(pip);
    }
  }

  private syncSettingsControls(
    settings: GameSettings,
    countBtns: HTMLButtonElement[],
    slider: HTMLInputElement,
    readout: HTMLElement,
    presetBtns: HTMLButtonElement[],
    cameraBtns: HTMLButtonElement[]
  ): void {
    countBtns.forEach((btn) => {
      const val = Number(btn.dataset.count);
      btn.classList.toggle('active', val === settings.enemyCount);
    });
    slider.value = String(settings.enemySpeedPercent);
    readout.textContent = describeRelativeSpeed(settings.enemySpeedPercent);
    presetBtns.forEach((btn) => {
      const val = Number(btn.dataset.speed);
      btn.classList.toggle('active', val === settings.enemySpeedPercent);
    });
    cameraBtns.forEach((btn) => {
      const isDynamic = btn.dataset.camera === 'dynamic';
      btn.classList.toggle('active', isDynamic === settings.cameraDynamicZoom);
    });
  }

  private buildDOM(): void {
    // --- Top section wrapper (Broadcast HUD + Paused badge) ---
    const topStack = document.createElement('div');

    // 1. Top Broadcast Scoreboard HUD
    this.topHudEl = document.createElement('header');
    this.topHudEl.className = 'top-hud hidden';
    this.topHudEl.innerHTML = `
      <div class="hud-group">
        <span id="hud-round-text" class="hud-round-text"></span>
        <div id="hud-pips" class="hud-pips" aria-label="10かいの きろく"></div>
        <span id="hud-goal-count" class="hud-goal-count"></span>
      </div>
      <div class="hud-group">
        <span id="hud-meta-pill" class="hud-meta-pill"></span>
        <button type="button" id="btn-sound-toggle" class="hud-btn"></button>
        <button type="button" id="btn-open-settings" class="hud-btn">⚙ ${TEXTS.BTN_SETTINGS_SHORT}</button>
      </div>
    `;
    topStack.appendChild(this.topHudEl);

    // Paused status pill right under HUD
    this.pausedBadgeWrapEl = document.createElement('div');
    this.pausedBadgeWrapEl.className = 'paused-badge-wrap hidden';
    this.pausedBadgeWrapEl.innerHTML = `<span class="paused-badge">⏸ ${TEXTS.PAUSED_BADGE}</span>`;
    topStack.appendChild(this.pausedBadgeWrapEl);

    this.root.appendChild(topStack);

    // Non-blocking action flash telop (Kickoff / Drive Shoot!)
    this.flashTelopWrapEl = document.createElement('div');
    this.flashTelopWrapEl.id = 'flash-telop-wrap';
    this.flashTelopWrapEl.className = 'flash-telop-wrap hidden';
    this.flashTelopWrapEl.innerHTML = `
      <div class="flash-telop-streak"></div>
      <div id="flash-telop-text" class="arcade-telop flash-telop-text"></div>
    `;
    this.root.appendChild(this.flashTelopWrapEl);

    // --- Shoot Cut-In Action Overlay (PawaSaka diagonal speed-line strip!) ---
    this.shootCutInEl = document.createElement('section');
    this.shootCutInEl.id = 'shoot-cutin-overlay';
    this.shootCutInEl.className = 'shoot-cutin-overlay hidden';
    this.shootCutInEl.innerHTML = `
      <div class="cutin-stage">
        <div class="cutin-telop-row">
          <div id="cutin-telop-text" class="arcade-telop cutin-telop">${TEXTS.CUTIN_TELOP}</div>
        </div>

        <div class="cutin-band-frame">
          <div class="cutin-band">
            <div class="cutin-speedlines"></div>
            <div class="cutin-starburst"></div>
            <div class="cutin-band-content">
              <div class="cutin-portrait-slot">
                ${renderCutInPortraitMarkup()}
              </div>
              <div class="cutin-info-slot">
                <div id="cutin-lane-pill" class="cutin-lane-pill"></div>
              </div>
            </div>
          </div>
        </div>

        <div class="cutin-choices">
          <button type="button" id="btn-cutin-shoot" class="btn-cutin-shoot">⚽ ${TEXTS.CUTIN_BTN_SHOOT}</button>
          <button type="button" id="btn-cutin-wait" class="btn-cutin-wait">↩ ${TEXTS.CUTIN_BTN_WAIT}</button>
        </div>
      </div>
    `;
    this.root.appendChild(this.shootCutInEl);

    // --- Bottom section wrapper (Hint strip + Ready bar + Paused bar + Playing controls) ---
    const bottomStack = document.createElement('div');

    // 2. Hint strip
    this.hintStripWrapEl = document.createElement('div');
    this.hintStripWrapEl.className = 'hint-strip-wrap hidden';
    this.hintStripEl = document.createElement('div');
    this.hintStripEl.className = 'hint-strip';
    this.hintStripWrapEl.appendChild(this.hintStripEl);
    bottomStack.appendChild(this.hintStripWrapEl);

    // 3. Ready bar (Kickoff & Clear Route)
    this.readyBarEl = document.createElement('div');
    this.readyBarEl.className = 'ready-action-bar hidden';
    this.readyBarEl.innerHTML = `
      <button type="button" id="btn-clear-route-ready" class="btn-danger-soft hidden">${TEXTS.BTN_CLEAR_LINE}</button>
      <button type="button" id="btn-kickoff" class="btn-kickoff">⚽ ${TEXTS.BTN_KICKOFF}</button>
    `;
    bottomStack.appendChild(this.readyBarEl);

    // 4. Paused bar (Clear Route & Resume)
    this.pausedBarEl = document.createElement('div');
    this.pausedBarEl.className = 'ready-action-bar hidden';
    this.pausedBarEl.innerHTML = `
      <button type="button" id="btn-clear-route-paused" class="btn-danger-soft hidden">${TEXTS.BTN_CLEAR_LINE}</button>
      <button type="button" id="btn-resume-play" class="btn-resume">▶ ${TEXTS.BTN_RESUME}</button>
    `;
    bottomStack.appendChild(this.pausedBarEl);

    // 5. Playing controls (Mobile stick + stop + shoot / Desktop stop + shoot)
    this.playControlsEl = document.createElement('div');
    this.playControlsEl.className = 'play-controls-layer hidden';
    this.playControlsEl.innerHTML = `
      <div id="joystick-area" class="joystick-area hidden">
        <div id="joystick-base" class="joystick-base">
          <div id="joystick-knob" class="joystick-knob"></div>
        </div>
        <span class="joystick-label">${TEXTS.HUD_JOYSTICK_LABEL}</span>
      </div>
      <div class="right-play-actions">
        <button type="button" id="btn-clear-route-play" class="btn-danger-soft hidden">${TEXTS.BTN_CLEAR_LINE}</button>
        <div class="play-action-row">
          <button type="button" id="btn-stop-play" class="btn-stop">⏸ ${TEXTS.BTN_STOP}</button>
          <button type="button" id="btn-shoot-circle" class="btn-shoot-circle hidden">⚽<span>${TEXTS.BTN_SHOOT}</span></button>
          <button type="button" id="btn-shoot-compact" class="btn-shoot-compact hidden">⚽ ${TEXTS.BTN_SHOOT}</button>
        </div>
      </div>
    `;
    bottomStack.appendChild(this.playControlsEl);

    this.root.appendChild(bottomStack);

    // 6. Title & Start Overlay (with PawaSaka diagonal yellow-stripe sports header!)
    this.titleOverlayEl = document.createElement('section');
    this.titleOverlayEl.className = 'overlay-backdrop';
    this.titleOverlayEl.innerHTML = `
      <div class="card card-arcade">
        <div class="title-stripe-banner">
          <span class="title-tag">⚽ ${TEXTS.TITLE_BADGE}</span>
          <h1 class="arcade-title-heading">${TEXTS.APP_TITLE}</h1>
          <p class="title-subtitle">${TEXTS.APP_SUBTITLE}</p>
        </div>

        <div class="card-body">
          <div class="settings-panel">
            <div class="setting-block">
              <div class="setting-label-row">
                <span class="setting-label">${TEXTS.LABEL_ENEMY_COUNT}</span>
                <span class="setting-note">${TEXTS.LABEL_ENEMY_COUNT_NOTE}</span>
              </div>
              <div id="title-enemy-count" class="enemy-count-grid">
                ${[1, 2, 3, 4, 5]
                  .map(
                    (n) =>
                      `<button type="button" class="count-pill" data-count="${n}">${n}${TEXTS.UNIT_PEOPLE}</button>`
                  )
                  .join('')}
              </div>
            </div>

            <div class="setting-block">
              <div class="setting-label-row">
                <span class="setting-label">${TEXTS.LABEL_ENEMY_SPEED}</span>
                <span id="title-speed-readout" class="speed-readout"></span>
              </div>
              <input
                id="title-speed-slider"
                class="speed-slider"
                type="range"
                min="50"
                max="130"
                step="5"
                value="75"
                aria-label="${TEXTS.LABEL_ENEMY_SPEED}"
              />
              <div id="title-speed-presets" class="speed-presets">
                ${TEXTS.SPEED_PRESETS.map(
                  (p) =>
                    `<button type="button" class="preset-pill" data-speed="${p.percent}">${p.label}（${p.percent}%）</button>`
                ).join('')}
              </div>
            </div>

            <div class="setting-block">
              <div class="setting-label-row">
                <span class="setting-label">${TEXTS.LABEL_CAMERA_WORK}</span>
              </div>
              <div id="title-camera-mode" class="camera-toggle-grid">
                <button type="button" class="preset-pill" data-camera="dynamic">${TEXTS.CAMERA_DYNAMIC_ON}</button>
                <button type="button" class="preset-pill" data-camera="fixed">${TEXTS.CAMERA_DYNAMIC_OFF}</button>
              </div>
            </div>
          </div>

          <div class="controls-guide">
            <p class="controls-guide-title">${TEXTS.CONTROLS_TITLE}</p>
            <ul>
              <li>${TEXTS.CONTROL_PC_MOVE}</li>
              <li>${TEXTS.CONTROL_PC_SHOOT}</li>
              <li>${TEXTS.CONTROL_MOUSE_DRAW}</li>
              <li>${TEXTS.CONTROL_TOUCH}</li>
            </ul>
          </div>

          <div class="card-actions">
            <button type="button" id="btn-start-game" class="btn-primary">▶ ${TEXTS.BTN_START}</button>
          </div>
        </div>
      </div>
    `;
    this.root.appendChild(this.titleOverlayEl);

    // 7. Round Result Banner (PawaSaka slanted arcade telop banner!)
    this.roundResultWrapEl = document.createElement('div');
    this.roundResultWrapEl.className = 'round-result-wrap hidden';
    this.roundResultWrapEl.innerHTML = `
      <div id="round-result-card" class="round-result-card">
        <h2 id="round-result-headline" class="arcade-telop result-headline"></h2>
        <p id="round-result-sub" class="result-sub"></p>
        <div class="card-actions">
          <button type="button" id="btn-next-round" class="btn-primary"></button>
        </div>
      </div>
    `;
    this.root.appendChild(this.roundResultWrapEl);

    // 8. Final 10-Challenge Result Screen
    this.finalOverlayEl = document.createElement('section');
    this.finalOverlayEl.className = 'overlay-backdrop hidden';
    this.finalOverlayEl.innerHTML = `
      <div class="card card-arcade">
        <div class="title-stripe-banner final-stripe-banner">
          <div id="final-badge-emoji" class="final-badge-emoji"></div>
          <p class="final-header">${TEXTS.FINAL_HEADER}</p>
          <div id="final-score-big" class="final-score-big"></div>
        </div>

        <div class="card-body">
          <div id="final-pips-row" class="final-pips-row"></div>

          <div class="title-award-box">
            <div class="title-award-label">${TEXTS.FINAL_TITLE_LABEL}</div>
            <h2 id="final-title-name" class="arcade-telop title-award-name"></h2>
            <div id="final-stars" class="title-award-stars"></div>
            <p id="final-comment" class="title-award-comment"></p>
          </div>

          <div id="final-setting-summary" class="final-setting-summary"></div>

          <div class="card-actions">
            <button type="button" id="btn-play-again" class="btn-primary">⚽ ${TEXTS.BTN_PLAY_AGAIN}</button>
            <button type="button" id="btn-change-settings" class="btn-secondary">⚙ ${TEXTS.BTN_CHANGE_SETTINGS}</button>
          </div>
        </div>
      </div>
    `;
    this.root.appendChild(this.finalOverlayEl);

    // 9. In-Game Settings Modal
    this.settingsModalEl = document.createElement('section');
    this.settingsModalEl.className = 'overlay-backdrop hidden';
    this.settingsModalEl.innerHTML = `
      <div class="card card-arcade">
        <div class="title-stripe-banner modal-stripe-banner">
          <h2 class="arcade-modal-heading">⚙ ${TEXTS.SETTINGS_HEADER}</h2>
        </div>
        <div class="card-body">
          <div class="settings-panel">
            <div class="setting-block">
              <div class="setting-label-row">
                <span class="setting-label">${TEXTS.LABEL_ENEMY_COUNT}</span>
                <span class="setting-note">${TEXTS.LABEL_ENEMY_COUNT_NOTE}</span>
              </div>
              <div id="modal-enemy-count" class="enemy-count-grid">
                ${[1, 2, 3, 4, 5]
                  .map(
                    (n) =>
                      `<button type="button" class="count-pill" data-count="${n}">${n}${TEXTS.UNIT_PEOPLE}</button>`
                  )
                  .join('')}
              </div>
            </div>

            <div class="setting-block">
              <div class="setting-label-row">
                <span class="setting-label">${TEXTS.LABEL_ENEMY_SPEED}</span>
                <span id="modal-speed-readout" class="speed-readout"></span>
              </div>
              <input
                id="modal-speed-slider"
                class="speed-slider"
                type="range"
                min="50"
                max="130"
                step="5"
                value="75"
                aria-label="${TEXTS.LABEL_ENEMY_SPEED}"
              />
              <div id="modal-speed-presets" class="speed-presets">
                ${TEXTS.SPEED_PRESETS.map(
                  (p) =>
                    `<button type="button" class="preset-pill" data-speed="${p.percent}">${p.label}（${p.percent}%）</button>`
                ).join('')}
              </div>
            </div>

            <div class="setting-block">
              <div class="setting-label-row">
                <span class="setting-label">${TEXTS.LABEL_CAMERA_WORK}</span>
              </div>
              <div id="modal-camera-mode" class="camera-toggle-grid">
                <button type="button" class="preset-pill" data-camera="dynamic">${TEXTS.CAMERA_DYNAMIC_ON}</button>
                <button type="button" class="preset-pill" data-camera="fixed">${TEXTS.CAMERA_DYNAMIC_OFF}</button>
              </div>
            </div>
          </div>

          <div class="card-actions">
            <button type="button" id="btn-modal-restart" class="btn-primary">${TEXTS.BTN_APPLY_AND_RESTART}</button>
            <button type="button" id="btn-modal-close" class="btn-secondary">${TEXTS.BTN_CLOSE}</button>
          </div>
        </div>
      </div>
    `;
    this.root.appendChild(this.settingsModalEl);

    // Query & wire up elements
    this.hudRoundTextEl = this.root.querySelector('#hud-round-text')!;
    this.hudPipsEl = this.root.querySelector('#hud-pips')!;
    this.hudGoalCountEl = this.root.querySelector('#hud-goal-count')!;
    this.hudMetaEl = this.root.querySelector('#hud-meta-pill')!;
    this.btnSoundEl = this.root.querySelector('#btn-sound-toggle')!;
    this.flashTelopTextEl = this.root.querySelector('#flash-telop-text')!;
    this.cutInLanePillEl = this.root.querySelector('#cutin-lane-pill')!;

    this.btnClearRouteReadyEl = this.root.querySelector('#btn-clear-route-ready')!;
    this.btnClearRoutePausedEl = this.root.querySelector('#btn-clear-route-paused')!;
    this.joystickAreaEl = this.root.querySelector('#joystick-area')!;
    this.joystickBaseEl = this.root.querySelector('#joystick-base')!;
    this.joystickKnobEl = this.root.querySelector('#joystick-knob')!;
    this.btnStopPlayEl = this.root.querySelector('#btn-stop-play')!;
    this.btnShootCircleEl = this.root.querySelector('#btn-shoot-circle')!;
    this.btnShootCompactEl = this.root.querySelector('#btn-shoot-compact')!;
    this.btnClearRoutePlayEl = this.root.querySelector('#btn-clear-route-play')!;

    this.titleCountBtns = Array.from(this.root.querySelectorAll('#title-enemy-count .count-pill'));
    this.titleSpeedSliderEl = this.root.querySelector('#title-speed-slider')!;
    this.titleSpeedReadoutEl = this.root.querySelector('#title-speed-readout')!;
    this.titlePresetBtns = Array.from(this.root.querySelectorAll('#title-speed-presets .preset-pill'));
    this.titleCameraBtns = Array.from(this.root.querySelectorAll('#title-camera-mode .preset-pill'));

    this.roundResultCardEl = this.root.querySelector('#round-result-card')!;
    this.roundHeadlineEl = this.root.querySelector('#round-result-headline')!;
    this.roundSubEl = this.root.querySelector('#round-result-sub')!;
    this.btnNextRoundEl = this.root.querySelector('#btn-next-round')!;

    this.finalBadgeEl = this.root.querySelector('#final-badge-emoji')!;
    this.finalScoreEl = this.root.querySelector('#final-score-big')!;
    this.finalPipsEl = this.root.querySelector('#final-pips-row')!;
    this.finalTitleNameEl = this.root.querySelector('#final-title-name')!;
    this.finalStarsEl = this.root.querySelector('#final-stars')!;
    this.finalCommentEl = this.root.querySelector('#final-comment')!;
    this.finalSummaryEl = this.root.querySelector('#final-setting-summary')!;

    this.modalCountBtns = Array.from(this.root.querySelectorAll('#modal-enemy-count .count-pill'));
    this.modalSpeedSliderEl = this.root.querySelector('#modal-speed-slider')!;
    this.modalSpeedReadoutEl = this.root.querySelector('#modal-speed-readout')!;
    this.modalPresetBtns = Array.from(this.root.querySelectorAll('#modal-speed-presets .preset-pill'));
    this.modalCameraBtns = Array.from(this.root.querySelectorAll('#modal-camera-mode .preset-pill'));

    this.bindEvents();
  }

  private bindEvents(): void {
    const blurActive = () => {
      (document.activeElement as HTMLElement | null)?.blur();
    };

    // Title screen settings (update live!)
    this.titleCountBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.actions.onSettingsChange({ enemyCount: Number(btn.dataset.count) });
      });
    });

    this.titleSpeedSliderEl.addEventListener('input', () => {
      this.actions.onSettingsChange({ enemySpeedPercent: Number(this.titleSpeedSliderEl.value) });
    });

    this.titlePresetBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.actions.onSettingsChange({ enemySpeedPercent: Number(btn.dataset.speed) });
      });
    });

    this.titleCameraBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.actions.onSettingsChange({ cameraDynamicZoom: btn.dataset.camera === 'dynamic' });
      });
    });

    this.root.querySelector('#btn-start-game')!.addEventListener('click', () => {
      blurActive();
      this.actions.onStart();
    });

    // Cut-in decision buttons
    this.root.querySelector('#btn-cutin-shoot')!.addEventListener('click', () => {
      blurActive();
      this.actions.onCutInShoot();
    });

    this.root.querySelector('#btn-cutin-wait')!.addEventListener('click', () => {
      blurActive();
      this.actions.onCutInWait();
    });

    // Ready, Paused, & Play actions
    this.root.querySelector('#btn-kickoff')!.addEventListener('click', () => {
      blurActive();
      this.actions.onKickoff();
    });

    this.btnStopPlayEl.addEventListener('click', () => {
      blurActive();
      this.actions.onPause();
    });

    this.root.querySelector('#btn-resume-play')!.addEventListener('click', () => {
      blurActive();
      this.actions.onResume();
    });

    this.btnClearRouteReadyEl.addEventListener('click', () => {
      blurActive();
      this.actions.onClearRoute();
    });

    this.btnClearRoutePausedEl.addEventListener('click', () => {
      blurActive();
      this.actions.onClearRoute();
    });

    this.btnClearRoutePlayEl.addEventListener('click', () => {
      blurActive();
      this.actions.onClearRoute();
    });

    this.btnShootCompactEl.addEventListener('click', () => {
      blurActive();
      this.actions.onShoot();
    });

    // Round result & Final result actions
    this.btnNextRoundEl.addEventListener('click', () => {
      blurActive();
      this.actions.onNextRound();
    });

    this.root.querySelector('#btn-play-again')!.addEventListener('click', () => {
      blurActive();
      this.actions.onPlayAgain();
    });

    this.root.querySelector('#btn-change-settings')!.addEventListener('click', () => {
      blurActive();
      this.actions.onOpenTitle();
    });

    // HUD buttons
    this.btnSoundEl.addEventListener('click', () => {
      blurActive();
      if (!this.lastSnapshot) return;
      this.actions.onSettingsChange({ soundEnabled: !this.lastSnapshot.settings.soundEnabled });
    });

    this.root.querySelector('#btn-open-settings')!.addEventListener('click', () => {
      blurActive();
      if (!this.lastSnapshot) return;
      this.modalDraft = { ...this.lastSnapshot.settings };
      this.settingsModalOpen = true;
      this.render(this.lastSnapshot);
    });

    // Settings modal controls
    this.modalCountBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.modalDraft.enemyCount = Number(btn.dataset.count);
        if (this.lastSnapshot) this.render(this.lastSnapshot);
      });
    });

    this.modalSpeedSliderEl.addEventListener('input', () => {
      this.modalDraft.enemySpeedPercent = Number(this.modalSpeedSliderEl.value);
      if (this.lastSnapshot) this.render(this.lastSnapshot);
    });

    this.modalPresetBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.modalDraft.enemySpeedPercent = Number(btn.dataset.speed);
        if (this.lastSnapshot) this.render(this.lastSnapshot);
      });
    });

    this.modalCameraBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.modalDraft.cameraDynamicZoom = btn.dataset.camera === 'dynamic';
        if (this.lastSnapshot) this.render(this.lastSnapshot);
      });
    });

    this.root.querySelector('#btn-modal-restart')!.addEventListener('click', () => {
      blurActive();
      this.settingsModalOpen = false;
      this.actions.onSettingsChange({ ...this.modalDraft }, true);
    });

    this.root.querySelector('#btn-modal-close')!.addEventListener('click', () => {
      blurActive();
      this.settingsModalOpen = false;
      if (this.lastSnapshot) {
        this.actions.onSettingsChange({
          enemySpeedPercent: this.modalDraft.enemySpeedPercent,
          enemyCount: this.modalDraft.enemyCount,
          cameraDynamicZoom: this.modalDraft.cameraDynamicZoom,
        });
      }
    });
  }
}
