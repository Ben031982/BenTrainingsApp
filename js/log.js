// Local protocol: errors and key events, kept on the device (last MAX entries).
// Viewable, copyable and shareable under "Mehr" → "Protokoll". Never sent anywhere automatically.
import { setMeta } from './db.js';
import { localISO } from './model.js';

export const APP_VERSION = '2.0.1';
const MAX = 300;
let entries = [];
let timer = null;
let ready = false; // do not write before the saved log was loaded, or it would be overwritten

function safe(data) {
  try {
    return JSON.parse(JSON.stringify(data, (k, v) => (typeof v === 'string' && v.length > 800 ? v.slice(0, 800) + '…' : v)));
  } catch {
    return String(data);
  }
}

function persist(now = false) {
  if (!ready) return;
  clearTimeout(timer);
  const write = () => setMeta('log', entries).catch(() => { /* storage itself is broken: nothing we can do */ });
  if (now) write();
  else timer = setTimeout(write, 400);
}

/** level: 'info' | 'warn' | 'error' */
export function log(level, msg, data) {
  const e = { t: localISO(), level, msg: String(msg).slice(0, 300) };
  if (data !== undefined) e.data = safe(data);
  entries.push(e);
  if (entries.length > MAX) entries = entries.slice(-MAX);
  if (level === 'error') console.error(msg, data ?? '');
  persist();
}

/** Merges entries saved earlier with those logged before storage was ready. */
export function initLog(saved) {
  entries = [...(Array.isArray(saved) ? saved : []), ...entries].slice(-MAX);
  ready = true;
  persist();
}

export const getLog = () => entries.slice();

export async function clearLog() {
  entries = [];
  await setMeta('log', null);
}

export function logText() {
  const head = [
    `Bens FitnessApp ${APP_VERSION} · Protokoll vom ${localISO()}`,
    `Gerät: ${navigator.userAgent}`,
    `Als App gestartet: ${isStandalone() ? 'ja' : 'nein'}`,
    '',
  ];
  const lines = entries.map((e) => `${e.t} ${e.level.toUpperCase().padEnd(5)} ${e.msg}${e.data !== undefined ? ' ' + JSON.stringify(e.data) : ''}`);
  return head.concat(lines).join('\n');
}

export const isStandalone = () => navigator.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches;

window.addEventListener('error', (ev) => {
  log('error', ev.message || 'Unbekannter Fehler', {
    file: String(ev.filename || '').split('/').pop(),
    line: ev.lineno,
    col: ev.colno,
    stack: ev.error?.stack,
  });
});

window.addEventListener('unhandledrejection', (ev) => {
  const r = ev.reason;
  log('error', `Unbehandelter Fehler: ${r?.message || r}`, { stack: r?.stack });
});

window.addEventListener('pagehide', () => persist(true));
