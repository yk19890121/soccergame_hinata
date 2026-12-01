import './style.css';
import './ui/pawa.css';
import { GameEngine } from './game/GameEngine';
import { UIController } from './ui/UIController';

async function bootstrap(): Promise<void> {
  const canvasContainer = document.getElementById('canvas-container');
  const uiRoot = document.getElementById('ui-root');
  if (!canvasContainer || !uiRoot) {
    throw new Error('Required DOM containers not found.');
  }

  let ui!: UIController;
  const engine = new GameEngine(canvasContainer, {
    onStateChange: (snapshot) => {
      if (ui) {
        ui.render(snapshot);
      }
    },
    onAllyTimer: (remaining) => {
      if (ui) {
        ui.setAllyTimer(remaining);
      }
    },
    onReplayProgress: (fraction) => {
      if (ui) {
        ui.setReplayProgress(fraction);
      }
    },
  });

  ui = new UIController(uiRoot, {
    onStart: () => engine.startSession(),
    onKickoff: () => engine.kickoff(),
    onPause: () => engine.pauseForRedraw(),
    onResume: () => engine.resumeFromPause(),
    onCutInShoot: () => engine.confirmCutInShoot(),
    onCutInWait: () => engine.cancelCutInToPause(),
    onCutInPass: () => engine.confirmCutInPass(),
    onPass: () => engine.requestPass(),
    onClearRoute: () => engine.clearDrawnRoute(),
    onShoot: () => engine.triggerManualShoot(),
    onNextRound: () => engine.nextRoundOrFinish(),
    onWatchReplay: () => engine.startReplay(),
    onReplayPlay: () => engine.playReplay(),
    onReplayStop: () => engine.stopReplay(),
    onReplayNext: () => engine.nextFromReplay(),
    onPlayAgain: () => engine.startSession(),
    onOpenTitle: () => engine.openTitle(),
    onSettingsChange: (partial, restartSession) =>
      engine.updateSettings(partial, restartSession ?? false),
  });

  if (import.meta.env.DEV) {
    // Dev-only hook used to preview overlays (e.g. every round-result cut-in) from the console / tests.
    (window as unknown as { __ui?: UIController }).__ui = ui;
    (window as unknown as { __engine?: GameEngine }).__engine = engine;
  }

  await engine.init();

  const touchEls = ui.getTouchElements();
  engine.bindTouchControls(
    touchEls.joystickBase,
    touchEls.joystickKnob,
    touchEls.shootButton
  );
}

void bootstrap();
