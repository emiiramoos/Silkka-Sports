// Señales al leer un QR: vibración + tono corto. El audio se "despierta" con el toque en
// "Escanear QR" porque los navegadores móviles solo permiten sonido tras un gesto del usuario.
let audio: AudioContext | undefined;

export function primeScanFeedback() {
  try {
    const Context = window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) return;
    audio ??= new Context();
    if (audio.state === "suspended") void audio.resume();
  } catch {
    audio = undefined;
  }
}

export function scanFeedback(ok: boolean) {
  try { navigator.vibrate?.(ok ? [70, 40, 70] : [250]); } catch { /* sin vibración */ }
  if (!audio) return;
  try {
    const now = audio.currentTime;
    const tones: [number, number][] = ok ? [[880, 0], [1320, 0.09]] : [[220, 0]];
    for (const [frequency, start] of tones) {
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, now + start);
      gain.gain.exponentialRampToValueAtTime(0.25, now + start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + (ok ? 0.12 : 0.3));
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(now + start);
      oscillator.stop(now + start + (ok ? 0.13 : 0.32));
    }
  } catch { /* sin audio */ }
}
