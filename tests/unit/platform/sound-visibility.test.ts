import { describe, expect, it, vi } from 'vitest';
import { createBrowserLocks } from '../../../src/platform/locks';
import { createWebAudioSound } from '../../../src/platform/sound';
import { bindLifecycleEvents } from '../../../src/platform/visibility';

describe('platform sound, visibility, and browser locks', () => {
  it('handles sound muted and synthesized playback with mocked AudioContext', () => {
    const start = vi.fn();
    const stop = vi.fn();
    class FakeAudioContext {
      public state = 'suspended';
      public currentTime = 0;
      public destination = {};
      public resume = vi.fn(async () => undefined);
      public createOscillator = vi.fn(() => ({
        type: 'sine',
        frequency: { setValueAtTime: vi.fn() },
        connect: vi.fn(),
        start,
        stop,
      }));
      public createGain = vi.fn(() => ({
        gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
        connect: vi.fn(),
      }));
    }

    vi.stubGlobal('AudioContext', FakeAudioContext);
    const sound = createWebAudioSound();
    sound.playStone(false);
    sound.playWin(false);
    expect(start).not.toHaveBeenCalled();

    sound.playStone(true);
    expect(start).toHaveBeenCalledTimes(1);
    sound.playWin(true);
    expect(start).toHaveBeenCalledTimes(4);
    vi.unstubAllGlobals();
  });

  it('binds and unbinds visibility, pageshow, and storage lifecycle listeners', () => {
    const onHidden = vi.fn();
    const onVisible = vi.fn();
    const onStorageChanged = vi.fn();

    const unbind = bindLifecycleEvents({ onHidden, onVisible, onStorageChanged });

    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(onHidden).toHaveBeenCalledTimes(1);

    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(onVisible).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new Event('storage'));
    expect(onStorageChanged).toHaveBeenCalledTimes(1);

    unbind();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(onVisible).toHaveBeenCalledTimes(1);
  });

  it('returns null browser locks when navigator.locks is absent', () => {
    expect(createBrowserLocks()).toBeNull();
  });
});
