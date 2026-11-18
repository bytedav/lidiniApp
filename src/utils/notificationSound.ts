// Real-time Web Audio API chime synthesizer for notifications (orders, chat messages, toasts)
// Zero external asset dependencies; automatically unlocks on first user interaction.

export type NotificationSoundKind = 'success' | 'info' | 'pronto' | 'error' | 'order' | 'message';

let sharedAudioCtx: AudioContext | null = null;
let listenersBound = false;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  return sharedAudioCtx;
}

function bindAutoUnlock(): void {
  if (listenersBound || typeof window === 'undefined') return;
  listenersBound = true;
  const unlock = () => {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
}

if (typeof window !== 'undefined') {
  bindAutoUnlock();
}

export function isNotificationSoundEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const saved = localStorage.getItem('lidini_notif_sound');
    return saved === null ? true : saved === 'true';
  } catch {
    return true;
  }
}

interface ToneStep {
  freq: number;
  start: number;
  duration: number;
  gain: number;
  type?: OscillatorType;
}

const SOUND_PATTERNS: Record<NotificationSoundKind, ToneStep[]> = {
  success: [
    { freq: 587.33, start: 0, duration: 0.09, gain: 0.08, type: 'sine' }, // D5
    { freq: 880.0, start: 0.08, duration: 0.16, gain: 0.09, type: 'sine' }, // A5
  ],
  info: [
    { freq: 659.25, start: 0, duration: 0.12, gain: 0.07, type: 'sine' }, // E5
  ],
  pronto: [
    { freq: 659.25, start: 0, duration: 0.09, gain: 0.06, type: 'triangle' },
    { freq: 783.99, start: 0.07, duration: 0.12, gain: 0.06, type: 'triangle' },
  ],
  error: [
    { freq: 311.13, start: 0, duration: 0.1, gain: 0.09, type: 'triangle' }, // Eb4
    { freq: 261.63, start: 0.11, duration: 0.15, gain: 0.09, type: 'triangle' }, // C4
  ],
  order: [
    { freq: 659.25, start: 0, duration: 0.09, gain: 0.1, type: 'sine' }, // E5
    { freq: 783.99, start: 0.08, duration: 0.09, gain: 0.11, type: 'sine' }, // G5
    { freq: 1046.5, start: 0.16, duration: 0.24, gain: 0.12, type: 'sine' }, // C6
  ],
  message: [
    { freq: 783.99, start: 0, duration: 0.07, gain: 0.09, type: 'sine' }, // G5
    { freq: 1046.5, start: 0.06, duration: 0.15, gain: 0.09, type: 'sine' }, // C6
  ],
};

export function playNotificationSound(
  kind: NotificationSoundKind = 'info',
  forcePlay = false
): void {
  if (typeof window === 'undefined') return;
  if (!forcePlay && !isNotificationSoundEnabled()) return;

  const ctx = getAudioContext();
  if (!ctx) return;

  const playNotes = () => {
    const steps = SOUND_PATTERNS[kind] || SOUND_PATTERNS.info;
    const baseTime = ctx.currentTime + 0.01;
    for (const step of steps) {
      try {
        const osc = ctx.createOscillator();
        const gainNode = ctx.createGain();
        osc.type = step.type || 'sine';
        osc.frequency.setValueAtTime(step.freq, baseTime + step.start);

        gainNode.gain.setValueAtTime(0.0001, baseTime + step.start);
        gainNode.gain.exponentialRampToValueAtTime(
          step.gain,
          baseTime + step.start + 0.015
        );
        gainNode.gain.exponentialRampToValueAtTime(
          0.0001,
          baseTime + step.start + step.duration
        );

        osc.connect(gainNode);
        gainNode.connect(ctx.destination);
        osc.start(baseTime + step.start);
        osc.stop(baseTime + step.start + step.duration + 0.02);
      } catch {
        // Ignore individual WebAudio node errors
      }
    }
  };

  if (ctx.state === 'suspended') {
    void ctx
      .resume()
      .then(playNotes)
      .catch(() => {});
  } else {
    playNotes();
  }
}
