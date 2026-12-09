import type {
  AcousticBlueprint,
  AtmosphereType,
  LiveShapingState,
  MelodyVoice,
  MusicalScale,
} from '../types/dream';

const SCALE_INTERVALS: Record<MusicalScale, number[]> = {
  lydian: [0, 2, 4, 6, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  pentatonic_minor: [0, 3, 5, 7, 10],
  pentatonic_major: [0, 2, 4, 7, 9],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  whole_tone: [0, 2, 4, 6, 8, 10],
  hirajoshi: [0, 2, 3, 7, 8],
};

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function scaleDegreeToMidi(rootMidi: number, scale: MusicalScale, degree: number): number {
  const intervals = SCALE_INTERVALS[scale] ?? SCALE_INTERVALS.lydian;
  const len = intervals.length;
  const octaveOffset = Math.floor(degree / len);
  const index = ((degree % len) + len) % len;
  return rootMidi + octaveOffset * 12 + intervals[index];
}

function createImpulseResponse(
  ctx: BaseAudioContext,
  decayNorm: number
): AudioBuffer {
  const duration = 2.2 + decayNorm * 3.6;
  const length = Math.floor(ctx.sampleRate * duration);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      // Exponential tail with gentle initial bloom to avoid harsh metallic attack
      const bloom = Math.min(1, i / (ctx.sampleRate * 0.04));
      const envelope = bloom * Math.pow(1 - t, 1.8 + (1 - decayNorm) * 1.4);
      const white = Math.random() * 2 - 1;
      // Soft lowpass smoothing on impulse tail for warm room acoustics
      lastOut = lastOut * 0.65 + white * 0.35;
      data[i] = lastOut * envelope * 0.65;
    }
  }
  return impulse;
}

function createPinkNoiseBuffer(ctx: BaseAudioContext, seconds = 5): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const output = buffer.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055;
      b6 = white * 0.115926;
    }
    // Crossfade start/end for seamless looping
    const fadeSamples = Math.floor(ctx.sampleRate * 0.15);
    for (let i = 0; i < fadeSamples; i++) {
      const alpha = i / fadeSamples;
      const tailIdx = length - fadeSamples + i;
      const blended = output[i] * alpha + output[tailIdx] * (1 - alpha);
      output[i] = blended;
      output[tailIdx] = blended;
    }
  }
  return buffer;
}

export interface AudioMetrics {
  energy: number;
  low: number;
  mid: number;
  high: number;
  active: boolean;
}

export class DreamSoundscapeEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private masterFilter: BiquadFilterNode | null = null;
  private atmosphereGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private freqBins: Uint8Array<ArrayBuffer> | null = null;

  private activeNodes: AudioNode[] = [];
  private activeTimers: number[] = [];
  private isPlaying = false;
  private currentBlueprint: AcousticBlueprint | null = null;
  private shaping: LiveShapingState = {
    density: 0.45,
    brightness: 0.5,
    reverbMix: 0.65,
    atmosphereLevel: 0.55,
  };
  private motifStep = 0;
  private lastDegree = 0;
  private onNoteTrigger?: (degree: number, pan: number) => void;

  public setNoteCallback(cb?: (degree: number, pan: number) => void) {
    this.onNoteTrigger = cb;
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  public async start(
    blueprint: AcousticBlueprint,
    initialShaping?: Partial<LiveShapingState>
  ): Promise<void> {
    this.stopImmediate();

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    this.currentBlueprint = blueprint;
    this.shaping = {
      density: initialShaping?.density ?? blueprint.density,
      brightness: initialShaping?.brightness ?? blueprint.brightness,
      reverbMix: initialShaping?.reverbMix ?? blueprint.reverbDecay,
      atmosphereLevel: initialShaping?.atmosphereLevel ?? 0.55,
    };

    const ctx = this.ctx;
    const now = ctx.currentTime;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-16, now);
    compressor.knee.setValueAtTime(18, now);
    compressor.ratio.setValueAtTime(3, now);
    compressor.attack.setValueAtTime(0.02, now);
    compressor.release.setValueAtTime(0.35, now);

    const masterFilter = ctx.createBiquadFilter();
    masterFilter.type = 'lowpass';
    masterFilter.frequency.setValueAtTime(this.computeCutoffHz(this.shaping.brightness), now);
    masterFilter.Q.setValueAtTime(0.6, now);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(0.78, now + 2.2);

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.88;

    const dryGain = ctx.createGain();
    dryGain.gain.setValueAtTime(1 - this.shaping.reverbMix * 0.45, now);

    const wetGain = ctx.createGain();
    wetGain.gain.setValueAtTime(0.25 + this.shaping.reverbMix * 0.65, now);

    const convolver = ctx.createConvolver();
    convolver.buffer = createImpulseResponse(ctx, blueprint.reverbDecay);

    dryGain.connect(masterFilter);
    convolver.connect(wetGain);
    wetGain.connect(masterFilter);
    masterFilter.connect(compressor);
    compressor.connect(masterGain);
    masterGain.connect(analyser);
    analyser.connect(ctx.destination);

    this.masterGain = masterGain;
    this.dryGain = dryGain;
    this.wetGain = wetGain;
    this.masterFilter = masterFilter;
    this.analyser = analyser;
    this.freqBins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    this.activeNodes.push(compressor, masterFilter, masterGain, analyser, dryGain, wetGain, convolver);

    // 1. Harmonic Drone Foundation
    this.buildDroneLayer(ctx, blueprint, dryGain, convolver);

    // 2. Organic Environmental Atmosphere
    this.buildAtmosphereLayer(ctx, blueprint.atmosphere, dryGain, convolver);

    // 3. Magenta-Inspired Stochastic Melody Scheduler
    this.isPlaying = true;
    this.motifStep = 0;
    this.lastDegree = blueprint.motifIntervals[0] ?? 0;
    this.scheduleNextNote(blueprint, dryGain, convolver, 900);
  }

  public updateShaping(next: Partial<LiveShapingState>): void {
    this.shaping = { ...this.shaping, ...next };
    if (!this.ctx || !this.isPlaying) return;
    const now = this.ctx.currentTime;

    if (this.masterFilter && next.brightness !== undefined) {
      this.masterFilter.frequency.setTargetAtTime(
        this.computeCutoffHz(next.brightness),
        now,
        0.25
      );
    }
    if (this.dryGain && this.wetGain && next.reverbMix !== undefined) {
      this.dryGain.gain.setTargetAtTime(1 - next.reverbMix * 0.45, now, 0.25);
      this.wetGain.gain.setTargetAtTime(0.25 + next.reverbMix * 0.65, now, 0.25);
    }
    if (this.atmosphereGain && next.atmosphereLevel !== undefined) {
      this.atmosphereGain.gain.setTargetAtTime(
        0.05 + next.atmosphereLevel * 0.38,
        now,
        0.35
      );
    }
  }

  public stop(): void {
    if (!this.ctx || !this.masterGain || !this.isPlaying) {
      this.stopImmediate();
      return;
    }
    this.isPlaying = false;
    this.activeTimers.forEach((id) => window.clearTimeout(id));
    this.activeTimers = [];

    const now = this.ctx.currentTime;
    try {
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
      this.masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.9);
    } catch {
      // Ignore audio param errors on teardown
    }

    const nodesToClean = [...this.activeNodes];
    this.activeNodes = [];
    window.setTimeout(() => {
      if (!this.isPlaying) {
        this.cleanupNodes(nodesToClean);
      }
    }, 950);
  }

  public stopImmediate(): void {
    this.isPlaying = false;
    this.activeTimers.forEach((id) => window.clearTimeout(id));
    this.activeTimers = [];
    this.cleanupNodes(this.activeNodes);
    this.activeNodes = [];
    this.masterGain = null;
    this.dryGain = null;
    this.wetGain = null;
    this.masterFilter = null;
    this.atmosphereGain = null;
    this.analyser = null;
    this.freqBins = null;
  }

  public getMetrics(): AudioMetrics {
    if (!this.analyser || !this.freqBins || !this.isPlaying) {
      return { energy: 0, low: 0, mid: 0, high: 0, active: false };
    }
    this.analyser.getByteFrequencyData(this.freqBins);
    const len = this.freqBins.length;
    let low = 0;
    let mid = 0;
    let high = 0;
    const lowEnd = Math.floor(len * 0.2);
    const midEnd = Math.floor(len * 0.55);

    for (let i = 0; i < len; i++) {
      const val = this.freqBins[i] / 255;
      if (i < lowEnd) low += val;
      else if (i < midEnd) mid += val;
      else high += val;
    }
    low /= Math.max(1, lowEnd);
    mid /= Math.max(1, midEnd - lowEnd);
    high /= Math.max(1, len - midEnd);
    const energy = low * 0.45 + mid * 0.35 + high * 0.2;
    return { energy, low, mid, high, active: true };
  }

  private computeCutoffHz(brightness: number): number {
    return 650 + Math.pow(brightness, 1.45) * 6800;
  }

  private cleanupNodes(nodes: AudioNode[]): void {
    for (const node of nodes) {
      try {
        if ('stop' in node && typeof (node as AudioScheduledSourceNode).stop === 'function') {
          (node as AudioScheduledSourceNode).stop();
        }
      } catch {
        // Ignore already stopped sources
      }
      try {
        node.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    }
  }

  private buildDroneLayer(
    ctx: BaseAudioContext,
    blueprint: AcousticBlueprint,
    dryTarget: AudioNode,
    wetTarget: AudioNode
  ): void {
    const now = ctx.currentTime;
    const rootFreq = midiToFreq(blueprint.rootMidi - 12);
    const fifthMidi = scaleDegreeToMidi(blueprint.rootMidi, blueprint.scale, 3);
    const fifthFreq = midiToFreq(fifthMidi);
    const upperFreq = midiToFreq(blueprint.rootMidi + 12);

    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.setValueAtTime(
      blueprint.droneTimbre === 'glass_choir' ? 1400 : 720,
      now
    );
    droneFilter.Q.setValueAtTime(0.9, now);

    const droneGain = ctx.createGain();
    droneGain.gain.setValueAtTime(0.18, now);

    // Slow breathing LFO modulating filter & gentle swell
    const breathLfo = ctx.createOscillator();
    breathLfo.type = 'sine';
    breathLfo.frequency.setValueAtTime(0.065, now);

    const breathFilterDepth = ctx.createGain();
    breathFilterDepth.gain.setValueAtTime(240, now);
    breathLfo.connect(breathFilterDepth);
    breathFilterDepth.connect(droneFilter.frequency);

    const breathAmpDepth = ctx.createGain();
    breathAmpDepth.gain.setValueAtTime(0.045, now);
    breathLfo.connect(breathAmpDepth);
    breathAmpDepth.connect(droneGain.gain);

    breathLfo.start(now);

    const voices: Array<{ freq: number; type: OscillatorType; gain: number; detune: number }> =
      blueprint.droneTimbre === 'glass_choir'
        ? [
            { freq: rootFreq, type: 'sine', gain: 0.34, detune: -4 },
            { freq: rootFreq * 2, type: 'sine', gain: 0.18, detune: 5 },
            { freq: fifthFreq, type: 'triangle', gain: 0.14, detune: 3 },
            { freq: upperFreq, type: 'sine', gain: 0.1, detune: -6 },
          ]
        : blueprint.droneTimbre === 'bowed_string'
        ? [
            { freq: rootFreq, type: 'sawtooth', gain: 0.14, detune: -7 },
            { freq: rootFreq, type: 'sawtooth', gain: 0.14, detune: 7 },
            { freq: fifthFreq, type: 'triangle', gain: 0.16, detune: -3 },
          ]
        : blueprint.droneTimbre === 'tape_organ'
        ? [
            { freq: rootFreq, type: 'triangle', gain: 0.32, detune: -5 },
            { freq: rootFreq * 2, type: 'triangle', gain: 0.16, detune: 4 },
            { freq: fifthFreq, type: 'sine', gain: 0.18, detune: 2 },
          ]
        : [
            { freq: rootFreq, type: 'sine', gain: 0.38, detune: -5 },
            { freq: rootFreq, type: 'triangle', gain: 0.16, detune: 6 },
            { freq: fifthFreq, type: 'sine', gain: 0.18, detune: 3 },
            { freq: upperFreq, type: 'sine', gain: 0.08, detune: -4 },
          ];

    // Analog tape pitch drift LFO
    const driftLfo = ctx.createOscillator();
    driftLfo.type = 'sine';
    driftLfo.frequency.setValueAtTime(0.14, now);
    const driftDepth = ctx.createGain();
    driftDepth.gain.setValueAtTime(blueprint.detuneDrift * 12, now);
    driftLfo.connect(driftDepth);
    driftLfo.start(now);

    for (const v of voices) {
      const osc = ctx.createOscillator();
      osc.type = v.type;
      osc.frequency.setValueAtTime(v.freq, now);
      osc.detune.setValueAtTime(v.detune, now);
      driftDepth.connect(osc.detune);

      const g = ctx.createGain();
      g.gain.setValueAtTime(v.gain, now);
      osc.connect(g);
      g.connect(droneFilter);
      osc.start(now);
      this.activeNodes.push(osc, g);
    }

    droneFilter.connect(droneGain);
    droneGain.connect(dryTarget);
    droneGain.connect(wetTarget);

    this.activeNodes.push(droneFilter, droneGain, breathLfo, breathFilterDepth, breathAmpDepth, driftLfo, driftDepth);
  }

  private buildAtmosphereLayer(
    ctx: BaseAudioContext,
    atmosphere: AtmosphereType,
    dryTarget: AudioNode,
    wetTarget: AudioNode
  ): void {
    const now = ctx.currentTime;
    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = createPinkNoiseBuffer(ctx, 5);
    noiseSource.loop = true;

    const filter = ctx.createBiquadFilter();
    const atmGain = ctx.createGain();
    atmGain.gain.setValueAtTime(0.05 + this.shaping.atmosphereLevel * 0.38, now);
    this.atmosphereGain = atmGain;

    if (atmosphere === 'coastal_tide') {
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(420, now);
      filter.Q.setValueAtTime(0.7, now);

      const surfLfo = ctx.createOscillator();
      surfLfo.type = 'sine';
      surfLfo.frequency.setValueAtTime(0.085, now);
      const surfDepth = ctx.createGain();
      surfDepth.gain.setValueAtTime(260, now);
      surfLfo.connect(surfDepth);
      surfDepth.connect(filter.frequency);
      surfLfo.start(now);
      this.activeNodes.push(surfLfo, surfDepth);
    } else if (atmosphere === 'high_wind') {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(520, now);
      filter.Q.setValueAtTime(1.8, now);

      const windLfo = ctx.createOscillator();
      windLfo.type = 'sine';
      windLfo.frequency.setValueAtTime(0.11, now);
      const windDepth = ctx.createGain();
      windDepth.gain.setValueAtTime(240, now);
      windLfo.connect(windDepth);
      windDepth.connect(filter.frequency);
      windLfo.start(now);
      this.activeNodes.push(windLfo, windDepth);
    } else if (atmosphere === 'hearth_ember') {
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(580, now);
      filter.Q.setValueAtTime(0.5, now);
      this.scheduleEmberCrackles(ctx, dryTarget, wetTarget);
    } else if (atmosphere === 'deep_cave') {
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(260, now);
      filter.Q.setValueAtTime(1.6, now);
    } else if (atmosphere === 'quiet_static') {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1100, now);
      filter.Q.setValueAtTime(0.45, now);
    } else {
      // night_rain
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1650, now);
      filter.Q.setValueAtTime(0.55, now);
      this.scheduleRainDroplets(ctx, wetTarget);
    }

    noiseSource.connect(filter);
    filter.connect(atmGain);
    atmGain.connect(dryTarget);
    atmGain.connect(wetTarget);
    noiseSource.start(now);

    this.activeNodes.push(noiseSource, filter, atmGain);
  }

  private scheduleRainDroplets(ctx: BaseAudioContext, wetTarget: AudioNode): void {
    if (!this.isPlaying) return;
    const delayMs = 280 + Math.random() * (1400 - this.shaping.atmosphereLevel * 700);
    const id = window.setTimeout(() => {
      if (!this.isPlaying || !this.ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const panner = ctx.createStereoPanner();

      const freq = 900 + Math.random() * 1900;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.18, now + 0.045);

      const peak = 0.014 * (0.3 + this.shaping.atmosphereLevel);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

      panner.pan.setValueAtTime((Math.random() * 2 - 1) * 0.75, now);

      osc.connect(gain);
      gain.connect(panner);
      panner.connect(wetTarget);
      osc.start(now);
      osc.stop(now + 0.11);

      this.scheduleRainDroplets(ctx, wetTarget);
    }, delayMs);
    this.activeTimers.push(id);
  }

  private scheduleEmberCrackles(
    ctx: BaseAudioContext,
    dryTarget: AudioNode,
    wetTarget: AudioNode
  ): void {
    if (!this.isPlaying) return;
    const delayMs = 220 + Math.random() * 1100;
    const id = window.setTimeout(() => {
      if (!this.isPlaying || !this.ctx) return;
      const now = ctx.currentTime;
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.025), ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 3);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(1400 + Math.random() * 1800, now);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.05 * (0.3 + this.shaping.atmosphereLevel), now);

      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime((Math.random() * 2 - 1) * 0.55, now);

      src.connect(hp);
      hp.connect(g);
      g.connect(panner);
      panner.connect(dryTarget);
      panner.connect(wetTarget);
      src.start(now);

      this.scheduleEmberCrackles(ctx, dryTarget, wetTarget);
    }, delayMs);
    this.activeTimers.push(id);
  }

  private scheduleNextNote(
    blueprint: AcousticBlueprint,
    dryTarget: AudioNode,
    wetTarget: AudioNode,
    initialDelayMs?: number
  ): void {
    if (!this.isPlaying) return;

    const beatMs = (60 / blueprint.tempoBpm) * 1000;
    const densityFactor = 1.65 - this.shaping.density * 1.15;
    const jitter = 0.72 + Math.random() * 0.78;
    const waitMs = initialDelayMs ?? Math.max(480, beatMs * densityFactor * jitter);

    const id = window.setTimeout(() => {
      if (!this.isPlaying || !this.ctx) return;

      // Occasional silence breath so music feels meditative rather than robotic
      const playProbability = 0.42 + this.shaping.density * 0.52;
      if (Math.random() < playProbability) {
        const motif = blueprint.motifIntervals;
        let degree: number;

        if (Math.random() < 0.72) {
          degree = motif[this.motifStep % motif.length];
          this.motifStep++;
        } else {
          // Gentle Markov-like stepwise drift around previous degree
          const step = Math.random() < 0.5 ? 1 : -1;
          degree = Math.max(-2, Math.min(9, this.lastDegree + step));
        }

        const octaveLift = Math.random() < 0.18 ? 7 : 0;
        const midi = scaleDegreeToMidi(
          blueprint.rootMidi + 12,
          blueprint.scale,
          degree + octaveLift
        );
        const freq = midiToFreq(midi);
        const pan = (Math.random() * 2 - 1) * 0.52;

        this.triggerMelodyNote(
          this.ctx,
          blueprint.melodyVoice,
          freq,
          pan,
          blueprint.detuneDrift,
          dryTarget,
          wetTarget
        );

        this.lastDegree = degree;
        this.onNoteTrigger?.(degree, pan);
      }

      this.scheduleNextNote(blueprint, dryTarget, wetTarget);
    }, waitMs);

    this.activeTimers.push(id);
  }

  private triggerMelodyNote(
    ctx: BaseAudioContext,
    voice: MelodyVoice,
    freq: number,
    pan: number,
    detuneDrift: number,
    dryTarget: AudioNode,
    wetTarget: AudioNode,
    startTime?: number
  ): void {
    const now = startTime ?? ctx.currentTime;
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(pan, now);
    panner.connect(dryTarget);
    panner.connect(wetTarget);

    const driftCents = (Math.random() * 2 - 1) * detuneDrift * 10;
    const velocity = 0.13 + Math.random() * 0.08;

    if (voice === 'celesta_chime') {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();
      osc1.type = 'sine';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(freq, now);
      osc2.frequency.setValueAtTime(freq * 2.002, now);
      osc1.detune.setValueAtTime(driftCents, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(velocity * 0.75, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.4);

      const overtoneGain = ctx.createGain();
      overtoneGain.gain.setValueAtTime(0.22, now);

      osc1.connect(gain);
      osc2.connect(overtoneGain);
      overtoneGain.connect(gain);
      gain.connect(panner);
      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 3.6);
      osc2.stop(now + 3.6);
    } else if (voice === 'kalimba_pluck') {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.detune.setValueAtTime(driftCents, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(freq * 3.8, now);
      filter.frequency.exponentialRampToValueAtTime(freq * 1.1, now + 0.75);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(velocity * 0.9, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.9);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(panner);
      osc.start(now);
      osc.stop(now + 2.0);
    } else if (voice === 'breath_flute') {
      const osc = ctx.createOscillator();
      const vib = ctx.createOscillator();
      const vibGain = ctx.createGain();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.detune.setValueAtTime(driftCents, now);

      vib.type = 'sine';
      vib.frequency.setValueAtTime(4.2, now);
      vibGain.gain.setValueAtTime(8, now);
      vib.connect(vibGain);
      vibGain.connect(osc.detune);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(velocity * 0.7, now + 0.45);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.2);

      osc.connect(gain);
      gain.connect(panner);
      osc.start(now);
      vib.start(now);
      osc.stop(now + 3.4);
      vib.stop(now + 3.4);
    } else {
      // felt_piano
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc1.type = 'triangle';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(freq, now);
      osc2.frequency.setValueAtTime(freq * 0.5, now);
      osc1.detune.setValueAtTime(driftCents, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(freq * 2.4, now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(220, freq * 0.95), now + 1.4);

      const subGain = ctx.createGain();
      subGain.gain.setValueAtTime(0.28, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(velocity * 0.95, now + 0.032);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.6);

      osc1.connect(filter);
      osc2.connect(subGain);
      subGain.connect(filter);
      filter.connect(gain);
      gain.connect(panner);
      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 3.8);
      osc2.stop(now + 3.8);
    }
  }

  public async exportWavBlob(
    blueprint: AcousticBlueprint,
    shaping: LiveShapingState,
    durationSec = 20
  ): Promise<Blob> {
    const sampleRate = 44100;
    const length = sampleRate * durationSec;
    const offline = new OfflineAudioContext(2, length, sampleRate);

    const masterFilter = offline.createBiquadFilter();
    masterFilter.type = 'lowpass';
    masterFilter.frequency.setValueAtTime(this.computeCutoffHz(shaping.brightness), 0);

    const masterGain = offline.createGain();
    masterGain.gain.setValueAtTime(0.0001, 0);
    masterGain.gain.linearRampToValueAtTime(0.75, 2.0);
    masterGain.gain.setValueAtTime(0.75, durationSec - 2.5);
    masterGain.gain.linearRampToValueAtTime(0.0001, durationSec);

    const dryGain = offline.createGain();
    dryGain.gain.setValueAtTime(1 - shaping.reverbMix * 0.45, 0);

    const wetGain = offline.createGain();
    wetGain.gain.setValueAtTime(0.25 + shaping.reverbMix * 0.65, 0);

    const convolver = offline.createConvolver();
    convolver.buffer = createImpulseResponse(offline, blueprint.reverbDecay);

    dryGain.connect(masterFilter);
    convolver.connect(wetGain);
    wetGain.connect(masterFilter);
    masterFilter.connect(masterGain);
    masterGain.connect(offline.destination);

    // Offline drone
    const rootFreq = midiToFreq(blueprint.rootMidi - 12);
    const fifthFreq = midiToFreq(scaleDegreeToMidi(blueprint.rootMidi, blueprint.scale, 3));
    const droneGain = offline.createGain();
    droneGain.gain.setValueAtTime(0.16, 0);
    const oscA = offline.createOscillator();
    oscA.type = 'sine';
    oscA.frequency.setValueAtTime(rootFreq, 0);
    const oscB = offline.createOscillator();
    oscB.type = 'triangle';
    oscB.frequency.setValueAtTime(fifthFreq, 0);
    const gB = offline.createGain();
    gB.gain.setValueAtTime(0.35, 0);
    oscA.connect(droneGain);
    oscB.connect(gB);
    gB.connect(droneGain);
    droneGain.connect(dryGain);
    droneGain.connect(convolver);
    oscA.start(0);
    oscB.start(0);
    oscA.stop(durationSec);
    oscB.stop(durationSec);

    // Offline soft noise atmosphere
    const noiseSrc = offline.createBufferSource();
    noiseSrc.buffer = createPinkNoiseBuffer(offline, 5);
    noiseSrc.loop = true;
    const noiseFilter = offline.createBiquadFilter();
    noiseFilter.type = 'lowpass';
    noiseFilter.frequency.setValueAtTime(900, 0);
    const noiseGain = offline.createGain();
    noiseGain.gain.setValueAtTime(0.05 + shaping.atmosphereLevel * 0.3, 0);
    noiseSrc.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(dryGain);
    noiseGain.connect(convolver);
    noiseSrc.start(0);
    noiseSrc.stop(durationSec);

    // Offline melody schedule
    const beatSec = 60 / blueprint.tempoBpm;
    const stepSec = Math.max(0.75, beatSec * (1.5 - shaping.density * 0.95));
    let t = 0.8;
    let idx = 0;
    while (t < durationSec - 3.5) {
      const degree = blueprint.motifIntervals[idx % blueprint.motifIntervals.length] ?? 0;
      const midi = scaleDegreeToMidi(blueprint.rootMidi + 12, blueprint.scale, degree);
      this.triggerMelodyNote(
        offline,
        blueprint.melodyVoice,
        midiToFreq(midi),
        (Math.random() * 2 - 1) * 0.45,
        blueprint.detuneDrift,
        dryGain,
        convolver,
        t
      );
      idx++;
      t += stepSec * (0.8 + Math.random() * 0.55);
    }

    const rendered = await offline.startRendering();
    return audioBufferToWavBlob(rendered);
  }
}

function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1; // PCM
  const bitDepth = 16;
  const samples = buffer.length;
  const blockAlign = (numChannels * bitDepth) / 8;
  const byteRate = sampleRate * blockAlign;
  const dataSize = samples * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, format, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channels.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  for (let i = 0; i < samples; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

export const soundEngine = new DreamSoundscapeEngine();
