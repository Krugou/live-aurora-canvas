declare global {
  interface Window {
    livelyPropertyListener?: (name: string, value: unknown) => void;
    livelyWallpaperPlaybackChanged?: (data: string) => void;
  }
}

interface LivelyHandlers {
  onProperty(name: string, value: unknown): void;
  onPause(paused: boolean): void;
}

/** Binds the global functions that Lively calls on the page. */
export function bindLively({ onProperty, onPause }: LivelyHandlers): void {
  window.livelyPropertyListener = onProperty;

  // Lively's real pause hook. Needs "--pause-event true" in LivelyInfo.json.
  window.livelyWallpaperPlaybackChanged = (data) => {
    try {
      const state: unknown = typeof data === 'string' ? JSON.parse(data) : data;
      onPause(Boolean((state as { IsPaused?: boolean } | null)?.IsPaused));
    } catch {
      // Not a playback message: keep the current state.
    }
  };

  // Plain DOM events, for other hosts and scripts that want to pause the page.
  window.addEventListener('lively-pause', () => onPause(true));
  window.addEventListener('lively-resume', () => onPause(false));
}
