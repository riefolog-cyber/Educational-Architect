/**
 * Web Audio API synthesized exam expiry chime.
 * Works 100% offline with zero external audio assets (immune to school firewall blocks).
 */

type WebAudioContextCtor = typeof AudioContext;

let sharedAudioContext: AudioContext | null = null;

function getAudioContextConstructor(): WebAudioContextCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    AudioContext?: WebAudioContextCtor;
    webkitAudioContext?: WebAudioContextCtor;
  };
  return w.AudioContext || w.webkitAudioContext || null;
}

function getOrCreateAudioContext(): AudioContext | null {
  if (sharedAudioContext && sharedAudioContext.state !== "closed") {
    return sharedAudioContext;
  }
  const Ctor = getAudioContextConstructor();
  if (!Ctor) return null;
  try {
    sharedAudioContext = new Ctor();
    return sharedAudioContext;
  } catch {
    return null;
  }
}

/**
 * Unlocks / resumes the shared AudioContext during a real user gesture (click/keydown)
 * so Chrome, Safari and iOS allow the timer-triggered expiry chime to play reliably.
 */
export function primeExamAlertAudio(): void {
  if (sharedAudioContext && sharedAudioContext.state === "running") return;
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
  } catch {
    // Ignore autoplay errors silently
  }
}

/**
 * Plays a clear, non-jarring harmonic classroom bell sequence when exam time expires.
 */
export async function playExamExpirySound(options?: {
  muted?: boolean;
  preview?: boolean;
}): Promise<boolean> {
  if (options?.muted) return false;
  const ctx = getOrCreateAudioContext();
  if (!ctx) return false;

  try {
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    if (ctx.state !== "running") return false;

    const now = ctx.currentTime + 0.02;
    const notes: Array<{ freq: number; start: number; duration: number; gain: number }> = options?.preview
      ? [
          { freq: 659.25, start: 0, duration: 0.35, gain: 0.14 },
          { freq: 880.0, start: 0.14, duration: 0.45, gain: 0.14 },
        ]
      : [
          // Unmistakable two-phrase classroom bell chime (C5-E5-G5, then C6)
          { freq: 523.25, start: 0.0, duration: 0.45, gain: 0.18 },
          { freq: 659.25, start: 0.22, duration: 0.45, gain: 0.18 },
          { freq: 783.99, start: 0.44, duration: 0.55, gain: 0.2 },
          { freq: 1046.5, start: 0.72, duration: 0.85, gain: 0.22 },
          { freq: 783.99, start: 1.35, duration: 0.45, gain: 0.16 },
          { freq: 1046.5, start: 1.58, duration: 0.95, gain: 0.22 },
        ];

    for (const note of notes) {
      const startAt = now + note.start;
      const stopAt = startAt + note.duration;

      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const gainNode = ctx.createGain();
      const overtoneGain = ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(note.freq, startAt);

      overtone.type = "triangle";
      overtone.frequency.setValueAtTime(note.freq * 2, startAt);

      gainNode.gain.setValueAtTime(0.0001, startAt);
      gainNode.gain.linearRampToValueAtTime(note.gain, startAt + 0.02);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, stopAt);

      overtoneGain.gain.setValueAtTime(0.0001, startAt);
      overtoneGain.gain.linearRampToValueAtTime(note.gain * 0.22, startAt + 0.015);
      overtoneGain.gain.exponentialRampToValueAtTime(0.0001, startAt + note.duration * 0.65);

      osc.connect(gainNode);
      overtone.connect(overtoneGain);
      gainNode.connect(ctx.destination);
      overtoneGain.connect(ctx.destination);

      osc.start(startAt);
      overtone.start(startAt);
      osc.stop(stopAt + 0.03);
      overtone.stop(stopAt + 0.03);
    }

    return true;
  } catch {
    return false;
  }
}
