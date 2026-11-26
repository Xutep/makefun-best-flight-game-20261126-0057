// Synthesised sound: no audio files, everything is an oscillator or a
// filtered noise buffer built at run time. Engine hum follows the throttle,
// wind follows the speed, rings chime, touchdowns thud, crashes roar.
export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let windSrc = null;
  let windGain = null;
  let windFilter = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (started) return;
    started = true;
    try {
      const AC = window.AudioContext ?? window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      // Engine: two detuned saws through a low-pass, quiet by design.
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      const engineOsc2 = ctx.createOscillator();
      engineOsc2.type = 'sawtooth';
      engineOsc2.frequency.value = 55 * 1.007;
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 320;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(engineFilter);
      engineOsc2.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
      engineOsc2.start();
      // Wind: looped white noise through a band-pass.
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      windSrc = ctx.createBufferSource();
      windSrc.buffer = buf;
      windSrc.loop = true;
      windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 480;
      windFilter.Q.value = 0.6;
      windGain = ctx.createGain();
      windGain.gain.value = 0;
      windSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(ctx.destination);
      windSrc.start();
    } catch {
      ctx = null;
    }
  }

  function resume() {
    ensure();
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  // Called every frame with the live flight state.
  function update(state) {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const flying = state.screen === 'fly' || state.screen === 'landed';
    const engineLevel = flying ? 0.02 + state.throttle * 0.05 : 0;
    engineGain.gain.setTargetAtTime(engineLevel, t, 0.1);
    if (engineOsc) engineOsc.frequency.setTargetAtTime(52 + state.throttle * 78, t, 0.1);
    const windLevel = flying && state.airborne
      ? Math.min(0.09, state.speed * 0.0009)
      : 0;
    windGain.gain.setTargetAtTime(windLevel, t, 0.15);
    if (windFilter) windFilter.frequency.setTargetAtTime(320 + state.speed * 6, t, 0.2);
  }

  function blip(freq, dur, type, level, when = 0) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(level, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  function ring() {
    blip(880, 0.5, 'sine', 0.16);
    blip(1318, 0.6, 'sine', 0.12, 0.09);
  }

  function touchdown() {
    blip(70, 0.25, 'sine', 0.25);
    blip(140, 0.18, 'triangle', 0.12, 0.02);
  }

  function crash() {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const len = ctx.sampleRate * 0.7;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.5, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(t);
    blip(55, 0.5, 'sine', 0.3);
  }

  function toggleMute() {
    muted = !muted;
    if (ctx) {
      const t = ctx.currentTime;
      if (engineGain) engineGain.gain.setTargetAtTime(muted ? 0 : 0.03, t, 0.05);
      if (windGain) windGain.gain.setTargetAtTime(0, t, 0.05);
    }
    return muted;
  }

  return { resume, update, ring, touchdown, crash, toggleMute, isMuted: () => muted };
}
