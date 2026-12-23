/*
 * Ultra-high-fidelity procedural Minecraft audio engine
 * Complete procedural synthesis of authentic Minecraft sounds:
 * - Rich resonant multi-formant cow moos with throat rattle & pitch inflection
 * - Pig oinks, sheep baa, chicken cluck, zombie groan, skeleton rattle, creeper hiss
 * - Material-accurate footsteps, mining, block breaking, and placing
 * - Ambient campfire crackling, bubbling lava, blizzard wind, cave echo
 * - Block, step, hurt and explosion sounds are real CC0 / CC BY recordings (see sampleData.ts);
 *   the synthesiser stays as a fallback and for animals, monsters and UI
 */

import { SAMPLES } from "./sampleData";
import { settings } from "./settings";

export type Material = "grass" | "stone" | "wood" | "sand" | "glass" | "wool" | "metal" | "plant" | "liquid" | "snow" | "gravel" | "fire";

type ToneOpts = {
  type?: OscillatorType;
  vol?: number;
  slide?: number;
  delay?: number;
  attack?: number;
  decay?: number;
  detune?: number;
};


const NOTE_INDEX: Record<string, number> = { C: 0, "C#": 1, D: 2, "D#": 3, E: 4, F: 5, "F#": 6, G: 7, "G#": 8, A: 9, "A#": 10, B: 11 };
/** "A4" -> 440 */
function noteFreq(name: string): number {
  const m = /^([A-G]#?)(\d)$/.exec(name)!;
  return 440 * Math.pow(2, (NOTE_INDEX[m[1]] + (Number(m[2]) + 1) * 12 - 69) / 12);
}

type MusicStyle = { step: number; chordSteps: number; chords: string[][]; chance: [number, number]; octave: number; voice: "piano" | "bell" | "soft"; bass: number; pad: number };
/** six moods; each is a chord loop, a tempo and a voice */
export const MUSIC_STYLES: Record<string, MusicStyle> = {
  calm: { step: 0.45, chordSteps: 8, voice: "piano", chance: [0.5, 0.25], octave: 0.3, bass: 0.16, pad: 0.03, chords: [["C2", "C4", "E4", "G4", "B4", "C5"], ["A1", "A3", "C4", "E4", "G4", "A4"], ["F1", "F3", "C4", "E4", "F4", "A4"], ["G1", "G3", "B3", "D4", "G4", "D5"]] },
  adventure: { step: 0.3, chordSteps: 8, voice: "piano", chance: [0.7, 0.4], octave: 0.4, bass: 0.17, pad: 0.025, chords: [["D2", "D4", "F#4", "A4", "D5", "F#5"], ["B1", "B3", "D4", "F#4", "B4", "D5"], ["G1", "G3", "B3", "D4", "G4", "B4"], ["A1", "A3", "C#4", "E4", "A4", "C#5"]] },
  warm: { step: 0.38, chordSteps: 8, voice: "piano", chance: [0.6, 0.35], octave: 0.25, bass: 0.15, pad: 0.03, chords: [["G1", "G3", "B3", "D4", "G4", "B4"], ["E2", "E3", "G3", "B3", "E4", "G4"], ["C2", "C3", "E3", "G3", "C4", "E4"], ["D2", "D3", "F#3", "A3", "D4", "F#4"]] },
  night: { step: 0.7, chordSteps: 6, voice: "bell", chance: [0.32, 0.16], octave: 0.35, bass: 0.12, pad: 0.04, chords: [["A1", "A3", "C4", "E4", "A4", "C5"], ["F1", "F3", "A3", "C4", "F4", "A4"], ["C2", "C4", "E4", "G4", "C5", "E5"], ["E2", "E4", "G4", "B3", "E5", "G5"]] },
  winter: { step: 0.6, chordSteps: 6, voice: "bell", chance: [0.45, 0.25], octave: 0.6, bass: 0.1, pad: 0.03, chords: [["E2", "E4", "G4", "B4", "E5", "G5"], ["C2", "C4", "E4", "G4", "C5", "E5"], ["G1", "G4", "B4", "D5", "G5", "B5"], ["D2", "D4", "F#4", "A4", "D5", "F#5"]] },
  cave: { step: 0.9, chordSteps: 4, voice: "soft", chance: [0.2, 0.12], octave: 0.1, bass: 0.14, pad: 0.05, chords: [["D1", "D3", "F3", "A3", "D4", "F4"], ["A#1", "A#2", "D3", "F3", "A#3", "D4"], ["G1", "G2", "A#2", "D3", "G3", "A#3"], ["A1", "A2", "C#3", "E3", "A3", "C#4"]] },
};

export class SoundEngine {
  enabled = true;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private dry: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private last = new Map<string, number>();
  private ambientWindGain: GainNode | null = null;
  private sampleBuffers = new Map<string, { buf: AudioBuffer; gain: number }[]>();
  private samplesLoading = false;

  ensure(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      const ctx = new Ctor();
      this.ctx = ctx;

      // Master bus with limiter & compressor
      this.master = ctx.createGain();
      this.master.gain.value = 0.85 * settings.volume;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.knee.value = 12;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.15;
      this.master.connect(comp).connect(ctx.destination);

      this.dry = ctx.createGain();
      this.dry.gain.value = 0.95;
      this.dry.connect(this.master);

      // Procedural cave/outdoor reverb impulse
      this.reverbNode = ctx.createConvolver();
      this.reverbNode.buffer = this.buildReverbImpulse(ctx, 2.0, 2.5);
      this.reverbSend = ctx.createGain();
      this.reverbSend.gain.value = 0.03;
      this.reverbSend.connect(this.reverbNode).connect(this.master);

      // Noise buffers
      this.noiseBuffer = this.buildWhiteNoise(ctx, 2.0);
      this.pinkNoiseBuffer = this.buildPinkNoise(ctx, 2.0);
      this.loadSamples(ctx);
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  /** decode the bundled recordings once; until a group is ready its sounds fall back to the synth */
  private loadSamples(ctx: AudioContext) {
    if (this.samplesLoading) return;
    this.samplesLoading = true;
    for (const [group, items] of Object.entries(SAMPLES)) {
      for (const item of items) {
        try {
          const bin = atob(item.data.slice(item.data.indexOf(",") + 1));
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          ctx.decodeAudioData(
            bytes.buffer as ArrayBuffer,
            (buf) => {
              const list = this.sampleBuffers.get(group) ?? [];
              list.push({ buf, gain: item.gain });
              this.sampleBuffers.set(group, list);
            },
            () => {}
          );
        } catch {
          /* a recording that cannot be decoded just falls back to the synth */
        }
      }
    }
  }

  /** play a random variant of a recorded group; false when it is not decoded yet */
  private playSample(
    group: string,
    opts: { vol?: number; rate?: number; jitter?: number; delay?: number; lowpass?: number; maxDur?: number } = {}
  ): boolean {
    const ctx = this.ensure();
    const list = this.sampleBuffers.get(group);
    if (!ctx || !this.dry || !list || list.length === 0) return false;
    const pick = list[Math.floor(Math.random() * list.length)];
    const t0 = ctx.currentTime + (opts.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = pick.buf;
    const jitter = opts.jitter ?? 0.07;
    src.playbackRate.value = (opts.rate ?? 1) * (1 - jitter + Math.random() * jitter * 2);
    let node: AudioNode = src;
    if (opts.lowpass) {
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = opts.lowpass;
      node.connect(filter);
      node = filter;
    }
    const gain = ctx.createGain();
    const vol = Math.max(0.0002, (opts.vol ?? 1) * pick.gain * 0.8);
    gain.gain.setValueAtTime(vol, t0);
    if (opts.maxDur) {
      gain.gain.setValueAtTime(vol, t0 + opts.maxDur * 0.65);
      gain.gain.linearRampToValueAtTime(0.0001, t0 + opts.maxDur);
    }
    node.connect(gain);
    gain.connect(this.dry);
    if (opts.maxDur) src.start(t0, 0, opts.maxDur + 0.05);
    else src.start(t0);
    return true;
  }

  private stepSample(mat: Material): boolean {
    switch (mat) {
      case "grass":
      case "plant":
        return this.playSample("sand_footstep", { vol: 0.7, rate: 0.85, lowpass: 3200 });
      case "wool":
        return this.playSample("sand_footstep", { vol: 0.5, rate: 0.8, lowpass: 900 });
      case "wood":
        return this.playSample("hard_footstep", { vol: 1.4, rate: 0.72, lowpass: 2600 });
      case "stone":
        return this.playSample("hard_footstep", { vol: 1.5 });
      case "metal":
        return this.playSample("metal_footstep", { vol: 0.8 });
      case "sand":
        return this.playSample("sand_footstep", { vol: 0.8 });
      case "gravel":
        return this.playSample("gravel_dig", { vol: 0.45, rate: 1.25, maxDur: 0.28 });
      case "snow":
        return this.playSample("snow_footstep", { vol: 0.85 });
      case "liquid":
        return this.playSample("water_footstep", { vol: 0.6, maxDur: 0.7 });
      default:
        return false;
    }
  }

  private mineSample(mat: Material): boolean {
    switch (mat) {
      case "stone":
        return this.playSample("dig_cracky", { vol: 1.6 });
      case "metal":
        return this.playSample("dig_metal", { vol: 0.9 });
      case "wood":
        return this.playSample("dig_choppy", { vol: 1.5 });
      case "sand":
      case "snow":
      case "gravel":
        return this.playSample("gravel_dig", { vol: 0.8 });
      case "grass":
      case "plant":
        return this.playSample("dig_snappy", { vol: 0.8 });
      case "wool":
        return this.playSample("gravel_dig", { vol: 0.5, rate: 0.8, lowpass: 1200 });
      case "glass":
        return false;
      default:
        return this.playSample("dig_cracky", { vol: 1.3, rate: 0.9 });
    }
  }

  private brokeSample(mat: Material, ore: boolean): boolean {
    switch (mat) {
      case "stone": {
        const ok = this.playSample("dig_cracky", { vol: 1, rate: 0.85 });
        this.playSample("gravel_dug", { vol: 0.9, rate: 0.8, delay: 0.03 });
        if (ore) this.playSample("dug_metal", { vol: 0.35, rate: 1.3, delay: 0.06 });
        return ok;
      }
      case "metal":
        return this.playSample("dug_metal", { vol: 0.9 });
      case "wood": {
        const ok = this.playSample("dig_choppy", { vol: 1, rate: 0.85 });
        this.playSample("hard_footstep", { vol: 0.7, rate: 0.6, delay: 0.02, lowpass: 2000 });
        return ok;
      }
      case "glass":
        return this.playSample("break_glass", { vol: 0.9 });
      case "grass":
      case "plant": {
        const ok = this.playSample("dig_snappy", { vol: 0.9, rate: 0.9 });
        this.playSample("sand_footstep", { vol: 0.5, lowpass: 3000, delay: 0.02 });
        return ok;
      }
      case "sand":
      case "snow":
      case "gravel":
        return this.playSample("gravel_dug", { vol: 0.9 });
      case "wool":
        return this.playSample("gravel_dug", { vol: 0.6, rate: 0.9, lowpass: 1200 });
      default:
        return this.playSample("gravel_dug", { vol: 0.85, rate: 0.85 });
    }
  }

  private placeSample(mat: Material): boolean {
    switch (mat) {
      case "metal":
        return this.playSample("place_node_metal", { vol: 0.9 });
      case "stone":
        return this.playSample("hard_footstep", { vol: 1.6, rate: 1.15 });
      case "wood":
        return this.playSample("hard_footstep", { vol: 1.5, rate: 0.85, lowpass: 3000 });
      case "glass":
        return false;
      default:
        return this.playSample("gravel_dug", { vol: 0.6, rate: 1.3, maxDur: 0.25 });
    }
  }

  setEnabled(v: boolean) {
    this.enabled = v;
    this.applyVolume();
  }

  /** master volume from the settings (0 while muted) */
  applyVolume() {
    if (this.master) this.master.gain.value = this.enabled ? 0.85 * settings.volume : 0;
    if (this.musicBus) this.musicBus.gain.value = settings.music * 0.9;
  }

  setEnvironment(caveFactor: number) {
    if (!this.ctx || !this.reverbSend) return;
    const rev = 0.025 + Math.min(1, Math.max(0, caveFactor)) * 0.45;
    this.reverbSend.gain.setTargetAtTime(rev, this.ctx.currentTime, 0.4);
  }

  private buildWhiteNoise(ctx: AudioContext, sec: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * sec);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  private buildPinkNoise(ctx: AudioContext, sec: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * sec);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    return buf;
  }

  private buildReverbImpulse(ctx: AudioContext, seconds: number, decay: number): AudioBuffer {
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const impulse = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const env = Math.pow(1 - t, decay);
        data[i] = (Math.random() * 2 - 1) * env;
      }
    }
    return impulse;
  }

  private throttle(key: string, gap: number): boolean {
    const ctx = this.ctx;
    if (!ctx) return false;
    const now = ctx.currentTime;
    // -Infinity: the very first sound of a key must always play, even at audio time ~0
    const lastTime = this.last.get(key) ?? -Infinity;
    if (now - lastTime < gap) return false;
    this.last.set(key, now);
    return true;
  }

  // Generic tone generator
  private tone(freq: number, dur: number, opts: ToneOpts = {}) {
    const ctx = this.ensure();
    if (!ctx || !this.dry) return;
    const t0 = ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = opts.type ?? "sine";
    if (opts.detune) osc.detune.setValueAtTime(opts.detune, t0);
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (opts.slide) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.slide), t0 + dur);
    }

    const vol = opts.vol ?? 0.15;
    const att = opts.attack ?? 0.008;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + att);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(gain).connect(this.dry);
    if (this.reverbSend) gain.connect(this.reverbSend);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  // Generic noise burst
  private noise(
    dur: number,
    vol = 0.15,
    freq = 1200,
    filterType: BiquadFilterType = "lowpass",
    delay = 0,
    q = 1.0,
    usePink = false
  ) {
    const ctx = this.ensure();
    if (!ctx || !this.dry) return;
    const buf = usePink && this.pinkNoiseBuffer ? this.pinkNoiseBuffer : this.noiseBuffer;
    if (!buf) return;

    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 0.85 + Math.random() * 0.35;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(freq, t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.35), t0 + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(filter).connect(gain).connect(this.dry);

    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + 0.05);
  }

  /* =====================================================================
   *  Vocal Formant Synth for Authentic Minecraft Animal Voices
   * ===================================================================== */
  private vocalize(opts: {
    pitchTrack: number[];
    duration: number;
    formants: { f: number; gain: number; q: number }[];
    formantsEnd?: { f: number; gain: number; q: number }[];
    volume?: number;
    throatRoughness?: number;
    tremoloRate?: number;
    tremoloDepth?: number;
    /** fast amplitude flutter (the trill in a bleat, the rasp in a growl) */
    flutterRate?: number;
    flutterDepth?: number;
    delay?: number;
  }) {
    const ctx = this.ensure();
    if (!ctx || !this.dry) return;
    // every call is a little different, like a real animal
    const varied = 0.95 + Math.random() * 0.1;

    const t0 = ctx.currentTime + (opts.delay ?? 0);
    const dur = opts.duration;
    const vol = opts.volume ?? 0.35;

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, t0);
    masterGain.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.08, dur * 0.15));
    masterGain.gain.setValueAtTime(vol, t0 + dur * 0.7);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    masterGain.connect(this.dry);


    // Glottal source: saw + triangle with the harsh top end rolled off, so it does not buzz like a synth
    const sourceBus = ctx.createGain();
    sourceBus.gain.value = 0.5;
    const tilt = ctx.createBiquadFilter();
    tilt.type = "lowpass";
    tilt.frequency.value = 2600;
    tilt.Q.value = 0.4;
    const voiced = ctx.createGain();
    voiced.gain.value = 1;
    sourceBus.connect(tilt).connect(voiced);
    if (opts.flutterRate) {
      const flutter = ctx.createOscillator();
      flutter.frequency.value = opts.flutterRate * (0.9 + Math.random() * 0.2);
      const depth = ctx.createGain();
      depth.gain.value = opts.flutterDepth ?? 0.3;
      voiced.gain.value = 1 - (opts.flutterDepth ?? 0.3) * 0.5;
      flutter.connect(depth).connect(voiced.gain);
      flutter.start(t0);
      flutter.stop(t0 + dur + 0.05);
    }

    const oscCount = opts.throatRoughness ? 3 : 2;
    for (let i = 0; i < oscCount; i++) {
      const osc = ctx.createOscillator();
      osc.type = i === 1 ? "triangle" : "sawtooth";
      // tiny fixed detune only: big detune beats and sounds metallic
      const detune = (i - 1) * Math.min(3, (opts.throatRoughness ?? 0.15) * 4);

      const pitches = opts.pitchTrack.map((p) => p * varied);
      const stepTime = dur / Math.max(1, pitches.length - 1);
      osc.frequency.setValueAtTime(pitches[0], t0);
      for (let p = 1; p < pitches.length; p++) {
        osc.frequency.linearRampToValueAtTime(pitches[p], t0 + p * stepTime);
      }
      osc.detune.setValueAtTime(detune, t0);

      // Tremolo / wobbly vibrato
      if (opts.tremoloRate) {
        const lfo = ctx.createOscillator();
        lfo.frequency.value = opts.tremoloRate;
        const lfoGain = ctx.createGain();
        lfoGain.gain.value = opts.tremoloDepth ?? 6;
        lfo.connect(lfoGain).connect(osc.frequency);
        lfo.start(t0);
        lfo.stop(t0 + dur + 0.05);
      }

      // slow random pitch wander (vocal-fold jitter)
      if (this.pinkNoiseBuffer) {
        const wander = ctx.createBufferSource();
        wander.buffer = this.pinkNoiseBuffer;
        const wl = ctx.createBiquadFilter();
        wl.type = "lowpass";
        wl.frequency.value = 18;
        const wg = ctx.createGain();
        wg.gain.value = pitches[0] * 0.05;
        wander.connect(wl).connect(wg).connect(osc.frequency);
        wander.start(t0, Math.random());
        wander.stop(t0 + dur + 0.05);
      }

      osc.connect(sourceBus);
      osc.start(t0);
      osc.stop(t0 + dur + 0.05);
    }

    // Parallel formant bandpass filters
    opts.formants.forEach((fmt, idx) => {
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.Q.value = fmt.q * 0.65;
      bp.frequency.setValueAtTime(fmt.f, t0);
      if (opts.formantsEnd && opts.formantsEnd[idx]) {
        bp.frequency.exponentialRampToValueAtTime(opts.formantsEnd[idx].f, t0 + dur * 0.9);
      }

      const fg = ctx.createGain();
      fg.gain.value = fmt.gain;
      voiced.connect(bp).connect(fg).connect(masterGain);
    });

    // Throat noise / breath
    if (this.pinkNoiseBuffer) {
      const breath = ctx.createBufferSource();
      breath.buffer = this.pinkNoiseBuffer;
      const bf = ctx.createBiquadFilter();
      bf.type = "bandpass";
      bf.frequency.value = 1400;
      bf.Q.value = 1.2;
      const bg = ctx.createGain();
      bg.gain.value = vol * 0.18;
      breath.connect(bf).connect(bg).connect(masterGain);
      breath.start(t0, Math.random());
      breath.stop(t0 + dur + 0.05);
    }
  }

  /* =====================================================================
   *  Minecraft Animal Calls
   * ===================================================================== */

  // Authentic Deep Minecraft Cow Moo
  cowMoo() {
    if (!this.throttle("cow_moo", 1.2)) return;
    if (this.playSample("cow_idle", { vol: 1, jitter: 0.08 })) return;
    const variant = Math.floor(Math.random() * 3);

    if (variant === 0) {
      // Classic deep rising then falling warm "Moo-oooh"
      this.vocalize({
        pitchTrack: [85, 110, 128, 122, 95, 78],
        duration: 1.35,
        formants: [
          { f: 320, gain: 1.2, q: 4.5 },
          { f: 720, gain: 0.8, q: 5.5 },
          { f: 1250, gain: 0.35, q: 6.0 },
        ],
        formantsEnd: [
          { f: 450, gain: 1.0, q: 4.0 },
          { f: 880, gain: 0.6, q: 5.0 },
          { f: 1100, gain: 0.25, q: 5.0 },
        ],
        volume: 0.42,
        throatRoughness: 0.35,
        tremoloRate: 4.2,
        tremoloDepth: 4.5,
      });
    } else if (variant === 1) {
      // Shorter, higher questioning moo
      this.vocalize({
        pitchTrack: [115, 138, 142, 118, 92],
        duration: 1.05,
        formants: [
          { f: 360, gain: 1.1, q: 4.5 },
          { f: 780, gain: 0.85, q: 5.5 },
          { f: 1400, gain: 0.4, q: 6.0 },
        ],
        formantsEnd: [
          { f: 420, gain: 1.0, q: 4.0 },
          { f: 820, gain: 0.65, q: 5.0 },
          { f: 1200, gain: 0.3, q: 5.0 },
        ],
        volume: 0.38,
        throatRoughness: 0.28,
        tremoloRate: 5.0,
        tremoloDepth: 3.8,
      });
    } else {
      // Deep rumbling chest moo
      this.vocalize({
        pitchTrack: [72, 94, 108, 102, 82, 68],
        duration: 1.6,
        formants: [
          { f: 280, gain: 1.3, q: 4.0 },
          { f: 650, gain: 0.9, q: 5.0 },
          { f: 1100, gain: 0.3, q: 5.5 },
        ],
        formantsEnd: [
          { f: 380, gain: 1.0, q: 3.5 },
          { f: 720, gain: 0.7, q: 4.5 },
          { f: 980, gain: 0.2, q: 5.0 },
        ],
        volume: 0.45,
        throatRoughness: 0.4,
        tremoloRate: 3.8,
        tremoloDepth: 5.0,
      });
    }
  }

  // Authentic Minecraft Pig Oink
  pigOink() {
    if (!this.throttle("pig_oink", 0.8)) return;
    if (this.playSample("pig_idle", { vol: 1 })) return;
    const snorts = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < snorts; i++) {
      const basePitch = 120 + Math.random() * 30;
      this.vocalize({
        pitchTrack: [basePitch, basePitch * 1.15, basePitch * 0.85],
        duration: 0.18,
        delay: i * 0.22,
        formants: [
          { f: 480, gain: 1.2, q: 4.0 },
          { f: 1250, gain: 0.8, q: 5.0 },
          { f: 2600, gain: 0.4, q: 6.0 },
        ],
        volume: 0.34,
        throatRoughness: 0.65,
        flutterRate: 38,
        flutterDepth: 0.35,
      });
      this.noise(0.05, 0.05, 900, "bandpass", i * 0.22, 1.2, true);
    }
  }

  pigSqueal() {
    if (!this.throttle("pig_squeal", 0.5)) return;
    if (this.playSample("pig_hurt", { vol: 1 })) return;
    this.vocalize({
      pitchTrack: [380, 640, 520, 330],
      duration: 0.38,
      formants: [
        { f: 650, gain: 1.1, q: 4.5 },
        { f: 1700, gain: 0.8, q: 5.0 },
        { f: 3000, gain: 0.3, q: 5.5 },
      ],
      volume: 0.34,
      throatRoughness: 0.4,
      flutterRate: 30,
      flutterDepth: 0.3,
    });
  }

  // Authentic Minecraft Sheep Baa
  sheepBaa() {
    if (!this.throttle("sheep_baa", 1.2)) return;
    if (this.playSample("sheep_idle", { vol: 1 })) return;
    const baseF = 260 + Math.random() * 40;
    this.vocalize({
      pitchTrack: [baseF, baseF * 1.18, baseF * 1.05, baseF * 0.9],
      duration: 0.85,
      formants: [
        { f: 680, gain: 1.1, q: 5.5 },
        { f: 1550, gain: 0.8, q: 6.5 },
        { f: 2700, gain: 0.35, q: 7.0 },
      ],
      formantsEnd: [
        { f: 820, gain: 1.0, q: 5.0 },
        { f: 1350, gain: 0.7, q: 6.0 },
        { f: 2500, gain: 0.25, q: 6.5 },
      ],
      volume: 0.34,
      throatRoughness: 0.4,
      tremoloRate: 6,
      tremoloDepth: 10,
      flutterRate: 42,
      flutterDepth: 0.4,
    });
  }

  sheepHurt() {
    if (!this.throttle("sheep_hurt", 0.5)) return;
    if (this.playSample("sheep_idle", { vol: 1, rate: 1.3, maxDur: 0.5 })) return;
    const baseF = 340 + Math.random() * 40;
    this.vocalize({
      pitchTrack: [baseF, baseF * 1.3, baseF * 1.1],
      duration: 0.4,
      formants: [
        { f: 720, gain: 1.1, q: 5.0 },
        { f: 1700, gain: 0.8, q: 6.0 },
        { f: 2800, gain: 0.3, q: 6.5 },
      ],
      volume: 0.32,
      throatRoughness: 0.4,
      flutterRate: 46,
      flutterDepth: 0.4,
    });
  }

  // Authentic Minecraft Chicken Cluck
  chickenCluck() {
    if (!this.throttle("chicken_cluck", 0.6)) return;
    if (this.playSample("chicken_idle", { vol: 0.9 })) return;
    const clucks = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < clucks; i++) {
      const f = 520 + Math.random() * 140;
      this.vocalize({
        pitchTrack: [f * 1.1, f * 0.8],
        duration: 0.1,
        delay: i * 0.13,
        formants: [
          { f: 900, gain: 1.2, q: 3.5 },
          { f: 2100, gain: 0.8, q: 4.0 },
        ],
        volume: 0.22,
        throatRoughness: 0.5,
        flutterRate: 55,
        flutterDepth: 0.3,
      });
    }
  }

  // Authentic Minecraft Zombie Groan
  zombieGroan() {
    if (!this.throttle("zombie_groan", 1.5)) return;
    if (this.playSample("zombie_idle", { vol: 1 })) return;
    const baseF = 62 + Math.random() * 18;
    this.vocalize({
      pitchTrack: [baseF, baseF * 1.25, baseF * 1.15, baseF * 0.82],
      duration: 1.45,
      formants: [
        { f: 420, gain: 1.3, q: 4.2 },
        { f: 920, gain: 0.75, q: 5.0 },
        { f: 2100, gain: 0.2, q: 6.0 },
      ],
      formantsEnd: [
        { f: 360, gain: 1.1, q: 4.0 },
        { f: 780, gain: 0.6, q: 4.5 },
        { f: 1900, gain: 0.15, q: 5.0 },
      ],
      volume: 0.42,
      throatRoughness: 0.85,
      tremoloRate: 3.5,
      tremoloDepth: 4.0,
      flutterRate: 16,
      flutterDepth: 0.35,
    });
  }

  zombieHurt() {
    if (!this.throttle("zombie_hurt", 0.4)) return;
    if (this.playSample("zombie_hurt", { vol: 1 })) return;
    const baseF = 95 + Math.random() * 20;
    this.vocalize({
      pitchTrack: [baseF * 1.4, baseF, baseF * 0.75],
      duration: 0.34,
      formants: [
        { f: 520, gain: 1.2, q: 4.0 },
        { f: 1050, gain: 0.7, q: 4.5 },
        { f: 2200, gain: 0.2, q: 5.0 },
      ],
      volume: 0.4,
      throatRoughness: 0.8,
      flutterRate: 24,
      flutterDepth: 0.4,
    });
  }

  /** dry clicking and hissing, a spider chittering */
  spiderChitter() {
    if (!this.throttle("spider_chitter", 0.5)) return;
    if (this.playSample("spider_idle", { vol: 0.9 })) return;
    const n = 5 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const d = i * (0.045 + Math.random() * 0.02);
      this.noise(0.03, 0.14, 2600 + Math.random() * 1600, "bandpass", d, 3.0);
      this.click(0.1, d, 4200);
    }
    this.noise(0.35, 0.07, 6200, "highpass", 0.02, 0.8, true);
  }

  // Skeleton rattle & bow
  skeletonRattle() {
    if (!this.throttle("skeleton_rattle", 1.0)) return;
    if (this.playSample("skeleton_idle", { vol: 0.9 })) return;
    for (let i = 0; i < 3; i++) {
      this.tone(280 + Math.random() * 140, 0.04, {
        type: "square",
        vol: 0.1,
        slide: 180,
        delay: i * 0.06,
      });
      this.noise(0.04, 0.12, 3400, "highpass", i * 0.06);
    }
  }

  // Creeper fuse hiss: "SSSSSSSSsssss"
  creeperHiss() {
    // the recording is short, so chain it to cover the whole fuse
    if (this.playSample("creeper_fuse", { vol: 1 })) {
      this.playSample("creeper_fuse", { vol: 1, delay: 0.5 });
      this.playSample("creeper_fuse", { vol: 1, delay: 1.0 });
      return;
    }
    this.noise(1.4, 0.32, 4800, "bandpass", 0, 1.2, true);
    this.noise(1.4, 0.2, 2200, "highpass", 0, 0.8, false);
  }

  /* =====================================================================
   *  Material-aware Footsteps, Mining, Breaking & Placing
   * ===================================================================== */

  /* Realistic material sounds: a sharp impact transient, a resonant body
   * (narrow bandpass noise with exponential decay) and small crumbling bursts.
   * No square/triangle "blip" tones. */
  private ring(freq: number, decay: number, vol: number, delay = 0, q = 18) {
    const ctx = this.ensure();
    if (!ctx || !this.dry || !this.noiseBuffer) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(freq * (0.97 + Math.random() * 0.06), t0);
    // low Q = broadband thud/crunch; high Q makes a pitched ring (metallic), so keep it only for glass and metal
    bp.Q.value = Math.max(0.5, q * 0.08);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    // narrow bandpass removes most energy, so the body is driven harder
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * 8), t0 + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
    src.connect(bp).connect(g).connect(this.dry);
    if (this.reverbSend) g.connect(this.reverbSend);
    src.start(t0, Math.random() * 0.4);
    src.stop(t0 + decay + 0.05);
  }

  /* sharp transient, a few milliseconds long */
  private click(vol: number, delay = 0, freq = 3000) {
    this.noise(0.008, vol, freq, "highpass", delay, 0.7);
  }

  /* several small crumbling bursts spread over `spread` seconds */
  private crumble(count: number, vol: number, spread: number, freq: number) {
    for (let i = 0; i < count; i++) {
      const d = Math.random() * spread;
      this.noise(0.02 + Math.random() * 0.03, vol * (0.6 + Math.random() * 0.4), freq * (0.8 + Math.random() * 0.4), "bandpass", d, 0.9);
    }
  }

  step(mat: Material) {
    if (!this.throttle("step", 0.15)) return;
    if (this.stepSample(mat)) return;
    const k = 0.92 + Math.random() * 0.16;
    switch (mat) {
      case "grass":
      case "plant":
        this.noise(0.12, 0.09, 2600 * k, "bandpass", 0, 0.6);
        this.ring(170 * k, 0.07, 0.05, 0, 4);
        break;
      case "wood":
        this.ring(260 * k, 0.12, 0.10, 0, 7);
        this.click(0.04, 0, 2400 * k);
        break;
      case "stone":
        this.click(0.09, 0, 1800 * k);
        this.ring(500 * k, 0.05, 0.05, 0, 8);
        this.ring(160 * k, 0.07, 0.05, 0, 4);
        break;
      case "metal":
        this.ring(1200 * k, 0.25, 0.05, 0, 25);
        this.ring(2300 * k, 0.14, 0.02, 0, 25);
        this.click(0.03, 0, 3500);
        break;
      case "sand":
      case "snow":
      case "gravel":
        this.crumble(4, 0.12, 0.05, 1800 * k);
        break;
      case "glass":
        this.ring(2600 * k, 0.25, 0.04, 0, 30);
        this.click(0.03, 0, 3000);
        break;
      case "wool":
        this.ring(300 * k, 0.1, 0.08, 0, 3);
        break;
      default:
        this.ring(200 * k, 0.1, 0.07, 0, 4);
    }
  }

  mine(mat: Material) {
    if (!this.throttle("mine", 0.16)) return;
    if (this.mineSample(mat)) return;
    const k = 0.9 + Math.random() * 0.2;
    switch (mat) {
      case "stone":
        this.click(0.2, 0, 1600 * k);
        this.ring(900 * k, 0.08, 0.1, 0, 14);
        this.ring(700 * k, 0.05, 0.05, 0, 10);
        break;
      case "metal":
        this.click(0.15, 0, 4000 * k);
        this.ring(1300 * k, 0.15, 0.08, 0, 20);
        break;
      case "wood":
        this.click(0.16, 0, 1300 * k);
        this.ring(450 * k, 0.12, 0.13, 0, 12);
        break;
      case "sand":
      case "snow":
      case "gravel":
        this.crumble(3, 0.1, 0.04, 1600 * k);
        break;
      case "grass":
      case "plant":
        this.noise(0.06, 0.12, 2200 * k, "bandpass", 0, 0.7);
        break;
      case "glass":
        this.ring(3500 * k, 0.3, 0.07, 0, 30);
        this.click(0.06, 0, 5000);
        break;
      default:
        this.click(0.12, 0, 2000 * k);
        this.ring(350 * k, 0.08, 0.1, 0, 8);
    }
  }

  broke(mat: Material, ore = false) {
    if (this.brokeSample(mat, ore)) return;
    const k = 0.92 + Math.random() * 0.16;
    switch (mat) {
      case "stone":
        this.click(0.22, 0, 1500 * k);
        this.crumble(5, 0.14, 0.22, 1700 * k);
        this.ring(180 * k, 0.22, 0.22, 0, 5);
        if (ore) {
          this.ring(1800 * k, 0.25, 0.05, 0.03, 30);
          this.ring(2900 * k, 0.18, 0.03, 0.06, 30);
        }
        break;
      case "metal":
        this.click(0.25, 0, 3500 * k);
        this.ring(700 * k, 0.4, 0.12, 0, 16);
        this.ring(1400 * k, 0.25, 0.05, 0.02, 20);
        break;
      case "wood":
        this.click(0.3, 0, 1100 * k);
        this.ring(300 * k, 0.25, 0.22, 0, 9);
        this.ring(520 * k, 0.12, 0.1, 0.02, 12);
        this.noise(0.18, 0.1, 3000 * k, "bandpass", 0.03, 1);
        break;
      case "glass":
        this.noise(0.35, 0.22, 6000, "highpass", 0, 0.8);
        this.ring(2800 * k, 0.5, 0.07, 0, 30);
        this.ring(3900 * k, 0.4, 0.05, 0.02, 30);
        this.ring(5200 * k, 0.3, 0.03, 0.05, 30);
        break;
      case "grass":
      case "plant":
        this.noise(0.15, 0.18, 2000 * k, "bandpass", 0, 0.7);
        break;
      case "sand":
      case "snow":
      case "gravel":
        this.crumble(8, 0.16, 0.2, 1600 * k);
        break;
      default:
        this.noise(0.2, 0.22, 800 * k, "lowpass", 0, 0.8);
        this.ring(200 * k, 0.2, 0.15, 0, 5);
    }
  }

  place(mat: Material) {
    if (!this.throttle("place", 0.06)) return;
    if (this.placeSample(mat)) return;
    const k = 0.92 + Math.random() * 0.16;
    switch (mat) {
      case "wood":
        this.click(0.12, 0, 1100 * k);
        this.ring(380 * k, 0.1, 0.14, 0, 10);
        break;
      case "stone":
      case "metal":
        this.click(0.14, 0, 1400 * k);
        this.ring(600 * k, 0.08, 0.1, 0, 12);
        break;
      case "glass":
        this.ring(3000 * k, 0.2, 0.06, 0, 30);
        this.click(0.06, 0, 4500);
        break;
      default:
        this.ring(160 * k, 0.1, 0.14, 0, 4);
        this.noise(0.05, 0.08, 1500 * k, "bandpass", 0, 0.8);
    }
  }

  /* =====================================================================
   *  Combat, Tools, Food & UI
   * ===================================================================== */

  /** a blade or fist through the air; `power` 0..1 makes a heavier, lower, longer whoosh */
  /** the whoosh of a weapon (or fist) cutting the air: a sweep of noise bands that climbs in pitch, plus a body sound per weapon */
  swing(power = 0.4, weapon: "sword" | "axe" | "fist" = "fist") {
    if (!this.throttle("swing", 0.12)) return;
    const p = Math.min(1, Math.max(0, power));
    const v = 0.3 + p * 0.25;
    const lo = weapon === "axe" ? 420 : 700;
    this.noise(0.07, v, lo, "bandpass", 0, 1.3);
    this.noise(0.08, v * 0.95, lo * 2, "bandpass", 0.035, 1.3);
    this.noise(0.09, v * 0.8, lo * 3.6, "bandpass", 0.07, 1.5);
    if (weapon === "sword") {
      // thin steel "shing"
      this.tone(2300, 0.14, { type: "triangle", vol: 0.07, slide: 4200 });
      this.tone(3100, 0.1, { type: "sine", vol: 0.04, delay: 0.02, slide: 4800 });
    } else if (weapon === "axe") {
      // heavy head: a low "whoomp"
      this.tone(170, 0.2, { type: "sine", vol: 0.26, slide: 70 });
      this.noise(0.16, 0.18, 300, "lowpass", 0.02);
    } else {
      this.tone(300, 0.08, { type: "sine", vol: 0.08, slide: 160 });
    }
  }

  hit(crit = false) {
    // recorded wood "thunk" for the body of the blow; a stone tick on a critical. Plain noise when the recordings are not ready yet.
    const ok = this.playSample("dig_choppy", { vol: crit ? 1.9 : 1.5, rate: crit ? 0.8 : 0.92, jitter: 0.05, maxDur: 0.3 });
    if (crit) this.playSample("dig_cracky", { vol: 1.1, rate: 1.1, delay: 0.015, maxDur: 0.2 });
    if (!ok) this.noise(0.1, crit ? 0.4 : 0.32, 700, "lowpass");
  }

  /** the last blow: a deeper crunch and a short rising sparkle for the defeat */
  finisher() {
    if (!this.throttle("finisher", 0.2)) return;
    this.noise(0.22, 0.28, 700, "lowpass");
    this.tone(90, 0.2, { type: "triangle", vol: 0.24, slide: 45 });
    this.tone(660, 0.12, { type: "sine", vol: 0.07, delay: 0.1, slide: 990 });
  }

  /** a shield-like knock when a monster's hit lands on armor */
  armorHit() {
    if (!this.throttle("armor_hit", 0.1)) return;
    this.tone(520, 0.08, { type: "square", vol: 0.06, slide: 260 });
    this.noise(0.08, 0.12, 2600, "bandpass", 0, 2);
  }

  bowDraw() {
    this.tone(180, 0.22, { type: "sine", vol: 0.08, slide: 440 });
    this.noise(0.2, 0.06, 1200, "bandpass");
  }

  bowShoot() {
    this.noise(0.14, 0.24, 2800, "highpass");
    this.tone(480, 0.12, { type: "sine", vol: 0.14, slide: 190 });
  }

  arrowHit() {
    this.tone(850, 0.08, { type: "square", vol: 0.14, slide: 320 });
    this.noise(0.08, 0.12, 2200, "bandpass");
  }

  hurt() {
    if (this.playSample("player_damage", { vol: 1.8, jitter: 0.04 })) return;
    // Classic "OOF!" sound
    this.vocalize({
      pitchTrack: [160, 115, 80],
      duration: 0.22,
      formants: [
        { f: 580, gain: 1.2, q: 4.5 },
        { f: 1050, gain: 0.7, q: 5.5 },
      ],
      volume: 0.45,
      throatRoughness: 0.3,
    });
    this.noise(0.14, 0.18, 750, "lowpass");
  }

  die() {
    this.vocalize({
      pitchTrack: [180, 140, 95, 60],
      duration: 0.65,
      formants: [
        { f: 620, gain: 1.1, q: 4.0 },
        { f: 1100, gain: 0.6, q: 5.0 },
      ],
      volume: 0.48,
      throatRoughness: 0.4,
    });
    this.noise(0.3, 0.25, 600, "lowpass", 0.1);
  }

  eat() {
    for (let i = 0; i < 3; i++) {
      this.noise(0.08, 0.16, 1400 + i * 200, "bandpass", i * 0.14, 1.8);
      this.tone(220 + i * 40, 0.06, { type: "triangle", vol: 0.08, delay: i * 0.14, slide: 320 });
    }
  }

  jump() {
    this.tone(260, 0.09, { type: "triangle", vol: 0.1, slide: 420 });
    this.noise(0.06, 0.08, 1200, "bandpass");
  }

  land(hard = false) {
    this.noise(hard ? 0.18 : 0.09, hard ? 0.32 : 0.16, 480, "lowpass");
    if (hard) {
      this.tone(85, 0.18, { type: "sine", vol: 0.28, slide: 40 });
    }
  }

  splash() {
    this.noise(0.4, 0.32, 2200, "bandpass", 0, 0.6);
    this.noise(0.25, 0.2, 700, "lowpass", 0.04);
    for (let i = 0; i < 4; i++) {
      this.tone(550 + Math.random() * 600, 0.09, {
        type: "sine",
        vol: 0.08,
        delay: 0.06 + i * 0.04,
        slide: 1400,
      });
    }
  }

  swim() {
    if (!this.throttle("swim", 0.45)) return;
    this.noise(0.25, 0.12, 850, "lowpass", 0, 0.7);
    this.tone(360 + Math.random() * 150, 0.1, { type: "sine", vol: 0.04, slide: 650, delay: 0.05 });
  }

  explode() {
    const ctx = this.ensure();
    if (!ctx) return;
    if (this.playSample("tnt_explode", { vol: 1.1, jitter: 0.03 })) {
      this.tone(48, 0.9, { type: "sine", vol: 0.25, slide: 26 });
      return;
    }
    this.noise(1.6, 0.65, 650, "lowpass", 0, 0.6);
    this.noise(0.4, 0.45, 2600, "lowpass");
    this.tone(52, 1.1, { type: "sine", vol: 0.55, slide: 24 });
  }

  /** the strike of flint on steel: two sharp ticks and the soft whoosh of the flame catching */
  flint() {
    this.noise(0.03, 0.34, 4200, "bandpass", 0, 2);
    this.noise(0.025, 0.3, 5200, "bandpass", 0.07, 2);
    this.noise(0.3, 0.16, 900, "lowpass", 0.12);
  }

  /** crackling of a fire; louder the closer it is (0..1) */
  fireCrackle(near: number) {
    if (!this.throttle("fire", 0.22)) return;
    const n = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) this.noise(0.02 + Math.random() * 0.03, (0.05 + Math.random() * 0.08) * near, 1800 + Math.random() * 2500, "bandpass", i * 0.05 + Math.random() * 0.06, 1.4);
    this.noise(0.4, 0.035 * near, 500, "lowpass");
  }

  /** a few quick glides high in the treble: a small bird somewhere in the trees */
  birdChirp() {
    if (!this.throttle("bird", 1.5)) return;
    const base = 2600 + Math.random() * 1800;
    const n = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const f = base * (1 + (Math.random() - 0.5) * 0.25);
      this.tone(f, 0.09, { type: "sine", vol: 0.028 * settings.ambient, slide: f * (Math.random() < 0.5 ? 1.35 : 0.75), delay: i * 0.13 });
    }
  }

  /** a cricket at night: a short run of tiny pulses */
  cricket() {
    if (!this.throttle("cricket", 1.2)) return;
    const f = 4300 + Math.random() * 500;
    for (let i = 0; i < 4; i++) this.tone(f, 0.03, { type: "sine", vol: 0.018 * settings.ambient, delay: i * 0.055 });
  }

  /** one soft patter of rain */
  rainTick() {
    this.noise(0.04, 0.03 * settings.ambient, 6000 + Math.random() * 2500, "highpass", Math.random() * 0.05);
  }

  /** a wooden door: a short creak when it opens, a knock when it closes */
  door(open: boolean) {
    // old hinge: a wobbling squeak over a wooden rattle, then a thump on the frame when it shuts
    if (open) {
      this.tone(260, 0.38, { type: "sawtooth", vol: 0.06, slide: 420 });
      this.tone(520, 0.3, { type: "square", vol: 0.018, slide: 760, delay: 0.04 });
      this.tone(150, 0.2, { type: "triangle", vol: 0.1, slide: 110 });
      this.noise(0.25, 0.12, 900, "bandpass", 0.02, 1.4);
      this.noise(0.05, 0.14, 1800, "bandpass", 0.3, 1.2);
    } else {
      this.tone(330, 0.2, { type: "sawtooth", vol: 0.04, slide: 200 });
      this.tone(95, 0.16, { type: "sine", vol: 0.3, slide: 50, delay: 0.14 });
      this.noise(0.08, 0.28, 700, "lowpass", 0.14);
      this.noise(0.04, 0.1, 2400, "bandpass", 0.15, 1.6);
    }
  }

  sizzle() {
    if (!this.throttle("sizzle", 0.25)) return;
    this.noise(0.8, 0.24, 4500, "highpass", 0, 0.6);
    this.noise(0.5, 0.14, 1800, "bandpass", 0.08, 1.2);
  }

  fall() {
    this.noise(0.5, 0.15, 900, "bandpass", 0, 0.6);
  }

  ore(combo: number) {
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19];
    const step = scale[Math.min(combo - 1, scale.length - 1)];
    const freq = 523 * Math.pow(2, step / 12);
    this.tone(freq, 0.32, { type: "triangle", vol: 0.18, slide: freq * 1.02 });
    this.tone(freq * 1.5, 0.25, { type: "sine", vol: 0.1, delay: 0.04 });
  }

  combo(level: number) {
    this.tone(680 + level * 65, 0.22, { type: "square", vol: 0.1, slide: 1050 + level * 65 });
  }

  ui() {
    this.uiClick();
  }

  /** a short wooden tick for every menu button */
  uiClick() {
    if (!settings.uiSounds || !this.throttle("ui_click", 0.05)) return;
    this.tone(540, 0.045, { type: "triangle", vol: 0.1, slide: 340 });
    this.noise(0.025, 0.05, 2400, "bandpass", 0, 1.2);
  }

  /** a softer, lower tick for closing and going back */
  back() {
    if (!settings.uiSounds || !this.throttle("ui_click", 0.05)) return;
    this.tone(380, 0.05, { type: "triangle", vol: 0.09, slide: 230 });
  }

  /* ---------------------------------------------------------------
   *  Background music: a slow, generated tune (pentatonic over a four-chord loop)
   * --------------------------------------------------------------- */
  private musicBus: GainNode | null = null;
  private musicTimer: number | null = null;
  private musicStep = 0;

  /** a soft piano-like pluck: sine body, quiet octave partial, fast attack and a long fade */
  private pluck(freq: number, at: number, vol: number, dur = 2.6) {
    const ctx = this.ctx;
    const bus = this.musicBus;
    if (!ctx || !bus) return;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 2400;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.012);
    g.gain.exponentialRampToValueAtTime(vol * 0.35, at + 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    g.connect(lp).connect(bus);
    for (const [mult, level, type] of [[1, 1, "sine"], [2, 0.22, "sine"], [3, 0.07, "triangle"]] as const) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq * mult;
      const og = ctx.createGain();
      og.gain.value = level;
      osc.connect(og).connect(g);
      osc.start(at);
      osc.stop(at + dur + 0.1);
    }
  }

  /** a slow pad: two slightly detuned saws under a low filter */
  private pad(freq: number, at: number, vol: number, dur: number) {
    const ctx = this.ctx;
    const bus = this.musicBus;
    if (!ctx || !bus) return;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 650;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(vol, at + dur * 0.4);
    g.gain.linearRampToValueAtTime(0.0001, at + dur);
    g.connect(lp).connect(bus);
    for (const detune of [-6, 6]) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = freq;
      osc.detune.value = detune;
      osc.connect(g);
      osc.start(at);
      osc.stop(at + dur + 0.1);
    }
  }

  /** a soft bell: a sine with two inharmonic partials, quick strike and a long ring */
  private bell(freq: number, at: number, vol: number, dur = 3.6) {
    const ctx = this.ctx;
    const bus = this.musicBus;
    if (!ctx || !bus) return;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    g.connect(bus);
    for (const [mult, level] of [[1, 1], [2.76, 0.22], [5.4, 0.07]] as const) {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = freq * mult;
      const og = ctx.createGain();
      og.gain.value = level;
      osc.connect(og).connect(g);
      osc.start(at);
      osc.stop(at + dur + 0.1);
    }
  }

  private musicStyleName = "calm";

  /** the game says what the moment feels like; the settings can pin one style instead */
  setMusicMood(mood: string) {
    const wanted = settings.musicStyle === "auto" ? mood : settings.musicStyle;
    if (wanted === this.musicStyleName || !MUSIC_STYLES[wanted]) return;
    this.musicStyleName = wanted;
    this.musicStep = 0;
  }

  private musicTick() {
    const ctx = this.ensure();
    if (!ctx || !this.musicBus || ctx.state !== "running") return;
    const style = MUSIC_STYLES[this.musicStyleName] ?? MUSIC_STYLES.calm;
    const now = ctx.currentTime + 0.05;
    const chord = style.chords[Math.floor(this.musicStep / style.chordSteps) % style.chords.length].map(noteFreq);
    const beat = this.musicStep % style.chordSteps;
    const play = (f: number, vol: number, dur: number) => {
      if (style.voice === "bell") this.bell(f, now, vol * 0.9, dur + 1);
      else if (style.voice === "soft") this.pad(f, now, vol * 0.55, dur + 1.4);
      else this.pluck(f, now, vol, dur);
    };
    if (beat === 0) {
      this.pluck(chord[0] * 2, now, style.bass, style.chordSteps * style.step + 0.6);
      this.pad(chord[1], now, style.pad, style.chordSteps * style.step + 0.8);
      this.pad(chord[3], now, style.pad * 0.7, style.chordSteps * style.step + 0.8);
    }
    const chance = beat % 2 === 0 ? style.chance[0] : style.chance[1];
    if (beat !== 0 && Math.random() < chance) {
      const f = chord[2 + Math.floor(Math.random() * 4)];
      play(f * (Math.random() < style.octave ? 2 : 1), 0.075 + Math.random() * 0.03, 2.6);
    }
    // a long rest every so often, the way a calm tune breathes
    if (this.musicStep % (style.chordSteps * 4) === style.chordSteps * 4 - 1 && Math.random() < 0.5) this.musicStep += style.chordSteps;
    this.musicStep++;
  }

  private musicLoop = () => {
    this.musicTick();
    const style = MUSIC_STYLES[this.musicStyleName] ?? MUSIC_STYLES.calm;
    this.musicTimer = window.setTimeout(this.musicLoop, style.step * 1000);
  };

  startMusic() {
    if (this.musicTimer !== null) return;
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    if (!this.musicBus) {
      const bus = ctx.createGain();
      const delay = ctx.createDelay(1.5);
      delay.delayTime.value = 0.45 * 3 / 2;
      const fb = ctx.createGain();
      fb.gain.value = 0.3;
      const wet = ctx.createGain();
      wet.gain.value = 0.35;
      if (this.reverbNode) {
        const room = ctx.createGain();
        room.gain.value = 0.9;
        bus.connect(room).connect(this.reverbNode);
      }
      bus.connect(this.master);
      bus.connect(delay);
      delay.connect(fb).connect(delay);
      delay.connect(wet).connect(this.master);
      this.musicBus = bus;
    }
    this.applyVolume();
    this.musicLoop();
  }

  /** rain as a steady wash of noise; indoors it is dull and quieter. level 0 fades it out */
  private rainGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  setRain(level: number, muffled: boolean) {
    const ctx = this.ensure();
    if (!ctx || !this.dry) return;
    if (!this.rainGain) {
      if (level <= 0 || !this.pinkNoiseBuffer) return;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 7000;
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 500;
      const layer = (buffer: AudioBuffer, hpFreq: number, level2: number) => {
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        src.loopStart = Math.random();
        const f = ctx.createBiquadFilter();
        f.type = "highpass";
        f.frequency.value = hpFreq;
        const g2 = ctx.createGain();
        g2.gain.value = level2;
        src.connect(f).connect(g2).connect(hp);
        src.start();
      };
      layer(this.pinkNoiseBuffer, 300, 1);
      if (this.noiseBuffer) layer(this.noiseBuffer, 3500, 0.35);
      hp.connect(lp).connect(gain).connect(this.dry);
      this.rainGain = gain;
      this.rainFilter = lp;
    }
    const t = ctx.currentTime;
    this.rainGain.gain.setTargetAtTime(level * 0.17 * settings.ambient * (muffled ? 0.5 : 1), t, 0.7);
    this.rainFilter!.frequency.setTargetAtTime(muffled ? 800 : 7000, t, 0.5);
  }

  select() {
    this.tone(850, 0.04, { type: "triangle", vol: 0.06 });
  }

  open() {
    this.tone(320, 0.12, { type: "triangle", vol: 0.12, slide: 580 });
    this.noise(0.1, 0.08, 1200, "bandpass");
  }

  close() {
    this.tone(520, 0.12, { type: "triangle", vol: 0.12, slide: 280 });
    this.noise(0.1, 0.08, 1000, "bandpass");
  }

  deny() {
    this.tone(180, 0.14, { type: "square", vol: 0.08, slide: 120 });
  }

  craft() {
    this.tone(523, 0.12, { type: "triangle", vol: 0.14 });
    this.tone(659, 0.12, { type: "triangle", vol: 0.14, delay: 0.06 });
    this.tone(784, 0.18, { type: "triangle", vol: 0.18, delay: 0.12 });
  }

  pickup() {
    if (!this.throttle("pickup", 0.06)) return;
    this.tone(880, 0.07, { type: "triangle", vol: 0.12, slide: 1200 });
  }

  slot() {
    this.tone(520, 0.04, { type: "sine", vol: 0.08 });
  }

  start() {
    [392, 523, 659, 784].forEach((f, i) => {
      this.tone(f, 0.35, { type: "triangle", vol: 0.12, delay: i * 0.08, attack: 0.01 });
    });
  }

  over() {
    [523, 440, 349, 262].forEach((f, i) => {
      this.tone(f, 0.45, { type: "sawtooth", vol: 0.12, delay: i * 0.14 });
    });
  }

  ambient(night: boolean) {
    const base = night ? 174.6 : 261.6;
    [1, 1.5, 2].forEach((mult, i) => {
      this.tone(base * mult, 2.8, { type: "sine", vol: night ? 0.04 : 0.035, delay: i * 0.2, attack: 0.6 });
    });
  }

  // Blizzard howling wind ambience (for Cold Apocalypse)
  setBlizzard(active: boolean, intensity = 1.0) {
    const ctx = this.ensure();
    if (!ctx || !this.dry) return;

    if (!this.ambientWindGain) {
      if (!this.pinkNoiseBuffer) return;
      const src = ctx.createBufferSource();
      src.buffer = this.pinkNoiseBuffer;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 650;
      filter.Q.value = 2.5;

      // LFO for whistling gusts
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.25;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 350;
      lfo.connect(lfoGain).connect(filter.frequency);
      lfo.start();

      this.ambientWindGain = ctx.createGain();
      this.ambientWindGain.gain.value = 0;

      src.connect(filter).connect(this.ambientWindGain).connect(this.dry);
      src.start();
    }

    const target = active ? 0.18 * Math.min(1, intensity) * settings.ambient : 0;
    this.ambientWindGain.gain.setTargetAtTime(target, ctx.currentTime, 1.0);
  }

  // Campfire warm crackle
  campfireCrackle() {
    if (!this.throttle("campfire_crackle", 0.12)) return;
    this.noise(0.04, 0.12, 3200 + Math.random() * 1200, "highpass");
    if (Math.random() < 0.4) {
      this.tone(140 + Math.random() * 80, 0.05, { type: "sine", vol: 0.06 });
    }
  }

  /** the villager's nasal "hrmm", a little different every time */
  villagerHmm() {
    if (!this.throttle("villager_hmm", 0.9)) return;
    const f = 175 + Math.random() * 35;
    const double = Math.random() < 0.35;
    for (let i = 0; i < (double ? 2 : 1); i++) {
      this.vocalize({
        pitchTrack: [f * 0.95, f * 1.2, f],
        duration: 0.42,
        delay: i * 0.3,
        formants: [
          { f: 430, gain: 1.1, q: 5.0 },
          { f: 1150, gain: 0.8, q: 6.0 },
          { f: 2350, gain: 0.3, q: 6.0 },
        ],
        formantsEnd: [
          { f: 520, gain: 1.0, q: 5.0 },
          { f: 1000, gain: 0.75, q: 6.0 },
          { f: 2300, gain: 0.25, q: 6.0 },
        ],
        volume: 0.65,
        throatRoughness: 0.2,
        tremoloRate: 5,
        tremoloDepth: 5,
      });
    }
  }

  villagerHurt() {
    if (!this.throttle("villager_hurt", 0.4)) return;
    const f = 250 + Math.random() * 30;
    this.vocalize({
      pitchTrack: [f, f * 1.35, f * 0.9],
      duration: 0.3,
      formants: [
        { f: 560, gain: 1.1, q: 5.0 },
        { f: 1350, gain: 0.8, q: 5.5 },
        { f: 2500, gain: 0.3, q: 6.0 },
      ],
      volume: 0.65,
      throatRoughness: 0.3,
      flutterRate: 34,
      flutterDepth: 0.25,
    });
  }

  // Mob Sound Dispatcher
  /* ---- hurt / death voices and footsteps: every mob gets its own ---- */

  cowHurt() {
    if (!this.throttle("cow_hurt", 0.4)) return;
    if (this.playSample("cow_hurt", { vol: 1 })) return;
    this.vocalize({
      pitchTrack: [150, 190, 120],
      duration: 0.42,
      formants: [
        { f: 480, gain: 1.2, q: 4.0 },
        { f: 1100, gain: 0.6, q: 5.0 },
      ],
      volume: 0.42,
      throatRoughness: 0.5,
      flutterRate: 18,
      flutterDepth: 0.2,
    });
  }

  chickenSquawk() {
    if (!this.throttle("chicken_squawk", 0.3)) return;
    if (this.playSample("chicken_hurt", { vol: 1 })) return;
    for (let i = 0; i < 3; i++) {
      this.tone(1500 + Math.random() * 500, 0.07, { type: "sawtooth", vol: 0.1, slide: -500, delay: i * 0.085 });
      this.noise(0.06, 0.05, 2800, "bandpass", i * 0.085, 3);
    }
  }

  creeperHurt() {
    if (!this.throttle("creeper_hurt", 0.35)) return;
    if (this.playSample("creeper_fuse", { vol: 1, rate: 1.25, maxDur: 0.3 })) return;
    this.noise(0.28, 0.3, 5200, "bandpass", 0, 1.6, true);
    this.tone(330, 0.2, { type: "triangle", vol: 0.08, slide: -140 });
  }

  spiderHurt() {
    if (!this.throttle("spider_hurt", 0.35)) return;
    if (this.playSample("spider_hurt", { vol: 1 })) return;
    this.noise(0.3, 0.2, 5600, "bandpass", 0, 4, true);
    this.tone(1600, 0.22, { type: "sawtooth", vol: 0.07, slide: -900 });
    this.spiderChitter();
  }

  skeletonHurt() {
    if (!this.throttle("skeleton_hurt", 0.3)) return;
    if (this.playSample("skeleton_hurt", { vol: 1 })) return;
    for (let i = 0; i < 4; i++) {
      this.tone(520 + Math.random() * 380, 0.035, { type: "square", vol: 0.1, slide: -200, delay: i * 0.035 });
      this.noise(0.03, 0.1, 4200, "highpass", i * 0.035);
    }
  }

  /** the last sound a mob makes: lower and longer than its hurt cry */
  mobDie(kind: number) {
    const dying: { group: string; rate: number }[] = [
      { group: "pig_hurt", rate: 0.8 },
      { group: "sheep_idle", rate: 0.75 },
      { group: "cow_hurt", rate: 0.8 },
      { group: "zombie_death", rate: 1 },
      { group: "chicken_hurt", rate: 0.9 },
      { group: "skeleton_death", rate: 1 },
      { group: "creeper_death", rate: 1 },
      { group: "spider_death", rate: 1 },
    ];
    const d = dying[kind];
    if (d && this.playSample(d.group, { vol: 1, rate: d.rate })) return;
    switch (kind) {
      case 0:
        this.vocalize({ pitchTrack: [420, 300, 120], duration: 0.75, formants: [{ f: 700, gain: 1.1, q: 3 }, { f: 1500, gain: 0.5, q: 4 }], volume: 0.4, throatRoughness: 0.6 });
        break;
      case 1:
        this.vocalize({ pitchTrack: [330, 260, 150], duration: 0.8, formants: [{ f: 900, gain: 1.1, q: 3 }, { f: 1800, gain: 0.4, q: 4 }], volume: 0.38, tremoloRate: 22, tremoloDepth: 0.4 });
        break;
      case 2:
        this.vocalize({ pitchTrack: [130, 95, 55], duration: 1.0, formants: [{ f: 300, gain: 1.3, q: 4 }, { f: 700, gain: 0.7, q: 4 }], volume: 0.46, throatRoughness: 0.6 });
        break;
      case 3:
        this.vocalize({ pitchTrack: [110, 80, 45], duration: 1.1, formants: [{ f: 400, gain: 1.3, q: 4 }, { f: 850, gain: 0.7, q: 4.5 }], volume: 0.44, throatRoughness: 0.9, tremoloRate: 5, tremoloDepth: 3 });
        break;
      case 4:
        this.chickenSquawk();
        this.tone(900, 0.4, { type: "sawtooth", vol: 0.07, slide: -700, delay: 0.25 });
        break;
      case 5:
        for (let i = 0; i < 7; i++) {
          this.tone(260 + Math.random() * 360, 0.04, { type: "square", vol: 0.09, slide: -120, delay: i * 0.05 + Math.random() * 0.02 });
          this.noise(0.04, 0.1, 3600, "highpass", i * 0.05);
        }
        break;
      case 6:
        this.noise(0.5, 0.3, 4400, "bandpass", 0, 1.2, true);
        break;
      case 7:
        this.spiderHurt();
        this.noise(0.55, 0.1, 3000, "bandpass", 0.2, 2, true);
        break;
      case 8:
        this.vocalize({ pitchTrack: [210, 170, 110], duration: 0.7, formants: [{ f: 460, gain: 1.2, q: 4 }, { f: 1200, gain: 0.6, q: 5 }], volume: 0.4, throatRoughness: 0.4 });
        break;
      default:
        this.tone(180, 0.4, { type: "sawtooth", vol: 0.15, slide: -100 });
    }
  }

  /** footfall of a walking mob; `v` (0..1) is how close it is */
  mobStep(kind: number, v = 1) {
    if (!this.throttle(`mobstep_${kind}`, 0.12)) return;
    const j = 0.85 + Math.random() * 0.3;
    switch (kind) {
      case 2: // cow: heavy hoof thud
        this.tone(95 * j, 0.12, { type: "sine", vol: 0.2 * v, slide: -35 });
        this.noise(0.07, 0.12 * v, 700, "lowpass");
        break;
      case 0:
      case 1: // pig, sheep: lighter hoof
        this.tone(130 * j, 0.08, { type: "sine", vol: 0.12 * v, slide: -40 });
        this.noise(0.05, 0.1 * v, 1100, "lowpass");
        break;
      case 4: // chicken: tiny pat
        this.noise(0.025, 0.06 * v, 2600 * j, "bandpass", 0, 2);
        break;
      case 3: // zombie: dragging shuffle
        this.noise(0.12, 0.15 * v, 520 * j, "lowpass", 0, 1);
        this.tone(70 * j, 0.1, { type: "sine", vol: 0.1 * v, slide: -20 });
        break;
      case 5: // skeleton: bone clack
        this.tone(900 * j, 0.03, { type: "square", vol: 0.06 * v, slide: -300 });
        this.noise(0.03, 0.08 * v, 3800, "highpass");
        break;
      case 7: // spider: quick ticks
        this.noise(0.02, 0.07 * v, 3600 * j, "bandpass", 0, 4);
        this.noise(0.02, 0.05 * v, 3000 * j, "bandpass", 0.04, 4);
        break;
      case 8: // villager: soft shoe
        this.noise(0.06, 0.09 * v, 800 * j, "lowpass");
        break;
      default:
        this.noise(0.05, 0.08 * v, 900, "lowpass");
    }
  }

  mob(kind: number) {
    switch (kind) {
      case 0:
        this.pigOink();
        break;
      case 1:
        this.sheepBaa();
        break;
      case 2:
        this.cowMoo();
        break;
      case 3:
        this.zombieGroan();
        break;
      case 4:
        this.chickenCluck();
        break;
      case 5:
        this.skeletonRattle();
        break;
      case 6:
        this.creeperHiss();
        break;
      case 7:
        this.spiderChitter();
        break;
      case 8:
        this.villagerHmm();
        break;
      default:
        this.pigOink();
    }
  }

  mobHurt(kind: number) {
    this.hit();
    switch (kind) {
      case 0:
        this.pigSqueal();
        break;
      case 1:
        this.sheepHurt();
        break;
      case 2:
        this.cowHurt();
        break;
      case 3:
        this.zombieHurt();
        break;
      case 4:
        this.chickenSquawk();
        break;
      case 5:
        this.skeletonHurt();
        break;
      case 6:
        this.creeperHurt();
        break;
      case 7:
        this.spiderHurt();
        break;
      case 8:
        this.villagerHurt();
        break;
      default:
        this.tone(200, 0.2, { type: "square", vol: 0.2 });
    }
  }
}

export const sound = new SoundEngine();
