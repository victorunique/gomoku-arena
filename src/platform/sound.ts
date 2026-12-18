export type SoundPlayer = {
  readonly playStone: (enabled: boolean) => void;
  readonly playWin: (enabled: boolean) => void;
};

function getAudioContext(ref: { ctx: AudioContext | null }): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext;
  if (typeof Ctor !== 'function') return null;
  if (ref.ctx === null) {
    try {
      ref.ctx = new Ctor();
    } catch {
      return null;
    }
  }
  if (ref.ctx.state === 'suspended') {
    void ref.ctx.resume().catch(() => undefined);
  }
  return ref.ctx;
}

function playTone(ctx: AudioContext, freq: number, duration: number, startOffset: number): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const t0 = ctx.currentTime + startOffset;
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  gain.gain.setValueAtTime(0.001, t0);
  gain.gain.exponentialRampToValueAtTime(0.14, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

export function createWebAudioSound(): SoundPlayer {
  const ref: { ctx: AudioContext | null } = { ctx: null };
  return {
    playStone: (enabled: boolean): void => {
      if (!enabled) return;
      const ctx = getAudioContext(ref);
      if (ctx === null) return;
      try {
        playTone(ctx, 420, 0.065, 0);
      } catch {
        // Silent degradation per PRD §09.
      }
    },
    playWin: (enabled: boolean): void => {
      if (!enabled) return;
      const ctx = getAudioContext(ref);
      if (ctx === null) return;
      try {
        playTone(ctx, 523.25, 0.14, 0);
        playTone(ctx, 659.25, 0.14, 0.1);
        playTone(ctx, 783.99, 0.24, 0.2);
      } catch {
        // Silent degradation per PRD §09.
      }
    },
  };
}
