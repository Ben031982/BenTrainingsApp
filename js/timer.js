// Rest timer helpers: sound, keeping the screen on, handing the alarm to the iOS timer.
let ctx = null;
let wakeLock = null;
let wantAwake = false;

/** Must be called from a tap once, so iOS allows sound later. */
export function unlockAudio() {
  try {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
  } catch {
    ctx = null;
  }
}

/** Three short beeps, the last one higher. */
export function beep() {
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended') ctx.resume();
    const t0 = ctx.currentTime + 0.02;
    [0, 0.28, 0.56].forEach((d, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = i === 2 ? 1320 : 880;
      o.connect(g);
      g.connect(ctx.destination);
      g.gain.setValueAtTime(0.0001, t0 + d);
      g.gain.exponentialRampToValueAtTime(0.7, t0 + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.22);
      o.start(t0 + d);
      o.stop(t0 + d + 0.25);
    });
  } catch {
    /* sound is a nice-to-have */
  }
}

async function request() {
  if (!wantAwake || wakeLock || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } catch {
    wakeLock = null;
  }
}

/** Keeps the screen on while training (Screen Wake Lock; works in iOS home screen apps from iOS 18.4). */
export async function keepAwake(on) {
  wantAwake = on;
  if (on) await request();
  else if (wakeLock) {
    try { await wakeLock.release(); } catch { /* ignore */ }
    wakeLock = null;
  }
}

export const wakeLockSupported = () => 'wakeLock' in navigator;

document.addEventListener('visibilitychange', () => { request(); });

/** URL that runs an iOS shortcut with the remaining seconds as text input. */
/** Hands a timestamp to the shortcut that adds one calendar entry. */
export function eventUrl(name, iso) {
  return `shortcuts://run-shortcut?name=${encodeURIComponent(name)}&input=text&text=${encodeURIComponent(iso)}`;
}

export function shortcutUrl(name, seconds) {
  return `shortcuts://run-shortcut?name=${encodeURIComponent(name)}&input=text&text=${Math.max(1, Math.round(seconds))}`;
}
