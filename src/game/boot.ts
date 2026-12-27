import { NightLibraryGame } from "./game";
import { preloadModels } from "./assets3d";

let session: NightLibraryGame | null = null;
let preloadStarted = false;

export function startGame(canvas: HTMLCanvasElement): void {
  stopGame();
  if (!preloadStarted) {
    preloadStarted = true;
    void preloadModels().then(() => {
      (window as unknown as Record<string, unknown>).__MODELS_READY__ = true;
    });
  }
  session = new NightLibraryGame(canvas);
}

export function stopGame(): void {
  if (!session) return;
  session.dispose();
  session = null;
}
