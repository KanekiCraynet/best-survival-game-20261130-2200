// Emberfall Vale — synthetic WebAudio sounds only. No audio files,
// no network. Every sound is silent when there is no AudioContext
// (creation failed) or when muted.

export function createAudio() {
  let ctx = null;
  let noiseBuf = null;
  let muted = false;
  let winGen = 0;

  // The AudioContext is created on the first user gesture (unlock) and
  // resumed if suspended; any failure leaves ctx null and all sounds
  // stay silent.
  function ensure() {
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
      }
      if (ctx.state === 'suspended') {
        const p = ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    } catch (err) {
      ctx = null;
    }
  }

  // One 0.12 s noise buffer, amplitude falling off, reused by every
  // noise-based sound.
  function getNoise() {
    if (noiseBuf) return noiseBuf;
    if (!ctx) return null;
    const len = Math.floor(ctx.sampleRate * 0.12);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    noiseBuf = buf;
    return noiseBuf;
  }

  function tone(freq, dur, type, gain, slideTo) {
    if (!ctx || muted) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), now + dur);
      }
      amp.gain.setValueAtTime(gain, now);
      amp.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(amp);
      amp.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch (err) {
      // Stay silent rather than break the game loop.
    }
  }

  function noise(dur, gain, low) {
    if (!ctx || muted) return;
    try {
      const buf = getNoise();
      if (!buf) return;
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = low;
      const amp = ctx.createGain();
      amp.gain.setValueAtTime(gain, now);
      amp.gain.exponentialRampToValueAtTime(0.001, now + dur);
      src.connect(filter);
      filter.connect(amp);
      amp.connect(ctx.destination);
      src.start(now);
      src.stop(now + dur + 0.02);
    } catch (err) {
      // Stay silent rather than break the game loop.
    }
  }

  // A follow-up note that stays silent if the game was muted (or the
  // context vanished) in the meantime.
  function delayed(fn, ms) {
    window.setTimeout(() => {
      if (!ctx || muted) return;
      fn();
    }, ms);
  }

  return {
    unlock() {
      ensure();
    },

    // Cancel a win jingle still scheduled from an earlier game.
    reset() {
      winGen += 1;
    },

    toggleMute() {
      muted = !muted;
      return muted;
    },

    chop() {
      if (!ctx || muted) return;
      noise(0.08, 0.25, 1200);
      tone(220, 0.12, 'triangle', 0.2, 110);
    },

    hit() {
      if (!ctx || muted) return;
      noise(0.12, 0.3, 800);
      tone(180, 0.15, 'square', 0.18, 90);
    },

    pickup() {
      if (!ctx || muted) return;
      tone(660, 0.12, 'sine', 0.2, 990);
    },

    eat() {
      if (!ctx || muted) return;
      tone(520, 0.09, 'sine', 0.2);
      delayed(() => tone(780, 0.12, 'sine', 0.2), 90);
    },

    build() {
      if (!ctx || muted) return;
      tone(220, 0.15, 'square', 0.18, 440);
      noise(0.1, 0.15, 2000);
    },

    hurt() {
      if (!ctx || muted) return;
      tone(220, 0.35, 'sawtooth', 0.25, 70);
    },

    growl() {
      if (!ctx || muted) return;
      tone(70, 0.6, 'sawtooth', 0.2, 45);
    },

    chime() {
      if (!ctx || muted) return;
      tone(880, 0.15, 'sine', 0.2);
      delayed(() => tone(1318, 0.2, 'sine', 0.2), 120);
    },

    win() {
      if (!ctx || muted) return;
      const gen = winGen;
      [523, 659, 784, 1047].forEach((freq, i) => {
        window.setTimeout(() => {
          if (gen !== winGen || !ctx || muted) return;
          tone(freq, 0.22, 'sine', 0.22);
        }, i * 140);
      });
    },

    click() {
      if (!ctx || muted) return;
      tone(700, 0.06, 'sine', 0.15);
    },

    feed() {
      if (!ctx || muted) return;
      tone(330, 0.18, 'sine', 0.2, 520);
    },
  };
}
