import './style.css';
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
  });

  ui = new UIController(uiRoot, {
    onStart: () => engine.startSession(),
    onKickoff: () => engine.kickoff(),
    onPause: () => engine.pauseForRedraw(),
    onResume: () => engine.resumeFromPause(),
    onCutInShoot: () => engine.confirmCutInShoot(),
    onCutInWait: () => engine.cancelCutInToPause(),
    onClearRoute: () => engine.clearDrawnRoute(),
    onShoot: () => engine.triggerManualShoot(),
    onNextRound: () => engine.nextRoundOrFinish(),
    onPlayAgain: () => engine.startSession(),
    onOpenTitle: () => engine.openTitle(),
    onSettingsChange: (partial, restartSession) =>
      engine.updateSettings(partial, restartSession ?? false),
  });

  await engine.init();

  const touchEls = ui.getTouchElements();
  engine.bindTouchControls(
    touchEls.joystickBase,
    touchEls.joystickKnob,
    touchEls.shootButton
  );
}

void bootstrap();
