import type { EngineSnapshot, FlashTelopEvent } from '../game/GameEngine';
import type { GamePhase, GameSettings } from '../game/types';
import { describeRelativeSpeed, TEXTS } from '../game/texts';
import { getTitleForScore } from '../game/titles';
import { charImg, charUrl as charUrlOf, pickOutcomeCutin, preloadCharImages } from '../assets/charImages';
import type { CharKey, OutcomeSide } from '../assets/charImages';
import { settingsBlocksMarkup, titleScreenMarkup } from './menuMarkup';

export interface UIActions {
  onStart: () => void;
  onKickoff: () => void;
  onPause: () => void;
  onResume: () => void;
  onCutInShoot: () => void;
  onCutInWait: () => void;
  onCutInPass: () => void;
  onPass: () => void;
  onClearRoute: () => void;
  onShoot: () => void;
  onNextRound: () => void;
  onWatchReplay: () => void;
  onReplayPlay: () => void;
  onReplayStop: () => void;
  onReplayNext: () => void;
  onPlayAgain: () => void;
  onOpenTitle: () => void;
  onSettingsChange: (partial: Partial<GameSettings>, restartSession?: boolean) => void;
}

const GOAL_SPARKLE_SVG = `
  <svg class="goal-sparkle-svg" viewBox="0 0 100 100" aria-hidden="true">
    <polygon
      points="50,4 58,36 92,16 66,44 96,56 64,58 84,88 54,66 44,96 42,64 12,80 36,54 4,44 38,42 18,14 46,36"
      fill="#ffcb05"
      stroke="#071436"
      stroke-width="3.5"
      stroke-linejoin="round"
    />
    <polygon
      points="50,18 55,41 76,28 60,46 80,53 59,54 70,74 52,60 46,79 45,58 26,68 41,52 22,46 42,45 31,26 48,41"
      fill="#ffffff"
    />
  </svg>
`;

const KICKOFF_LINES_SVG = `
  <svg class="telop-lines-svg telop-lines-kickoff" viewBox="0 0 360 36" preserveAspectRatio="none" aria-hidden="true">
    <polygon points="8,14 352,2 344,14 0,18" fill="#00e5ff" stroke="#071436" stroke-width="2" stroke-linejoin="round" />
    <polygon points="96,30 336,20 328,31 88,34" fill="#00e5ff" stroke="#071436" stroke-width="2" stroke-linejoin="round" />
  </svg>
`;

const SHOOT_STREAK_SVG = `
  <svg class="telop-lines-svg telop-lines-shoot" viewBox="0 0 380 44" preserveAspectRatio="none" aria-hidden="true">
    <polygon points="4,40 240,8 228,22 376,6 206,36 220,20" fill="#00e5ff" stroke="#071436" stroke-width="2" stroke-linejoin="round" />
  </svg>
`;

/**
 * Manages all HTML UI overlays strictly in Japanese Hiragana & Katakana
 * aligned to the 17 reference images:
 * - Navy / white / electric-cyan / golden-yellow design system
 * - 2-stage top-left shoot cut-in leaving the central live pitch unobstructed
 * - 4 exact floating telops (キックオフ！ / シュート！ / ゴール！ / ストップちゅう)
 * - Compact HUD with responsive de-prioritization on narrow smartphones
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
    allyEnabled: true,
  };
  private lastSnapshot: EngineSnapshot | null = null;
  private lastFlashTelopId = 0;
  private flashHideTimer: number | null = null;
  private cutInStageTimer: number | null = null;

  // Cached DOM references
  private topHudEl!: HTMLElement;
  private hudRoundTextEl!: HTMLElement;
  private hudPipsEl!: HTMLElement;
  private hudGoalCountEl!: HTMLElement;
  private hudMetaEl!: HTMLElement;
  private soundBtns: HTMLButtonElement[] = [];

  private sideLeftEl!: HTMLElement;
  private sideRightEl!: HTMLElement;
  private spRoundNowEl!: HTMLElement;
  private spRoundTotalEl!: HTMLElement;
  private spPipsEl!: HTMLElement;
  private spGoalCountEl!: HTMLElement;
  private spEnemyCountEl!: HTMLElement;
  private spGaugeFillEl!: HTMLElement;
  private spSpeedValEl!: HTMLElement;

  private menuHintEl!: HTMLElement;
  private rrCharEl!: HTMLImageElement;
  private finalCharLeftEl!: HTMLImageElement;
  private finalCharRightEl!: HTMLImageElement;
  private lastPhase: GamePhase | null = null;
  private pausedBadgeWrapEl!: HTMLElement;
  private pausedBadgeTextEl!: HTMLElement;
  private btnResumeEl!: HTMLButtonElement;

  private flashTelopWrapEl!: HTMLElement;
  private flashTelopContentEl!: HTMLElement;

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
  private btnPassCompactEl!: HTMLButtonElement;
  private btnPassCircleEl!: HTMLButtonElement;
  private centerPassWrapEl!: HTMLElement;
  private keepTimerSecEl!: HTMLElement;
  private keepTimerFillEl!: HTMLElement;
  private keepTimerEl!: HTMLElement;
  private btnPassCenterEl!: HTMLButtonElement;
  private btnCutInPassEl!: HTMLButtonElement;
  private btnClearRoutePlayEl!: HTMLButtonElement;

  private titleOverlayEl!: HTMLElement;
  private titleCountBtns: HTMLButtonElement[] = [];
  private titleSpeedSliderEl!: HTMLInputElement;
  private titleSpeedReadoutEl!: HTMLElement;
  private titlePresetBtns: HTMLButtonElement[] = [];
  private titleCameraBtns: HTMLButtonElement[] = [];
  private titleAllyBtns: HTMLButtonElement[] = [];

  private roundResultWrapEl!: HTMLElement;
  private roundResultCardEl!: HTMLElement;
  private roundGoalTelopEl!: HTMLElement;
  private roundHeadlineEl!: HTMLElement;
  private roundSubEl!: HTMLElement;
  private btnNextRoundEl!: HTMLButtonElement;
  private btnWatchReplayEl!: HTMLButtonElement;

  private replayBadgeWrapEl!: HTMLElement;
  private replayDockEl!: HTMLElement;
  private replayProgressFillEl!: HTMLElement;
  private btnReplayPlayEl!: HTMLButtonElement;
  private btnReplayStopEl!: HTMLButtonElement;
  private btnReplayNextEl!: HTMLButtonElement;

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
  private modalAllyBtns: HTMLButtonElement[] = [];

  constructor(root: HTMLElement, actions: UIActions) {
    this.root = root;
    this.actions = actions;
    preloadCharImages();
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

  /** Countdown shown above the big pass button while the teammate holds the ball (null = nothing). */
  public setAllyTimer(remainingSec: number | null): void {
    if (remainingSec === null) return;
    const total = 3;
    this.keepTimerSecEl.textContent = remainingSec.toFixed(1);
    this.keepTimerFillEl.style.width = `${Math.max(0, Math.min(1, remainingSec / total)) * 100}%`;
    this.keepTimerEl.classList.toggle('is-urgent', remainingSec < 1);
  }

  /** Replay position 0..1 (null = replay closed). */
  public setReplayProgress(fraction: number | null): void {
    if (fraction === null) return;
    this.replayProgressFillEl.style.width = `${Math.max(0, Math.min(1, fraction)) * 100}%`;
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
      ballMode,
      passLaneOpen,
      passPending,
      replayAvailable,
      replayPlaying,
      replayEnded,
    } = snapshot;

    // 1. Top Compact HUD (de-prioritizes history pips & enemy details on small phones)
    const showHud = phase !== 'TITLE';
    this.topHudEl.classList.toggle('hidden', !showHud);
    this.topHudEl.classList.toggle('during-cutin', phase === 'SHOOT_CUTIN');
    if (showHud) {
      const displayRound = Math.min(totalRounds, roundIndex + 1);
      this.hudRoundTextEl.textContent = `${TEXTS.HUD_CHALLENGE_PREFIX} ${displayRound}/${totalRounds}`;
      const goals = records.filter((r) => r.success).length;
      this.hudGoalCountEl.textContent = `${TEXTS.HUD_GOALS_LABEL} ${goals}`;
      this.hudMetaEl.textContent = `${TEXTS.HUD_ENEMIES_PREFIX} ${settings.enemyCount}${TEXTS.UNIT_PEOPLE} ・ ${TEXTS.HUD_SPEED_PREFIX} ${settings.enemySpeedPercent}%`;
      const soundLabel = settings.soundEnabled ? `🔊 ${TEXTS.BTN_SOUND_ON}` : `🔇 ${TEXTS.BTN_SOUND_OFF}`;
      this.soundBtns.forEach((btn) => {
        btn.textContent = soundLabel;
        btn.classList.toggle('is-muted', !settings.soundEnabled);
      });
      this.renderPips(this.hudPipsEl, totalRounds, records, phase === 'FINAL_RESULT' ? -1 : roundIndex);

      // Big side panels (shown instead of the compact banner on wide screens via CSS)
      this.spRoundNowEl.textContent = String(displayRound);
      this.spRoundTotalEl.textContent = `/${totalRounds}`;
      this.spGoalCountEl.textContent = String(goals);
      this.spEnemyCountEl.textContent = String(settings.enemyCount);
      this.spSpeedValEl.textContent = `${settings.enemySpeedPercent}%`;
      this.spGaugeFillEl.style.width = `${Math.round(((settings.enemySpeedPercent - 50) / 80) * 100)}%`;
      this.renderPips(this.spPipsEl, totalRounds, records, phase === 'FINAL_RESULT' ? -1 : roundIndex);
    }
    const showPanels = showHud && phase !== 'FINAL_RESULT';
    this.sideLeftEl.classList.toggle('hidden', !showPanels);
    this.sideRightEl.classList.toggle('hidden', !showPanels);
    this.sideLeftEl.classList.toggle('during-cutin', phase === 'SHOOT_CUTIN');
    this.topHudEl.classList.toggle('hidden', !showHud || phase === 'FINAL_RESULT');

    // Calm horizontal "ストップちゅう ||" pill fixed quietly at top-left edge (NO blinking!)
    this.pausedBadgeWrapEl.classList.toggle('hidden', phase !== 'PAUSED');

    // Flash action telops ("キックオフ！" / "シュート！" / "ゴール！") — NO dark backing plate!
    if (flashTelop && flashTelop.id !== this.lastFlashTelopId) {
      this.lastFlashTelopId = flashTelop.id;
      if (flashTelop.tone !== 'goal') {
        this.showFlashTelop(flashTelop);
      } else {
        // Goal telop is rendered natively inside the goal banner so there is no overlap
        this.hideFlashTelop();
      }
    } else if (phase === 'TITLE' || phase === 'READY' || phase === 'PAUSED' || phase === 'SHOOT_CUTIN') {
      this.hideFlashTelop();
    }

    // 2. Two-Stage Pre-Shot Cut-In Overlay (Top-Left Portrait + Open Central Pitch + Equal Bottom Choices)
    const showCutIn = phase === 'SHOOT_CUTIN';
    const wasCutInHidden = this.shootCutInEl.classList.contains('hidden');
    this.shootCutInEl.classList.toggle('hidden', !showCutIn);
    if (showCutIn) {
      this.cutInLanePillEl.textContent = cutInLaneBlocked
        ? TEXTS.CUTIN_LANE_BLOCKED
        : TEXTS.CUTIN_LANE_CLEAR;
      this.cutInLanePillEl.classList.toggle('is-blocked', cutInLaneBlocked);
      this.cutInLanePillEl.classList.toggle('is-clear', !cutInLaneBlocked);
      // A blocked lane can still be tried, but the enemy on the line will take the ball
      this.btnCutInPassEl.classList.toggle('hidden', !settings.allyEnabled);
      this.shootCutInEl.classList.toggle('no-pass', !settings.allyEnabled);
      this.btnCutInPassEl.classList.toggle('is-risky', !passLaneOpen);
      (this.btnCutInPassEl.querySelector('.btn-cutin-inner') as HTMLElement).textContent = passLaneOpen
        ? TEXTS.CUTIN_BTN_PASS
        : TEXTS.CUTIN_BTN_PASS_RISKY;

      if (wasCutInHidden) {
        if (this.cutInStageTimer !== null) {
          window.clearTimeout(this.cutInStageTimer);
        }
        this.shootCutInEl.classList.remove('stage-entry', 'stage-ready');
        void this.shootCutInEl.offsetWidth;
        // Stage 1: rapid 0.28s slam-in from left with diagonal navy/cyan slash & "シュートチャンス！"
        this.shootCutInEl.classList.add('stage-entry');
        // Stage 2: settle cleanly into top-left + bottom 2-choice waiting (unlimited time)
        this.cutInStageTimer = window.setTimeout(() => {
          this.shootCutInEl.classList.add('stage-ready');
          this.cutInStageTimer = null;
        }, 300);
      }
    } else if (!wasCutInHidden) {
      if (this.cutInStageTimer !== null) {
        window.clearTimeout(this.cutInStageTimer);
        this.cutInStageTimer = null;
      }
      this.shootCutInEl.classList.remove('stage-entry', 'stage-ready');
    }

    // 3. Single-action concise hint pill
    const showHint = phase === 'READY' || phase === 'PLAYING' || phase === 'PAUSED';
    this.hintStripWrapEl.classList.toggle('hidden', !showHint);
    if (phase === 'READY') {
      if (hasRoute) {
        this.hintStripEl.textContent = TEXTS.READY_ROUTE_SET;
        this.hintStripEl.classList.add('route-ready');
      } else {
        this.hintStripEl.textContent = isTouchLayout ? TEXTS.READY_HINT_TOUCH : TEXTS.READY_HINT_PC;
        this.hintStripEl.classList.remove('route-ready');
      }
    } else if (phase === 'PAUSED') {
      if (hasRoute) {
        this.hintStripEl.textContent = passPending ? TEXTS.PAUSED_HINT_PASS_SET : TEXTS.PAUSED_HINT_ROUTE_SET;
        this.hintStripEl.classList.add('route-ready');
      } else {
        this.hintStripEl.textContent = passPending ? TEXTS.PAUSED_HINT_PASS_EMPTY : TEXTS.PAUSED_HINT_EMPTY;
        this.hintStripEl.classList.remove('route-ready');
      }
    } else if (phase === 'PLAYING' && ballMode === 'ALLY') {
      this.hintStripEl.classList.add('route-ready');
      this.hintStripEl.textContent = isTouchLayout ? TEXTS.PLAYING_HINT_ALLY_BALL_TOUCH : TEXTS.PLAYING_HINT_ALLY_BALL;
    } else if (phase === 'PLAYING' && (ballMode === 'PASS_TO_ALLY' || ballMode === 'PASS_TO_PLAYER')) {
      this.hintStripEl.classList.add('route-ready');
      this.hintStripEl.textContent = TEXTS.PLAYING_HINT_PASSING;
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

    // 5. Paused action bar (Clear Line + Resume from current spot). After choosing "パスを だす" the
    //    resume button becomes "パスを だして つづける" (pass and run along the drawn line together).
    this.btnResumeEl.textContent = passPending ? `➜ ${TEXTS.BTN_PASS_AND_GO}` : `▶ ${TEXTS.BTN_RESUME}`;
    this.btnResumeEl.classList.toggle('is-pass', passPending);
    this.pausedBadgeTextEl.textContent = passPending ? TEXTS.PAUSED_BADGE_PASS : TEXTS.PAUSED_BADGE;
    this.pausedBarEl.classList.toggle('hidden', phase !== 'PAUSED');
    this.btnClearRoutePausedEl.classList.toggle('hidden', !hasRoute);

    // 6. Playing controls (Mobile stick + stop + shoot / Desktop stop + shoot)
    const showPlayControls = phase === 'PLAYING';
    this.playControlsEl.classList.toggle('hidden', !showPlayControls);
    if (showPlayControls) {
      this.joystickAreaEl.classList.toggle('hidden', !isTouchLayout);
      const playerHasBall = ballMode === 'PLAYER';
      this.btnShootCircleEl.classList.toggle('hidden', !isTouchLayout || !playerHasBall); // only the player shoots
      this.btnShootCompactEl.classList.toggle('hidden', isTouchLayout || !playerHasBall);
      const canPass = ballMode === 'PLAYER' || ballMode === 'ALLY'; // not while a pass is in flight
      const risky = canPass && !passLaneOpen;
      const allyOn = settings.allyEnabled;
      const allyHasBall = ballMode === 'ALLY';
      this.btnPassCircleEl.classList.toggle('hidden', !allyOn || !isTouchLayout || allyHasBall);
      this.btnPassCompactEl.classList.toggle('hidden', !allyOn || isTouchLayout || allyHasBall);
      [this.btnPassCircleEl, this.btnPassCompactEl].forEach((btn) => {
        btn.disabled = !canPass;
        btn.classList.toggle('is-blocked', !canPass);
        btn.classList.toggle('is-risky', risky);
      });
      this.btnClearRoutePlayEl.classList.toggle('hidden', !hasRoute);
      this.btnStopPlayEl.classList.remove('hidden');
    }

    // 6b. Big centre pass button while the teammate has the ball
    const showCenterPass = phase === 'PLAYING' && ballMode === 'ALLY' && settings.allyEnabled;
    this.centerPassWrapEl.classList.toggle('hidden', !showCenterPass);
    this.btnPassCenterEl.classList.toggle('is-risky', !passLaneOpen);

    // 7. Title overlay
    this.titleOverlayEl.classList.toggle('hidden', phase !== 'TITLE');
    if (phase === 'TITLE') {
      this.syncSettingsControls(
        settings,
        this.titleCountBtns,
        this.titleSpeedSliderEl,
        this.titleSpeedReadoutEl,
        this.titlePresetBtns,
        this.titleCameraBtns,
        this.titleAllyBtns
      );
    }

    // 8. Round result: character cut-in at the centre (blue = goal, red = defender, yellow = keeper)
    const enteringResult = phase === 'ROUND_RESULT' && this.lastPhase !== 'ROUND_RESULT';
    this.roundResultWrapEl.classList.toggle('hidden', phase !== 'ROUND_RESULT');
    if (phase === 'ROUND_RESULT' && lastOutcome) {
      const copy = TEXTS.OUTCOMES[lastOutcome];
      this.roundResultCardEl.classList.toggle('is-goal', copy.isSuccess);
      this.roundResultCardEl.classList.toggle('is-fail', !copy.isSuccess);
      this.roundGoalTelopEl.classList.toggle('hidden', !copy.isSuccess);
      this.roundHeadlineEl.classList.toggle('hidden', copy.isSuccess);
      this.roundHeadlineEl.textContent = copy.headline;
      this.roundHeadlineEl.classList.toggle('is-long', copy.headline.length > 7);
      this.roundSubEl.textContent = copy.sub;
      this.btnNextRoundEl.textContent =
        roundIndex + 1 >= totalRounds ? TEXTS.BTN_SEE_RESULT : TEXTS.BTN_NEXT_ROUND;
      this.btnWatchReplayEl.classList.toggle('hidden', !replayAvailable);
      if (enteringResult) {
        this.playResultCutin(lastOutcome);
      }
    } else {
      this.roundResultWrapEl.classList.remove('play');
    }

    // 8b. Replay screen: "リプレイ" badge + さいせい / ストップ / つぎの チャレンジへ
    const replaying = phase === 'REPLAY';
    this.replayBadgeWrapEl.classList.toggle('hidden', !replaying);
    this.replayDockEl.classList.toggle('hidden', !replaying);
    if (replaying) {
      this.btnReplayPlayEl.textContent = replayEnded ? `↺ ${TEXTS.BTN_REPLAY_AGAIN}` : `▶ ${TEXTS.BTN_REPLAY_PLAY}`;
      this.btnReplayPlayEl.disabled = replayPlaying;
      this.btnReplayPlayEl.classList.toggle('is-inactive', replayPlaying);
      this.btnReplayStopEl.disabled = !replayPlaying;
      this.btnReplayStopEl.classList.toggle('is-inactive', !replayPlaying);
      this.btnReplayNextEl.textContent =
        roundIndex + 1 >= totalRounds ? TEXTS.BTN_SEE_RESULT : `${TEXTS.BTN_NEXT_ROUND} ▶`;
      this.replayBadgeWrapEl.classList.toggle('is-stopped', !replayPlaying);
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
      const [left, right] = this.finalCharsForScore(goals);
      this.finalCharLeftEl.src = charUrlOf(left);
      this.finalCharRightEl.src = charUrlOf(right);
    }
    this.lastPhase = phase;

    // 10. In-game settings modal
    this.settingsModalEl.classList.toggle('hidden', !this.settingsModalOpen);
    if (this.settingsModalOpen) {
      this.syncSettingsControls(
        this.modalDraft,
        this.modalCountBtns,
        this.modalSpeedSliderEl,
        this.modalSpeedReadoutEl,
        this.modalPresetBtns,
        this.modalCameraBtns,
        this.modalAllyBtns
      );
    }
  }

  /** Restarts the centre cut-in animation with a freshly chosen illustration. */
  private playResultCutin(outcome: NonNullable<EngineSnapshot['lastOutcome']>): void {
    const pick = pickOutcomeCutin(outcome);
    this.rrCharEl.src = charUrlOf(pick.char);
    const sides: OutcomeSide[] = ['goal', 'red', 'yellow', 'miss'];
    sides.forEach((side) => this.roundResultWrapEl.classList.toggle(`side-${side}`, side === pick.side));
    this.roundResultWrapEl.classList.remove('play');
    void this.roundResultWrapEl.offsetWidth;
    this.roundResultWrapEl.classList.add('play');
  }

  private finalCharsForScore(goals: number): [CharKey, CharKey] {
    if (goals >= 7) return ['blue_celebrate', 'gk_proud'];
    if (goals >= 4) return ['blue_ball_wave', 'red_run'];
    return ['blue_pull', 'red_bow'];
  }

  private showFlashTelop(ev: FlashTelopEvent): void {
    if (this.flashHideTimer !== null) {
      window.clearTimeout(this.flashHideTimer);
    }
    const isKickoff = ev.tone === 'kickoff';
    const linesSvg = isKickoff ? KICKOFF_LINES_SVG : SHOOT_STREAK_SVG;
    this.flashTelopContentEl.innerHTML = `
      <div class="telop-word">${ev.text}</div>
      ${linesSvg}
    `;

    this.flashTelopWrapEl.classList.remove('hidden', 'tone-kickoff', 'tone-shoot', 'active');
    this.flashTelopWrapEl.classList.add(isKickoff ? 'tone-kickoff' : 'tone-shoot');
    void this.flashTelopWrapEl.offsetWidth;
    this.flashTelopWrapEl.classList.add('active');

    // Kickoff exits cleanly in ~0.55s; Shoot flashes crisply at impact (~0.68s)
    const durationMs = isKickoff ? 580 : 680;
    this.flashHideTimer = window.setTimeout(() => {
      this.hideFlashTelop();
    }, durationMs);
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
    cameraBtns: HTMLButtonElement[],
    allyBtns: HTMLButtonElement[]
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
    allyBtns.forEach((btn) => {
      btn.classList.toggle('active', (btn.dataset.ally === 'on') === settings.allyEnabled);
    });
  }

  private buildDOM(): void {
    // --- Top section wrapper (Compact HUD + Calm Edge Stop Badge) ---
    const topStack = document.createElement('div');
    topStack.className = 'top-stack';

    // 1. Top Compact HUD (Left: Challenge & Goal Score, Right: Sound & Settings)
    this.topHudEl = document.createElement('header');
    this.topHudEl.className = 'top-hud hidden';
    this.topHudEl.innerHTML = `
      <div class="hud-group hud-left">
        <span id="hud-round-text" class="hud-round-text"></span>
        <div id="hud-pips" class="hud-pips" aria-label="10かいの きろく"></div>
        <span id="hud-goal-count" class="hud-goal-count"></span>
      </div>
      <div class="hud-group hud-right">
        <span id="hud-meta-pill" class="hud-meta-pill"></span>
        <button type="button" id="btn-sound-toggle" class="hud-btn js-sound-toggle"></button>
        <button type="button" id="btn-open-settings" class="hud-btn js-open-settings">⚙ ${TEXTS.BTN_SETTINGS_SHORT}</button>
      </div>
    `;
    topStack.appendChild(this.topHudEl);

    // Calm horizontal "ストップちゅう ||" pill anchored cleanly at top-left edge (matching ui/03_game_telop_style.webp!)
    this.pausedBadgeWrapEl = document.createElement('div');
    this.pausedBadgeWrapEl.className = 'paused-badge-wrap hidden';
    this.pausedBadgeWrapEl.innerHTML = `
      <div id="stop-telop-pill" class="stop-telop-pill" role="status">
        <span class="stop-telop-gloss" aria-hidden="true"></span>
        <span class="stop-telop-text">${TEXTS.PAUSED_BADGE}</span>
        <span class="stop-telop-bars" aria-hidden="true">
          <span class="stop-bar"></span>
          <span class="stop-bar"></span>
        </span>
      </div>
    `;
    topStack.appendChild(this.pausedBadgeWrapEl);

    // "リプレイ" pill (same calm style as "ストップちゅう", with a red dot)
    this.replayBadgeWrapEl = document.createElement('div');
    this.replayBadgeWrapEl.className = 'paused-badge-wrap replay-badge-wrap hidden';
    this.replayBadgeWrapEl.innerHTML = `
      <div class="stop-telop-pill replay-pill" role="status">
        <span class="stop-telop-gloss" aria-hidden="true"></span>
        <span class="replay-dot" aria-hidden="true"></span>
        <span class="stop-telop-text">${TEXTS.REPLAY_BADGE}</span>
      </div>
    `;
    topStack.appendChild(this.replayBadgeWrapEl);

    this.root.appendChild(topStack);

    // Big side panels beside the pitch (wide screens). They replace the small top banners.
    this.sideLeftEl = document.createElement('aside');
    this.sideLeftEl.className = 'side-panel side-left hidden';
    this.sideLeftEl.innerHTML = `
      <div class="sp-card sp-round">
        <div class="sp-chip">${TEXTS.HUD_CHALLENGE_PREFIX}</div>
        <div class="sp-round-num"><b id="sp-round-now">1</b><span id="sp-round-total">/10</span></div>
        <div id="sp-pips" class="sp-pips" aria-label="10かいの きろく"></div>
      </div>
      <div class="sp-card sp-goals">
        <div class="sp-chip is-gold">${TEXTS.PANEL_GOALS}</div>
        <div class="sp-goal-num"><span class="sp-ball" aria-hidden="true">⚽</span><b id="sp-goal-count">0</b></div>
      </div>
      <div class="sp-chars sp-chars-left" aria-hidden="true">${charImg('blue_ball_wave', 'sp-char')}</div>
    `;
    this.root.appendChild(this.sideLeftEl);

    this.sideRightEl = document.createElement('aside');
    this.sideRightEl.className = 'side-panel side-right hidden';
    this.sideRightEl.innerHTML = `
      <div class="sp-card sp-enemy">
        <div class="sp-chip is-red">${TEXTS.PANEL_ENEMY}</div>
        <div class="sp-enemy-num"><b id="sp-enemy-count">5</b><span>${TEXTS.UNIT_PEOPLE}</span><em>＋ ${TEXTS.TAG_GK}</em></div>
        <div class="sp-gauge">
          <span class="sp-gauge-label">${TEXTS.HUD_SPEED_PREFIX}</span>
          <div class="sp-gauge-bar"><i id="sp-gauge-fill"></i></div>
          <b id="sp-speed-val">75%</b>
        </div>
        <div class="sp-btn-row">
          <button type="button" class="pawa-btn js-sound-toggle"></button>
          <button type="button" class="pawa-btn js-open-settings">⚙ ${TEXTS.BTN_SETTINGS_SHORT}</button>
        </div>
      </div>
      <div class="sp-chars sp-chars-right" aria-hidden="true">${charImg('gk_spread', 'sp-char sp-char-back')}${charImg('red_arms', 'sp-char')}</div>
    `;
    this.root.appendChild(this.sideRightEl);

    // Floating Kickoff / Shoot telop (zero dark backing plate!)
    this.flashTelopWrapEl = document.createElement('div');
    this.flashTelopWrapEl.id = 'flash-telop-wrap';
    this.flashTelopWrapEl.className = 'flash-telop-wrap hidden';
    this.flashTelopWrapEl.innerHTML = `<div id="flash-telop-content" class="flash-telop-content"></div>`;
    this.root.appendChild(this.flashTelopWrapEl);

    // --- 2-Stage Shoot Cut-In Overlay (matching ui/02_shoot_decision_layout.webp!) ---
    this.shootCutInEl = document.createElement('section');
    this.shootCutInEl.id = 'shoot-cutin-overlay';
    this.shootCutInEl.className = 'shoot-cutin-overlay hidden';
    this.shootCutInEl.innerHTML = `
      <div class="cutin-top-left">
        <div class="cutin-wedge-bg" aria-hidden="true">
          <div class="cutin-wedge-cyan"></div>
          <div class="cutin-wedge-navy"></div>
          <div class="cutin-wedge-shards"></div>
        </div>
        <div class="cutin-portrait-frame">
          ${charImg('blue_shoot', 'cutin-portrait-img')}
        </div>
        <div class="cutin-ribbon">
          <span id="cutin-telop-text" class="cutin-ribbon-text">${TEXTS.CUTIN_TELOP}</span>
        </div>
      </div>

      <div class="cutin-bottom-dock">
        <div class="cutin-lane-row">
          <div id="cutin-lane-pill" class="cutin-lane-pill"></div>
        </div>
        <div class="cutin-choices">
          <button type="button" id="btn-cutin-shoot" class="btn-cutin-choice btn-cutin-shoot">
            <span class="btn-cutin-inner">${TEXTS.CUTIN_BTN_SHOOT}</span>
          </button>
          <button type="button" id="btn-cutin-pass" class="btn-cutin-choice btn-cutin-pass">
            <span class="btn-cutin-inner">${TEXTS.CUTIN_BTN_PASS}</span>
          </button>
          <button type="button" id="btn-cutin-wait" class="btn-cutin-choice btn-cutin-wait">
            <span class="btn-cutin-inner">${TEXTS.CUTIN_BTN_WAIT}</span>
          </button>
        </div>
      </div>
    `;
    this.root.appendChild(this.shootCutInEl);

    // --- Bottom section wrapper (Single-Action Hint + Ready bar + Paused bar + Playing controls) ---
    const bottomStack = document.createElement('div');
    bottomStack.className = 'bottom-stack';

    // 2. Single-action concise hint pill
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
          <button type="button" id="btn-pass-compact" class="btn-pass-compact hidden">➜ ${TEXTS.BTN_PASS}</button>
          <button type="button" id="btn-pass-circle" class="btn-pass-circle hidden">➜<span>${TEXTS.BTN_PASS}</span></button>
          <button type="button" id="btn-shoot-circle" class="btn-shoot-circle hidden">⚽<span>${TEXTS.BTN_SHOOT}</span></button>
          <button type="button" id="btn-shoot-compact" class="btn-shoot-compact hidden">⚽ ${TEXTS.BTN_SHOOT}</button>
        </div>
      </div>
    `;
    bottomStack.appendChild(this.playControlsEl);

    // 6. Replay controls: progress bar + さいせい / ストップ / つぎの チャレンジへ side by side
    this.replayDockEl = document.createElement('div');
    this.replayDockEl.className = 'replay-dock hidden';
    this.replayDockEl.innerHTML = `
      <div class="replay-progress" aria-hidden="true"><i id="replay-progress-fill"></i></div>
      <div class="ready-action-bar replay-bar">
        <button type="button" id="btn-replay-play" class="btn-resume btn-replay-play">▶ ${TEXTS.BTN_REPLAY_PLAY}</button>
        <button type="button" id="btn-replay-stop" class="btn-stop btn-replay-stop">■ ${TEXTS.BTN_REPLAY_STOP}</button>
        <button type="button" id="btn-replay-next" class="btn-primary btn-replay-next">${TEXTS.BTN_NEXT_ROUND} ▶</button>
      </div>
    `;
    bottomStack.appendChild(this.replayDockEl);

    this.root.appendChild(bottomStack);

    // Big pass button at the bottom centre: shown while the teammate holds the ball
    this.centerPassWrapEl = document.createElement('div');
    this.centerPassWrapEl.className = 'center-pass-wrap hidden';
    this.centerPassWrapEl.innerHTML = `
      <div id="keep-timer" class="keep-timer" role="timer">
        <div class="kt-label">${TEXTS.KEEP_TIMER_LABEL} <b id="kt-sec">3.0</b>${TEXTS.KEEP_TIMER_UNIT}</div>
        <div class="kt-bar"><i id="kt-fill"></i></div>
      </div>
      <button type="button" id="btn-pass-center" class="btn-pass-center">
        <span class="bpc-arrow" aria-hidden="true">➜</span>${TEXTS.BTN_PASS}
      </button>
    `;
    this.root.appendChild(this.centerPassWrapEl);

    // 6. Title / menu screen (Pawapuro-style: glossy blue UI, card options, characters at the sides)
    this.titleOverlayEl = document.createElement('section');
    this.titleOverlayEl.className = 'menu-screen';
    this.titleOverlayEl.innerHTML = titleScreenMarkup();
    this.root.appendChild(this.titleOverlayEl);

    // 7. Round result: a character cuts in at the centre (blue = goal, red = defender, yellow = keeper)
    this.roundResultWrapEl = document.createElement('div');
    this.roundResultWrapEl.className = 'round-result-wrap hidden';
    this.roundResultWrapEl.innerHTML = `
      <div class="rr-band" aria-hidden="true"></div>
      <div class="rr-rays" aria-hidden="true"></div>
      <div id="round-result-card" class="round-result-card">
        <div class="rr-char-wrap"><img id="rr-char" class="rr-char" alt="" draggable="false" /></div>
        <div class="rr-body">
          <div id="round-goal-telop" class="goal-telop-hero hidden" aria-label="${TEXTS.TELOP_GOAL}">
            <span class="goal-word-gold">ゴール</span><span class="goal-bang-wrap"><span class="goal-bang-white">！</span>${GOAL_SPARKLE_SVG}</span>
          </div>
          <h2 id="round-result-headline" class="result-headline"></h2>
          <p id="round-result-sub" class="result-sub"></p>
          <div class="card-actions">
            <button type="button" id="btn-watch-replay" class="btn-secondary btn-watch-replay hidden">▶ ${TEXTS.BTN_WATCH_REPLAY}</button>
            <button type="button" id="btn-next-round" class="btn-primary"></button>
          </div>
        </div>
      </div>
    `;
    this.root.appendChild(this.roundResultWrapEl);

    // 8. Final 10-Challenge Result Screen
    this.finalOverlayEl = document.createElement('section');
    this.finalOverlayEl.className = 'overlay-backdrop hidden';
    this.finalOverlayEl.classList.add('has-chars');
    this.finalOverlayEl.innerHTML = `
      <div class="final-char final-char-left" aria-hidden="true"><img id="final-char-left" alt="" draggable="false" /></div>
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
            <h2 id="final-title-name" class="title-award-name"></h2>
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
      <div class="final-char final-char-right" aria-hidden="true"><img id="final-char-right" alt="" draggable="false" /></div>
    `;
    this.root.appendChild(this.finalOverlayEl);

    // 9. In-Game Settings Modal
    this.settingsModalEl = document.createElement('section');
    this.settingsModalEl.className = 'overlay-backdrop is-modal hidden';
    this.settingsModalEl.innerHTML = `
      <div class="card card-arcade">
        <div class="title-stripe-banner modal-stripe-banner">
          <h2 class="arcade-modal-heading">⚙ ${TEXTS.SETTINGS_HEADER}</h2>
        </div>
        <div class="card-body">
          <div class="settings-panel menu-blocks">
            ${settingsBlocksMarkup('modal')}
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
    this.soundBtns = Array.from(this.root.querySelectorAll('.js-sound-toggle'));
    this.spRoundNowEl = this.root.querySelector('#sp-round-now')!;
    this.spRoundTotalEl = this.root.querySelector('#sp-round-total')!;
    this.spPipsEl = this.root.querySelector('#sp-pips')!;
    this.spGoalCountEl = this.root.querySelector('#sp-goal-count')!;
    this.spEnemyCountEl = this.root.querySelector('#sp-enemy-count')!;
    this.spGaugeFillEl = this.root.querySelector('#sp-gauge-fill')!;
    this.spSpeedValEl = this.root.querySelector('#sp-speed-val')!;
    this.menuHintEl = this.root.querySelector('#menu-hint')!;
    this.rrCharEl = this.root.querySelector('#rr-char')!;
    this.finalCharLeftEl = this.root.querySelector('#final-char-left')!;
    this.finalCharRightEl = this.root.querySelector('#final-char-right')!;
    this.flashTelopContentEl = this.root.querySelector('#flash-telop-content')!;
    this.cutInLanePillEl = this.root.querySelector('#cutin-lane-pill')!;

    this.btnClearRouteReadyEl = this.root.querySelector('#btn-clear-route-ready')!;
    this.btnClearRoutePausedEl = this.root.querySelector('#btn-clear-route-paused')!;
    this.joystickAreaEl = this.root.querySelector('#joystick-area')!;
    this.joystickBaseEl = this.root.querySelector('#joystick-base')!;
    this.joystickKnobEl = this.root.querySelector('#joystick-knob')!;
    this.btnStopPlayEl = this.root.querySelector('#btn-stop-play')!;
    this.btnShootCircleEl = this.root.querySelector('#btn-shoot-circle')!;
    this.btnShootCompactEl = this.root.querySelector('#btn-shoot-compact')!;
    this.btnPassCompactEl = this.root.querySelector('#btn-pass-compact')!;
    this.btnPassCircleEl = this.root.querySelector('#btn-pass-circle')!;
    this.btnPassCenterEl = this.root.querySelector('#btn-pass-center')!;
    this.pausedBadgeTextEl = this.root.querySelector('.stop-telop-text')!;
    this.btnResumeEl = this.root.querySelector('#btn-resume-play')!;
    this.keepTimerEl = this.root.querySelector('#keep-timer')!;
    this.keepTimerSecEl = this.root.querySelector('#kt-sec')!;
    this.keepTimerFillEl = this.root.querySelector('#kt-fill')!;
    this.btnCutInPassEl = this.root.querySelector('#btn-cutin-pass')!;
    this.btnClearRoutePlayEl = this.root.querySelector('#btn-clear-route-play')!;

    this.titleCountBtns = Array.from(this.root.querySelectorAll('#title-enemy-count .count-pill'));
    this.titleSpeedSliderEl = this.root.querySelector('#title-speed-slider')!;
    this.titleSpeedReadoutEl = this.root.querySelector('#title-speed-readout')!;
    this.titlePresetBtns = Array.from(this.root.querySelectorAll('#title-speed-presets .preset-pill'));
    this.titleCameraBtns = Array.from(this.root.querySelectorAll('#title-camera-mode .preset-pill'));
    this.titleAllyBtns = Array.from(this.root.querySelectorAll('#title-ally-mode .preset-pill'));

    this.roundResultCardEl = this.root.querySelector('#round-result-card')!;
    this.roundGoalTelopEl = this.root.querySelector('#round-goal-telop')!;
    this.roundHeadlineEl = this.root.querySelector('#round-result-headline')!;
    this.roundSubEl = this.root.querySelector('#round-result-sub')!;
    this.btnNextRoundEl = this.root.querySelector('#btn-next-round')!;
    this.btnWatchReplayEl = this.root.querySelector('#btn-watch-replay')!;
    this.replayProgressFillEl = this.root.querySelector('#replay-progress-fill')!;
    this.btnReplayPlayEl = this.root.querySelector('#btn-replay-play')!;
    this.btnReplayStopEl = this.root.querySelector('#btn-replay-stop')!;
    this.btnReplayNextEl = this.root.querySelector('#btn-replay-next')!;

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
    this.modalAllyBtns = Array.from(this.root.querySelectorAll('#modal-ally-mode .preset-pill'));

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

    this.titleAllyBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.actions.onSettingsChange({ allyEnabled: btn.dataset.ally === 'on' });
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

    [this.btnPassCompactEl, this.btnPassCircleEl, this.btnPassCenterEl].forEach((btn) => {
      btn.addEventListener('click', () => {
        blurActive();
        this.actions.onPass();
      });
    });

    this.btnCutInPassEl.addEventListener('click', () => {
      blurActive();
      this.actions.onCutInPass();
    });

    // Round result & Final result actions
    this.btnNextRoundEl.addEventListener('click', () => {
      blurActive();
      this.actions.onNextRound();
    });

    this.btnWatchReplayEl.addEventListener('click', () => {
      blurActive();
      this.actions.onWatchReplay();
    });

    this.btnReplayPlayEl.addEventListener('click', () => {
      blurActive();
      this.actions.onReplayPlay();
    });

    this.btnReplayStopEl.addEventListener('click', () => {
      blurActive();
      this.actions.onReplayStop();
    });

    this.btnReplayNextEl.addEventListener('click', () => {
      blurActive();
      this.actions.onReplayNext();
    });

    this.root.querySelector('#btn-play-again')!.addEventListener('click', () => {
      blurActive();
      this.actions.onPlayAgain();
    });

    this.root.querySelector('#btn-change-settings')!.addEventListener('click', () => {
      blurActive();
      this.actions.onOpenTitle();
    });

    // HUD buttons (compact bar and side panel share the same handlers)
    this.soundBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        blurActive();
        if (!this.lastSnapshot) return;
        this.actions.onSettingsChange({ soundEnabled: !this.lastSnapshot.settings.soundEnabled });
      });
    });

    this.root.querySelectorAll('.js-open-settings').forEach((btn) => {
      btn.addEventListener('click', () => {
        blurActive();
        if (!this.lastSnapshot) return;
        this.modalDraft = { ...this.lastSnapshot.settings };
        this.settingsModalOpen = true;
        this.render(this.lastSnapshot);
      });
    });

    // Menu footer message follows whichever option is hovered / focused
    this.titleOverlayEl.querySelectorAll<HTMLElement>('[data-hint]').forEach((el) => {
      const show = () => {
        this.menuHintEl.textContent = el.dataset.hint ?? '';
      };
      const reset = () => {
        this.menuHintEl.textContent = this.menuHintEl.dataset.default ?? '';
      };
      el.addEventListener('mouseenter', show);
      el.addEventListener('focus', show);
      el.addEventListener('mouseleave', reset);
      el.addEventListener('blur', reset);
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

    this.modalAllyBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.modalDraft.allyEnabled = btn.dataset.ally === 'on';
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
          allyEnabled: this.modalDraft.allyEnabled,
        });
      }
    });
  }
}
