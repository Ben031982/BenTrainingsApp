// User interface: views are rendered as HTML strings, events are handled by delegation (data-act).
import * as M from './model.js';
import * as DB from './db.js';
import * as P from './photos.js';
import { unlockAudio, beep, keepAwake, shortcutUrl, wakeLockSupported } from './timer.js';
import { log, initLog, getLog, clearLog, logText, isStandalone, APP_VERSION } from './log.js';

const S = {
  exercises: {}, plans: {}, sessions: {}, foodLog: {}, measurements: {}, photos: {}, meta: {},
  active: null,          // training in progress
  view: 'today', sub: null,
  open: {}, exportRange: 'new', cardioMetric: 'minutes',
  detail: null,          // plan day shown in the detail view: { p, d }
  areaSort: false,       // plans page: ordering the areas
  pasteText: '', importDraft: null, showLog: false, persisted: null,
  modal: null, toast: null, pic: null,
  checkin: null,         // quick check before a training: { p, d, short, soreness, energy }
  planEdit: null,        // { planId, dayId, day (draft copy), open }
  next: {},              // picking the next training date: { sheet, edit, other, skip }
  sessEdit: null,        // past training being edited: { id, draft (copy), orig (JSON), open }
  diaryTab: 'food', day: null, // diary: training, food or body (the tab bar always opens food, 3.5.1); the day shown (null = today)
  food: { type: null, time: null, text: '' }, // quick entry; type and time stay null until picked by hand
  foodEdit: null,        // diary entry being edited: { id, draft: { type, text, date, time }, orig (JSON) }
  measEdit: null,        // measurement being added or edited: { id (null = new), draft (texts as typed), orig (JSON) }
  photosShown: false,    // progress photos stay covered until tapped
  photoEdit: null,       // photo being added: { view, date, found (date from the file), src (canvas), t: { x, y, z }, ghost, ghostImg }
  cmp: null,             // photos being compared: { view, a, b } (ids; null = first and latest)
  updateReady: false,    // a new version took over in the background; reload to use it
};
const $app = document.getElementById('app');

// ---------- formatting ----------

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const kg = (n) => Number(n).toLocaleString('de-DE', { maximumFractionDigits: 2 });
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const MONL = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const MON = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.'];
function dparts(s) {
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number);
  return { y, m, d, wd: new Date(y, m - 1, d).getDay() };
}
const fmtDay = (s) => { const p = dparts(s); return `${WD[p.wd]} ${p.d}.${p.m}.`; };
const fmtDayLong = (s) => { const p = dparts(s); return `${WD[p.wd]}, ${p.d}. ${MON[p.m - 1]}`; };
const fmtShort = (s) => { const p = dparts(s); return `${p.d}.${p.m}.`; };
const fmtTime = (iso) => String(iso).slice(11, 16);
const fmtDur = (sec) => {
  const t = Math.max(0, Math.round(sec));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
};
function daysAgo(dateStr) {
  const u = (s) => { const p = dparts(s); return Date.UTC(p.y, p.m - 1, p.d); };
  return Math.round((u(M.localDate()) - u(dateStr)) / 86400000);
}
const relDay = (n) => (n <= 0 ? 'heute' : n === 1 ? 'gestern' : `vor ${n} Tagen`);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const exName = (id) => S.exercises[id]?.name || id;
const perHand = (id) => S.exercises[id]?.load === 'perHand';
const perSide = (id) => !!S.exercises[id]?.perSide;
const isFree = (id) => M.isFree(S.exercises[id]);
/** Cardio values, e.g. "10 min · 9 % · 5 km/h" or "15 min · Stufe 5 · 22 Schläge/min"; only values that are set. */
function cardioText(c) {
  const parts = [`${kg(c.minutes)} min`];
  if (c.inclinePct != null) parts.push(`${kg(c.inclinePct)} %`);
  if (c.speedKmh) parts.push(`${kg(c.speedKmh)} km/h`);
  if (c.damper != null) parts.push(`Stufe ${c.damper}`);
  if (c.strokesPerMin) parts.push(`${c.strokesPerMin} Schläge/min`);
  if (c.distanceM) parts.push(`${kg(c.distanceM)} m`);
  return parts.join(' · ');
}

/** Input fields for cardio values: label, unit, +/- step and limits. Whole numbers unless dec. */
const CARDIO_UI = {
  minutes: { label: 'Dauer', unit: 'min', step: 1, dec: true, max: 300 },
  inclinePct: { label: 'Steigung', unit: '%', step: 0.5, dec: true, max: 30 },
  speedKmh: { label: 'Tempo', unit: 'km/h', step: 0.1, dec: true, max: 30 },
  damper: { label: 'Widerstand', unit: 'Stufe', step: 1, min: 1, max: 10 },
  strokesPerMin: { label: 'Schlagzahl', unit: 'Schläge/min', step: 1, max: 60 },
  distanceM: { label: 'Strecke', unit: 'm', step: 100, max: 100000 },
};
/** Clamps a cardio value; plan targets keep at least 1 minute in half-minute steps. */
function clampCardio(k, v, plan = false) {
  const u = CARDIO_UI[k];
  if (k === 'minutes' && plan) return Math.min(300, Math.max(1, Math.round(v * 2) / 2));
  const r = u.dec ? Math.round(v * 10) / 10 : Math.round(v);
  return Math.min(u.max, Math.max(u.min ?? 0, r));
}
const cardioVal = (k, v) => (CARDIO_UI[k].dec ? kg(v ?? 0) : String(v ?? 0));
/** "31 kg × 10", without a weight "10 Wdh.", "40 s" or "Band mittel · 12 Wdh.". */
const rowText = (r) => {
  if (M.isCardio(r)) return cardioText(r);
  if (r.weightKg != null) return `${kg(r.weightKg)} kg × ${repsText(r)}`;
  return `${r.band ? `Band ${r.band} · ` : ''}${repsText(r)}${r.seconds == null && !M.hasSides(r) ? ' Wdh.' : ''}`;
};
/** Short form for lists with old and new value: "31 × 10", "12 Wdh.", "40 s". */
const setText = (b) => (b.weightKg != null ? `${kg(b.weightKg)} × ${repsText(b)}` : `${repsText(b)}${b.seconds == null && !M.hasSides(b) ? ' Wdh.' : ''}${b.band ? ` (${b.band})` : ''}`);
const repsText = (r) => (r.seconds != null ? `${r.seconds} s` : !M.hasSides(r) ? r.reps : r.repsLeft === r.repsRight ? `${r.reps} je Seite` : `links ${r.repsLeft}, rechts ${r.repsRight}`);
const unevenText = (r) => (M.hasSides(r) && r.repsLeft !== r.repsRight ? `zählt als ${r.reps}` : '');
function targetText(t, exerciseId, ex = S.exercises[exerciseId]) {
  if (M.isCardio(t)) return cardioText(t);
  const timed = M.isTimed(t);
  const [min, max] = timed ? [t.secMin, t.secMax] : [t.repsMin, t.repsMax];
  const unit = timed ? ' s' : ex?.perSide ? ' je Seite' : t.weightKg == null ? ' Wdh.' : '';
  const load = t.weightKg != null ? ` · ${kg(t.weightKg)} kg${ex?.load === 'perHand' ? ' je Hand' : ''}` : t.band ? ` · Band ${t.band}` : '';
  return `${t.sets} × ${min === max ? min : `${min}–${max}`}${unit}${load}`;
}
function setsText(sets) {
  if (!sets.length) return '–';
  if (sets.some(M.isCardio)) return sets.map((s) => (M.isCardio(s) ? cardioText(s) : setText(s))).join(' · ');
  const w = sets[0].weightKg;
  const reps = (s) => (s.seconds != null ? s.seconds : M.hasSides(s) && s.repsLeft !== s.repsRight ? `L${s.repsLeft}/R${s.repsRight}` : s.reps);
  const side = sets.some((s) => s.seconds != null) ? ' s' : sets.some(M.hasSides) ? ' je Seite' : w == null ? ' Wdh.' : '';
  if (sets.every((s) => s.weightKg == null)) {
    const one = sets.every((s) => s.band === sets[0].band);
    return `${sets.map((s) => `${reps(s)}${!one && s.band ? ` (${s.band})` : ''}`).join(' · ')}${side}${one && w == null && sets[0].band ? ` (Band ${sets[0].band})` : ''}`;
  }
  if (sets.every((s) => s.weightKg === w)) return `${kg(w)} × ${sets.map(reps).join(' · ')}${side}`;
  return `${sets.map((s) => `${kg(s.weightKg)}×${reps(s)}`).join(' · ')}${side}`;
}
const slug = (s) => String(s).toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const I = {
  today: '<svg width="22" height="22" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 9.5L10 3.5l7 6V17h-4.5v-4.5h-5V17H3z"/></svg>',
  plans: '<svg width="22" height="22" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="3" width="12" height="14" rx="2"/><path d="M7 8h6M7 12h6"/></svg>',
  history: '<svg width="22" height="22" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 16l5-6 4 3 5-8"/></svg>',
  diary: '<svg width="22" height="22" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 3h10a2 2 0 012 2v12H6a2 2 0 01-2-2z"/><path d="M4 14h12M8 7h4"/></svg>',
  data: '<svg width="22" height="22" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 3v10M6 9l4 4 4-4M4 17h12"/></svg>',
  more: '<svg width="22" height="22" viewBox="0 0 20 20" fill="currentColor"><circle cx="4.5" cy="10" r="1.8"/><circle cx="10" cy="10" r="1.8"/><circle cx="15.5" cy="10" r="1.8"/></svg>',
  check: '<svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5l3.2 3L13 4.5"/></svg>',
  // logo "steps up": js/app.js and the PNG icons (rendered from the same geometry, see KONZEPT.md) must match
  flameSm: '<svg class="flsm" viewBox="8 16 48 40" aria-hidden="true"><rect x="10" y="38" width="11" height="16" rx="4" fill="#3dd6c6" opacity=".45"/><rect x="26.5" y="28" width="11" height="26" rx="4" fill="#3dd6c6" opacity=".72"/><rect x="43" y="18" width="11" height="36" rx="4" fill="#3dd6c6"/></svg>',
  flame: '<svg class="logo" viewBox="6 6 52 52" aria-hidden="true"><rect x="10" y="38" width="11" height="16" rx="4" fill="#3dd6c6" opacity=".45"/><rect x="26.5" y="28" width="11" height="26" rx="4" fill="#3dd6c6" opacity=".72"/><rect x="43" y="18" width="11" height="36" rx="4" fill="#3dd6c6"/><path d="M12 26l14-12 6 5 12-9M38 9h7v7" fill="none" stroke="#f4f5f6" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  bell: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 16V11a6 6 0 0112 0v5l2 2H4z"/><path d="M10 21h4"/></svg>',
};

/** Small turquoise icons in a tile (3.5): what a row is about, at a glance. */
const ICONS = {
  barbell: '<path d="M2 12h20M6 7v10M3.5 9v6M18 7v10M20.5 9v6"/>',
  ruler: '<rect x="3" y="7" width="18" height="10" rx="2"/><path d="M7 7v3M10.5 7v4M14 7v3M17.5 7v4"/>',
  upload: '<path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 9.5a4 4 0 0 1-1 7.9"/><path d="M12 12v8M9 15l3-3 3 3"/>',
  camera: '<path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  send: '<path d="M21 3L10 14M21 3l-7 18-4-7-7-4z"/>',
  import: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M12 11v6M9 14l3 3 3-3"/>',
  history: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  breakfast: '<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16M9 3.5v2M12.5 3.5v2"/>',
  lunch: '<path d="M7 3v8M4.5 3v5a2.5 2.5 0 0 0 5 0V3M7 11v10M17 21V3c-2.5 1.5-3.5 4-3.5 8h3.5"/>',
  dinner: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  snack: '<circle cx="12" cy="12" r="8.5"/><path d="M9 10h.01M14.5 9h.01M13 14.5h.01M8.5 15h.01" stroke-width="2.6"/>',
  drink: '<path d="M6 4h12l-1.5 15.5a1.7 1.7 0 0 1-1.7 1.5H9.2a1.7 1.7 0 0 1-1.7-1.5z"/><path d="M6.8 10h10.4"/>',
};
const ic = (name, cls = '') => `<span class="ic ${cls}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg></span>`;

// ---------- settings and persistence ----------

const settings = () => ({ sound: true, awake: true, shortcut: 'Satzpause', ...(S.meta.settings || {}) });
const stepFor = (id) => S.meta.steps?.[id] ?? S.exercises[id]?.stepKg ?? M.DEFAULT_STEP;

async function setMeta(key, value) {
  S.meta[key] = value;
  try { await DB.setMeta(key, value); } catch (e) { log('error', `Einstellung „${key}“ nicht gespeichert`, { msg: e.message }); }
}

async function saveActive() {
  try { await DB.setMeta('active', S.active || null); } catch (e) {
    log('error', 'Laufendes Training konnte nicht gespeichert werden', { msg: e.message });
    toast('Speichern fehlgeschlagen!');
  }
}
let saveSoonTimer = null;
const saveActiveSoon = () => { clearTimeout(saveSoonTimer); saveSoonTimer = setTimeout(saveActive, 400); };

async function putRecords(groups, what) {
  try {
    await DB.putRecords(groups);
    return true;
  } catch (e) {
    log('error', `${what}: Speichern fehlgeschlagen`, { msg: e.message });
    toast('Speichern fehlgeschlagen');
    return false;
  }
}

const awake = () => { if (settings().awake) keepAwake(true); };

function persistStorage() {
  navigator.storage?.persist?.().then((ok) => { S.persisted = ok; log('info', 'Dauerhafter Speicher angefragt', { ok }); }).catch(() => {});
}

// ---------- share, copy ----------

/** Shares a JSON file (with an optional message, e.g. the request to the coach); falls back to a download. */
async function shareJson(obj, filename, message = '') {
  const text = JSON.stringify(obj, null, 2);
  const file = new File([text], filename, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename, ...(message ? { text: message } : {}) });
      return 'shared';
    } catch (e) {
      if (e.name === 'AbortError') return 'aborted';
      log('warn', 'Teilen fehlgeschlagen, lade herunter', { msg: e.message });
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = filename;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  return 'downloaded';
}

async function copyText(text, msg = 'Kopiert') {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    if (!ok) { toast('Kopieren hat nicht geklappt'); return false; }
  }
  toast(msg);
  return true;
}

// ---------- modal, toast ----------

function modal(m) { S.modal = m; render(); }
let toastTimer = null;
function toast(t) {
  S.toast = t;
  const old = $app.querySelector('.toast');
  if (old) old.textContent = t;
  else $app.insertAdjacentHTML('beforeend', `<div class="toast" role="status">${esc(t)}</div>`);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { S.toast = null; $app.querySelector('.toast')?.remove(); }, 2800);
}

const mbtns = (m, list) => m.buttons.map((b, i) => (!!b.list === list ? `<button class="btn ${b.style || ''}" data-act="mbtn" data-i="${i}">${esc(b.label)}</button>` : '')).join('');
function renderModal() {
  if (!S.modal) return '';
  const m = S.modal;
  return `<div class="mdim"></div><div class="modal" role="dialog" aria-modal="true" aria-label="${esc(m.title)}">
    <h3>${esc(m.title)}</h3>${m.text ? `<p>${esc(m.text)}</p>` : ''}
    ${m.buttons.some((b) => b.list) ? `<div class="mbtns mlist">${mbtns(m, true)}</div>` : ''}
    <div class="mbtns">${mbtns(m, false)}</div>
  </div>`;
}

/** Quick check before a training: soreness 0–10 and how you feel 1–5, two taps, then it starts. */
const CHECKIN = [
  { k: 'soreness', label: 'Muskelkater', from: 0, to: 10, lo: '0 = keiner', hi: '10 = stark' },
  { k: 'energy', label: 'Tagesform', from: 1, to: 5, lo: '1 = schlapp', hi: '5 = top' },
];
function renderCheckin() {
  const c = S.checkin;
  if (!c) return '';
  const day = S.plans[c.p]?.days.find((q) => q.id === c.d);
  if (!day) return '';
  const pause = c.offer ? `<div class="cirow"><div class="ah"><b>${c.offer.later ? `${esc(day.name)}: das erste Mal nach der Pause` : `${c.offer.days} Tage ohne Gym`}</b></div>
      <div class="row2"><button class="btn ease ${c.ease === true ? 'on' : ''}" data-act="ciease" data-v="1" aria-pressed="${c.ease === true}"><b>Sanft einsteigen</b><span class="small">${Math.round(M.EASE.factor * 100)} % Gewicht, ${M.EASE.sets} Sätze</span></button>
      <button class="btn ease ${c.ease === false ? 'on' : ''}" data-act="ciease" data-v="" aria-pressed="${c.ease === false}"><b>Normal</b><span class="small">wie zuletzt</span></button></div></div>` : '';
  const answered = CHECKIN.some((q) => c[q.k] != null);
  return `<div class="dim" data-act="cicancel"></div><div class="sheet checkin" role="dialog" aria-modal="true" aria-label="Kurzabfrage vor dem Training">
    <div class="ah"><b>${esc(day.name)}${c.short ? ' · Kurz' : ''}</b><button class="linklike small" data-act="cicancel">Abbrechen</button></div>
    ${pause}${CHECKIN.map((q) => `<div class="cirow"><div class="ah"><b>${q.label}</b><span class="m small">${q.lo} · ${q.hi}</span></div>
      <div class="ciscale" style="--n:${q.to - q.from + 1}">${Array.from({ length: q.to - q.from + 1 }, (_, i) => q.from + i)
        .map((n) => `<button class="ci ${c[q.k] === n ? 'on' : ''}" data-act="ci" data-k="${q.k}" data-v="${n}" aria-label="${q.label} ${n}" aria-pressed="${c[q.k] === n}">${n}</button>`).join('')}</div></div>`).join('')}
    <button class="btn" data-act="ciskip">${c.ease ? 'Sanft starten' : c.offer ? 'Normal starten' : answered ? 'Starten' : 'Ohne Angabe starten'}</button>
  </div>`;
}
const checkinText = (s) => [s.soreness != null ? `Muskelkater ${s.soreness}` : '', s.energy != null ? `Tagesform ${s.energy}` : ''].filter(Boolean).join(' · ');

// ---------- views: plans ----------

const WDL = ['M', 'D', 'M', 'D', 'F', 'S', 'S'];
/** Short version for low-energy days: only the first exercises of the day (the coach's suggestion: 4). */
const SHORT_N = 4;
/** Rest after a warm-up set (seconds); warm-ups are light, a short break is enough. */
const WARMUP_REST = 60;

/** Seven day cells Monday to Sunday; trained days filled (days of other areas only outlined), today outlined. */
function weekCells(start, days, other = []) {
  const today = M.localDate();
  return WDL.map((l, i) => {
    const d = M.addDays(start, i);
    return `<span class="wd ${days.includes(d) ? 'on' : other.includes(d) ? 'alt' : ''} ${d === today ? 'today' : ''} ${d > today ? 'future' : ''}" title="${fmtShort(d)}">${l}</span>`;
  }).join('');
}

/** Week card on "Heute": one row. Days that count for the goal are filled, other trainings only outlined. */
function renderWeekCard(list, sess, extra = '') {
  const sa = M.streakArea(list);
  const main = M.goalSessions(S, sess, sa.name);
  const st = M.streak(main, sa.goal);
  const wk = M.weeks(main, 1)[0];
  const all = M.weeks(sess, 1)[0];
  const ok = wk.count >= sa.goal;
  const streakText = st.weeks ? `<span class="streak">${I.flameSm}${plural(st.weeks, 'Woche', 'Wochen')} in Folge</span>` : `<span class="m small">Ziel: ${plural(sa.goal, 'Training', 'Trainings')} pro Woche</span>`;
  const others = all.days.some((d) => !wk.days.includes(d)) ? list.filter((a) => a !== sa).map((a) => a.name) : [];
  return `<section class="card week"><div class="ah"><b>Diese Woche</b>${streakText}</div>
    <div class="wrow">${weekCells(wk.start, wk.days, all.days)}<span class="wcount ${ok ? 'ok' : ''}">${Math.min(wk.count, 99)} von ${sa.goal}${ok ? ' ✓' : ''}</span></div>
    ${others.length ? `<span class="m small legend"><span class="wd alt">&nbsp;</span> ${esc(others.join(', '))}, zählt nicht fürs Ziel</span>` : ''}${extra}</section>`;
}

/** Day and time of the next training, or the button to set one. */
function nextRow() {
  const n = M.plannedNext(S);
  return `<button class="nextrow" data-act="nextopen">${n ? `<span><span class="m">Geplant:</span> <b>${esc(nextText(n))}</b></span><span class="m small">ändern ›</span>` : '<span class="linklike small">Nächstes Training festlegen</span>'}</button>`;
}

/** What is due: measuring and photos, the backup, unsaved photos. Nothing due, no card. */
function renderDue() {
  const rows = [];
  const row = (act, title, sub, icon) => `<button class="duerow" data-act="${act}">${ic(icon)}<span class="grow"><b>${title}</b>${sub ? `<br><span class="m small">${sub}</span>` : ''}</span><span class="acc">›</span></button>`;
  const ago = M.measureDue(S);
  if (M.photosDue(S)) rows.push(row('photosnow', ago ? 'Messen und Fotos' : 'Fotos', ago ? `letzte Messung ${relDay(ago)}` : 'alle 4 Wochen', 'camera'));
  else if (ago) rows.push(row('measurenow', 'Messen', `letzte Messung ${relDay(ago)}`, 'ruler'));
  const due = M.backupDue(S, S.meta.lastBackupAt);
  if (due) {
    const last = S.meta.lastBackupAt;
    rows.push(row('backup', 'Sichern', `${last ? `seit ${fmtShort(M.dateOf(last))} neu` : 'noch nie gesichert'}: ${contentText(due)}`, 'upload'));
  }
  const pics = M.photosUnsaved(S, S.meta.lastPhotoBackupAt);
  if (pics) rows.push(row('photobackup', 'Fotos sichern', `${plural(pics, 'Foto', 'Fotos')} noch nicht gesichert`, 'upload'));
  return rows.length ? `<section class="card due"><span class="m small">Fällig</span>${rows.join('')}</section>` : '';
}

function renderToday() {
  const sess = M.sortedSessions(S);
  const list = M.areas(S);
  let h = `<header class="ah"><h1>Heute</h1><span class="m">${esc(fmtDayLong(M.localDate()))}</span></header>`;
  if (S.active) h += `<div class="card banner"><div><b>Training läuft</b><br><span class="m small">${esc(S.active.dayName)} · seit ${fmtTime(S.active.startedAt)} Uhr</span></div><button class="btn p" data-act="resume">Fortsetzen</button></div>`;
  if (!list.length) {
    h += `<div class="card empty"><b>Noch kein Plan</b><p class="m">Lass dir vom Fitnesscoach einen Plan im App-Format geben und füge ihn unter „Daten“ ein.</p><button class="btn p" data-act="go" data-v="data">Plan einfügen</button></div>`;
    return h + renderDue();
  }
  const next = S.active ? '' : renderNextUp(sess);
  h += next;
  h += renderReminders();
  h += renderWeekCard(list, sess, next || S.active ? '' : nextRow());
  h += renderDue();
  const n = nNews();
  h += `<section class="card links">${n ? `<button class="duerow" data-act="sendcoach">${ic('send')}<span class="grow"><b>An Coach senden</b> <span class="m">· ${n} neu</span></span><span class="m">›</span></button>` : ''}
    <button class="duerow" data-act="go" data-v="data">${ic('import')}<span class="grow"><b>Plan einfügen</b></span><span class="m">›</span></button></section>`;
  return h;
}

// ---------- next training date ----------

/** "Fr, 18.12. · 17:00", or "heute"/"morgen" when it is close. */
function nextText(n) {
  const p = dparts(n.date);
  const days = M.dayDiff(M.localDate(), n.date);
  return `${days === 0 ? 'heute' : days === 1 ? 'morgen' : `${WD[p.wd]}, ${p.d}.${p.m}.`} · ${n.time}`;
}

/** Suggested days plus "Anderer Tag", or the chosen day with its time. Used on the finish screen and in the sheet. */
function nextPicker() {
  const n = M.plannedNext(S);
  if (n && !S.next.edit) {
    return `<div class="ah"><b>${esc(nextText(n))}</b><button class="linklike small acc" data-act="nextedit">Anderer Tag</button></div>
      <label class="nexttime"><span class="lbl">Uhrzeit</span><input class="field" type="time" data-change="nexttime" value="${esc(n.time)}"></label>`;
  }
  const other = S.next.other;
  return `<div class="row3">${M.nextDates().map((d) => { const p = dparts(d); return `<button class="btn day" data-act="nextpick" data-d="${d}"><span>${WD[p.wd]}</span><span>${p.d}.${p.m}.</span></button>`; }).join('')}
      <button class="btn day" data-act="nextother" aria-expanded="${!!other}"><span>Anderer</span><span>Tag</span></button></div>
    ${other ? `<div class="nextday"><input id="nextday" class="field" type="date" min="${M.localDate()}" value="${esc(n?.date || M.addDays(M.localDate(), 1))}" aria-label="Anderer Tag"><button class="btn p" data-act="nexttake">Übernehmen</button></div>` : ''}`;
}

function renderNextSheet() {
  if (!S.next.sheet) return '';
  return `<div class="dim" data-act="nextclose"></div><div class="sheet" role="dialog" aria-modal="true" aria-label="Nächstes Training">
    <div class="ah"><b>Nächstes Training</b><button class="linklike small" data-act="nextclose">Schließen</button></div>
    ${nextPicker()}
    ${M.plannedNext(S) ? '<button class="linklike small" data-act="nextclear">Termin entfernen</button>' : ''}</div>`;
}

async function setNext(date, time) {
  const prev = M.plannedNext(S);
  const n = { date, time: time || prev?.time || M.usualTime(gymSessions()) };
  S.next = { sheet: S.next.sheet };
  await setMeta('nextTraining', n);
  log('info', 'Nächstes Training festgelegt', { date: n.date, time: n.time });
}
function gymSessions() {
  const a = M.streakArea(M.areas(S));
  return a ? M.areaSessions(S, M.sortedSessions(S), a.name) : [];
}

/** "8 Übungen · 22 Sätze", for a single cardio exercise its values. */
function dayInfo(d) {
  if (d.exercises.length === 1 && M.isCardio(d.exercises[0])) return cardioText(d.exercises[0]);
  const nSets = d.exercises.reduce((a, x) => a + (M.isCardio(x) ? 0 : x.sets), 0);
  return `${plural(d.exercises.length, 'Übung', 'Übungen')}${nSets ? ` · ${nSets} Sätze` : ''}`;
}
const lastText = (last) => (last ? `zuletzt ${relDay(daysAgo(M.dateOf(last.startedAt)))}` : 'noch nicht trainiert');

/** Start button plus the short version (first SHORT_N exercises) when the day is longer. */
function startButtons(p, d, primary = true) {
  const long = d.exercises.length > SHORT_N;
  return `<div class="startrow ${long ? '' : 'one'}"><button class="btn ${primary ? 'p' : ''}" data-act="start" data-p="${esc(p.id)}" data-d="${esc(d.id)}">${esc(d.name)} starten</button>${long
    ? `<button class="btn" data-act="start" data-p="${esc(p.id)}" data-d="${esc(d.id)}" data-short="1" aria-label="Kurzversion mit den ersten ${SHORT_N} Übungen">Kurz · ${SHORT_N}</button>` : ''}</div>`;
}

/** "Package runs out on 19.12." with a button that asks the coach for the next one. */
function renderReminders() {
  return M.packageReminders(S).map(({ plan, daysLeft }) => {
    const when = daysLeft > 1 ? `läuft am ${fmtDay(plan.endDate)} aus` : daysLeft === 1 ? 'läuft morgen aus' : daysLeft === 0 ? 'läuft heute aus' : `ist seit ${fmtDay(M.addDays(plan.endDate, 1))} abgelaufen`;
    const asked = S.meta.packageRequests?.[plan.id];
    return `<section class="card remind"><div><b>${esc(plan.name)}</b> ${when}.<br>
      <span class="m small">${asked ? `Beim Coach angefragt am ${fmtDay(asked)}` : 'Zeit, beim Coach das nächste Paket anzufordern.'}</span><br>
      <button class="linklike small acc" data-act="summary" data-id="${esc(plan.id)}">Bilanz ansehen</button></div>
      <button class="btn ${asked ? '' : 'p'}" data-act="askpackage" data-id="${esc(plan.id)}">${asked ? 'Nochmal anfordern' : 'Neues Paket anfordern'}</button></section>`;
  }).join('');
}

function renderNextUp(sess) {
  const nx = M.nextUp(S, sess);
  if (!nx) return '';
  const p = nx.plan;
  const d = p.days.find((q) => q.id === nx.dayId);
  return `<section class="card next">
    <span class="lbl nextlbl">${ic('barbell')}${nx.done ? `Wochenziel erreicht · ${esc(nx.area)}` : `Als Nächstes · ${esc(nx.area)}`}</span>
    <button class="nexthead" data-act="plandetail" data-p="${esc(p.id)}" data-d="${esc(d.id)}"><span><b class="pn">${esc(d.name)}</b><br>
      <span class="m small">${esc(dayInfo(d))} · ${lastText(M.lastDaySession(p, d, sess))}</span></span><span class="m">›</span></button>
    ${startButtons(p, d, !nx.done)}
    ${nextRow()}
  </section>`;
}

const I_PLAY = '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4 2.5v11l9.5-5.5z"/></svg>';

function dayRow(p, d, sess, sug) {
  const last = M.lastDaySession(p, d, sess);
  return `<div class="prow">
    <button class="prowmain" data-act="plandetail" data-p="${esc(p.id)}" data-d="${esc(d.id)}">
      <span><b>${esc(d.name)}</b>${d.id === sug ? ' <span class="chip acc mini">dran</span>' : ''}<br>
      <span class="m small">${esc(dayInfo(d))} · ${lastText(last)}</span></span></button>
    <button class="play" data-act="start" data-p="${esc(p.id)}" data-d="${esc(d.id)}" aria-label="${esc(d.name)} starten">${I_PLAY}</button>
  </div>`;
}

function renderArea(a, i, n, sess) {
  const closed = (S.meta.areasClosed || []).includes(a.name);
  const sub = a.plans.length === 1 ? `${a.plans[0].name} · seit ${fmtShort(a.plans[0].startDate)}` : plural(a.plans.length, 'Paket', 'Pakete');
  const head = S.areaSort
    ? `<div class="ghead"><span class="gname">${esc(a.name)}</span><span class="btns">
        <button class="chip" data-act="areamove" data-a="${esc(a.name)}" data-dir="-1" ${i === 0 ? 'disabled' : ''} aria-label="${esc(a.name)} nach oben">↑</button>
        <button class="chip" data-act="areamove" data-a="${esc(a.name)}" data-dir="1" ${i === n - 1 ? 'disabled' : ''} aria-label="${esc(a.name)} nach unten">↓</button></span></div>`
    : `<button class="ghead" data-act="areatoggle" data-a="${esc(a.name)}" aria-expanded="${!closed}"><span class="gname">${esc(a.name)}</span>
        <span class="m small gsub">${esc(sub)} <span aria-hidden="true">${closed ? '⌄' : '⌃'}</span></span></button>`;
  if (closed || S.areaSort) return `<section class="group">${head}</section>`;
  const body = a.plans.map((p) => {
    const sug = p.days.length > 1 ? M.suggestedDayId(p, sess) : null; // one day only: always the same, no badge
    return `${a.plans.length > 1 ? `<div class="psub m small">${esc(p.name)} · seit ${fmtShort(p.startDate)}</div>` : ''}${p.days.map((d) => dayRow(p, d, sess, sug)).join('')}`;
  }).join('');
  return `<section class="group">${head}<div class="card rows">${body}</div></section>`;
}

function renderPlans() {
  const sess = M.sortedSessions(S);
  const list = M.areas(S);
  const archived = Object.values(S.plans).filter((p) => p.status === 'archived').length;
  let h = '<header class="ah"><h1>Pläne</h1></header>';
  if (S.active) {
    h += `<div class="card banner"><div><b>Training läuft</b><br><span class="m small">${esc(S.active.dayName)} · seit ${fmtTime(S.active.startedAt)} Uhr</span></div><button class="btn p" data-act="resume">Fortsetzen</button></div>`;
  }
  if (!list.length) {
    h += `<div class="card empty"><b>Noch kein Plan</b><p class="m">Lass dir vom Fitnesscoach einen Plan im App-Format geben und füge ihn unter „Daten“ ein.</p><button class="btn p" data-act="go" data-v="data">Plan einfügen</button></div>`;
  } else {
    h += list.map((a, i) => renderArea(a, i, list.length, sess)).join('');
    if (list.length > 1) h += `<button class="linklike small sortlink" data-act="areasort">${S.areaSort ? 'Fertig' : 'Bereiche ordnen'}</button>`;
  }
  if (archived) h += `<button class="card linkrow" data-act="go" data-v="more"><span><b>Archiv</b> <span class="m">· ${plural(archived, 'älteres Paket', 'ältere Pakete')}</span></span><span class="m">›</span></button>`;
  return h;
}

// ---------- views: summary of a package ----------

/** "10 min · 6 → 8 %": only the changed values as old and new. */
function cardioChange(a, b) {
  const keys = M.CARDIO_KEYS.filter((k) => (a[k] ?? null) !== (b[k] ?? null));
  if (!keys.length) return esc(cardioText(b));
  return keys.map((k) => `${a[k] == null ? '–' : cardioVal(k, a[k])} → <b>${b[k] == null ? '–' : cardioVal(k, b[k])}</b> ${CARDIO_UI[k].unit}`).join(' · ');
}

function renderSummary() {
  const p = S.plans[S.sumOf?.id];
  if (!p) { S.view = 'plans'; return renderPlans(); }
  const s = M.planSummary(S, p);
  const set = (b) => esc(setText(b));
  const up = s.lifts.filter((l) => l.trend === 'up').length;
  const compared = s.lifts.filter((l) => l.trend && l.trend !== 'other').length;
  const lift = (l) => `<div class="li"><span>${esc(l.name)}${perSide(l.exerciseId) ? ' <span class="m small">je Seite</span>' : ''}</span>
    <span class="right">${l.trend ? `<span class="m">${set(l.from)} →</span> <b class="${l.trend === 'up' ? 'ok' : ''}">${set(l.to)}</b>` : `<b>${set(l.to)}</b><br><span class="m small">erst einmal trainiert</span>`}</span></div>`;
  const body = (b) => {
    const u = MEASURE_UI[b.key];
    const diff = b.to ? Math.round((b.to.value - b.from.value) * 10) / 10 : 0;
    return `<div class="li"><span><span style="color:${u.color}">${u.label}</span>${b.key === 'bodyFatPct' ? '<br><span class="m small">Schnitt über 4 Wochen</span>' : ''}</span>
      <span class="right">${b.to ? `<span class="m">${kg(b.from.value)} →</span> <b>${kg(b.to.value)} ${u.unit}</b><br><span class="m small">${diff ? `${diff > 0 ? '+' : '−'}${kg(Math.abs(diff))} ${u.unit}` : 'unverändert'} · ${fmtShort(b.from.date)} bis ${fmtShort(b.to.date)}</span>`
        : `<b>${kg(b.from.value)} ${u.unit}</b><br><span class="m small">nur eine Messung (${fmtShort(b.from.date)})</span>`}</span></div>`;
  };
  let h = `<button class="linklike acc back" data-act="sumback">‹ ${S.sumOf.from === 'plandetail' ? 'Plan' : S.sumOf.from === 'more' ? 'Mehr' : 'Pläne'}</button>
    <header class="dhead"><span class="m small">${esc(M.areaOf(p))} · ${s.done ? 'Bilanz' : 'Zwischenstand'}</span><h1 class="h1s">${esc(p.name)}</h1>
      <span class="m small">${fmtDay(s.from)} bis ${s.done ? fmtDay(s.to) : 'heute'}${!s.done && p.endDate ? ` · läuft bis ${fmtDay(p.endDate)}` : ''}</span></header>`;
  if (!s.trainings) return `${h}<div class="card empty"><b>Noch kein Training</b><p class="m">Nach dem ersten Training mit diesem Paket steht hier, was sich getan hat.</p></div>`;
  h += `<div class="${s.weeks?.total ? 'row2' : ''} stats3"><div class="card"><b>${s.trainings}</b><span class="m small">${s.trainings === 1 ? 'Training' : 'Trainings'}${s.easy ? `,<br>davon ${s.easy} sanft` : ''}</span></div>
    ${s.weeks?.total ? `<div class="card"><b>${s.weeks.reached} von ${s.weeks.total}</b><span class="m small">${s.weeks.total === 1 ? 'Woche' : 'Wochen'} mit<br>erreichtem Ziel (${s.weeks.goal}×)</span></div>` : ''}</div>`;
  if (s.lifts.length) {
    h += `<section class="card"><div class="ah"><b>${s.lifts.some((l) => l.to.weightKg != null) ? 'Gewichte' : 'Übungen'}</b>${compared ? `<span class="m small">${up} von ${compared} gesteigert</span>` : ''}</div>
      <span class="m small">Bester Satz, erstes und letztes Training</span><div class="list">${s.lifts.map(lift).join('')}</div>
      ${s.easy ? '<span class="m small">Ohne die sanften Trainings nach der Pause</span>' : ''}</section>`;
  }
  if (s.cardio.length) h += `<section class="card"><b>Ausdauer</b><div class="list">${s.cardio.map((c) => `<div class="li"><span>${esc(c.name)} <span class="m small">${c.n}×</span></span><span class="right">${cardioChange(c.from, c.to)}</span></div>`).join('')}</div></section>`;
  if (s.body.length) h += `<section class="card"><b>Messungen</b><div class="list">${s.body.map(body).join('')}</div></section>`;
  if (s.open.length) h += `<p class="m small">Noch ohne Wert: ${esc(s.open.join(', '))}</p>`;
  return h;
}

// ---------- views: plan day detail ----------

function renderPlanDetail() {
  const p = S.plans[S.detail?.p];
  const d = p?.days.find((q) => q.id === S.detail.d);
  if (!d) { S.view = 'plans'; return renderPlans(); }
  const sess = M.sortedSessions(S);
  const last = M.lastDaySession(p, d, sess);
  const short = d.exercises.length > SHORT_N;
  return `<button class="linklike acc back" data-act="go" data-v="plans">‹ Pläne</button>
    <header class="dhead"><span class="m small">${esc(M.areaOf(p))} · ${esc(p.name)}</span><h1 class="h1s">${esc(d.name)}</h1>
      <span class="m small">${esc(dayInfo(d))} · ${last ? `zuletzt ${fmtDay(last.startedAt)}` : 'noch nicht trainiert'}</span></header>
    ${startButtons(p, d)}
    ${p.note ? `<details class="card coach"><summary>Hinweis vom Coach</summary><p class="small">${esc(p.note)}</p></details>` : ''}
    <div class="card list">${d.exercises.map((x, i) => {
      const name = exName(x.exerciseId);
      return `<div class="li dex">${picThumb(x.exerciseId, name, 'sm')}<span class="dexinfo">
        <b>${esc(name)}</b>${short && i >= SHORT_N ? ' <span class="tag">nicht in Kurz</span>' : ''}<br><span class="m small">${esc(targetText(x, x.exerciseId))}</span>
        ${x.warmup ? '<br><span class="m small">+ Aufwärmsätze</span>' : ''}
        ${x.alternatives?.length ? `<br><span class="m small">Ersatz: ${esc(x.alternatives.map((q) => exName(q.exerciseId)).join(', '))}</span>` : ''}
        ${x.note ? `<br><span class="small dnote"><b>Coach:</b> ${esc(x.note)}</span>` : ''}</span></div>`;
    }).join('')}</div>
    <button class="card linkrow" data-act="summary" data-id="${esc(p.id)}"><span><b>${p.endDate && p.endDate < M.localDate() ? 'Bilanz' : 'Zwischenstand'}</b> <span class="m">· was das Paket gebracht hat</span></span><span class="m">›</span></button>
    <button class="btn g" data-act="editplan" data-p="${esc(p.id)}" data-d="${esc(d.id)}">Werte ändern</button>`;
}

// ---------- views: edit plan targets ----------

const peOrig = () => S.plans[S.planEdit.planId]?.days.find((d) => d.id === S.planEdit.dayId);
const PE_KEYS = ['sets', 'repsMin', 'repsMax', 'secMin', 'secMax', 'weightKg', ...M.CARDIO_KEYS];
const peChanged = (x, o) => !o || PE_KEYS.some((k) => x[k] !== o[k]);
const SEC_KEYS = ['seconds', 'secMin', 'secMax'];
const SEC_STEP = 5;
const SEC_MAX = 600;
/** Step of the +/- buttons per field: the exercise's weight step, otherwise as in CARDIO_UI. */
const fieldStep = (f, id) => (f === 'weightKg' ? stepFor(id) : SEC_KEYS.includes(f) ? SEC_STEP : CARDIO_UI[f]?.step ?? 1);
const targetStr = (x) => (M.isCardio(x) ? cardioText(x) : `${x.sets}x${x.secMin ?? x.repsMin}-${x.secMax ?? x.repsMax}${x.secMin != null ? 's' : ''}${x.weightKg != null ? `@${x.weightKg}` : ''}`);
const peDirty = () => { const o = peOrig(); return S.planEdit.day.exercises.some((x, i) => peChanged(x, o?.exercises[i])); };

function pstepper(i, f, value, unit, mode, small = false) {
  return `<div class="step${small ? ' sm' : ''}">
    <button data-act="pdec" data-i="${i}" data-f="${f}" aria-label="${unit} weniger">–</button>
    <label><input class="num" data-change="pnum" data-i="${i}" data-f="${f}" inputmode="${mode}" autocomplete="off" value="${f === 'weightKg' ? esc(kg(value ?? 0)) : CARDIO_UI[f] ? esc(cardioVal(f, value)) : esc(value)}" aria-label="${unit}"><small>${unit}</small></label>
    <button data-act="pinc" data-i="${i}" data-f="${f}" aria-label="${unit} mehr">+</button>
  </div>`;
}

function renderPlanEdit() {
  const pe = S.planEdit;
  const plan = S.plans[pe?.planId];
  const orig = pe && peOrig();
  if (!orig) { S.view = 'plans'; return renderPlans(); }
  let h = `<button class="linklike acc back" data-act="pecancel">‹ ${pe.from === 'plandetail' ? esc(pe.day.name) : 'Pläne'}</button>
    <header class="ah"><h1 class="h1s">${esc(pe.day.name)} ändern</h1><span class="m small">${esc(plan.name)}</span></header>
    <p class="m small pe-info">Neue Werte gelten ab dem nächsten Training. Danach füllt die App wieder deine Werte vom letzten Mal vor.${S.active?.planId === plan.id && S.active?.dayId === pe.dayId ? ' Das laufende Training bleibt, wie es ist.' : ''}</p>`;
  pe.day.exercises.forEach((x, i) => {
    const open = pe.open === i;
    const changed = peChanged(x, orig.exercises[i]);
    h += `<article class="card pe ${open ? 'on' : ''}">
      <div class="pehrow">${picThumb(x.exerciseId, exName(x.exerciseId), 'sm')}<button class="pehead" data-act="peopen" data-i="${i}" aria-expanded="${open}">
        <span><b>${esc(exName(x.exerciseId))}</b>${changed ? ' <span class="tag warn">geändert</span>' : ''}<br><span class="m small">${esc(targetText(x, x.exerciseId))}</span></span>
        <span class="m">${open ? '⌃' : '⌄'}</span></button></div>
      ${open && M.isCardio(x) ? `<div class="pegrid">
          ${M.cardioKeysOf(x).map((k) => `<div class="pefield"><span class="lbl">${CARDIO_UI[k].label}</span>${pstepper(i, k, x[k], CARDIO_UI[k].unit, CARDIO_UI[k].dec ? 'decimal' : 'numeric')}</div>`).join('')}
        </div>
        ${changed ? `<div class="actfoot"><span></span><button class="linklike small" data-act="pereset" data-i="${i}">Zurücksetzen</button></div>` : ''}` : open ? `<div class="pegrid">
          ${x.weightKg == null ? '' : `<div class="pefield"><span class="lbl">Gewicht</span>${pstepper(i, 'weightKg', x.weightKg, perHand(x.exerciseId) ? 'kg je Hand' : 'kg', 'decimal')}</div>`}
          <div class="pefield"><span class="lbl">Anzahl Sätze</span>${pstepper(i, 'sets', x.sets, x.sets === 1 ? 'Satz' : 'Sätze', 'numeric')}</div>
          <div class="pefield"><span class="lbl">${M.isTimed(x) ? 'Sekunden' : 'Wiederholungen'}${perSide(x.exerciseId) ? ' je Seite' : ''}</span><div class="pereps">${(M.isTimed(x) ? ['secMin', 'secMax'] : ['repsMin', 'repsMax']).map((f, n) => pstepper(i, f, x[f], n ? 'bis' : 'von', 'numeric', true)).join('<span class="m">–</span>')}</div></div>
        </div>
        <div class="actfoot">${x.weightKg == null ? '<span></span>' : `<span class="m small">+ und – ändern um <button class="chip" data-act="pestep" data-i="${i}" aria-label="Gewichtsschritt ${kg(stepFor(x.exerciseId))} kg, tippen zum Ändern">${kg(stepFor(x.exerciseId))} kg</button></span>`}${changed ? `<button class="linklike small" data-act="pereset" data-i="${i}">Zurücksetzen</button>` : ''}</div>` : ''}
    </article>`;
  });
  h += `<div class="pebar"><button class="btn" data-act="pecancel">Abbrechen</button><button class="btn p" data-act="pesave">Speichern</button></div>`;
  return h;
}

function peSet(i, f, v) {
  const x = S.planEdit.day.exercises[+i];
  if (f === 'weightKg') { x.weightKg = Math.max(0, M.roundKg(v)); return; }
  if (CARDIO_UI[f]) { x[f] = clampCardio(f, v, true); return; }
  v = Math.round(v);
  if (f === 'sets') x.sets = Math.min(10, Math.max(1, v));
  if (f === 'secMin') { x.secMin = Math.min(SEC_MAX, Math.max(SEC_STEP, v)); if (x.secMax < x.secMin) x.secMax = x.secMin; }
  if (f === 'secMax') { x.secMax = Math.min(SEC_MAX, Math.max(SEC_STEP, v)); if (x.secMin > x.secMax) x.secMin = x.secMax; }
  if (f === 'repsMin') { x.repsMin = Math.min(50, Math.max(1, v)); if (x.repsMax < x.repsMin) x.repsMax = x.repsMin; }
  if (f === 'repsMax') { x.repsMax = Math.min(50, Math.max(1, v)); if (x.repsMin > x.repsMax) x.repsMin = x.repsMax; }
}

async function savePlanEdit() {
  const pe = S.planEdit;
  const plan = S.plans[pe.planId];
  const orig = peOrig();
  const edited = { ...plan, days: plan.days.map((d) => (d.id === pe.dayId ? pe.day : d)) };
  const rec = M.markTargetChanges(plan, edited);
  if (!(await putRecords({ plans: [rec] }, 'Plan ändern'))) return;
  S.plans[plan.id] = rec;
  const changed = pe.day.exercises.filter((x, i) => peChanged(x, orig.exercises[i]));
  log('info', 'Plan geändert', {
    plan: plan.id, day: pe.dayId,
    changes: changed.map((x) => { const o = orig.exercises.find((q) => q.exerciseId === x.exerciseId); return { exercise: x.exerciseId, from: targetStr(o), to: targetStr(x) }; }),
  });
  S.view = pe.from;
  S.planEdit = null;
  render();
  window.scrollTo(0, 0);
  toast(`${pe.day.name} gespeichert · ${plural(changed.length, 'Übung', 'Übungen')} geändert`);
}

// ---------- views: training ----------

const exDone = (x) => x.rows.length > 0 && x.rows.every((r) => r.done);
const curEx = () => S.active.exercises[S.active.cur];
const curRow = () => { const x = curEx(); return x.rows[x.sel]; };

function stepper(kind, value, unit, mode, small = false) {
  return `<div class="step${small ? ' sm' : ''}">
    <button data-act="dec" data-k="${kind}" aria-label="${unit} weniger">–</button>
    <label><input class="num" data-change="num" data-k="${kind}" inputmode="${mode}" autocomplete="off" value="${kind.startsWith('reps') ? esc(value) : CARDIO_UI[kind] ? esc(cardioVal(kind, value)) : esc(kg(value))}" aria-label="${unit}"><small>${unit}</small></label>
    <button data-act="inc" data-k="${kind}" aria-label="${unit} mehr">+</button>
  </div>`;
}

function effortRow(i, r, no = i + 1) {
  const cardio = M.isCardio(r);
  // for cardio the rating means breathing, otherwise "passt" would be ambiguous
  return `<div class="effort${cardio ? ' ec' : ''}"><span class="m small">${cardio ? 'Wie war die Atmung?' : `Wie war Satz ${no}?`}</span>${M.EFFORTS.map((e) => `<button class="chip ${r.effort === e ? 'on' : ''}" data-act="effort" data-i="${i}" data-e="${e}">${M.EFFORT_LABEL[e]}</button>`).join('')}
    ${cardio ? '<span class="m small ehelp">locker = singen geht · passt = reden geht, singen nicht · am Limit = reden fällt schwer</span>' : ''}</div>`;
}

const isBand = (x) => S.exercises[x.exerciseId]?.load === 'band';
/** Which resistance band: the usual three plus the one the plan or the last training names. */
function bandRow(x, r) {
  const list = [...new Set([...M.BANDS, x.target?.band, r.band].filter(Boolean))];
  return `<div class="effort"><span class="m small">Welches Band?</span>${list.map((b) => `<button class="chip ${r.band === b ? 'on' : ''}" data-act="band" data-b="${esc(b)}" aria-pressed="${r.band === b}">${esc(b)}</button>`).join('')}</div>`;
}
/** Below an already done set: rate it (again) and close the editor; new values are saved right away. */
const doneFoot = (i, r, no) => `${r.warm ? '' : effortRow(i, r, no)}<button class="btn" data-act="seldone">Fertig</button>`;

/** "heute 26 statt 31 kg, 2 statt 3 Sätze" */
function easeText(x) {
  const own = x.orig.filter((r) => !r.warm);
  const now = M.topKg(own);
  const parts = [];
  if (now !== x.ease.fromKg) parts.push(`${kg(now)} statt ${kg(x.ease.fromKg)} kg`);
  if (own.length !== x.ease.sets) parts.push(`${own.length} statt ${x.ease.sets} Sätze`);
  return parts.length ? `heute ${parts.join(', ')}` : 'wie zuletzt, leichter geht es hier nicht';
}
/** Target of an exercise as it is meant today: lighter in an easy restart. */
function todayTarget(x) {
  if (!x.ease) return x.target;
  const own = x.orig.filter((r) => !r.warm);
  return { ...x.target, sets: own.length, ...(x.target.weightKg == null ? {} : { weightKg: M.topKg(own) }) };
}
/** After a set rated "locker": one tap adds weight to all remaining sets. */
function raiseLine(x) {
  const o = M.raiseOffer(x.rows, x.sel, stepFor(x.exerciseId));
  return o ? `<div class="hint"><span class="small"><b>War locker.</b> Ab jetzt ${kg(o.toKg)} statt ${kg(o.fromKg)} kg?</span><button class="chip on" data-act="raise">Übernehmen</button></div>` : '';
}

/** The exercise's own technique sentence (from the catalog). */
const techNote = (x) => S.exercises[x.exerciseId]?.note || '';
/** Notes the coach wrote for this exercise in the plan; with a substitute also the one for the planned exercise. */
function coachNotes(x) {
  const out = [];
  const add = (label, text) => { if (text && text !== techNote(x)) out.push({ label, text }); };
  if (x.replaces) {
    add('Coach', x.alternatives?.find((q) => q.exerciseId === x.exerciseId)?.note);
    add(`Coach zu ${exName(x.replaces)}`, x.main?.note);
  } else add('Coach', x.main?.note);
  return out;
}

const exOpen = (x) => !x.skipped && !exDone(x);
/** Index of the exercise "Weiter" leads to, or -1. */
const nextIdx = () => M.nextOpen(S.active.exercises.map((e) => ({ open: exOpen(e), cardio: M.isCardio(e.target) })), S.active.cur);

function renderTraining() {
  const a = S.active;
  const x = curEx();
  const n = a.exercises.length;
  const last = M.exerciseHistory(M.sortedSessions(S), x.exerciseId)[0];
  const mine = M.lastNote(M.sortedSessions(S), x.exerciseId);
  const done = x.rows.filter((r) => r.done && !r.warm).length;
  const anyDone = x.rows.some((r) => r.done);
  const complete = exDone(x);
  let h = `<header class="ah top"><span><b>${esc(a.dayName)}</b>${a.short ? ' <span class="m">kurz</span>' : ''}${a.ease ? ' <span class="m">sanft</span>' : ''} <span class="m">· <span data-elapsed>${fmtDur((Date.now() - M.ms(a.startedAt)) / 1000)}</span></span></span>
    <button class="linklike acc strong" data-act="end">Beenden</button></header>`;
  h += `<div class="prog">${a.exercises.map((e, i) => `<button aria-label="${esc(e.name)}" data-act="jump" data-i="${i}" class="${i === a.cur ? 'a' : exDone(e) ? 'd' : e.skipped ? 's' : ''}"></button>`).join('')}</div>`;
  h += `<div class="extitle"><div class="ah"><h2>${esc(x.name)}</h2><span class="m nowrap">${a.cur + 1} / ${n}</span></div>
    <div class="exhead"><div class="exinfo">
    <div class="m">Ziel ${esc(targetText(x.target, x.exerciseId))}</div>
    ${techNote(x) ? `<div class="pnote">${esc(techNote(x))}</div>` : ''}
    ${swapLine(x, anyDone)}
    ${setupLine(x)}
    ${picSearch(x.exerciseId, x.name)}
    <div class="small last">${ic('history', 'sm')}<span>${last
      ? `<span class="m">Letztes Mal ${fmtDay(last.session.startedAt)}${last.session.source === 'gainsfire' ? ' (Gainsfire)' : ''}:</span> ${esc(setsText(last.entry.sets))}`
      : '<span class="m">Noch kein Verlauf für diese Übung</span>'}</span></div></div>${picThumb(x.exerciseId, x.name)}</div></div>`;
  if (mine) h += `<div class="cnote own small"><b>Deine Notiz vom ${fmtDay(mine.at)}:</b> ${esc(mine.text)}</div>`;
  h += coachNotes(x).map((q) => `<div class="cnote small"><b>${esc(q.label)}:</b> ${esc(q.text)}</div>`).join('');
  if (x.ease) h += `<div class="small m">Sanfter Einstieg: ${easeText(x)}</div>`;
  if (x.hint?.variant && done === 0 && !x.skipped) {
    h += `<div class="hint"><span class="small"><b>Ziel erreicht:</b> letztes Mal alle Sätze mit ${x.hint.secMax ? `${x.hint.secMax} s` : `${x.hint.repsMax} Wdh.${perSide(x.exerciseId) ? ' je Seite' : ''}`}<br>Schwerere Variante? Frag den Coach.</span></div>`;
  } else if (x.hint?.back && !x.hintTaken && done === 0 && !x.skipped) {
    h += `<div class="hint"><span class="small"><b>Vor der Pause:</b> ${kg(x.hint.toKg)} kg<br>Heute wieder damit?</span><button class="chip on" data-act="hint">Übernehmen</button></div>`;
  } else if (x.hint && !x.hintTaken && done === 0 && !x.skipped) {
    h += `<div class="hint"><span class="small"><b>Ziel erreicht:</b> letztes Mal alle Sätze mit ${x.hint.secMax ? `${x.hint.secMax} s` : `${x.hint.repsMax} Wdh.${perSide(x.exerciseId) ? ' je Seite' : ''}`}<br>Heute ${kg(x.hint.toKg)} kg?</span><button class="chip on" data-act="hint">Übernehmen</button></div>`;
  } else if (x.hintTaken) {
    h += `<div class="small m">${x.hint.back ? 'Wieder wie vor der Pause' : 'Steigerung übernommen'}: ${kg(x.hint.fromKg)} → ${kg(x.hint.toKg)} kg${done === 0 ? ' · <button class="linklike" data-act="unhint">rückgängig</button>' : ''}</div>`;
  }
  if (x.skipped) h += `<div class="card small">Übung übersprungen. <button class="linklike acc" data-act="skip">Wieder aufnehmen</button></div>`;
  h += '<div class="sets">';
  x.rows.forEach((r, i) => {
    if (i === x.sel && !x.skipped && M.isCardio(r)) {
      h += `<div class="act">
        ${M.cardioKeysOf(x.target).map((k) => `<div class="pefield"><span class="lbl">${CARDIO_UI[k].label}</span>${stepper(k, r[k], CARDIO_UI[k].unit, CARDIO_UI[k].dec ? 'decimal' : 'numeric')}</div>`).join('')}
        ${r.done ? doneFoot(i, r) : `<button class="bigck" data-act="check">${I.check}Erledigt</button>`}
      </div>`;
    } else if (i === x.sel && !x.skipped) {
      h += `<div class="act">
        ${isBand(x) && !r.warm ? bandRow(x, r) : ''}
        ${r.weightKg == null && M.hasSides(r) ? '' : `<div class="row2">${r.weightKg == null ? '' : stepper('w', r.weightKg, 'kg', 'decimal')}${M.hasSides(r) ? '' : r.seconds != null ? stepper('seconds', r.seconds, 'Sekunden', 'numeric') : stepper('reps', r.reps, r.warm && perSide(x.exerciseId) ? 'Wdh. je Seite' : 'Wdh.', 'numeric')}</div>`}
        ${M.hasSides(r) ? `<div class="sides">${stepper('repsLeft', r.repsLeft, 'Links', 'numeric', true)}${stepper('repsRight', r.repsRight, 'Rechts', 'numeric', true)}</div>
        ${r.repsLeft !== r.repsRight ? `<div class="m small">Es zählt die schwächere Seite: ${r.reps} Wiederholungen.</div>` : r.ownRight ? '' : '<div class="m small">Rechts zählt mit, bis du Rechts selbst änderst.</div>'}` : ''}
        <div class="actfoot"><span class="m small">${rowLabel(x, i, true)}</span>
          ${canDelete(x, i) ? `<button class="linklike small" data-act="delset">${r.warm ? 'Aufwärmsatz weglassen' : 'Satz entfernen'}</button>` : ''}</div>
        ${raiseLine(x)}
        ${r.done ? doneFoot(i, r, workNo(x, i)) : r.seconds != null ? `<button class="bigck" data-act="hold" ${r.seconds ? '' : 'disabled'}>${I_PLAY}${r.seconds} Sekunden starten</button><button class="linklike small m center" data-act="check">Ohne Countdown abhaken</button>` : `<button class="bigck" data-act="check">${I.check}${rowLabel(x, i)} erledigt</button>`}
      </div>`;
    } else {
      h += `<button class="set ${r.done ? 'd' : 'w'} ${r.warm ? 'warm' : ''}" data-act="sel" data-i="${i}"><span class="n">${M.isCardio(r) ? '' : r.warm ? 'A' : workNo(x, i)}</span>
        <span>${r.warm ? '<span class="m small">Aufwärmen</span> ' : ''}<b>${esc(rowText(r))}</b>${unevenText(r) ? ` <span class="m small nowrap">${unevenText(r)}</span>` : ''}${r.effort ? ` <span class="chip on mini">${M.EFFORT_LABEL[r.effort]}</span>` : r.done && !r.warm && i !== x.lastDone ? ' <span class="chip mini m">bewerten</span>' : ''}</span>
        <span class="ck">${r.done ? I.check : ''}</span></button>`;
    }
    if (i === x.lastDone && r.done && !r.warm && i !== x.sel) h += effortRow(i, r, workNo(x, i));
  });
  h += '</div>';
  const cardio = M.isCardio(x.target);
  if (complete) h += `<div class="small ok center">${cardio ? 'Erledigt' : 'Alle Sätze erledigt'}</div>`;
  h += `<div class="${cardio ? 'row2' : 'row3'} tools">${cardio ? '' : '<button data-act="addset">+ Satz</button>'}<button data-act="skip">${x.skipped ? 'Aufnehmen' : 'Überspringen'}</button><button data-act="note">Notiz</button></div>`;
  if (x.showNote || x.note) h += `<label class="lbl">Notiz / Beschwerden</label><textarea class="ta" data-bind="exnote" placeholder="z. B. zieht im Ellbogen, Gerät belegt" aria-label="Notiz oder Beschwerden zur Übung">${esc(x.note)}</textarea>`;
  const ni = nextIdx();
  const next = a.exercises[ni];
  const allDone = a.exercises.every((e) => exDone(e) || e.skipped);
  h += `<div class="navrow"><button class="btn" data-act="prev" ${a.cur === 0 ? 'disabled' : ''}>‹ Zurück</button>${next
    ? `<button class="btn ${complete || x.skipped ? 'p' : ''}" data-act="next">Weiter ›</button>`
    : `<button class="btn ${allDone ? 'p' : ''}" data-act="end">Abschließen</button>`}</div>`;
  if (next) h += `<div class="m small">${ni < a.cur ? 'Noch offen' : 'Danach'}: ${esc(next.name)} · ${esc(targetText(todayTarget(next), next.exerciseId))}</div>`;
  return h;
}

const nWarm = (x) => x.rows.filter((r) => r.warm).length;
/** Number of a working set (warm-up rows come first and are not counted). */
const workNo = (x, i) => i - nWarm(x) + 1;
const workCount = (x) => x.rows.length - nWarm(x);
function rowLabel(x, i, long = false) {
  if (x.rows[i].warm) return long ? `Aufwärmen ${i + 1} von ${nWarm(x)}` : `Aufwärmsatz ${i + 1}`;
  return long ? `Satz ${workNo(x, i)} von ${workCount(x)}` : `Satz ${workNo(x, i)}`;
}
/** Open warm-up rows and extra sets beyond the target may be removed. */
const canDelete = (x, i) => !x.rows[i].done && (x.rows[i].warm || workNo(x, i) > x.target.sets);

/** "Gerät belegt? Tauschen" while nothing is done yet; after a swap, the way back. */
function swapLine(x, anyDone) {
  if (x.skipped || !x.alternatives?.length) return '';
  if (x.replaces) return `<div class="small swap"><span class="m">Ersatz für ${esc(exName(x.replaces))}</span>${anyDone ? '' : ' · <button class="linklike acc" data-act="swap">ändern</button>'}</div>`;
  return anyDone ? '' : '<button class="linklike small acc swap" data-act="swap">' + (isFree(x.exerciseId) ? '' : 'Gerät belegt? ') + 'Ersatzübung</button>';
}

/** Machine settings (seat height, pads, grip): saved with the exercise, shown at every training. */
function setupLine(x) {
  const v = S.exercises[x.exerciseId]?.setup || '';
  if (x.editSetup) {
    return `<div class="setup"><input class="field" data-change="setup" value="${esc(v)}" placeholder="z. B. Sitz 4, Rückenpolster 2" aria-label="Geräte-Einstellung" autocomplete="off" enterkeyhint="done">
      <button class="linklike small acc" data-act="setupdone">Fertig</button></div>`;
  }
  return v
    ? `<button class="setup small" data-act="setup"><span class="m">Einstellung:</span> ${esc(v)} <span class="m">· ändern</span></button>`
    : `<button class="linklike small" data-act="setup">+ ${isFree(x.exerciseId) ? 'Einstellung merken' : 'Geräte-Einstellung'}</button>`;
}

// ---------- exercise pictures ----------

/** Exercise drawings were made in orange; they follow the accent colour, also those already saved. */
const svgUrl = (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.replaceAll('#ff6a2b', '#3dd6c6'))}`;
/** Small picture of the exercise; tap opens it large. Nothing when the exercise has none. */
function picThumb(id, name, size = '') {
  const img = S.exercises[id]?.image;
  return img ? `<button class="thumb ${size}" data-act="pic" data-id="${esc(id)}" aria-label="Bild zu ${esc(name)} vergrößern"><img src="${svgUrl(img)}" alt=""></button>` : '';
}
/** Without a picture: an image search for the exercise name (opens in the browser). */
function picSearch(id, name) {
  if (S.exercises[id]?.image) return '';
  const q = encodeURIComponent(`${name} Übung${isFree(id) ? '' : ' Fitnessstudio'}`);
  return `<a class="linklike small" href="https://www.google.com/search?tbm=isch&q=${q}" target="_blank" rel="noopener noreferrer">Bild suchen</a>`;
}
function renderPic() {
  const e = S.pic && S.exercises[S.pic];
  if (!e?.image) return '';
  return `<div class="mdim" data-act="picclose"></div><div class="modal picview" role="dialog" aria-modal="true" aria-label="${esc(e.name)}">
    <img src="${svgUrl(e.image)}" alt="Zeichnung: ${esc(e.name)}">
    <h3>${esc(e.name)}</h3>${e.note ? `<p>${esc(e.note)}</p>` : ''}
    <p class="m small">${e.kind === 'cardio' ? 'Orange: so sieht die Übung aus.' : 'Grau: Start · Orange: Ende der Bewegung'}</p>
    <button class="btn" data-act="picclose">Schließen</button></div>`;
}

function nextSetText() {
  const a = S.active;
  const x = curEx();
  const r = x.rows[x.sel];
  if (r && !r.done) return `${x.name} · ${rowLabel(x, x.sel)} · ${rowText(r)}`;
  const nx = a.exercises[nextIdx()];
  if (nx) { const i = nx.rows.findIndex((q) => !q.done); return M.isCardio(nx.rows[i]) ? `${nx.name} · ${rowText(nx.rows[i])}` : `${nx.name} · ${rowLabel(nx, i)} · ${rowText(nx.rows[i])}`; }
  return 'Training abschließen';
}

const CIRC = 2 * Math.PI * 80;
function renderRest() {
  const r = S.active?.rest;
  if (!r || S.view !== 'training') return '';
  const rem = (r.endAt - Date.now()) / 1000;
  const over = rem <= 0;
  const x = curEx();
  const done = x.rows[x.lastDone];
  return `<div class="dim" data-act="restclose"></div>
  <div class="sheet ${over ? 'over' : ''}" role="dialog" aria-label="Satzpause">
    <div class="grab"></div>
    ${done?.done && !done.warm ? effortRow(x.lastDone, done, workNo(x, x.lastDone)) : ''}
    ${raiseLine(x)}
    <div class="restrow">
      <div class="ring"><svg viewBox="0 0 180 180" aria-hidden="true"><circle cx="90" cy="90" r="80" fill="none" stroke="#1f2226" stroke-width="12"/>
        <circle data-ring cx="90" cy="90" r="80" fill="none" stroke="var(--acc)" stroke-width="12" stroke-linecap="round" stroke-dasharray="${CIRC}" style="stroke-dashoffset:${CIRC * (1 - Math.max(0, rem) / r.total)}" transform="rotate(-90 90 90)"/></svg>
        <div><span class="m small" data-rest-label>${over ? 'Pause vorbei' : 'Pause'}</span><b data-rest-time>${over ? '+' + fmtDur(-rem) : fmtDur(rem)}</b><span class="m small">von ${fmtDur(r.total)}</span></div></div>
      <div class="restadj"><button class="btn" data-act="restadd" data-s="15">+15 s</button><button class="btn" data-act="restadd" data-s="-15">–15 s</button></div>
    </div>
    ${restNext()}
    <div class="restbar"><button class="btn bell" data-act="alarm" aria-label="Alarm aufs iPhone">${I.bell}</button><button class="btn p" data-act="restclose">Weiter</button></div>
  </div>`;
}

/**
 * What comes after the pause, large. The next set of this exercise can be changed right here;
 * the first set of the next exercise only shown, it is changed there.
 */
function restNext() {
  const x = curEx();
  const r = x.rows[x.sel];
  if (r && !r.done && !x.skipped && !M.isCardio(r)) {
    return `<section class="restnext act"><div class="ah"><span class="m small">Gleich · ${rowLabel(x, x.sel, true)}</span><span class="m small rn">${esc(x.name)}</span></div>
      ${isBand(x) && !r.warm ? bandRow(x, r) : ''}
      ${r.weightKg == null ? '' : stepper('w', r.weightKg, perHand(x.exerciseId) ? 'kg je Hand' : 'kg', 'decimal')}
      ${M.hasSides(r) ? `<div class="sides">${stepper('repsLeft', r.repsLeft, 'Links', 'numeric', true)}${stepper('repsRight', r.repsRight, 'Rechts', 'numeric', true)}</div>`
        : r.seconds != null ? stepper('seconds', r.seconds, 'Sekunden', 'numeric') : stepper('reps', r.reps, 'Wdh.', 'numeric')}</section>`;
  }
  const nx = S.active.exercises[nextIdx()];
  if (!nx) return '<section class="restnext card"><span class="m small">Gleich</span><b class="rbig">Training abschließen</b></section>';
  const i = nx.rows.findIndex((q) => !q.done);
  const label = M.isCardio(nx.rows[i]) ? 'Gleich' : `Gleich · ${rowLabel(nx, i, true)}`;
  return `<section class="restnext card"><span class="m small">${label}</span><b class="rbig">${esc(nx.name)}</b><span class="rval">${esc(rowText(nx.rows[i]))}</span></section>`;
}

/** Seconds to get into position before the countdown starts. */
const HOLD_LEAD = 5;
/** Countdown of a timed set: first a few seconds to get into position, then the time itself; at zero the set is done. */
function renderHold() {
  const c = S.active?.hold;
  if (!c || S.view !== 'training') return '';
  const v = holdView(c);
  return `<div class="dim"></div>
  <div class="sheet hold" role="dialog" aria-label="Countdown">
    <div class="center"><b>${esc(curEx().name)}</b> <span class="m">· ${rowLabel(curEx(), curEx().sel, true)}</span></div>
    <div class="m center" data-hold-label>${v.label}</div>
    <div class="ring"><svg viewBox="0 0 180 180" aria-hidden="true"><circle cx="90" cy="90" r="80" fill="none" stroke="#1f2226" stroke-width="10"/>
      <circle data-ring cx="90" cy="90" r="80" fill="none" stroke="var(--ok)" stroke-width="10" stroke-linecap="round" stroke-dasharray="${CIRC}" style="stroke-dashoffset:${v.offset}" transform="rotate(-90 90 90)"/></svg>
      <div><b data-hold-time>${v.time}</b><span class="m">von ${c.total} s</span></div></div>
    <div class="row2"><button class="btn" data-act="holdcancel">Abbrechen</button><button class="btn" data-act="holdadd">+${SEC_STEP} s</button></div>
    <button class="btn p" data-act="holdstop">Jetzt fertig</button>
    <div class="m small center">Bei 0 hakt die App den Satz ab und startet die Pause.</div>
  </div>`;
}
function holdView(c, now = Date.now()) {
  const lead = (c.startAt - now) / 1000;
  const rem = Math.max(0, (c.endAt - now) / 1000);
  return lead > 0
    ? { label: 'In Position gehen', time: Math.ceil(lead), offset: 0 }
    : { label: 'Halten', time: Math.ceil(rem), offset: CIRC * (1 - rem / c.total) };
}
function tickHold() {
  const c = S.active.hold;
  const now = Date.now();
  const onTime = (at) => now - at < 3000 && document.visibilityState === 'visible' && settings().sound;
  if (now >= c.endAt) {
    if (onTime(c.endAt)) beep();
    return finishHold(c.total);
  }
  if (now >= c.startAt && !c.going) { c.going = true; if (onTime(c.startAt)) beep(1); }
  const v = holdView(c, now);
  const set = (sel, fn) => { const el = $app.querySelector(sel); if (el) fn(el); };
  set('[data-hold-time]', (el) => { el.textContent = v.time; });
  set('[data-hold-label]', (el) => { el.textContent = v.label; });
  set('.hold [data-ring]', (el) => { el.style.strokeDashoffset = String(v.offset); });
}
/** Ends the countdown and checks the set off with the time held. */
function finishHold(seconds) {
  S.active.hold = null;
  const r = curRow();
  if (!r || r.done) { saveActive(); return render(); }
  M.setReps(r, 'seconds', seconds);
  ACT.check();
}

function startTraining(planId, dayId, short = false, check = {}) {
  unlockAudio();
  const plan = S.plans[planId];
  const day = plan.days.find((d) => d.id === dayId);
  const sess = M.sortedSessions(S);
  const now = new Date();
  const ease = check.ease && check.offer ? { lastAt: check.offer.lastAt } : null;
  S.active = {
    id: M.newSessionId(S, now), planId, dayId, dayName: day.name, startedAt: M.localISO(now), note: '', cur: 0, rest: null, short, ...(ease ? { ease } : {}),
    exercises: (short ? day.exercises.slice(0, SHORT_N) : day.exercises).map((x) => ({
      ...exerciseRows(plan, sess, x.exerciseId, M.targetOf(x), { changedAt: x.changedAt, warmup: x.warmup, ease }),
      restSec: x.restSec || plan.defaultRestSec,
      warmup: !!x.warmup, alternatives: x.alternatives || [],
      main: { exerciseId: x.exerciseId, target: M.targetOf(x), changedAt: x.changedAt, note: x.note || '' },
      skipped: false, note: '', showNote: false,
    })),
  };
  for (const q of CHECKIN) if (check[q.k] != null) S.active[q.k] = check[q.k];
  log('info', 'Training gestartet', { id: S.active.id, plan: plan.name, day: day.name, short, ease: !!ease, soreness: check.soreness, energy: check.energy });
  S.view = 'training';
  saveActive();
  awake();
  render();
  window.scrollTo(0, 0);
}

/**
 * Pre-filled rows of one exercise (warm-ups first) plus hint. Used at the start and when swapping
 * to a substitute exercise.
 */
function exerciseRows(plan, sess, exerciseId, target, { changedAt, warmup, replaces, ease } = {}) {
  const hist = M.exerciseHistory(sess, exerciseId);
  const t = { ...target, changedAt };
  const before = ease && !M.isCardio(target) && M.easeApplies(t, ease.lastAt) ? M.easeHistory(hist, ease.lastAt) : null;
  const eased = !!before;
  const full = M.prefillSets(t, plan, before || hist, perSide(exerciseId));
  const work = (eased ? M.easeRows(full, stepFor(exerciseId)) : full).map((r) => ({ ...r, done: false }));
  const warm = warmup && !M.isCardio(target) && work[0]?.weightKg != null
    ? M.warmupSets(work[0].weightKg, stepFor(exerciseId)).map((r) => ({ ...r, warm: true, done: false }))
    : [];
  const rows = [...warm, ...work];
  return {
    exerciseId, name: exName(exerciseId), target, replaces: replaces || null,
    hint: eased ? null : M.backHint(t, plan, hist) || M.progressionHint(t, plan, hist, stepFor(exerciseId)), hintTaken: false,
    ease: eased ? { fromKg: M.topKg(full), sets: full.length } : null,
    orig: rows.map(({ done, ...r }) => r),
    rows, sel: 0, lastDone: null,
  };
}

/** Swaps the current exercise to a substitute (index into alternatives) or back to the plan's exercise (-1). */
function swapTo(n) {
  const a = S.active;
  const x = curEx();
  const plan = S.plans[a.planId] || { startDate: '0000-01-01', progression: 'none' };
  const sess = M.sortedSessions(S);
  const alt = n >= 0 ? x.alternatives[n] : null;
  const next = alt
    ? exerciseRows(plan, sess, alt.exerciseId, M.altTarget(x.main.target, alt, S.exercises[alt.exerciseId]), { warmup: x.warmup, replaces: x.main.exerciseId, ease: a.ease })
    : exerciseRows(plan, sess, x.main.exerciseId, x.main.target, { changedAt: x.main.changedAt, warmup: x.warmup, ease: a.ease });
  Object.assign(x, next);
  log('info', alt ? 'Ersatzübung gewählt' : 'Zurück zur Planübung', { from: x.main.exerciseId, to: x.exerciseId });
  saveActive();
  render();
}

function discardActive() {
  log('info', 'Training verworfen', { id: S.active?.id });
  S.active = null;
  DB.setMeta('active', null).catch((e) => log('error', 'Verwerfen nicht gespeichert', { msg: e.message }));
  keepAwake(false);
}

const isMainArea = (s) => M.goalSessions(S, [s], M.streakArea(M.areas(S))?.name).length > 0;

async function finishTraining() {
  const sess = M.finishSession(S.active);
  S.sessions[sess.id] = sess;
  if (!(await putRecords({ sessions: [sess] }, 'Training abschließen'))) {
    delete S.sessions[sess.id];
    render();
    return;
  }
  log('info', 'Training abgeschlossen', { id: sess.id, sets: sess.exercises.reduce((a, x) => a + M.strengthSets(x.sets), 0), cardio: cardioSets(sess).length, left: sess.exercises.filter((x) => x.skipped).map((x) => x.exerciseId) });
  S.next = {};
  if (isMainArea(sess)) await setMeta('nextTraining', null); // done: ask for a new date
  S.active = null;
  await saveActive();
  keepAwake(false);
  S.view = 'finish';
  S.sub = sess.id;
  render();
  window.scrollTo(0, 0);
}

// ---------- views: finish ----------

const cardioSets = (s) => s.exercises.flatMap((x) => x.sets.filter(M.isCardio));
/**
 * One line per session: "52 min · 16 Sätze" for strength; a cardio-only training shows its values
 * ("15 min · Stufe 6 · 24 Schläge/min"), a mixed one adds the cardio minutes.
 */
function sessionLine(s) {
  const sets = s.exercises.reduce((a, x) => a + M.strengthSets(x.sets), 0);
  const cardio = cardioSets(s);
  const min = s.endedAt ? Math.round((M.ms(s.endedAt) - M.ms(s.startedAt)) / 60000) : null;
  const parts = [];
  if (!sets && cardio.length) parts.push(cardio.map(cardioText).join(' + '));
  else {
    if (min != null) parts.push(`${min} min`);
    parts.push(plural(sets, 'Satz', 'Sätze'));
    if (cardio.length) parts.push(`${kg(cardio.reduce((a, c) => a + (c.minutes || 0), 0))} min Ausdauer`);
  }
  if (s.short) parts.push('kurz');
  if (s.reentry) parts.push('sanfter Einstieg');
  return parts.join(' · ');
}

/** "An Coach senden": all trainings the coach has not got yet; once sent, sharing this one again. */
function sendButton(s) {
  const n = M.unsharedSessions(S).length;
  if (!n) return `<span class="m small center">Beim Coach ✓</span><button class="btn" data-act="sharesession" data-id="${esc(s.id)}">Nochmal teilen</button>`;
  return `<button class="btn p" data-act="sendcoach">An Coach senden${n > 1 ? ` (${n} neu)` : ''}</button>`;
}

function renderFinish() {
  const s = S.sessions[S.sub];
  if (!s) { S.view = 'plans'; return renderPlans(); }
  const sum = M.sessionSummary(s, M.sortedSessions(S));
  let h = `<div class="donebig">${I.check}</div>
    <div class="center"><h1 class="h1s">${esc(s.dayName)} geschafft</h1><span class="m">${esc(fmtDayLong(s.startedAt))} · ${fmtTime(s.startedAt)}–${fmtTime(s.endedAt)}</span></div>
    ${sum.sets ? `<div class="row3 stats3"><div class="card"><b>${sum.minutes}</b><span class="m small">Minuten</span></div><div class="card"><b>${sum.sets}</b><span class="m small">Sätze</span></div><div class="card"><b>${sum.increases.length}</b><span class="m small">gesteigert</span></div></div>` : ''}`;
  const pbs = M.personalBests(S, s, M.sortedSessions(S));
  if (pbs.length) {
    h += `<section class="card pb"><div class="ah"><b>${I.flameSm}${pbs.length === 1 ? 'Neuer Bestwert' : 'Neue Bestwerte'}</b><span class="m small">seit Planstart</span></div>
      ${pbs.map((b) => `<div class="li"><span>${esc(b.name)}</span><span class="right"><b>${esc(rowText(b))}${perSide(b.exerciseId) ? ' je Seite' : ''}</b><br><span class="m small">vorher ${esc(setText(b.before))}</span></span></div>`).join('')}</section>`;
  }
  // cardio: the values instead of a set count
  const rows = s.exercises.filter((x) => x.sets.some(M.isCardio)).map((x) => `<div class="li"><span>${esc(x.name)}</span><span class="right">${esc(x.sets.filter(M.isCardio).map(cardioText).join(' + '))}</span></div>`);
  // an increase that is also a new best is already in the card above
  rows.push(...sum.increases.filter((i) => !pbs.some((b) => b.name === i.name)).map((i) => `<div class="li"><span>${esc(i.name)}</span><span>${kg(i.from)} → ${kg(i.to)} kg</span></div>`));
  if (sum.hard) rows.push(`<div class="li"><span class="m">„am Limit“</span><span class="m">${plural(sum.hard, 'Satz', 'Sätze')}</span></div>`);
  if (sum.skipped.length) rows.push(`<div class="li"><span class="m nowrap">Nicht gemacht</span><span class="m taright">${esc(sum.skipped.join(', '))}</span></div>`);
  if (rows.length) h += `<div class="card list">${rows.join('')}</div>`;
  // other areas are optional and have no dates
  if (isMainArea(s) && !S.next.skip) {
    const planned = M.plannedNext(S) && !S.next.edit;
    h += `<section class="card stackc"><div class="ah"><b>${planned ? 'Nächstes Training' : 'Wann ist dein nächstes Training?'}</b>${planned ? '' : '<button class="linklike small" data-act="nextskip">Überspringen</button>'}</div>${nextPicker()}</section>`;
  }
  h += `<label class="lbl" for="snote">Notiz zum Training</label>
    <textarea id="snote" class="ta" data-bind="snote" placeholder="z. B. Schulter gezwickt, wenig geschlafen">${esc(s.note || '')}</textarea>
    ${sendButton(s)}
    <button class="btn g" data-act="go" data-v="today">Fertig</button>`;
  return h;
}

// ---------- views: history ----------

/** Back from an exercise: to the training it was opened from, otherwise to the list of all exercises. */
const exBack = () => `<button class="linklike acc back" data-act="exback">‹ ${S.exBack?.view === 'session' && S.sessions[S.exBack.sub] ? 'Training' : 'Alle Übungen'}</button>`;

/** All exercises with a history, grouped like the plans (reached from the training history). */
function renderExercises() {
  const sess = M.sortedSessions(S);
  let h = '<button class="linklike acc back" data-act="go" data-v="diary" data-t="training">‹ Tagebuch</button><h1 class="h1s">Alle Übungen</h1>';
  {
    // grouped by plan day (order as in the plan), then substitutes, then exercises in no plan (newest first)
    const hist = new Map(Object.keys(S.exercises).map((id) => [id, M.exerciseHistory(sess, id)]).filter(([, hh]) => hh.length));
    const ids = [...hist.keys()].sort((a, b) => M.ms(hist.get(b)[0].session.startedAt) - M.ms(hist.get(a)[0].session.startedAt));
    const title = (g) => (g.kind === 'day' ? `${g.area} · ${g.day.name}${g.multi ? ` (${g.plan.name})` : ''}` : g.kind === 'alt' ? 'Ersatzübungen' : 'Nicht mehr im Plan');
    h += M.exerciseGroups(S, ids).map((g) => `<section class="group"><div class="ghead"><span class="gname small2">${esc(title(g))}</span></div>
      <div class="card list">${g.items.map(({ id, replaces }) => {
        const hh = hist.get(id);
        return `<div class="li hrow">${picThumb(id, exName(id), 'xs')}<button class="tap hrowmain" data-act="exdetail" data-id="${esc(id)}">
          <span><b>${esc(exName(id))}</b>${replaces ? `<br><span class="m small">für ${esc(exName(replaces))}</span>` : ''}<br><span class="m small">zuletzt ${fmtDay(hh[0].session.startedAt)} · ${esc(setsText(hh[0].entry.sets))}</span></span><span class="m">›</span></button></div>`;
      }).join('')}</div></section>`).join('');
  }
  return h;
}

/** Tagebuch → Training: the last weeks, then every training by month. */
function renderTrainingLog() {
  const sess = M.sortedSessions(S);
  if (!sess.length) return '<div class="card empty"><b>Noch keine Trainings</b><p class="m">Nach dem ersten Training siehst du hier deine Trainings. Alte Gainsfire-Trainings kannst du unter „Daten“ importieren.</p></div>';
  let h = '';
  {
    // the count and the goal are those of the streak area (Gym); other trainings show as outlined days
    const list = M.areas(S);
    const sa = M.streakArea(list);
    const goal = sa?.goal ?? M.DEFAULT_PER_WEEK;
    const main = sa ? M.goalSessions(S, sess, sa.name) : sess;
    const multi = list.length > 1;
    const nW = S.open.cal8 ? 8 : 4;
    const allWeeks = M.weeks(sess, nW);
    h += `<section class="card cal"><div class="ah"><b>Letzte ${nW} Wochen</b><span class="m small">${multi ? `${esc(sa.name)}: ` : ''}Ziel ${goal} pro Woche</span></div>
      <div class="wrow whead"><span></span>${WDL.map((l) => `<span>${l}</span>`).join('')}<span></span></div>
      ${M.weeks(main, nW).map((w, i) => `<div class="wrow"><span class="wlbl m small">${fmtShort(w.start)}</span>${weekCells(w.start, w.days, allWeeks[i].days)}<span class="wcount ${w.count >= goal ? 'ok' : ''}">${w.count}${w.count >= goal ? ' ✓' : ''}</span></div>`).join('')}
      ${multi ? `<span class="m small legend"><span class="wd on">&nbsp;</span> ${esc(sa.name)} <span class="wd alt">&nbsp;</span> ${esc(list.filter((a) => a !== sa).map((a) => a.name).join(', '))}</span>` : ''}
      <button class="linklike small acc" data-act="cal8">${S.open.cal8 ? '4 Wochen anzeigen' : '8 Wochen anzeigen'}</button>
    </section>`;
    // one card per month, newest first
    const months = [];
    for (const s of sess) {
      const k = M.dateOf(s.startedAt).slice(0, 7);
      if (months.at(-1)?.k !== k) months.push({ k, list: [] });
      months.at(-1).list.push(s);
    }
    const thisYear = M.localDate().slice(0, 4);
    h += months.map(({ k, list: ms }) => `<div class="psub m small">${MONL[+k.slice(5) - 1]}${k.slice(0, 4) === thisYear ? '' : ` ${k.slice(0, 4)}`}</div><div class="card list">${ms.map((s) => `<button class="li tap irow" data-act="sessdetail" data-id="${esc(s.id)}">${ic('barbell')}<span><b>${fmtDay(s.startedAt)}</b> ${esc(s.dayName)}${s.source === 'gainsfire' ? ' <span class="tag">Gainsfire</span>' : ''}<br>
        <span class="m small">${esc(sessionLine(s))}</span></span><span class="m">›</span></button>`).join('')}</div>`).join('');
    h += '<button class="card linkrow" data-act="go" data-v="exercises"><span><b>Alle Übungen</b> <span class="m">· Verlauf je Übung</span></span><span class="m">›</span></button>';
  }
  return h;
}

function renderExercise() {
  const e = S.exercises[S.sub];
  if (!e) { S.view = 'exercises'; return renderExercises(); }
  const hist = M.exerciseHistory(M.sortedSessions(S), e.id);
  if (e.kind === 'cardio' || hist[0]?.entry.sets.some(M.isCardio)) return renderCardioExercise(e, hist);
  // without a weight the curve shows the best repetitions or seconds
  const free = !!hist[0] && M.topKg(hist[0].entry.sets) == null;
  const unit = !free ? 'kg' : hist[0].entry.sets.some(M.isTimed) ? 's' : 'Wdh.';
  const top = (x) => (free ? Math.max(...x.entry.sets.map((s) => M.amountOf(s))) : M.topKg(x.entry.sets) ?? 0);
  // another resistance band is another load: the curve and the difference compare only the one used last
  const band = free ? hist[0].entry.sets[0].band : null;
  const same = band ? hist.filter((x) => x.entry.sets[0].band === band) : hist;
  const pts = same.slice().reverse().map((x) => ({ t: M.ms(x.session.startedAt), w: top(x), gf: x.session.source === 'gainsfire', d: M.dateOf(x.session.startedAt) }));
  const plan = Object.values(S.plans).filter((p) => p.status !== 'archived' && p.days.some((d) => d.exercises.some((q) => q.exerciseId === e.id)))
    .sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
  let since = '';
  if (plan) {
    const inPlan = same.filter((x) => M.dateOf(x.session.startedAt) >= plan.startDate);
    if (inPlan.length) {
      const diff = M.roundKg(top(inPlan[0]) - top(inPlan[inPlan.length - 1]));
      since = `<div class="card"><span class="lbl">Seit Planstart</span><b>${diff > 0 ? '+' : ''}${kg(diff)} ${unit}</b><span class="m small">ab ${fmtShort(plan.startDate)}</span></div>`;
    }
  }
  let h = `${exBack()}
    <header class="ah"><span class="hgrid"><h1 class="h1s">${esc(e.name)}</h1>${placesHtml(e.id)}${perHand(e.id) ? '<span class="m small">kg je Hand</span>' : ''}${band ? `<span class="m small">Kurve: Band ${esc(band)}</span>` : ''}${picSearch(e.id, e.name)}</span>${picThumb(e.id, e.name)}</header>
    <div class="card chart"><svg data-chart="${esc(JSON.stringify(pts))}" data-unit="${unit}" role="img" aria-label="${free ? 'Bester Satz' : 'Höchstes Gewicht'} je Training"></svg></div>
    <div class="stats">${bestCard(hist, plan)}${since}</div>
    <div class="card list">${hist.map((x) => {
      const hard = x.entry.sets.filter((s) => s.effort === 'hard').length;
      return `<div class="li"><span><b>${fmtDay(x.session.startedAt)}</b> <span class="m small">${esc(x.session.dayName)}</span>${x.session.source === 'gainsfire' ? ' <span class="tag">Gainsfire</span>' : ''}
        ${x.entry.note ? `<br><span class="m small">${esc(x.entry.note)}</span>` : ''}</span>
        <span class="right">${esc(setsText(x.entry.sets))}${hard ? `<br><span class="m small">${hard}× am Limit</span>` : ''}</span></div>`;
    }).join('')}</div>`;
  return h;
}

/** Best value since the package started (the one the finish screen celebrates); the all-time best below it if higher. */
function bestCard(hist, plan) {
  const like = M.bestSet(hist[0]?.entry.sets); // compared within the kind of set and band used last
  const all = like && M.bestSince(hist, null, like);
  if (!all) return '';
  const cur = plan ? M.bestSince(hist, plan.startDate, like) : null;
  const src = (b) => `${fmtShort(b.session.startedAt)}${b.session.source === 'gainsfire' ? ', Gainsfire' : ''}`;
  const main = cur || all;
  const higher = cur && M.beats(all, cur);
  return `<div class="card"><span class="lbl">${cur ? 'Bestwert seit Planstart' : 'Bestwert'}</span><b>${esc(setText(main))}</b><span class="m small">${src(main)}</span>${higher ? `<span class="m small">insgesamt ${esc(setText(all))} (${src(all)})</span>` : ''}</div>`;
}

/** Which plan an exercise belongs to: ["Gym · Plan A, Plan B", "Ersatz für Beinpresse in Plan A"] or ["nicht mehr im Plan"]. */
function placesLines(id) {
  const places = M.exercisePlaces(S, id);
  if (!places.length) return ['nicht mehr im Plan'];
  const lines = [];
  const byArea = new Map();
  for (const x of places.filter((q) => !q.replaces)) {
    if (!byArea.has(x.area)) byArea.set(x.area, []);
    if (!byArea.get(x.area).includes(x.day.name)) byArea.get(x.area).push(x.day.name);
  }
  for (const [area, days] of byArea) lines.push(`${area} · ${days.join(', ')}`);
  for (const x of places.filter((q) => q.replaces)) lines.push(`Ersatz für ${exName(x.replaces)} in ${x.day.name}`);
  return [...new Set(lines)];
}
const placesHtml = (id) => `<span class="m small places">${placesLines(id).map(esc).join('<br>')}</span>`;

/** Value of one training for the curve: minutes add up, the other values take the highest. */
function cardioPoint(sets, k) {
  const vals = sets.filter(M.isCardio).map((x) => x[k]).filter((v) => v != null);
  if (!vals.length) return null;
  return k === 'minutes' ? vals.reduce((a, v) => a + v, 0) : Math.max(...vals);
}

/** Curve over the trainings, switchable between the values the plan uses (Dauer, Widerstand, …). */
function cardioChart(cardio) {
  const keys = M.CARDIO_KEYS.filter((k) => cardio.some((x) => cardioPoint(x.entry.sets, k)));
  if (!keys.length) return '';
  const k = keys.includes(S.cardioMetric) ? S.cardioMetric : keys[0];
  const pts = cardio.slice().reverse().map((x) => ({ t: M.ms(x.session.startedAt), w: cardioPoint(x.entry.sets, k), gf: false, d: M.dateOf(x.session.startedAt) })).filter((q) => q.w != null);
  return `${keys.length > 1 ? `<div class="seg">${keys.map((q) => `<button class="${q === k ? 'on' : ''}" data-act="cmetric" data-k="${q}">${CARDIO_UI[q].label}</button>`).join('')}</div>` : ''}
    <div class="card chart"><svg data-chart="${esc(JSON.stringify(pts))}" data-unit="${esc(CARDIO_UI[k].unit)}" role="img" aria-label="${CARDIO_UI[k].label} je Training"></svg></div>
    ${pts.length < 6 ? `<span class="m small">Aussagekräftig ab etwa 6 Trainings, bisher ${pts.length}.</span>` : ''}`;
}

/** Cardio history: curve, totals and the list. */
function renderCardioExercise(e, hist) {
  const cardio = hist.filter((x) => x.entry.sets.some(M.isCardio));
  const total = cardio.reduce((a, x) => a + x.entry.sets.reduce((b, s) => b + (s.minutes || 0), 0), 0);
  return `${exBack()}
    <header class="ah"><span class="hgrid"><h1 class="h1s">${esc(e.name)}</h1>${placesHtml(e.id)}${picSearch(e.id, e.name)}</span>${picThumb(e.id, e.name)}</header>
    ${cardioChart(cardio)}
    <div class="stats"><div class="card"><span class="lbl">Insgesamt</span><b>${kg(total)} min</b><span class="m small">${plural(cardio.length, 'Training', 'Trainings')}</span></div></div>
    <div class="card list">${hist.map((x) => `<div class="li"><span><b>${fmtDay(x.session.startedAt)}</b> <span class="m small">${esc(x.session.dayName)}</span>
        ${x.entry.note ? `<br><span class="m small">${esc(x.entry.note)}</span>` : ''}</span>
        <span class="right">${esc(setsText(x.entry.sets))}${x.entry.sets.map((s) => (s.effort ? `<br><span class="m small">Atmung: ${M.EFFORT_LABEL[s.effort]}</span>` : '')).join('')}</span></div>`).join('')}</div>`;
}

/** Round axis values between lo and hi, at most n steps. */
function axisTicks(lo, hi, n) {
  const step = [0.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000].find((v) => (hi - lo) / v <= n) || 10000;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(M.roundKg(v));
  return out;
}

/**
 * Body measurements in one chart: waist as the main curve, weight as the second, body fat as points with
 * the 4-week average as its line. They share the time axis; cm, kg and % each keep their own scale.
 */
const BAND_TITLE = 32;
const bodyHeight = (keys) => keys.reduce((a, k) => a + BAND_TITLE + MEASURE_UI[k].height, 0) + 22;
function drawBody(svg) {
  const bands = JSON.parse(svg.dataset.body);
  const W = svg.clientWidth || 300;
  const H = bodyHeight(bands.map((b) => b.k));
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const all = bands.flatMap((b) => b.pts).sort((a, b) => a.t - b.t);
  const first = all[0];
  const last = all[all.length - 1];
  const single = first.t === last.t; // only one measurement so far
  const L = 36, R = 8;
  const X = (t) => (single ? L + 12 : L + 6 + ((t - first.t) / (last.t - first.t)) * (W - L - R - 12));
  let y = 0;
  let s = '';
  for (const { k, pts } of bands) {
    const u = MEASURE_UI[k];
    const lp = pts[pts.length - 1];
    s += `<text x="0" y="${y + 20}" fill="${u.color}" font-size="14" font-weight="600">${u.label}</text>`;
    y += BAND_TITLE;
    let lo = Math.min(...pts.map((p) => p.v));
    let hi = Math.max(...pts.map((p) => p.v));
    if (hi - lo < u.span) { const mid = (hi + lo) / 2; lo = mid - u.span / 2; hi = mid + u.span / 2; } // tiny changes shouldn't look huge
    const top = y + 6, h = u.height - 16;
    const Y = (v) => top + ((hi - v) / (hi - lo)) * h;
    s += axisTicks(lo, hi, u.ticks).map((v) => `<line x1="${L}" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" stroke="#1f2226"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end" fill="#8a9097" font-size="12">${kg(v)}</text>`).join('');
    if (single) s += `<line x1="${X(lp.t) + 10}" x2="${W - R}" y1="${Y(lp.v)}" y2="${Y(lp.v)}" stroke="#6b7078" stroke-width="1.5" stroke-dasharray="3 5"/>`;
    if (pts.length > 1) s += `<polyline points="${pts.map((p) => `${X(p.t)},${Y(u.trend ? p.avg : p.v)}`).join(' ')}" fill="none" stroke="${u.color}" stroke-width="${u.width}" stroke-linejoin="round"/>`;
    s += pts.map((p) => `<circle cx="${X(p.t)}" cy="${Y(p.v)}" r="${pts.length > 1 ? 3.5 : 5}" fill="${u.trend && pts.length > 1 ? '#9aa0a7' : u.color}"/>`).join('');
    y += u.height;
  }
  s += `<text x="${L}" y="${H - 4}" fill="#8a9097" font-size="12">${fmtShort(first.d)}</text><text x="${W}" y="${H - 4}" text-anchor="end" fill="#8a9097" font-size="12">${single ? 'nächste Messung' : fmtShort(last.d)}</text>`;
  svg.innerHTML = s;
}

function drawCharts() {
  for (const svg of $app.querySelectorAll('svg[data-body]')) drawBody(svg);
  for (const svg of $app.querySelectorAll('svg[data-chart]')) {
    const pts = JSON.parse(svg.dataset.chart);
    const unit = svg.dataset.unit || 'kg';
    const W = svg.clientWidth || 300;
    const H = svg.clientHeight || 160;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    if (!pts.length) { svg.innerHTML = ''; continue; }
    const L = 44, R = 16, T = 18, B = 26;
    let lo = Math.min(...pts.map((p) => p.w));
    let hi = Math.max(...pts.map((p) => p.w));
    if (hi - lo < 5) { const mid = (hi + lo) / 2; lo = mid - 2.5; hi = mid + 2.5; }
    const pad = (hi - lo) * 0.15; lo -= pad; hi += pad;
    const t0 = pts[0].t, t1 = pts[pts.length - 1].t;
    const X = (t) => (t1 === t0 ? L + (W - L - R) / 2 : L + ((t - t0) / (t1 - t0)) * (W - L - R));
    const Y = (w) => T + ((hi - w) / (hi - lo)) * (H - T - B);
    const ticks = axisTicks(lo, hi, 4);
    let s = ticks.map((v) => `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#262a30"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end" fill="#8a9097" font-size="12">${kg(v)}</text>`).join('');
    if (pts.some((p) => p.gf) && pts.length > 1) s += `<polyline points="${pts.map((p) => `${X(p.t)},${Y(p.w)}`).join(' ')}" fill="none" stroke="#4a4f57" stroke-dasharray="3 4"/>`;
    const app = pts.filter((p) => !p.gf);
    if (app.length > 1) s += `<polyline points="${app.map((p) => `${X(p.t)},${Y(p.w)}`).join(' ')}" fill="none" stroke="var(--acc)" stroke-width="2.5"/>`;
    s += pts.map((p) => `<circle cx="${X(p.t)}" cy="${Y(p.w)}" r="4.5" fill="${p.gf ? '#6b7078' : 'var(--acc)'}"/>`).join('');
    const lp = pts[pts.length - 1];
    s += `<text x="${Math.min(X(lp.t), W - R)}" y="${Y(lp.w) - 10}" text-anchor="end" fill="#f4f5f6" font-size="12" font-weight="600">${kg(lp.w)} ${unit}</text>`;
    s += `<text x="${L}" y="${H - 6}" fill="#8a9097" font-size="12">${fmtShort(pts[0].d)}</text>`;
    if (pts.length > 1) s += `<text x="${W - R}" y="${H - 6}" text-anchor="end" fill="#8a9097" font-size="12">${fmtShort(lp.d)}</text>`;
    svg.innerHTML = s;
  }
}

function renderSession() {
  const s = S.sessions[S.sub];
  if (!s) { S.view = 'diary'; return renderDiary(); }
  const min = s.endedAt ? Math.round((M.ms(s.endedAt) - M.ms(s.startedAt)) / 60000) : null;
  return `<button class="linklike acc back" data-act="go" data-v="diary" data-t="training">‹ Tagebuch</button>
    <header><h1 class="h1s">${esc(s.dayName)}</h1><span class="m">${esc(fmtDayLong(s.startedAt))} · ${fmtTime(s.startedAt)}${s.endedAt ? `–${fmtTime(s.endedAt)}` : ''}${min != null ? ` · ${min} min` : ''}${s.short ? ' · Kurzversion' : ''}${s.reentry ? ' · sanfter Einstieg' : ''}${s.source === 'gainsfire' ? ' · aus Gainsfire' : ''}</span>${checkinText(s) ? `<br><span class="m small">${esc(checkinText(s))}</span>` : ''}${s.editedAt ? `<br><span class="m small">nachträglich geändert am ${fmtDay(s.editedAt)}</span>` : ''}</header>
    ${s.note ? `<div class="card small">${esc(s.note)}</div>` : ''}
    <div class="card list">${s.exercises.map((x) => `<div class="li"><span>${S.exercises[x.exerciseId] ? `<button class="linklike strong" data-act="exdetail" data-id="${esc(x.exerciseId)}">${esc(x.name)} ›</button>` : `<b>${esc(x.name)}</b>`}${x.replaces ? `<br><span class="m small">Ersatz für ${esc(exName(x.replaces))}</span>` : ''}${x.warmupSets?.length ? `<br><span class="m small">Aufwärmen ${esc(setsText(x.warmupSets))}</span>` : ''}${x.target ? `<br><span class="m small">Ziel ${esc(targetText(x.target, x.exerciseId))}</span>` : ''}${x.note ? `<br><span class="m small">${esc(x.note)}</span>` : ''}</span>
      <span class="right">${x.skipped ? '<span class="m">nicht gemacht</span>' : x.sets.map((st) => `${esc(M.isCardio(st) ? cardioText(st) : setText(st))}${st.effort ? ` <span class="m small">${M.EFFORT_LABEL[st.effort]}</span>` : ''}`).join('<br>')}</span></div>`).join('')}</div>
    ${s.source === 'app' ? `<button class="btn" data-act="editsession" data-id="${esc(s.id)}">Bearbeiten / nachtragen</button>${s.sharedAt ? '' : sendButton(s)}` : ''}
    <div class="row2"><button class="btn" data-act="sharesession" data-id="${esc(s.id)}">Teilen</button><button class="btn danger" data-act="delsession" data-id="${esc(s.id)}">Löschen</button></div>`;
}

// ---------- views: edit a past training ----------

/** Cardio fields of a recorded set: those of the target plus any it already has. */
const seKeys = (x, st) => [...new Set([...M.cardioKeysOf(x.target || st), ...M.cardioKeysOf(st)])];
const seDirty = () => JSON.stringify(S.sessEdit.draft) !== S.sessEdit.orig;

function sstepper(i, j, k, value, unit, mode, small = false) {
  const at = `data-i="${i}" data-j="${j}" data-k="${k}"`;
  return `<div class="step${small ? ' sm' : ''}">
    <button data-act="sedec" ${at} aria-label="${unit} weniger">–</button>
    <label><input class="num" data-change="senum" ${at} inputmode="${mode}" autocomplete="off" value="${k.startsWith('reps') ? esc(value) : CARDIO_UI[k] ? esc(cardioVal(k, value)) : esc(kg(value))}" aria-label="${unit}"><small>${unit}</small></label>
    <button data-act="seinc" ${at} aria-label="${unit} mehr">+</button>
  </div>`;
}

function renderSessEditSet(x, i, st, j) {
  const cardio = M.isCardio(st);
  return `<div class="seset"><div class="ah"><b class="small">${cardio ? 'Werte' : `Satz ${j + 1}`}</b><button class="linklike small" data-act="sedel" data-i="${i}" data-j="${j}">Entfernen</button></div>
    ${cardio
      ? seKeys(x, st).map((k) => `<div class="pefield"><span class="lbl">${CARDIO_UI[k].label}</span>${sstepper(i, j, k, st[k], CARDIO_UI[k].unit, CARDIO_UI[k].dec ? 'decimal' : 'numeric')}</div>`).join('')
      : (st.weightKg == null ? '' : sstepper(i, j, 'weightKg', st.weightKg, perHand(x.exerciseId) ? 'kg je Hand' : 'kg', 'decimal')) + (st.seconds != null ? sstepper(i, j, 'seconds', st.seconds, 'Sekunden', 'numeric') : M.hasSides(st)
        ? `<div class="sides">${sstepper(i, j, 'repsLeft', st.repsLeft, 'Links', 'numeric', true)}${sstepper(i, j, 'repsRight', st.repsRight, 'Rechts', 'numeric', true)}</div>`
        : sstepper(i, j, 'reps', st.reps, 'Wdh.', 'numeric'))}
    <div class="effort"><span class="m small">${cardio ? 'Wie war die Atmung?' : 'Wie war der Satz?'}</span>${M.EFFORTS.map((e) => `<button class="chip ${st.effort === e ? 'on' : ''}" data-act="seeffort" data-i="${i}" data-j="${j}" data-e="${e}">${M.EFFORT_LABEL[e]}</button>`).join('')}</div></div>`;
}

function renderSessEdit() {
  const se = S.sessEdit;
  const s = S.sessions[se?.id];
  if (!s) { S.view = 'diary'; return renderDiary(); }
  let h = `<button class="linklike acc back" data-act="secancel">‹ ${esc(s.dayName)}</button>
    <header><h1 class="h1s">Training bearbeiten</h1><span class="m small">${esc(s.dayName)} · ${esc(fmtDayLong(s.startedAt))}</span></header>`;
  se.draft.exercises.forEach((x, i) => {
    const open = se.open === i;
    const cardio = x.sets.some(M.isCardio);
    h += `<article class="card pe ${open ? 'on' : ''}">
      <div class="pehrow">${picThumb(x.exerciseId, x.name, 'sm')}<button class="pehead" data-act="seopen" data-i="${i}" aria-expanded="${open}">
        <span><b>${esc(x.name)}</b><br><span class="${x.sets.length ? 'm ' : 'acc '}small">${x.sets.length ? esc(setsText(x.sets)) : 'nicht gemacht'}</span></span>
        <span class="m">${open ? '⌃' : '⌄'}</span></button></div>
      ${open ? `${x.sets.map((st, j) => renderSessEditSet(x, i, st, j)).join('')}
        ${cardio ? '' : `<button class="btn" data-act="seadd" data-i="${i}">${x.sets.length ? '+ Satz' : 'Doch gemacht: nachtragen'}</button>`}
        <label class="pefield"><span class="lbl">Notiz / Beschwerden</span><textarea class="ta" data-bind="sexnote" data-i="${i}">${esc(x.note || '')}</textarea></label>` : ''}
    </article>`;
  });
  const add = M.addableExercises(S, se.draft);
  const opts = (list) => list.map((q) => ({ ...q, name: exName(q.exerciseId) })).map((q) => `<option value="${esc(q.exerciseId)}">${esc(q.name)}${q.replaces ? ` (Ersatz für ${esc(exName(q.replaces))})` : ''}</option>`).join('');
  const other = add.other.slice().sort((a, b) => exName(a.exerciseId).localeCompare(exName(b.exerciseId), 'de'));
  h += `<label class="pefield"><span class="lbl">Übung ergänzen</span><select class="field" data-change="seaddex"><option value="">Auswählen …</option>
      ${add.plan.length ? `<optgroup label="Fehlt aus ${esc(s.dayName)}">${opts(add.plan)}</optgroup>` : ''}
      ${add.subs.length ? `<optgroup label="Ersatzübungen">${opts(add.subs)}</optgroup>` : ''}
      ${other.length ? `<optgroup label="Andere Übungen">${opts(other)}</optgroup>` : ''}</select></label>
    <label class="pefield"><span class="lbl">Notiz zum Training</span><textarea class="ta" data-bind="senote">${esc(se.draft.note || '')}</textarea></label>
    <div class="pebar"><button class="btn" data-act="secancel">Abbrechen</button><button class="btn p" data-act="sesave">Speichern</button></div>`;
  return h;
}

/** Sets a value of a recorded set in the draft. */
function seSet(i, j, k, v) {
  const st = S.sessEdit.draft.exercises[+i]?.sets[+j];
  if (!st || Number.isNaN(v) || v < 0) return;
  if (CARDIO_UI[k]) setCardio(st, k, v);
  else if (k.startsWith('reps') || k === 'seconds') M.setReps(st, k, Math.round(v));
  else st[k] = M.roundKg(v);
}
function seAdjust({ i, j, k }, dir) {
  const x = S.sessEdit.draft.exercises[+i];
  seSet(i, j, k, Math.max(0, (x.sets[+j][k] ?? 0) + dir * fieldStep(k, x.exerciseId)));
  render();
}

async function saveSessEdit() {
  const se = S.sessEdit;
  const old = S.sessions[se.id];
  const rec = M.editedSession(old, se.draft);
  if (!(await putRecords({ sessions: [rec] }, 'Training bearbeiten'))) return;
  S.sessions[rec.id] = rec;
  log('info', 'Training bearbeitet', { id: rec.id, sets: rec.exercises.reduce((a, x) => a + M.strengthSets(x.sets), 0), cardio: cardioSets(rec).length, wasShared: !!old.sharedAt });
  S.sessEdit = null;
  S.view = 'session';
  S.sub = rec.id;
  render();
  window.scrollTo(0, 0);
  toast('Gespeichert – jetzt an Coach senden');
}

// ---------- views: diary (food, body) ----------

const diaryDay = () => S.day || M.localDate();
const nowTime = () => M.localISO().slice(11, 16);
const emptyFood = (text = '') => ({ type: null, time: null, text });
/** Type and time of the quick entry: picked by hand, or suggested (by the clock, or for an entry added later). */
function foodDraft(shown = null) {
  const f = S.food;
  const today = M.localDate();
  const date = diaryDay();
  const type = f.type || (f.time ? M.mealAt(f.time) : shown || (date === today ? M.mealAt(nowTime()) : M.missingMeal(S, date)));
  return { type, date, time: f.time || M.suggestMealTime(S, type, date, today, nowTime()), text: f.text };
}
const mealChips = (on, act) => `<div class="meals" role="group" aria-label="Art">${M.MEALS.map((t) => `<button class="chip ${t === on ? 'on' : ''}" data-act="${act}" data-t="${t}" aria-pressed="${t === on}">${M.MEAL_LABEL[t]}</button>`).join('')}</div>`;

const DIARY_TABS = [['training', 'Training'], ['food', 'Essen'], ['body', 'Körper']];
function renderDiary() {
  const t = DIARY_TABS.some(([k]) => k === S.diaryTab) ? S.diaryTab : 'food';
  const n = nNews();
  const day = t === 'food' ? M.foodOfDay(S, diaryDay()) : [];
  const again = day.length && day.every((f) => f.sharedAt);
  return `<header class="ah"><h1>Tagebuch</h1></header>
    <div class="seg seg3">${DIARY_TABS.map(([k, l]) => `<button class="${t === k ? 'on' : ''}" data-act="diarytab" data-t="${k}" aria-pressed="${t === k}">${l}</button>`).join('')}</div>
    ${t === 'body' ? renderBody() : t === 'food' ? renderFood() : renderTrainingLog()}
    ${n ? `<button class="btn g" data-act="sendcoach">An Coach senden (${n} neu)</button>` : ''}
    ${again ? '<button class="linklike small m center" data-act="sendday">Beim Coach ✓ · diesen Tag nochmal senden</button>' : ''}`;
}

/** Example text in the food field, per meal (3.5.2). */
const FOOD_HINT = { breakfast: '2 Brötchen mit Käse', lunch: 'Teller Nudeln mit Soße', dinner: 'Salat mit Hähnchen', snack: 'halbe Tüte Chips', drink: 'Cappuccino' };

function renderFood() {
  const d = foodDraft();
  S.food.shown = d.type; // what is saved is what the chips show, even if the clock moves on
  const today = M.localDate();
  const ago = M.dayDiff(d.date, today);
  const guessed = !S.food.time && !(d.date === today && d.time === nowTime());
  const often = M.frequentFood(S, d.type);
  const list = M.foodOfDay(S, d.date);
  return `<div class="daynav"><button data-act="fday" data-n="-1" aria-label="Tag zurück">‹</button>
      <span><b>${ago === 0 ? 'Heute' : ago === 1 ? 'Gestern' : fmtDayLong(d.date)}</b>${ago <= 1 ? ` <span class="m small">${fmtDayLong(d.date)}</span>` : ''}${ago > 0 ? '<br><button class="linklike small acc" data-act="ftoday">Zurück zu heute</button>' : ''}</span>
      <button data-act="fday" data-n="1" aria-label="Tag vor" ${ago <= 0 ? 'disabled' : ''}>›</button></div>
    <section class="card stackc">${mealChips(d.type, 'ftype')}
      <input id="ftext" class="field" data-bind="food" value="${esc(d.text)}" maxlength="300" placeholder="z. B. ${FOOD_HINT[d.type] || 'halbe Tüte Chips'}" aria-label="Was und ungefähr wie viel" autocomplete="off" enterkeyhint="done">
      ${often.length ? `<div class="often">${often.map((t) => `<button class="chip" data-act="foften" data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : ''}
      <label class="lbl foodtime" for="ftime">Uhrzeit (antippen zum Ändern)</label>
      <div class="foodrow"><input id="ftime" class="field" type="time" data-change="ftime" value="${d.time}"><button class="btn p" data-act="fsave">Speichern</button></div>
      ${guessed ? `<span class="m small">${d.time} Uhr ist ein Vorschlag für ${M.MEAL_LABEL[d.type]}.</span>` : ''}
    </section>
    ${list.length ? `<div class="card list">${list.map((f) => `<button class="li tap foodli" data-act="fedit" data-id="${esc(f.id)}">${ic(f.type)}<span class="grow"><b>${M.MEAL_LABEL[f.type]}</b> <span class="m">· ${fmtTime(f.at)}</span><br><span class="m small">${esc(f.text)}</span></span><span class="m">›</span></button>`).join('')}</div>`
      : '<p class="m small center">Noch nichts eingetragen.</p>'}`;
}

function renderFoodEdit() {
  const e = S.foodEdit;
  if (!e) { S.view = 'diary'; return renderDiary(); }
  const d = e.draft;
  return `<button class="linklike acc back" data-act="fecancel">‹ Tagebuch</button>
    <h1 class="h1s">Eintrag bearbeiten</h1>
    ${mealChips(d.type, 'fetype')}
    <label class="lbl" for="fetext">Was und ungefähr wie viel</label>
    <textarea id="fetext" class="ta" data-bind="fetext" maxlength="300">${esc(d.text)}</textarea>
    <div class="row2"><label class="stackl"><span class="lbl">Datum</span><input class="field" type="date" max="${M.localDate()}" data-change="feval" data-k="date" value="${esc(d.date)}"></label>
      <label class="stackl"><span class="lbl">Uhrzeit</span><input class="field" type="time" data-change="feval" data-k="time" value="${esc(d.time)}"></label></div>
    <button class="btn p" data-act="fesave">Speichern</button>
    <button class="btn danger" data-act="fedel">Löschen</button>`;
}

const MEASURE_UI = {
  waistCm: { label: 'Bauchumfang', unit: 'cm', min: 40, max: 250, color: 'var(--acc)', width: 3, height: 130, span: 4, ticks: 4 },
  weightKg: { label: 'Gewicht', unit: 'kg', min: 30, max: 300, color: '#7fb2e5', width: 2, height: 80, span: 3, ticks: 3 },
  bodyFatPct: { label: 'Körperfett', unit: '%', min: 2, max: 70, color: 'var(--ok)', width: 2, height: 80, span: 3, ticks: 3, trend: true },
};
const measureText = (m) => M.MEASURE_KEYS.filter((k) => m[k] != null).map((k) => `${kg(m[k])} ${MEASURE_UI[k].unit}`).join(' · ');

function renderBody() {
  const list = M.sortedMeasurements(S).reverse();
  let h = '<button class="btn p" data-act="mnew">Neue Messung</button>';
  if (!list.length) return `${h}<div class="card empty"><b>Noch keine Messungen</b><p class="m">Einmal pro Woche reicht, am besten immer am gleichen Tag und morgens. Einzelne Werte dürfen fehlen.</p></div>${renderPhotosCard()}`;
  const bands = M.MEASURE_KEYS.map((k) => ({ k, pts: M.measureSeries(S, k).map((p) => ({ t: M.ms(`${p.date}T12:00:00Z`), d: p.date, v: p.value, avg: p.avg })) })).filter((b) => b.pts.length);
  const fat = bands.find((b) => b.k === 'bodyFatPct')?.pts || [];
  // the latest measurement; a value it lacks shows the last one known, with its date
  const now = list[0];
  h += `<button class="card tap latest" data-act="medit" data-id="${esc(now.id)}"><span class="ah"><b>Aktuelle Messung</b><span class="m">${fmtDay(now.date)} ›</span></span>
    <span class="vals">${M.MEASURE_KEYS.map((k) => {
      const m = list.find((x) => x[k] != null);
      return `<span style="color:${MEASURE_UI[k].color}"><b>${m ? `${kg(m[k])} ${MEASURE_UI[k].unit}` : '–'}</b><span class="small">${MEASURE_UI[k].label}</span>${m && m !== now ? `<span class="m small">vom ${fmtShort(m.date)}</span>` : ''}</span>`;
    }).join('')}</span>${now.note ? `<span class="m small">${esc(now.note)}</span>` : ''}</button>`;
  h += `<section class="card"><svg class="bodychart" style="height:${bodyHeight(bands.map((b) => b.k))}px" data-body="${esc(JSON.stringify(bands))}" role="img" aria-label="Verlauf: ${esc(bands.map((b) => MEASURE_UI[b.k].label).join(', '))}"></svg>
    ${fat.length > 1 ? `<span class="m small">Körperfett: Punkte sind Messungen, die Linie ist der Schnitt der letzten 4 Wochen (zuletzt ${kg(fat[fat.length - 1].avg)} %).</span>` : ''}</section>`;
  h += renderPhotosCard();
  // the chart shows the history; single values are only needed to correct one
  const older = list.slice(1);
  if (!older.length) return h;
  return `${h}<button class="linklike small m center" data-act="toggle" data-k="measOld" aria-expanded="${!!S.open.measOld}">${S.open.measOld ? 'Ältere Messungen ausblenden' : 'Ältere Messung korrigieren'}</button>
    ${S.open.measOld ? `<div class="card list">${older.map((m) => `<button class="li tap irow" data-act="medit" data-id="${esc(m.id)}">${ic('ruler')}<span><b>${fmtDay(m.date)}</b> ${esc(measureText(m))}${m.note ? `<br><span class="m small">${esc(m.note)}</span>` : ''}</span><span class="m">›</span></button>`).join('')}</div>` : ''}`;
}

// ---------- progress photos ----------

/** How to take them, from the Fitnesscoach (16.12.2026). */
const PHOTO_TIPS = [
  'Montag morgens, nüchtern, nach der Toilette, vor dem Training',
  'Gleicher Ort, gleiches Licht, gleicher Abstand zum Spiegel',
  'Entspannt stehen, Bauch nicht einziehen, Arme locker hängen',
  'Gleiche enge Unterhose, Hosenbund unter dem Nabel',
];
const I_EYE = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/><path d="M4 20L20 4"/></svg>';
const photoDate = (p) => { const d = dparts(p.date); return `${d.d}. ${MON[d.m - 1]} ${d.y}`; };

/** Object URLs of the pictures on screen; dropped when the photos are covered again. */
const photoUrls = new Map();
function dropPhotoUrls() {
  for (const u of photoUrls.values()) URL.revokeObjectURL(u);
  photoUrls.clear();
}
/** Pictures come from the database after the page is drawn. */
async function fillPhotos() {
  for (const img of $app.querySelectorAll('img[data-photo]:not([src])')) {
    const id = img.dataset.photo;
    if (!photoUrls.has(id)) {
      const buf = await DB.getPicture(id);
      if (!buf) { log('warn', 'Foto ohne Bilddatei', { id }); continue; }
      if (!S.photosShown) return;
      if (!photoUrls.has(id)) photoUrls.set(id, URL.createObjectURL(new Blob([buf], { type: 'image/jpeg' })));
    }
    img.src = photoUrls.get(id);
  }
}
function coverPhotos() { S.photosShown = false; dropPhotoUrls(); }

/** A photo, or its cover until the photos are shown. */
function photoTile(p, act = 'photoopen') {
  if (!p) return '<div class="photo none"><span class="m small">noch keins</span></div>';
  const name = `${M.PHOTO_LABEL[p.view]}, ${photoDate(p)}`;
  if (!S.photosShown) return `<button class="photo" data-act="photosshow" aria-label="${name}, verdeckt. Fotos anzeigen">${I_EYE}</button>`;
  const url = photoUrls.get(p.id);
  return `<button class="photo" data-act="${act}" data-id="${esc(p.id)}" aria-label="${name}"><img data-photo="${esc(p.id)}" ${url ? `src="${url}"` : ''} alt="${name}"></button>`;
}

function renderPhotosCard() {
  const all = M.sortedPhotos(S);
  const add = `<button class="btn p" data-act="photoadd">Foto hinzufügen</button>`;
  if (!all.length) return `<section class="card stackc"><b>Fotos</b><span class="m small">Alle 4 Wochen eins von vorne und eins von der Seite zeigen mehr als die Waage. Sie bleiben auf dem iPhone, der Coach sieht nur das Datum.</span>${add}</section>`;
  const next = M.nextPhotoDate(S);
  const unsaved = M.photosUnsaved(S, S.meta.lastPhotoBackupAt);
  const some = M.PHOTO_VIEWS.some((v) => M.sortedPhotos(S, v).length > 1);
  return `<section class="card stackc photos"><div class="ah"><b>Fotos</b><span class="m small">${plural(all.length, 'Foto', 'Fotos')}${S.photosShown ? '' : ' · verdeckt'}</span></div>
    <div class="row2">${M.PHOTO_VIEWS.map((v) => { const p = M.sortedPhotos(S, v).at(-1); return `<div>${photoTile(p)}<span class="m small">${M.PHOTO_LABEL[v]}${p ? ` · ${fmtShort(p.date)}` : ''}</span></div>`; }).join('')}</div>
    <div class="row2"><button class="btn" data-act="${S.photosShown ? 'photoshide' : 'photosshow'}">${S.photosShown ? 'Verdecken' : 'Anzeigen'}</button><button class="btn" data-act="photocmp" ${some ? '' : 'disabled'}>Vergleichen</button></div>
    ${add}
    <span class="m small">${M.photosDue(S) ? '<b class="acc">Neue Fotos sind dran.</b>' : `Nächste Fotos: ${fmtDay(next)}`} Sie bleiben auf dem iPhone, der Coach sieht nur das Datum.${unsaved ? `<br>${plural(unsaved, 'Foto', 'Fotos')} noch nicht gesichert. <button class="linklike acc" data-act="photobackup">Jetzt sichern</button>` : ''}</span></section>`;
}

function renderPhotoEdit() {
  const e = S.photoEdit;
  if (!e) { S.view = 'diary'; return renderDiary(); }
  const pick = (label, cls) => `<label class="btn ${cls}">${label}<input type="file" accept="image/*" data-change="photofile" hidden></label>`;
  const views = `<div class="seg">${M.PHOTO_VIEWS.map((v) => `<button class="${e.view === v ? 'on' : ''}" data-act="photoview" data-v="${v}" aria-pressed="${e.view === v}">${M.PHOTO_LABEL[v]}</button>`).join('')}</div>`;
  if (!e.src) {
    return `<button class="linklike acc back" data-act="photocancel">‹ Tagebuch</button>
      <h1 class="h1s">Foto hinzufügen</h1>${views}
      <section class="card stackc"><b>So werden die Fotos vergleichbar</b><ul class="small tips">${PHOTO_TIPS.map((t) => `<li>${t}</li>`).join('')}</ul></section>
      ${e.busy ? '<button class="btn p" disabled>Foto wird geladen …</button>' : pick('Foto auswählen', 'p')}
      <span class="m small center">Am besten mit der Kamera-App und Selbstauslöser aufnehmen und hier auswählen. Das Original bleibt in deiner Fotos-App.</span>`;
  }
  const start = ghostOf(e);
  return `<button class="linklike acc back" data-act="photocancel">Abbrechen</button>
    <h1 class="h1s">Foto ausrichten</h1>${views}
    <span class="m small">Schieb und zoom, bis Schultern und Hosenbund auf den Linien liegen.</span>
    <div class="stage" data-stage><canvas width="${P.PHOTO_W / 2}" height="${P.PHOTO_H / 2}" aria-label="Foto, mit dem Finger verschieben"></canvas>
      <div class="gline" style="top:${P.LINES.shoulders * 100}%"><span>Schultern</span></div><div class="gline" style="top:${P.LINES.waistband * 100}%"><span>Hosenbund</span></div></div>
    <label class="zoomrow"><span class="lbl">Zoom</span><input type="range" min="${P.ZOOM.min * 100}" max="${P.ZOOM.max * 100}" step="1" value="${Math.round(e.t.z * 100)}" data-bind="photozoom"></label>
    ${start ? `<button class="btn" data-act="photoghost" aria-pressed="${e.ghost}">${e.ghost ? 'Startfoto ausblenden' : `Startfoto darüberlegen (${fmtShort(start.date)})`}</button>` : ''}
    <label class="mfield"><span><b>Aufgenommen am</b><br><span class="m small">${e.found ? 'aus dem Foto übernommen' : 'steht nicht im Foto, bitte prüfen'}</span></span><input class="field" type="date" max="${M.localDate()}" data-change="photodate" value="${esc(e.date)}"></label>
    <div class="row2">${pick('Anderes Foto', '')}<button class="btn p" data-act="photosave">Speichern</button></div>`;
}
/** The first photo of this view, as a template for lining up the next ones. */
const ghostOf = (e) => M.sortedPhotos(S, e.view).find((p) => p.date !== e.date);

function drawStage() {
  const e = S.photoEdit;
  const c = S.view === 'photoedit' && e?.src && $app.querySelector('[data-stage] canvas');
  if (!c) return;
  const ctx = c.getContext('2d');
  P.paint(ctx, c.width, c.height, e.src, e.t);
  if (e.ghost && e.ghostImg) {
    ctx.globalAlpha = 0.45;
    ctx.drawImage(e.ghostImg, 0, 0, c.width, c.height);
    ctx.globalAlpha = 1;
  }
}
/** Fingers on the photo: one moves it, two zoom it. */
const fingers = new Map();
function stagePoint(ev, box) { return { x: (ev.clientX - box.left) / box.width - 0.5, y: (ev.clientY - box.top) / box.height - 0.5 }; }
function pinch() {
  const [a, b] = [...fingers.values()];
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, (a.y - b.y) * (P.PHOTO_H / P.PHOTO_W)) };
}
document.addEventListener('pointerdown', (ev) => {
  const st = ev.target.closest?.('[data-stage]');
  if (!st) return;
  if (ev.isPrimary) fingers.clear(); // a finger whose end got lost
  fingers.set(ev.pointerId, stagePoint(ev, st.getBoundingClientRect()));
  st.setPointerCapture?.(ev.pointerId);
});
document.addEventListener('pointermove', (ev) => {
  const st = fingers.has(ev.pointerId) && $app.querySelector('[data-stage]');
  const e = S.photoEdit;
  if (!st || !e?.src) return;
  const p = stagePoint(ev, st.getBoundingClientRect());
  if (fingers.size === 1) {
    const o = fingers.get(ev.pointerId);
    e.t = P.moved(e.t, p.x - o.x, p.y - o.y);
    fingers.set(ev.pointerId, p);
  } else {
    const o = pinch();
    fingers.set(ev.pointerId, p);
    const n = pinch();
    e.t = P.zoomed(P.moved(e.t, n.x - o.x, n.y - o.y), e.t.z * (n.d / (o.d || 1)), n.x, n.y);
    const z = $app.querySelector('[data-bind="photozoom"]');
    if (z) z.value = Math.round(e.t.z * 100);
  }
  drawStage();
});
for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, (ev) => fingers.delete(ev.pointerId));

function renderPhotoCompare() {
  const views = M.PHOTO_VIEWS.filter((v) => M.sortedPhotos(S, v).length);
  if (!views.length) { S.view = 'diary'; return renderDiary(); }
  const c = S.cmp;
  if (!views.includes(c.view)) Object.assign(c, { view: views[0], a: null, b: null });
  const list = M.sortedPhotos(S, c.view);
  const [a, b] = [S.photos[c.a] || list[0], S.photos[c.b] || list.at(-1)].sort((x, y) => (x.date < y.date ? -1 : 1));
  const side = (p, k, name) => `<div>${photoTile(p)}<b>${name}</b>
    ${list.length > 2 ? `<select class="field" data-change="photopick" data-k="${k}" aria-label="Foto ${name}">${list.map((x) => `<option value="${esc(x.id)}" ${x === p ? 'selected' : ''}>${photoDate(x)}</option>`).join('')}</select>` : `<span class="m small">${photoDate(p)}</span>`}</div>`;
  const r = a !== b && M.comparePhotos(S, a, b);
  const val = (v, u) => (v == null ? '–' : `${kg(v)}${u}`);
  return `<button class="linklike acc back" data-act="photosback">‹ Tagebuch</button><h1 class="h1s">Vergleich</h1>
    <div class="seg">${M.PHOTO_VIEWS.map((v) => `<button class="${c.view === v ? 'on' : ''}" data-act="cmpview" data-v="${v}" aria-pressed="${c.view === v}" ${views.includes(v) ? '' : 'disabled'}>${M.PHOTO_LABEL[v]}</button>`).join('')}</div>
    <div class="row2 cmp">${side(a, 'a', a === list[0] ? 'Start' : 'Vorher')}${r ? side(b, 'b', b === list.at(-1) ? 'Neuestes' : 'Nachher') : `<div>${photoTile(null)}<span class="m small">Beim nächsten Termin siehst du hier den Vergleich.</span></div>`}</div>
    <button class="btn" data-act="${S.photosShown ? 'photoshide' : 'photosshow'}">${S.photosShown ? 'Fotos verdecken' : 'Fotos anzeigen'}</button>
    ${r ? `<section class="card list">${r.values.map((v) => `<div class="li"><span class="m">${MEASURE_UI[v.key].label}</span><b>${v.from == null && v.to == null ? 'nicht gemessen' : `${val(v.from, '')} → ${val(v.to, ` ${MEASURE_UI[v.key].unit}`)}`}</b></div>`).join('')}
      <div class="li"><span class="m">Dazwischen</span><b>${r.days < 14 ? plural(r.days, 'Tag', 'Tage') : `${Math.round(r.days / 7)} Wochen`} · ${plural(r.sessions, 'Training', 'Trainings')}</b></div></section>
      <span class="m small center">Werte von der Messung, die am nächsten am Foto liegt (höchstens 7 Tage).</span>` : ''}
    <button class="btn" data-act="photobackup">Fotos sichern</button>`;
}

function renderPhotoOne() {
  const p = S.photos[S.sub];
  if (!p) { S.view = 'diary'; return renderDiary(); }
  return `<button class="linklike acc back" data-act="photooneback">‹ Zurück</button>
    <h1 class="h1s">${M.PHOTO_LABEL[p.view]}</h1>
    ${photoTile(p, 'photooneback')}
    <label class="mfield"><b>Aufgenommen am</b><input class="field" type="date" max="${M.localDate()}" data-change="photoredate" value="${esc(p.date)}"></label>
    <button class="btn danger" data-act="photodel">Foto löschen</button>`;
}

function renderMeasEdit() {
  const e = S.measEdit;
  if (!e) { S.view = 'diary'; return renderDiary(); }
  const d = e.draft;
  const before = M.sortedMeasurements(S).reverse().filter((m) => m.id !== e.id && m.date <= d.date);
  const field = (k) => {
    const u = MEASURE_UI[k];
    const last = before.find((m) => m[k] != null);
    return `<label class="mfield"><span><b>${u.label}</b>${last ? `<br><span class="m small">zuletzt ${kg(last[k])} ${u.unit}</span>` : ''}</span><span class="munit"><input class="field" inputmode="decimal" data-bind="mval" data-k="${k}" value="${esc(d[k])}" autocomplete="off"><span class="m">${u.unit}</span></span></label>`;
  };
  return `<button class="linklike acc back" data-act="mecancel">‹ Tagebuch</button>
    <h1 class="h1s">${e.id ? 'Messung bearbeiten' : 'Neue Messung'}</h1>
    <section class="card stackc">
      <label class="mfield"><b>Datum</b><input class="field" type="date" max="${M.localDate()}" data-change="mdate" value="${esc(d.date)}"></label>
      ${M.MEASURE_KEYS.map(field).join('')}
      <span class="m small">Einzelne Werte dürfen leer bleiben.</span>
    </section>
    <label class="lbl" for="mnote">Notiz (optional)</label>
    <input id="mnote" class="field" data-bind="mval" data-k="note" value="${esc(d.note)}" maxlength="200" placeholder="z. B. nach Feier, andere Uhrzeit" autocomplete="off">
    <button class="btn p" data-act="mesave">Speichern</button>
    ${e.id ? '<button class="btn danger" data-act="medel">Löschen</button>' : ''}`;
}

function backToDiary(key) { S[key] = null; S.view = 'diary'; render(); window.scrollTo(0, 0); }

/** Back to the diary; asks first when something was changed. */
function leaveEdit(key) {
  const e = S[key];
  if (!e || JSON.stringify(e.draft) === e.orig) return backToDiary(key);
  modal({ title: 'Änderungen verwerfen?', text: 'Was du hier geändert hast, geht verloren.', buttons: [{ label: 'Verwerfen', style: 'danger', fn: () => backToDiary(key) }, { label: 'Weiter bearbeiten' }] });
}

/** Saves one diary entry or measurement; keeps the old one when writing fails. */
async function saveRecord(store, rec, what) {
  const old = S[store][rec.id];
  S[store][rec.id] = rec;
  if (await putRecords({ [store]: [rec] }, what)) return true;
  if (old) S[store][rec.id] = old; else delete S[store][rec.id];
  return false;
}

function askDelete(store, id, title, text, key) {
  modal({
    title, text: `${text} Das lässt sich nicht rückgängig machen.${S[store][id].sharedAt ? ' Der Coach hat den Eintrag schon.' : ''}`,
    buttons: [{ label: 'Löschen', style: 'danger', fn: async () => {
      try { await DB.deleteRecord(store, id); } catch (e) { log('error', 'Löschen fehlgeschlagen', { store, msg: e.message }); toast('Löschen fehlgeschlagen'); return; }
      delete S[store][id];
      log('info', 'Gelöscht', { id });
      backToDiary(key);
    } }, { label: 'Abbrechen' }],
  });
}

/** Re-render that keeps the keyboard open when the text field was being used. */
function renderKeepText() {
  const typing = document.activeElement?.id === 'ftext';
  render();
  const el = typing && $app.querySelector('#ftext');
  if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
}

// ---------- send to the coach ----------

/** The request that goes with the trainings, so the coach knows what to do. */
function coachText(file) {
  const sessions = file.sessions;
  const diary = diaryText(file);
  if (!sessions.length) return `Neu aus der App: ${diary}. Bitte auswerten: Was fällt dir auf, soll ich etwas ändern?${diaryAgain(file)}`;
  const first = sessions[0];
  const last = sessions[sessions.length - 1];
  const days = [...new Set(sessions.map((s) => s.dayName))].join(', ');
  const what = sessions.length === 1
    ? `Mein Training vom ${fmtDayLong(first.startedAt)} (${days}).`
    : M.dateOf(first.startedAt) === M.dateOf(last.startedAt)
      ? `${sessions.length} Trainings vom ${fmtShort(first.startedAt)} (${days}).`
      : `${sessions.length} Trainings vom ${fmtShort(first.startedAt)} bis ${fmtShort(last.startedAt)} (${days}).`;
  const check = sessions.some((s) => s.soreness != null || s.energy != null)
    ? ' Muskelkater (soreness, 0–10) und Tagesform (energy, 1–5) stehen je Training dabei.' : '';
  const easy = sessions.filter((s) => s.reentry);
  const eased = easy.length ? ` Sanfter Einstieg nach einer Pause (reentry), bewusst leichter: ${easy.map((s) => `${s.dayName} (${fmtShort(s.startedAt)})`).join(', ')}.` : '';
  const edited = sessions.filter((s) => s.editedAt);
  const again = edited.length
    ? ` Nachträglich geändert: ${edited.map((s) => `${s.dayName} (${fmtShort(s.startedAt)})`).join(', ')}. Falls du es schon hast, bitte ersetzen (gleiche id), nicht doppelt zählen.` : '';
  return `${what} Bitte auswerten: Passen Gewichte und Zielwerte, soll ich etwas ändern?${check}${eased}${again}${diary ? ` Außerdem dabei: ${diary}.${diaryAgain(file)}` : ''}`;
}

/** "Ernährungstagebuch (foodLog, 12 Einträge, 8.12.–16.12.) und 1 Körpermessung (measurements)", or '' without either. */
function diaryText({ foodLog = [], measurements = [] }) {
  const parts = [];
  if (foodLog.length) {
    const [a, b] = [foodLog[0], foodLog[foodLog.length - 1]].map((f) => fmtShort(f.at));
    parts.push(`Ernährungstagebuch (foodLog, ${plural(foodLog.length, 'Eintrag', 'Einträge')}, ${a === b ? a : `${a}–${b}`})`);
  }
  if (measurements.length) parts.push(`${plural(measurements.length, 'Körpermessung', 'Körpermessungen')} (measurements)`);
  return parts.join(' und ');
}
const diaryAgain = ({ foodLog = [], measurements = [] }) => (sentBefore({ foodLog })
  ? ' Vom Tagebuch sind je Tag alle bisherigen Einträge dabei. Was du schon hast, erkennst du an der id, bitte nicht doppelt zählen.' : '')
  + ([...foodLog, ...measurements].some((x) => x.editedAt)
    ? ' Einträge mit editedAt habe ich nachträglich geändert: Falls du sie schon hast, bitte ersetzen (gleiche id).' : '');

/** What an export contains: "2 Trainings · 12 Tagebucheinträge · 1 Messung". */
const contentText = ({ sessions = [], foodLog = [], measurements = [] }) => [
  sessions.length ? plural(sessions.length, 'Training', 'Trainings') : '',
  foodLog.length ? plural(foodLog.length, 'Tagebucheintrag', 'Tagebucheinträge') : '',
  measurements.length ? plural(measurements.length, 'Messung', 'Messungen') : '',
].filter(Boolean).join(' · ');
const countOf = (file) => ({ sessions: file.sessions.length, foodLog: file.foodLog?.length || 0, measurements: file.measurements?.length || 0 });
const nNews = () => M.newsCount(S);
/** Diary entries in this file that the coach already has; they come along because days are sent as a whole. */
const sentBefore = ({ foodLog = [] }) => foodLog.filter((f) => S.foodLog[f.id]?.sharedAt).length;

/** Remembers that the contents of this export are with the coach, so "An Coach senden" only sends what is new. */
async function markSent(file) {
  const groups = {};
  const before = [];
  const at = M.localISO();
  for (const store of ['sessions', 'foodLog', 'measurements']) {
    const ids = (file[store] || []).map((x) => x.id);
    for (const id of ids) before.push([store, id, S[store][id]]);
    groups[store] = M.markShared(S, ids, at, store);
  }
  if (!(await putRecords(groups, 'Als gesendet merken'))) for (const [store, id, b] of before) if (b) S[store][id] = b;
}

/** Shares an export file with the request text; remembers its contents as sent unless cancelled. */
async function sendFile(file, filename, what) {
  const r = await shareJson(file, filename, coachText(file));
  log('info', what, { ...countOf(file), result: r });
  if (r !== 'aborted') { await markSent(file); render(); }
  return r;
}

// ---------- views: data ----------

function exportOpts() {
  if (S.exportRange === 'new') return { unshared: true };
  if (S.exportRange === 'all') return {};
  return { from: M.addDays(M.localDate(), S.exportRange === '4w' ? -28 : -91) };
}

/** "100 → 105 kg", "2 → 3 Sätze" … for one exercise of an incoming plan. */
function changeTexts(fields) {
  const f = Object.fromEntries(fields.map((c) => [c.k, c]));
  const arrow = (c, unit, show = (v) => v) => `${c.from == null ? '–' : show(c.from)} → ${c.to == null ? '–' : show(c.to)}${unit ? ` ${unit}` : ''}`;
  const out = [];
  if (f.weightKg) out.push(`<b class="acc">${arrow(f.weightKg, 'kg', kg)}</b>`);
  if (f.sets) out.push(arrow(f.sets, 'Sätze'));
  if (f.reps) out.push(arrow(f.reps, 'Wdh.'));
  if (f.secs) out.push(arrow(f.secs, 's'));
  if (f.band) out.push(`Band ${arrow(f.band, '', esc)}`);
  for (const k of M.CARDIO_KEYS) if (f[k]) out.push(`${CARDIO_UI[k].label} ${arrow(f[k], CARDIO_UI[k].unit, (v) => cardioVal(k, v))}`);
  if (f.restSec) out.push(`Pause ${arrow(f.restSec, '', (v) => `${v} s`).replace(/–/g, 'Standard')}`);
  if (f.warmup) out.push(f.warmup.to ? 'jetzt mit Aufwärmsätzen' : 'ohne Aufwärmsätze');
  return out;
}
/** Both ends of the range belong together: shown as "8–12 → 6–10". */
function withReps(item) {
  const end = (k, side) => { const c = item.fields.find((q) => q.k === k); return c ? c[side] : item.target[k]; };
  const range = (min, max, side) => { const [a, b] = [end(min, side), end(max, side)]; return a == null ? null : a === b ? `${a}` : `${a}–${b}`; };
  let fields = item.fields;
  for (const [k, min, max] of [['reps', 'repsMin', 'repsMax'], ['secs', 'secMin', 'secMax']]) {
    const rest = fields.filter((c) => c.k !== min && c.k !== max);
    if (rest.length < fields.length) fields = [...rest, { k, from: range(min, max, 'from'), to: range(min, max, 'to') }];
  }
  return fields;
}
function renderPlanChanges(c) {
  if (!c) return '';
  const day = (v) => (v ? fmtDay(v) : 'offen');
  // a new exercise is not in the app's catalog yet
  const catalog = (id) => ({ ...S.exercises[id], ...S.importDraft.data.exercises.find((e) => e.id === id) });
  const HEAD = {
    name: (h) => `Name: ${esc(h.from)} → ${esc(h.to)}`,
    startDate: (h) => `Beginn: ${day(h.from)} → ${day(h.to)}`,
    endDate: (h) => (h.from ? `Letzter Tag: ${day(h.from)} → ${day(h.to)}` : `Letzter Tag: ${day(h.to)}`),
    perWeek: (h) => `Wochenziel: ${h.from ?? M.DEFAULT_PER_WEEK} → ${h.to ?? M.DEFAULT_PER_WEEK}`,
    defaultRestSec: (h) => `Pause zwischen den Sätzen: ${h.from} → ${h.to} s`,
    progression: (h) => (h.to === 'double' ? 'Steigerungsvorschläge an' : 'Steigerungsvorschläge aus'),
    note: (h) => (h.to ? 'Neuer Hinweis vom Coach, siehe oben' : 'Hinweis vom Coach entfällt'),
  };
  const row = (i) => {
    const parts = i.isNew ? [esc(targetText(i.target, i.exerciseId, catalog(i.exerciseId)))] : changeTexts(withReps(i));
    if (i.movedFrom) parts.push(`bisher in ${esc(i.movedFrom)}`);
    if (i.perSide != null) parts.push(i.perSide ? 'links und rechts getrennt' : 'nicht mehr links und rechts getrennt');
    if (i.alternatives) parts.push(i.alternatives.length ? `Ersatz: ${esc(i.alternatives.join(', '))}` : 'kein Ersatz mehr');
    return `<div class="chg"><b>${esc(i.name)}</b>${i.isNew && c.compared ? ' <span class="tag">neu</span>' : ''}
      ${parts.length ? `<span class="small">${parts.join(' · ')}</span>` : ''}
      ${i.last ? `<span class="m small">zuletzt trainiert mit ${kg(i.last.weightKg)} kg (${fmtShort(i.last.at)})</span>` : ''}
      ${i.note != null ? `<span class="small dnote">${i.note ? `<b>Coach:</b> ${esc(i.note)}` : 'Coach-Hinweis entfällt'}</span>` : ''}</div>`;
  };
  const days = c.days.map((d) => `<div class="chgday"><span class="lbl">${esc(d.name)}</span>${d.items.map(row).join('')}
    ${d.same ? `<span class="m small">${d.items.length ? `${plural(d.same, 'weitere Übung', 'weitere Übungen')} unverändert` : 'Alles unverändert'}</span>` : ''}</div>`).join('');
  return `${c.head.map((h) => `<div class="small">${HEAD[h.k](h)}</div>`).join('')}${days}
    ${c.removed.length ? `<div class="small"><span class="m">Nicht mehr dabei:</span> ${esc(c.removed.join(', '))}</div>` : ''}`;
}

function renderImportPreview() {
  const d = S.importDraft;
  if (!d) return '';
  if (d.errors) {
    return `<div class="card errbox"><b>Nicht importiert</b><ul>${d.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>
      <p class="m small">Schick die Meldung an den Fitnesscoach, er korrigiert die Datei.</p><button class="btn" data-act="cancelimport">Schließen</button></div>`;
  }
  const pv = d.preview;
  const plans = [...pv.plAdded, ...pv.plReplaced].map((p) => {
    const nEx = p.days.reduce((a, x) => a + x.exercises.length, 0);
    const replaced = pv.plReplaced.includes(p);
    return `<div class="pv"><b>${esc(p.name)}</b>${replaced ? ' <span class="tag warn">ersetzt vorhandenen</span>' : ''}<br>
      <span class="small">${plural(p.days.length, 'Plan', 'Pläne')} (${esc(p.days.map((x) => x.name).join(', '))}) · ${nEx} Übungen · ab ${fmtShort(p.startDate)}</span>
      ${p.note ? `<br><span class="m small">${esc(p.note)}</span>` : ''}</div>${renderPlanChanges(d.changes.find((c) => c.id === p.id))}`;
  }).join('');
  const lines = [];
  if (d.data.source === 'grafikkatalog') lines.push(`Übungsbilder: ${pv.images}${pv.exAdded.length ? ` · ${plural(pv.exAdded.length, 'Übung', 'Übungen')} neu im Katalog` : ''}. Deine Einstellungen und Notizen bleiben.`);
  else if (pv.exAdded.length || pv.exUpdated.length) lines.push(`Übungen: ${pv.exAdded.length} neu, ${pv.exUpdated.length} schon bekannt${pv.images ? ` · ${plural(pv.images, 'Bild', 'Bilder')}` : ''}`);
  if (pv.seAdded.length || pv.seDupes) lines.push(`Trainings: ${pv.seAdded.length} neu${pv.seDupes ? `, ${pv.seDupes} schon vorhanden (werden übersprungen)` : ''}`);
  const counts = (c) => [c.added ? `${c.added} neu` : '', c.replaced ? `${c.replaced} schon vorhanden (${c.replaced === 1 ? 'wird' : 'werden'} ersetzt)` : ''].filter(Boolean).join(', ');
  if (counts(pv.food)) lines.push(`Tagebuch: ${counts(pv.food)}`);
  if (counts(pv.measure)) lines.push(`Messungen: ${counts(pv.measure)}`);
  if (counts(pv.photos)) lines.push(`Fotos: ${counts(pv.photos)}`);
  if (pv.targetChanges) lines.push(`${plural(pv.targetChanges, 'Übung', 'Übungen')} mit neuen Zielwerten, gelten ab dem nächsten Training`);
  if (pv.withHistory) lines.push(`${plural(pv.withHistory, 'Übung', 'Übungen')} mit vorhandenem Verlauf verknüpft`);
  const canArchive = d.data.plans.length && pv.otherActive.length;
  return `<div class="card pvbox"><span class="lbl">Vorschau${d.name ? ` · ${esc(d.name)}` : ''}</span>${plans}
    ${lines.map((l) => `<div class="small">${esc(l)}</div>`).join('')}
    ${d.unknown.length ? `<div class="small warntext">Diese App-Version kennt ${d.unknown.length === 1 ? 'das Feld' : 'die Felder'} ${d.unknown.map((k) => `„${esc(k)}“`).join(', ')} nicht und lässt ${d.unknown.length === 1 ? 'es' : 'sie'} unbeachtet.</div>` : ''}
    ${canArchive ? `<label class="chk"><input type="checkbox" data-change="archive" ${d.archive ? 'checked' : ''}><span>Bisherige Pläne ins Archiv (${esc(pv.otherActive.map((p) => p.name).join(', '))})</span></label>` : ''}
    <div class="row2"><button class="btn" data-act="cancelimport">Abbrechen</button><button class="btn p" data-act="doimport">Importieren</button></div></div>`;
}

function renderData() {
  const exp = M.buildExport(S, exportOpts());
  const nNew = nNews();
  const last = S.meta.lastBackupAt;
  return `<header class="ah"><h1>Daten</h1></header>
    <section class="card stackc"><b>Plan oder Daten einfügen</b>
      <span class="m small">JSON vom Fitnesscoach, umgewandelte Gainsfire-Trainings oder eine Sicherung.</span>
      <textarea class="ta code" data-bind="paste" placeholder='{ "format": "trainingsapp", … }' aria-label="JSON einfügen" spellcheck="false" autocapitalize="off" autocomplete="off">${esc(S.pasteText)}</textarea>
      <div class="row3"><button class="btn" data-act="clip">Einfügen</button><label class="btn">Datei …<input type="file" accept=".json,application/json,text/plain" data-change="file" hidden></label><button class="btn p" data-act="verify">Prüfen</button></div>
    </section>
    ${renderImportPreview()}
    ${renderPicsCard()}
    <section class="card stackc"><b>Export für Fitnesscoach</b>
      <div class="seg"><button class="${S.exportRange === 'new' ? 'on' : ''}" data-act="range" data-r="new">Neue (${nNew})</button><button class="${S.exportRange === '4w' ? 'on' : ''}" data-act="range" data-r="4w">4 Wochen</button><button class="${S.exportRange === '3m' ? 'on' : ''}" data-act="range" data-r="3m">3 Monate</button><button class="${S.exportRange === 'all' ? 'on' : ''}" data-act="range" data-r="all">Alles</button></div>
      <span class="m small">${M.hasNews(exp) ? `${contentText(exp)} · ${fmtShort(exp.range.from)}–${fmtShort(exp.range.to)}${S.exportRange === 'new' && sentBefore(exp) ? '<br>Das Tagebuch geht immer in ganzen Tagen mit, auch schon Gesendetes.' : ''}` : S.exportRange === 'new' ? 'Alles schon beim Coach. Nochmal senden: einen Zeitraum wählen.' : 'Nichts in diesem Zeitraum'}<br>Mit Anfragetext; danach gilt alles davon als gesendet.</span>
      <div class="row2"><button class="btn p" data-act="shareexport">Teilen …</button><button class="btn" data-act="copyexport">Kopieren</button></div>
    </section>
    <section class="card stackc"><b>Sicherung</b>
      <span class="m small">Enthält alle Pläne, Trainings, Übungen, Tagebucheinträge und Messungen. Zuletzt: ${last ? `${fmtDay(last)} (${relDay(daysAgo(M.dateOf(last)))})` : 'noch nie'}.
      Zum Wiederherstellen die Sicherung oben einfügen oder als Datei wählen.</span>
      <div class="row2"><button class="btn" data-act="backup">Sichern …</button><button class="btn" data-act="copybackup">Kopieren</button></div>
      ${Object.keys(S.photos).length ? `<span class="m small">Deine Fotos sind darin nicht enthalten, sie bekommen eine eigene Datei. Zuletzt: ${S.meta.lastPhotoBackupAt ? fmtDay(S.meta.lastPhotoBackupAt) : 'noch nie.'}</span><button class="btn" data-act="photobackup">Fotos sichern …</button>` : ''}
    </section>`;
}

const PICS_URL = 'grafiken/uebungsbilder.json';
function renderPicsCard() {
  const ids = new Set();
  for (const p of Object.values(S.plans)) if (p.status !== 'archived') for (const d of p.days) for (const x of d.exercises) { ids.add(x.exerciseId); for (const a of x.alternatives || []) ids.add(a.exerciseId); }
  const withPic = [...ids].filter((id) => S.exercises[id]?.image).length;
  return `<section class="card stackc"><b>Übungsbilder</b>
    <span class="m small">Zeichnungen zu deinen Übungen. ${ids.size ? `${withPic} von ${ids.size} Übungen im Plan haben ein Bild.` : ''} Neue Bilder kommen dazu, wenn sich dein Plan ändert.</span>
    <button class="btn" data-act="loadpics">Bilder aktualisieren</button></section>`;
}

async function prepareImport(obj, name) {
  const v = M.validateFile(obj, new Set(Object.keys(S.exercises)), S.exercises);
  if (!v.ok) {
    S.importDraft = { errors: v.errors };
    log('warn', 'Import abgelehnt', { name, errors: v.errors.slice(0, 5) });
  } else {
    const preview = M.planImport(S, v.data);
    const own = v.data.source === 'app'; // a backup brings back what was there, no list of changes
    S.importDraft = { data: v.data, preview, name, changes: own ? [] : M.planChanges(S, v.data), unknown: own ? [] : M.unknownFields(v.data), archive: preview.otherActive.length > 0 && v.data.plans.length > 0 && v.data.source !== 'app' };
  }
  render();
}

// ---------- views: more ----------

function renderMore() {
  const st = settings();
  const plans = Object.values(S.plans).sort((a, b) => (a.status === 'archived') - (b.status === 'archived') || b.startDate.localeCompare(a.startDate));
  const entries = getLog();
  const errors = entries.filter((e) => e.level === 'error').length;
  return `<header class="ah"><h1>Mehr</h1></header>
    <section class="card stackc"><b>Planpakete</b>
      ${plans.length ? plans.map((p) => `<div class="li pkg"><span><b>${esc(p.name)}</b><br><span class="m small">${p.status === 'archived' ? 'archiviert' : 'aktiv'} · seit ${fmtShort(p.startDate)} · ${esc(p.days.map((d) => d.name).join(', '))}</span></span>
        <span class="btns"><button class="chip" data-act="summary" data-id="${esc(p.id)}">Bilanz</button>${p.status === 'archived'
          ? `<button class="chip" data-act="unarchive" data-id="${esc(p.id)}">Zurückholen</button><button class="chip danger" data-act="delplan" data-id="${esc(p.id)}">Löschen</button>`
          : `<button class="chip" data-act="archive" data-id="${esc(p.id)}">Archivieren</button>`}</span>
        ${p.status === 'archived' ? '' : `<label class="areafield"><span class="lbl">Bereich</span><input class="field" list="arealist" data-change="planarea" data-id="${esc(p.id)}" value="${esc(M.areaOf(p))}" maxlength="${M.AREA_MAX}" autocomplete="off" aria-label="Bereich von ${esc(p.name)}"></label>
          <div class="areafield"><label class="lbl" for="end-${esc(p.id)}">Gilt bis</label><input id="end-${esc(p.id)}" class="field" type="date" data-change="planend" data-id="${esc(p.id)}" value="${esc(p.endDate || '')}" min="${esc(p.startDate)}" aria-label="${esc(p.name)} gilt bis">${p.endDate
            ? `<button class="chip" data-act="clearend" data-id="${esc(p.id)}" aria-label="Ende von ${esc(p.name)} entfernen">Entfernen</button>` : ''}</div>`}</div>`).join('') : '<span class="m small">Noch keine Pläne.</span>'}
      <datalist id="arealist">${[...new Set(['Gym', 'Zuhause', 'Ausdauer', ...Object.values(S.plans).map(M.areaOf)])].map((a) => `<option value="${esc(a)}">`).join('')}</datalist>
      ${plans.some((p) => p.status !== 'archived') ? '<span class="m small">Pakete mit gleichem Bereich stehen auf der Pläne-Seite zusammen. Ein Wochenziel hat nur Gym, alles andere ist optional. Die Serie zählt nur „Gym“. Mit „Gilt bis“ erinnert die App 3 Tage vorher ans nächste Paket.</span>' : ''}
    </section>
    <section class="card stackc"><b>Pause und Alarm</b>
      <label class="chk"><input type="checkbox" data-change="set" data-k="sound" ${st.sound ? 'checked' : ''}><span>Ton am Pausenende (wenn die App offen ist)</span></label>
      <label class="chk"><input type="checkbox" data-change="set" data-k="awake" ${st.awake ? 'checked' : ''}><span>Bildschirm während des Trainings anlassen${wakeLockSupported() ? '' : ' (von diesem Browser nicht unterstützt)'}</span></label>
      <label class="lbl" for="sc">Name des Kurzbefehls für „Alarm aufs iPhone“</label>
      <input id="sc" class="field" data-change="shortcut" value="${esc(st.shortcut)}" autocomplete="off">
      <details><summary>Kurzbefehl einrichten (einmalig)</summary><ol class="small steps">
        <li>App „Kurzbefehle“ öffnen, unten auf „+“ tippen.</li>
        <li>Im Suchfeld „Timer“ eingeben und die Aktion „Timer starten“ antippen.</li>
        <li>Bei der Dauer auf die Zahl tippen und „Kurzbefehleingabe“ wählen, als Einheit „Sekunden“.</li>
        <li>Den Kurzbefehl genau so nennen wie oben eingetragen (${esc(st.shortcut)}).</li>
        <li>Unten mit „Testen“ prüfen: Die Kurzbefehle-App öffnet sich kurz, der Timer läuft. Zurück kommst du über „◀“ oben links.</li>
        <li>Startet kein Timer, vor „Timer starten“ die Aktion „Zahlen aus Eingabe abrufen“ einfügen und deren Ergebnis als Dauer nehmen.</li>
      </ol></details>
      <button class="btn" data-act="testshortcut">Kurzbefehl testen (10 Sekunden)</button>
    </section>
    <section class="card stackc"><b>Protokoll</b>
      <span class="m small">${plural(entries.length, 'Eintrag', 'Einträge')}${errors ? `, davon ${plural(errors, 'Fehler', 'Fehler')}` : ', keine Fehler'}. Bleibt auf dem iPhone; zum Auswerten kopieren oder teilen.</span>
      <div class="row3"><button class="btn" data-act="togglelog">${S.showLog ? 'Ausblenden' : 'Ansehen'}</button><button class="btn" data-act="copylog">Kopieren</button><button class="btn" data-act="sharelog">Teilen</button></div>
      ${S.showLog ? `<pre class="log">${entries.slice(-80).reverse().map((e) => `<span class="${e.level}">${esc(e.t.slice(5, 16).replace('T', ' '))} ${esc(e.msg)}${e.data !== undefined ? ' ' + esc(JSON.stringify(e.data)) : ''}</span>`).join('\n')}</pre>
        <button class="linklike small" data-act="clearlog">Protokoll leeren</button>` : ''}
    </section>
    <section class="card stackc"><b>Speicher</b>
      <span class="m small">${plural(Object.keys(S.plans).length, 'Planpaket', 'Planpakete')} · ${plural(Object.keys(S.sessions).length, 'Training', 'Trainings')} · ${plural(Object.keys(S.exercises).length, 'Übung', 'Übungen')}.
      ${S.persisted === true ? 'Dauerhafter Speicher ist aktiv.' : 'Die Daten liegen nur auf diesem Gerät. Wird die App vom Home-Bildschirm gelöscht, sind sie weg: regelmäßig sichern.'}</span>
      <button class="btn danger" data-act="wipe">Alle Daten löschen</button>
    </section>
    <section class="card stackc"><b>Version ${APP_VERSION}</b>
      <span class="m small">Neue Versionen lädt die App von selbst. Fehlt eine, lädt dieser Knopf sie sofort. Pläne und Trainings bleiben dabei erhalten.</span>
      <button class="btn" data-act="checkupdate">Nach Update suchen</button>
    </section>
    <p class="m small center">Bens FitnessApp ${APP_VERSION}${isStandalone() ? '' : ' · im Browser geöffnet'}</p>`;
}

// ---------- render ----------

const VIEWS = { today: renderToday, plans: renderPlans, plandetail: renderPlanDetail, summary: renderSummary, planedit: renderPlanEdit, training: renderTraining, finish: renderFinish, exercises: renderExercises, diary: renderDiary, foodedit: renderFoodEdit, measedit: renderMeasEdit, photoedit: renderPhotoEdit, photocmp: renderPhotoCompare, photoone: renderPhotoOne, exercise: renderExercise, session: renderSession, sessedit: renderSessEdit, data: renderData, more: renderMore };
const TABS = [['today', 'Heute'], ['plans', 'Pläne'], ['diary', 'Tagebuch'], ['data', 'Daten'], ['more', 'Mehr']];

/**
 * Re-render after typing into a field. Leaving a field by tapping a button fires "change" in the middle
 * of that tap: rendering right away would replace the button and swallow the tap. So this waits until
 * the tap is through, and while another field is being edited until that one is left.
 */
let pressing = false;
let soonTimer = null;
/** Leaving these pages covers the photos again. */
const PHOTO_PAGES = ['diary', 'photoedit', 'photocmp', 'photoone'];

function renderSoon() {
  clearTimeout(soonTimer);
  soonTimer = setTimeout(() => {
    if (pressing) return renderSoon();
    const f = document.activeElement;
    if (f && $app.contains(f) && f.matches('input:not([type=checkbox]), textarea')) return f.addEventListener('blur', renderSoon, { once: true });
    render();
  }, 80);
}
document.addEventListener('pointerdown', () => { pressing = true; }, true);
for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, () => { pressing = false; }, true);

function render() {
  clearTimeout(soonTimer);
  if (S.view === 'training' && !S.active) S.view = 'today';
  if (S.photosShown && !PHOTO_PAGES.includes(S.view)) coverPhotos();
  let body;
  try {
    body = VIEWS[S.view]();
  } catch (e) {
    log('error', `Anzeige „${S.view}“ fehlgeschlagen`, { msg: e.message, stack: e.stack });
    body = `<div class="card errbox"><b>Hier ist etwas schiefgelaufen.</b><p class="small">${esc(e.message)}</p><button class="btn" data-act="go" data-v="today">Zur Übersicht</button></div>`;
  }
  const tabView = { photocmp: 'diary', exercise: 'diary', exercises: 'diary', session: 'diary', finish: 'today', plandetail: 'plans', summary: S.sumOf?.from === 'more' ? 'more' : 'plans' }[S.view] || S.view;
  const bar = TABS.some(([v]) => v === S.view) ? `<div class="appbar">${I.flame}<span>Bens <b>Fitness</b>App</span></div>` : '';
  const upd = S.updateReady && S.view !== 'training' ? '<div class="card banner"><div><b>Neue Version bereit</b><br><span class="m small">Pläne und Trainings bleiben erhalten.</span></div><button class="btn p" data-act="reload">Neu laden</button></div>' : '';
  const tabs = ['training', 'planedit', 'sessedit', 'foodedit', 'measedit', 'photoedit', 'photoone'].includes(S.view) ? '' : `<nav class="tabs">${TABS.map(([v, l]) => `<button data-act="go" data-v="${v}" class="${tabView === v ? 'on' : ''}">${I[v]}<span>${l}</span></button>`).join('')}</nav>`;
  $app.innerHTML = `<main class="view v-${S.view}">${bar}${upd}${body}</main>${tabs}${renderRest()}${renderHold()}${renderCheckin()}${renderNextSheet()}${renderModal()}${renderPic()}${S.toast ? `<div class="toast" role="status">${esc(S.toast)}</div>` : ''}`;
  drawCharts();
  drawStage();
  fillPhotos().catch((e) => log('error', 'Foto konnte nicht geladen werden', { msg: e.message }));
}

function tick() {
  if (!S.active || S.view !== 'training') return;
  if (S.active.hold) return tickHold();
  const el = $app.querySelector('[data-elapsed]');
  if (el) el.textContent = fmtDur((Date.now() - M.ms(S.active.startedAt)) / 1000);
  const r = S.active.rest;
  if (!r) return;
  const rem = (r.endAt - Date.now()) / 1000;
  const t = $app.querySelector('[data-rest-time]');
  if (t) t.textContent = rem > 0 ? fmtDur(rem) : '+' + fmtDur(-rem);
  const ring = $app.querySelector('[data-ring]');
  if (ring) ring.style.strokeDashoffset = String(CIRC * (1 - Math.max(0, rem) / r.total));
  if (rem <= 0 && !r.beeped) {
    r.beeped = true;
    // only beep if we are on time; after returning from the lock screen a late beep would just confuse
    if (rem > -3 && document.visibilityState === 'visible' && settings().sound) beep();
    $app.querySelector('.sheet')?.classList.add('over');
    const lab = $app.querySelector('[data-rest-label]');
    if (lab) lab.textContent = 'Pause vorbei';
    saveActive();
  }
}

// ---------- actions ----------

/** The app's own files (same list as SHELL in sw.js), refreshed by "Nach Update suchen". */
/** Everything answered: start after a moment, so the last tap is visible. */
function startWhenAnswered(c) {
  const done = () => CHECKIN.every((q) => c[q.k] != null) && (!c.offer || c.ease != null);
  if (done()) setTimeout(() => { if (S.checkin === c && done()) ACT.ciskip(); }, 350);
}
function openCheckin(p, d, short) {
  unlockAudio(); // the tap that opens the check-in counts as the user gesture for the rest sound
  S.checkin = { p, d, short: !!short, soreness: null, energy: null, offer: M.easeOffer(S, S.plans[p], d), ease: null };
  render();
}

const APP_FILES = ['./', './index.html', './manifest.webmanifest', './css/app.css', './js/app.js', './js/model.js', './js/db.js', './js/timer.js', './js/photos.js', './js/log.js'];

const ACT = {
  go({ v, t }) { if (v === 'diary') { S.diaryTab = t || 'food'; S.day = null; S.open.measOld = false; S.food = emptyFood(S.food.text); } S.view = v; S.sub = null; render(); window.scrollTo(0, 0); },
  toggle({ k }) { S.open[k] = !S.open[k]; render(); },
  plandetail({ p, d }) { S.detail = { p, d }; S.view = 'plandetail'; render(); window.scrollTo(0, 0); },
  areatoggle({ a }) {
    const closed = S.meta.areasClosed || [];
    setMeta('areasClosed', closed.includes(a) ? closed.filter((n) => n !== a) : [...closed, a]);
    render();
  },
  areasort() { S.areaSort = !S.areaSort; render(); },
  areamove({ a, dir }) {
    const names = M.areas(S).map((x) => x.name);
    const i = names.indexOf(a);
    const j = i + Number(dir);
    if (i < 0 || j < 0 || j >= names.length) return;
    [names[i], names[j]] = [names[j], names[i]];
    setMeta('areaOrder', names);
    render();
  },
  summary({ id }) { S.sumOf = { id, from: S.view, top: window.scrollY }; S.view = 'summary'; render(); window.scrollTo(0, 0); },
  sumback() { const { from, top } = S.sumOf; S.view = from; render(); window.scrollTo(0, top); },
  resume() { S.view = 'training'; awake(); render(); },
  start({ p, d, short }) {
    if (S.active) {
      return modal({
        title: 'Es läuft schon ein Training',
        text: `${S.active.dayName}, seit ${fmtTime(S.active.startedAt)} Uhr. Fortsetzen oder verwerfen und neu starten?`,
        buttons: [
          { label: 'Fortsetzen', style: 'p', fn: () => ACT.resume() },
          { label: 'Verwerfen und neu starten', style: 'danger', fn: () => { discardActive(); openCheckin(p, d, short); } },
          { label: 'Abbrechen' },
        ],
      });
    }
    openCheckin(p, d, short);
  },
  ci({ k, v }) {
    const c = S.checkin;
    if (!c) return;
    c[k] = Number(v);
    render();
    startWhenAnswered(c);
  },
  ciease({ v }) {
    const c = S.checkin;
    if (!c) return;
    c.ease = !!v;
    render();
    startWhenAnswered(c);
  },
  ciskip() {
    const c = S.checkin;
    if (!c) return;
    S.checkin = null;
    startTraining(c.p, c.d, !!c.short, c);
  },
  cicancel() { S.checkin = null; render(); },

  // next training date
  nextopen() { S.next = { sheet: true }; render(); },
  nextclose() { S.next = {}; render(); },
  nextskip() { S.next.skip = true; render(); },
  nextedit() { S.next.edit = true; render(); },
  nextother() { S.next.other = !S.next.other; render(); },
  async nextpick({ d }) { await setNext(d); render(); },
  async nexttake() {
    const v = $app.querySelector('#nextday')?.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v || '') || v < M.localDate()) return toast('Bitte einen Tag ab heute wählen');
    await setNext(v);
    render();
  },
  async nextclear() {
    S.next = {};
    await setMeta('nextTraining', null);
    log('info', 'Nächstes Training entfernt');
    render();
    toast('Termin entfernt');
  },

  // edit plan targets
  editplan({ p, d }) {
    const day = S.plans[p].days.find((q) => q.id === d);
    S.planEdit = { planId: p, dayId: d, day: JSON.parse(JSON.stringify(day)), open: null, from: S.view === 'plandetail' ? 'plandetail' : 'plans' };
    S.view = 'planedit';
    render();
    window.scrollTo(0, 0);
  },
  peopen({ i }) { S.planEdit.open = S.planEdit.open === +i ? null : +i; render(); },
  pinc({ i, f }) { const x = S.planEdit.day.exercises[+i]; peSet(i, f, (x[f] ?? 0) + fieldStep(f, x.exerciseId)); render(); },
  pdec({ i, f }) { const x = S.planEdit.day.exercises[+i]; peSet(i, f, (x[f] ?? 0) - fieldStep(f, x.exerciseId)); render(); },
  pestep({ i }) { cycleStep(S.planEdit.day.exercises[+i].exerciseId); render(); },
  pereset({ i }) { S.planEdit.day.exercises[+i] = JSON.parse(JSON.stringify(peOrig().exercises[+i])); render(); },
  pecancel() {
    const leave = () => { S.view = S.planEdit.from; S.planEdit = null; render(); window.scrollTo(0, 0); };
    if (!peDirty()) return leave();
    modal({ title: 'Änderungen verwerfen?', text: 'Die geänderten Werte werden nicht gespeichert.', buttons: [{ label: 'Verwerfen', style: 'danger', fn: leave }, { label: 'Weiter bearbeiten' }] });
  },
  pesave() { return peDirty() ? savePlanEdit() : ACT.pecancel(); },

  // training
  jump({ i }) { S.active.cur = +i; saveActive(); render(); window.scrollTo(0, 0); },
  prev() { if (S.active.cur > 0) ACT.jump({ i: S.active.cur - 1 }); },
  next() { const i = nextIdx(); if (i >= 0) ACT.jump({ i }); },
  sel({ i }) { curEx().sel = +i; render(); },
  inc({ k }) { adjust(k, 1); },
  dec({ k }) { adjust(k, -1); },
  seldone() { const x = curEx(); x.sel = x.rows.findIndex((q) => !q.done); saveActive(); render(); },
  raise() {
    const x = curEx();
    const o = M.raiseOffer(x.rows, x.sel, stepFor(x.exerciseId));
    if (!o) return;
    setWeight(x, o.toKg);
    log('info', 'Nach „locker“ erhöht', { exercise: x.exerciseId, from: o.fromKg, to: o.toKg });
    saveActive(); render();
  },
  check() {
    unlockAudio();
    const x = curEx();
    const r = x.rows[x.sel];
    if (!r) return;
    const wasDone = r.done;
    r.done = true;
    if (!wasDone) {
      r.at = M.localISO();
      x.lastDone = x.sel;
    }
    x.sel = x.rows.findIndex((q) => !q.done);
    if (!wasDone) {
      // no rest after the last set of an exercise: changing and setting up the next machine takes long enough
      const sec = r.warm ? WARMUP_REST : x.restSec;
      S.active.rest = x.sel >= 0 ? { endAt: Date.now() + sec * 1000, total: sec, beeped: false } : null;
    }
    saveActive();
    render();
  },
  hold() {
    unlockAudio();
    const r = curRow();
    if (!r || r.done || !r.seconds) return;
    const startAt = Date.now() + HOLD_LEAD * 1000;
    S.active.rest = null;
    S.active.hold = { startAt, endAt: startAt + r.seconds * 1000, total: r.seconds, going: false };
    saveActive(); render();
  },
  holdadd() { const c = S.active.hold; if (!c) return; c.endAt += SEC_STEP * 1000; c.total += SEC_STEP; saveActive(); render(); },
  holdcancel() { S.active.hold = null; saveActive(); render(); },
  holdstop() {
    const c = S.active.hold;
    if (!c) return;
    const held = Math.floor((Date.now() - c.startAt) / 1000);
    if (held < 1) return ACT.holdcancel(); // not started yet: nothing to note down
    finishHold(Math.min(held, c.total));
  },
  band({ b }) {
    const x = curEx();
    const r = curRow();
    if (!r) return;
    r.band = b;
    for (let j = x.sel + 1; j < x.rows.length; j++) if (!x.rows[j].done) x.rows[j].band = b;
    saveActive(); render();
  },
  effort({ i, e }) { const r = curEx().rows[+i]; r.effort = r.effort === e ? undefined : e; saveActive(); render(); },
  hint() {
    const x = curEx();
    x.hintTaken = true;
    x.rows.forEach((r) => { if (!r.done && !r.warm) { r.weightKg = x.hint.toKg; if (x.hint.seconds != null) M.setReps(r, 'seconds', x.hint.seconds); else M.setReps(r, 'reps', x.hint.reps); } });
    const warm = M.warmupSets(x.hint.toKg, stepFor(x.exerciseId));
    x.rows.filter((r) => r.warm).forEach((r, i) => { if (!r.done && warm[i]) r.weightKg = warm[i].weightKg; });
    log('info', 'Steigerung übernommen', { exercise: x.exerciseId, to: x.hint.toKg });
    saveActive(); render();
  },
  unhint() {
    const x = curEx();
    x.hintTaken = false;
    x.rows.forEach((r, i) => { if (!r.done && x.orig[i]) { Object.assign(r, x.orig[i]); delete r.ownRight; } });
    saveActive(); render();
  },
  addset() {
    const x = curEx();
    const l = x.rows[x.rows.length - 1];
    x.rows.push({ ...(l ? M.setOf(l, l.warm ? perSide(x.exerciseId) : M.hasSides(l)) : M.firstSet(x.target, perSide(x.exerciseId))), done: false });
    x.sel = x.rows.length - 1;
    x.skipped = false;
    saveActive(); render();
  },
  delset() {
    const x = curEx();
    if (x.rows[x.sel] && canDelete(x, x.sel)) {
      x.rows.splice(x.sel, 1);
      x.orig.splice(x.sel, 1);
      if (x.lastDone != null && x.lastDone > x.sel) x.lastDone--;
    }
    x.sel = x.rows.findIndex((q) => !q.done);
    saveActive(); render();
  },
  skip() {
    const a = S.active;
    const x = curEx();
    x.skipped = !x.skipped;
    if (x.skipped) {
      log('info', 'Übung übersprungen', { exercise: x.exerciseId });
      const i = nextIdx();
      if (i >= 0) a.cur = i;
    } else if (x.sel < 0) x.sel = x.rows.findIndex((q) => !q.done);
    saveActive(); render(); window.scrollTo(0, 0);
  },
  note() { const x = curEx(); x.showNote = !x.showNote; render(); },
  swap() {
    const x = curEx();
    const items = x.alternatives.map((alt, n) => ({ label: `${exName(alt.exerciseId)} · ${targetText(M.altTarget(x.main.target, alt, S.exercises[alt.exerciseId]), alt.exerciseId)}`, fn: () => swapTo(n) }));
    if (x.replaces) items.unshift({ label: `Zurück zu ${exName(x.main.exerciseId)}`, style: 'p', fn: () => swapTo(-1) });
    modal({ title: 'Ersatzübung', text: x.replaces ? '' : `Statt ${exName(x.main.exerciseId)}. Die Ersatzübung hat ihren eigenen Verlauf.`, buttons: [...items, { label: 'Abbrechen' }] });
  },
  setup() { curEx().editSetup = true; render(); $app.querySelector('input[data-change="setup"]')?.focus(); },
  setupdone() { const el = $app.querySelector('input[data-change="setup"]'); if (el) CHANGE.setup(el); else { curEx().editSetup = false; render(); } },
  restadd({ s }) {
    const r = S.active.rest;
    r.endAt += Number(s) * 1000;
    r.total = Math.max(15, r.total + Number(s));
    if (r.endAt > Date.now()) r.beeped = false;
    saveActive(); render();
  },
  restclose() { S.active.rest = null; saveActive(); render(); },
  alarm() {
    const r = S.active.rest;
    const rem = (r.endAt - Date.now()) / 1000;
    if (rem <= 1) return toast('Die Pause ist schon vorbei');
    // what the bell does is explained once, then it just sets the alarm
    if (!S.meta.alarmExplained) {
      return modal({
        title: 'Alarm aufs iPhone', text: 'Vor dem Einstecken tippen: Der iOS-Timer klingelt dann auch bei gesperrtem Bildschirm. Zurück zur App kommst du über „◀“ oben links.',
        buttons: [{ label: 'Alarm stellen', style: 'p', fn: async () => { await setMeta('alarmExplained', true); render(); ACT.alarm(); } }, { label: 'Abbrechen' }],
      });
    }
    log('info', 'Alarm an Kurzbefehl übergeben', { sec: Math.round(rem) });
    window.location.href = shortcutUrl(settings().shortcut, rem);
  },
  end() {
    const a = S.active;
    const nDone = a.exercises.reduce((s, x) => s + x.rows.filter((r) => r.done).length, 0);
    const nCardio = a.exercises.reduce((s, x) => s + x.rows.filter((r) => r.done && M.isCardio(r)).length, 0);
    const doneText = [nDone - nCardio ? plural(nDone - nCardio, 'Satz', 'Sätze') : '', nCardio ? plural(nCardio, 'Ausdauer-Übung', 'Ausdauer-Übungen') : ''].filter(Boolean).join(' und ');
    const open = a.exercises.map((x, i) => ({ x, i })).filter(({ x }) => exOpen(x));
    const openLabel = (x) => {
      const n = x.rows.filter((r) => r.done && !r.warm).length;
      return n ? `${x.name} · ${n} von ${plural(workCount(x), 'Satz', 'Sätzen')}` : x.name;
    };
    const discard = {
      label: 'Verwerfen', style: 'danger',
      fn: () => modal({
        title: 'Training wirklich verwerfen?', text: 'Alle Sätze dieses Trainings gehen verloren.',
        buttons: [{ label: 'Verwerfen', style: 'danger', fn: () => { discardActive(); S.view = 'today'; render(); } }, { label: 'Abbrechen' }],
      }),
    };
    if (nDone && open.length) {
      return modal({
        title: `Noch offen: ${plural(open.length, 'Übung', 'Übungen')}`,
        text: 'Tippe eine an, um hinzuspringen.',
        buttons: [
          ...open.map(({ x, i }) => ({ label: openLabel(x), list: true, style: 'openex', fn: () => ACT.jump({ i }) })),
          { label: 'Weiter trainieren', style: 'p' }, { label: 'Trotzdem abschließen', style: 'g', fn: finishTraining }, discard,
        ],
      });
    }
    modal({
      title: 'Training beenden?',
      text: nDone ? `${doneText} erledigt.` : 'Es ist noch kein Satz erledigt.',
      buttons: [...(nDone ? [{ label: 'Training abschließen', style: 'p', fn: finishTraining }] : []), { label: 'Weiter trainieren' }, discard],
    });
  },

  // finish, history
  async sharesession({ id }) {
    const s = S.sessions[id];
    await sendFile(M.buildExport(S, { sessionIds: [id] }), `training-${M.dateOf(s.startedAt)}-${slug(s.dayName)}.json`, 'Training geteilt');
  },
  // iOS's own "Zurücksetzen" in the date picker only restores the old value, so removing gets its own button
  clearend({ id }) { return CHANGE.planend({ dataset: { id }, value: '' }); },
  async askpackage({ id }) {
    const plan = S.plans[id];
    if (!plan) return;
    const file = M.buildExport(S, { unshared: true });
    const end = M.dayDiff(M.localDate(), plan.endDate) >= 0 ? `läuft am ${fmtShort(plan.endDate)} aus` : `ist seit ${fmtShort(M.addDays(plan.endDate, 1))} abgelaufen`;
    const text = `Mein Paket „${plan.name}“ (${M.areaOf(plan)}) ${end}. Bitte schick mir das nächste Paket im App-Format.`
      + (file.sessions.length
        ? ` Dabei ${plural(file.sessions.length, 'ein neues Training', 'neue Trainings').replace(/^1 /, '')} seit ${fmtShort(file.sessions[0].startedAt)} (${[...new Set(file.sessions.map((q) => q.dayName))].join(', ')}), bitte bei der Planung berücksichtigen.`
        : ' Alle Trainings hast du schon.')
      + (diaryText(file) ? ` Außerdem dabei: ${diaryText(file)}.${diaryAgain(file)}` : '');
    const r = await shareJson(file, `paket-anfrage-${M.localDate()}.json`, text);
    log('info', 'Neues Paket angefordert', { plan: id, sessions: file.sessions.length, result: r });
    if (r === 'aborted') return;
    await markSent(file);
    await setMeta('packageRequests', { ...(S.meta.packageRequests || {}), [id]: M.localDate() });
    render();
  },
  async sendday() {
    const day = diaryDay();
    await sendFile(M.buildExport(S, { day }), `tagebuch-${day}.json`, 'Tagebuch-Tag nochmal gesendet');
  },
  async sendcoach() {
    const file = M.buildExport(S, { unshared: true });
    if (!M.hasNews(file)) return toast('Alles schon beim Coach');
    await sendFile(file, file.sessions.length ? `training-${M.localDate()}-${file.sessions.length}-neu.json` : `tagebuch-${M.localDate()}.json`, 'An Coach gesendet');
  },
  cal8() { S.open.cal8 = !S.open.cal8; render(); },
  cmetric({ k }) { S.cardioMetric = k; render(); },
  pic({ id }) { S.pic = id; render(); },
  picclose() { S.pic = null; render(); },
  exdetail({ id }) { S.exBack = { view: S.view, sub: S.sub }; S.view = 'exercise'; S.sub = id; render(); window.scrollTo(0, 0); },
  exback() { const b = S.exBack?.view === 'session' && S.sessions[S.exBack.sub] ? S.exBack : { view: 'exercises', sub: null }; S.view = b.view; S.sub = b.sub; render(); window.scrollTo(0, 0); },
  sessdetail({ id }) { S.view = 'session'; S.sub = id; render(); window.scrollTo(0, 0); },
  delsession({ id }) {
    const s = S.sessions[id];
    modal({
      title: 'Training löschen?', text: `${fmtDay(s.startedAt)} · ${s.dayName}. Das lässt sich nicht rückgängig machen.`,
      buttons: [{ label: 'Löschen', style: 'danger', fn: async () => {
        try { await DB.deleteRecord('sessions', id); } catch (e) { log('error', 'Training löschen fehlgeschlagen', { msg: e.message }); toast('Löschen fehlgeschlagen'); return; }
        delete S.sessions[id];
        log('info', 'Training gelöscht', { id });
        S.view = 'diary'; render();
      } }, { label: 'Abbrechen' }],
    });
  },

  // edit a past training
  editsession({ id }) {
    const { exercises, note } = JSON.parse(JSON.stringify(S.sessions[id]));
    const { planId, dayId } = S.sessions[id];
    const draft = { planId, dayId, note: note || '', exercises };
    S.sessEdit = { id, draft, orig: JSON.stringify(draft), open: null };
    S.view = 'sessedit';
    render();
    window.scrollTo(0, 0);
  },
  seopen({ i }) { S.sessEdit.open = S.sessEdit.open === +i ? null : +i; render(); },
  seinc(d) { seAdjust(d, 1); },
  sedec(d) { seAdjust(d, -1); },
  seeffort({ i, j, e }) {
    const st = S.sessEdit.draft.exercises[+i].sets[+j];
    if (st.effort === e) delete st.effort; else st.effort = e;
    render();
  },
  sedel({ i, j }) { S.sessEdit.draft.exercises[+i].sets.splice(+j, 1); render(); },
  seadd({ i }) {
    const x = S.sessEdit.draft.exercises[+i];
    const l = x.sets[x.sets.length - 1];
    if (l) x.sets.push(M.setOf(l, M.hasSides(l)));
    else x.sets = M.setsToAdd(S, S.sessions[S.sessEdit.id], x);
    render();
  },
  secancel() {
    const leave = () => { S.view = 'session'; S.sub = S.sessEdit.id; S.sessEdit = null; render(); window.scrollTo(0, 0); };
    if (!seDirty()) return leave();
    modal({ title: 'Änderungen verwerfen?', text: 'Das Training bleibt, wie es vorher war.', buttons: [{ label: 'Verwerfen', style: 'danger', fn: leave }, { label: 'Weiter bearbeiten' }] });
  },
  sesave() { return seDirty() ? saveSessEdit() : ACT.secancel(); },

  // diary: food
  diarytab({ t }) { S.diaryTab = t; render(); },
  fday({ n }) {
    const d = M.addDays(diaryDay(), +n);
    S.day = d >= M.localDate() ? null : d;
    S.food = emptyFood(S.food.text);
    render();
  },
  ftoday() { S.day = null; S.food = emptyFood(S.food.text); render(); },
  ftype({ t }) { S.food.type = t; renderKeepText(); },
  foften({ t }) { const v = S.food.text.trim(); S.food.text = v ? `${v}, ${t}` : t; renderKeepText(); },
  async fsave() {
    if (!S.food.text.trim()) { toast('Bitte kurz eintragen, was es war'); $app.querySelector('#ftext')?.focus(); return; }
    const draft = S.food;
    const rec = M.foodEntry(S, foodDraft(draft.shown));
    S.food = emptyFood(); // right away, so a double tap saves once
    if (!(await saveRecord('foodLog', rec, 'Tagebuch'))) { S.food = draft; return; }
    log('info', 'Tagebucheintrag gespeichert', { id: rec.id });
    render();
    toast(`${M.MEAL_LABEL[rec.type]}, ${fmtTime(rec.at)} Uhr gespeichert`);
  },
  fedit({ id }) {
    const f = S.foodLog[id];
    const draft = { type: f.type, text: f.text, date: M.dateOf(f.at), time: fmtTime(f.at) };
    S.foodEdit = { id, draft, orig: JSON.stringify(draft) };
    S.view = 'foodedit'; render(); window.scrollTo(0, 0);
  },
  fetype({ t }) { S.foodEdit.draft.type = t; render(); },
  fecancel() { leaveEdit('foodEdit'); },
  async fesave() {
    const { id, draft, orig } = S.foodEdit;
    if (JSON.stringify(draft) === orig) return leaveEdit('foodEdit');
    if (!draft.text.trim()) return toast('Der Text darf nicht leer sein');
    if (draft.date > M.localDate()) return toast('Das Datum liegt in der Zukunft');
    if (!(await saveRecord('foodLog', M.foodEntry(S, draft, S.foodLog[id]), 'Tagebuch'))) return;
    log('info', 'Tagebucheintrag geändert', { id });
    S.day = draft.date === M.localDate() ? null : draft.date;
    S.food = emptyFood(S.food.text);
    backToDiary('foodEdit');
    toast('Gespeichert');
  },
  fedel() {
    const { id } = S.foodEdit;
    const f = S.foodLog[id];
    askDelete('foodLog', id, 'Eintrag löschen?', `„${f.text}“ vom ${fmtShort(f.at)} um ${fmtTime(f.at)} Uhr.`, 'foodEdit');
  },

  // diary: body measurements
  measurenow() { S.diaryTab = 'body'; ACT.mnew(); },
  mnew() {
    const today = M.sortedMeasurements(S).find((m) => m.date === M.localDate());
    if (today) return ACT.medit({ id: today.id }); // one per day
    const draft = { date: M.localDate(), waistCm: '', weightKg: '', bodyFatPct: '', note: '' };
    S.measEdit = { id: null, draft, orig: JSON.stringify(draft) };
    S.view = 'measedit'; render(); window.scrollTo(0, 0);
  },
  medit({ id }) {
    const m = S.measurements[id];
    const draft = { date: m.date, note: m.note || '' };
    for (const k of M.MEASURE_KEYS) draft[k] = m[k] == null ? '' : String(m[k]).replace('.', ',');
    S.measEdit = { id, draft, orig: JSON.stringify(draft) };
    S.view = 'measedit'; render(); window.scrollTo(0, 0);
  },
  mecancel() { leaveEdit('measEdit'); },
  async mesave() {
    const { id, draft, orig } = S.measEdit;
    if (id && JSON.stringify(draft) === orig) return leaveEdit('measEdit');
    const d = { date: draft.date, note: draft.note };
    for (const k of M.MEASURE_KEYS) {
      if (!draft[k].trim()) continue;
      const u = MEASURE_UI[k];
      d[k] = M.parseNum(draft[k]);
      if (!(d[k] >= u.min && d[k] <= u.max)) return toast(`${u.label}: bitte eine Zahl zwischen ${u.min} und ${u.max} eintragen`);
    }
    if (!M.MEASURE_KEYS.some((k) => d[k] != null)) return toast('Bitte mindestens einen Wert eintragen');
    if (d.date > M.localDate()) return toast('Das Datum liegt in der Zukunft');
    if (M.sortedMeasurements(S).some((m) => m.date === d.date && m.id !== id)) return toast(`Am ${fmtShort(d.date)} gibt es schon eine Messung`);
    const rec = M.measurement(S, d, id ? S.measurements[id] : null);
    if (!(await saveRecord('measurements', rec, 'Messung'))) return;
    log('info', 'Messung gespeichert', { id: rec.id });
    backToDiary('measEdit');
    toast('Messung gespeichert');
  },
  medel() {
    const { id } = S.measEdit;
    askDelete('measurements', id, 'Messung löschen?', `Messung vom ${fmtShort(S.measurements[id].date)} (${measureText(S.measurements[id])}).`, 'measEdit');
  },

  // diary: progress photos
  photosshow() { S.photosShown = true; render(); },
  photoshide() { coverPhotos(); render(); },
  photosnow() { ACT.go({ v: 'diary' }); S.diaryTab = 'body'; render(); $app.querySelector('.photos')?.scrollIntoView({ block: 'center' }); },
  photosback() { S.view = 'diary'; S.diaryTab = 'body'; render(); window.scrollTo(0, 0); },
  photoadd() {
    // after the front view comes the side view of the same day
    const last = M.photoDays(S).at(-1);
    const missing = last && last.date >= M.addDays(M.localDate(), -1) && M.PHOTO_VIEWS.find((v) => !last.views.includes(v));
    S.photoEdit = { view: missing || 'front', date: missing ? last.date : M.localDate(), found: false, src: null, t: { x: 0, y: 0, z: 1 }, ghost: false, ghostImg: null, busy: false };
    S.view = 'photoedit'; render(); window.scrollTo(0, 0);
  },
  photoview({ v }) { Object.assign(S.photoEdit, { view: v, ghost: false, ghostImg: null }); render(); },
  async photoghost() {
    const e = S.photoEdit;
    const p = ghostOf(e);
    if (!e.ghost && !e.ghostImg && p) e.ghostImg = await P.openImage(new Blob([await DB.getPicture(p.id)], { type: 'image/jpeg' }));
    e.ghost = !e.ghost;
    render();
  },
  photocancel() {
    const leave = () => { S.photoEdit = null; ACT.photosback(); };
    if (!S.photoEdit.src) return leave();
    modal({ title: 'Foto verwerfen?', text: 'Es ist noch nicht gespeichert. Das Original bleibt in deiner Fotos-App.', buttons: [{ label: 'Verwerfen', style: 'danger', fn: leave }, { label: 'Weiter ausrichten' }] });
  },
  async photosave() {
    const e = S.photoEdit;
    if (e.saving) return;
    if (e.date > M.localDate()) return toast('Das Datum liegt in der Zukunft');
    const rec = { id: M.photoId(e), date: e.date, view: e.view, addedAt: M.localISO() };
    const save = async () => {
      e.saving = true;
      try {
        await DB.putPhotos([{ rec, buf: await P.makeCopy(e.src, e.t) }]);
      } catch (x) {
        e.saving = false;
        log('error', 'Foto speichern fehlgeschlagen', { msg: x.message });
        render();
        return toast('Foto konnte nicht gespeichert werden');
      }
      S.photos[rec.id] = rec;
      dropPhotoUrls();
      log('info', 'Foto gespeichert', { id: rec.id });
      S.photoEdit = null;
      ACT.photosback();
      const other = M.PHOTO_VIEWS.find((v) => !S.photos[M.photoId({ date: rec.date, view: v })]);
      toast(`${M.PHOTO_LABEL[rec.view]} gespeichert${other ? `, „${M.PHOTO_LABEL[other]}“ fehlt noch` : ''}`);
    };
    if (!S.photos[rec.id]) return save();
    modal({ title: 'Foto ersetzen?', text: `Für ${M.PHOTO_LABEL[rec.view]} gibt es am ${fmtShort(rec.date)} schon ein Foto.`, buttons: [{ label: 'Ersetzen', style: 'p', fn: save }, { label: 'Abbrechen' }] });
  },
  photocmp() { S.cmp = { view: M.PHOTO_VIEWS.find((v) => M.sortedPhotos(S, v).length > 1) || 'front', a: null, b: null }; S.view = 'photocmp'; render(); window.scrollTo(0, 0); },
  cmpview({ v }) { S.cmp = { view: v, a: null, b: null }; render(); },
  photoopen({ id }) { S.photoFrom = S.view; S.view = 'photoone'; S.sub = id; render(); window.scrollTo(0, 0); },
  photooneback() { if (S.photoFrom === 'photocmp') { S.view = 'photocmp'; render(); window.scrollTo(0, 0); } else ACT.photosback(); },
  photodel() {
    const p = S.photos[S.sub];
    modal({
      title: 'Foto löschen?', text: `${M.PHOTO_LABEL[p.view]} vom ${photoDate(p)} wird aus der App gelöscht. Das Original in deiner Fotos-App bleibt.`,
      buttons: [{ label: 'Löschen', style: 'danger', fn: async () => {
        try { await DB.putPhotos([], p.id); } catch (e) { log('error', 'Foto löschen fehlgeschlagen', { msg: e.message }); return toast('Löschen fehlgeschlagen'); }
        delete S.photos[p.id];
        log('info', 'Foto gelöscht', { id: p.id });
        ACT.photosback();
      } }, { label: 'Abbrechen' }],
    });
  },
  async photobackup() {
    toast('Fotos werden zusammengestellt …');
    const files = [];
    for (const p of M.sortedPhotos(S)) {
      const buf = await DB.getPicture(p.id);
      if (buf) files.push({ date: p.date, view: p.view, data: P.toDataUrl(buf) });
    }
    const at = M.localISO();
    const file = { format: 'trainingsapp', version: 1, exportedAt: at, source: 'app', photoFiles: files };
    const mb = Math.max(0.1, files.reduce((a, f) => a + f.data.length, 0) / 1e6);
    S.toast = null;
    // sharing needs a fresh tap, and the size is worth knowing
    modal({
      title: 'Fotos sichern', text: `${plural(files.length, 'Foto', 'Fotos')}, etwa ${mb.toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB. Leg die Datei am besten in „Dateien“ ab. Sie enthält die Bilder selbst, schick sie also nicht weiter.`,
      buttons: [{ label: 'Datei sichern …', style: 'p', fn: async () => {
        const r = await shareJson(file, `training-fotos-${M.localDate()}.json`);
        if (r !== 'aborted') { await setMeta('lastPhotoBackupAt', at); log('info', 'Fotos gesichert', { photos: files.length, result: r }); }
        render();
      } }, { label: 'Abbrechen' }],
    });
  },

  // data
  async clip() {
    try {
      S.pasteText = await navigator.clipboard.readText();
      render();
      ACT.verify();
    } catch {
      toast('Lange ins Feld tippen und „Einsetzen“ wählen');
      $app.querySelector('textarea[data-bind="paste"]')?.focus();
    }
  },
  verify() {
    const p = M.parseText(S.pasteText);
    if (!p.ok) { S.importDraft = { errors: [p.error] }; log('warn', 'Import: kein gültiges JSON', { msg: p.error }); render(); return; }
    prepareImport(p.value, '');
  },
  cancelimport() { S.importDraft = null; render(); },
  /** Pictures live next to the app (grafiken/uebungsbilder.json): new drawings need no new app version. */
  async loadpics() {
    try {
      const r = await fetch(PICS_URL, { cache: 'no-store' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      await prepareImport(await r.json(), 'Übungsbilder');
      window.scrollTo(0, 0);
    } catch (e) {
      log('warn', 'Übungsbilder nicht geladen', { msg: String(e) });
      toast('Bilder gerade nicht erreichbar – später mit Internet nochmal');
    }
  },
  async doimport() {
    const d = S.importDraft;
    const recs = M.applyImport(S, d.data, { archiveOthers: d.archive });
    if (!(await putRecords(recs, 'Import'))) return;
    const photos = d.data.photoFiles.map((p) => ({ rec: { id: M.photoId(p), date: p.date, view: p.view, addedAt: M.localISO() }, buf: P.fromDataUrl(p.data) }));
    if (photos.length) {
      const allSaved = !M.photosUnsaved(S, S.meta.lastPhotoBackupAt);
      try { await DB.putPhotos(photos); } catch (e) { log('error', 'Fotos einspielen fehlgeschlagen', { msg: e.message }); return toast('Fotos konnten nicht gespeichert werden'); }
      for (const { rec } of photos) S.photos[rec.id] = rec;
      if (allSaved) await setMeta('lastPhotoBackupAt', M.localISO()); // they just came from a backup
      dropPhotoUrls();
    }
    log('info', 'Import', { source: d.data.source, plans: d.data.plans.map((p) => p.id), exercises: recs.exercises.length, sessions: recs.sessions.length, foodLog: recs.foodLog.length, measurements: recs.measurements.length, archived: d.archive });
    S.importDraft = null;
    S.pasteText = '';
    persistStorage();
    const parts = [];
    if (d.data.plans.length) parts.push(plural(d.data.plans.length, 'Planpaket', 'Planpakete'));
    if (recs.sessions.length) parts.push(plural(recs.sessions.length, 'Training', 'Trainings'));
    if (recs.foodLog.length) parts.push(plural(recs.foodLog.length, 'Tagebucheintrag', 'Tagebucheinträge'));
    if (recs.measurements.length) parts.push(plural(recs.measurements.length, 'Messung', 'Messungen'));
    if (photos.length) parts.push(plural(photos.length, 'Foto', 'Fotos'));
    if (d.data.source === 'grafikkatalog') parts.push(plural(d.preview.images, 'Übungsbild', 'Übungsbilder'));
    if (d.data.plans.length) S.view = 'plans';
    render();
    toast(`Importiert: ${parts.join(', ') || 'Übungen'}`);
  },
  range({ r }) { S.exportRange = r; render(); },
  async shareexport() {
    const file = M.buildExport(S, exportOpts());
    if (!M.hasNews(file)) return toast(S.exportRange === 'new' ? 'Alles schon beim Coach' : 'Nichts in diesem Zeitraum');
    await sendFile(file, `training-export-${M.localDate()}.json`, 'Export geteilt');
  },
  async copyexport() {
    const file = M.buildExport(S, exportOpts());
    if (!M.hasNews(file)) return toast(S.exportRange === 'new' ? 'Alles schon beim Coach' : 'Nichts in diesem Zeitraum');
    if (await copyText(`${coachText(file)}\n\n${JSON.stringify(file, null, 2)}`, 'Kopiert – jetzt beim Fitnesscoach einfügen')) {
      log('info', 'Export kopiert', countOf(file));
      await markSent(file);
      render();
    }
  },
  async backup() {
    const file = M.buildExport(S, { full: true });
    const r = await shareJson(file, `training-sicherung-${M.localDate()}.json`);
    if (r !== 'aborted') {
      await setMeta('lastBackupAt', M.localISO());
      log('info', 'Sicherung erstellt', { ...countOf(file), result: r });
      render();
    }
  },
  async copybackup() {
    const file = M.buildExport(S, { full: true });
    if (await copyText(JSON.stringify(file), 'Sicherung kopiert')) {
      await setMeta('lastBackupAt', M.localISO());
      log('info', 'Sicherung kopiert', countOf(file));
      render();
    }
  },

  // more
  async archive({ id }) {
    const rec = { ...S.plans[id], status: 'archived' };
    if (await putRecords({ plans: [rec] }, 'Archivieren')) { S.plans[id] = rec; log('info', 'Planpaket archiviert', { id }); render(); }
  },
  async unarchive({ id }) {
    const rec = { ...S.plans[id], status: 'active' };
    if (await putRecords({ plans: [rec] }, 'Zurückholen')) { S.plans[id] = rec; log('info', 'Planpaket zurückgeholt', { id }); render(); }
  },
  delplan({ id }) {
    modal({
      title: 'Planpaket löschen?', text: `„${S.plans[id].name}“ wird gelöscht. Deine Trainings damit bleiben im Verlauf.`,
      buttons: [{ label: 'Löschen', style: 'danger', fn: async () => {
        try { await DB.deleteRecord('plans', id); } catch (e) { log('error', 'Planpaket löschen fehlgeschlagen', { msg: e.message }); return toast('Löschen fehlgeschlagen'); }
        delete S.plans[id];
        log('info', 'Planpaket gelöscht', { id });
        render();
      } }, { label: 'Abbrechen' }],
    });
  },
  reload() { log('info', 'Neu geladen für neue Version'); window.location.reload(); },
  async checkupdate() {
    let remote;
    try {
      const txt = await fetch(`js/log.js?t=${Date.now()}`, { cache: 'no-store' }).then((r) => r.text());
      remote = txt.match(/APP_VERSION = '([^']+)'/)?.[1];
    } catch {
      return toast('Keine Verbindung zum Server');
    }
    if (!remote) return toast('Version auf dem Server nicht lesbar');
    if (remote === APP_VERSION) return toast(`Du hast die neueste Version (${APP_VERSION})`);
    if (S.active) await saveActive();
    log('info', 'Update erzwungen', { from: APP_VERSION, to: remote });
    toast(`Lade Version ${remote} …`);
    // only the app's file cache is cleared; plans, trainings and settings live in IndexedDB
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      await reg?.update();
      for (const k of await caches.keys()) await caches.delete(k);
      // also refresh the browser's own HTTP cache, which otherwise may hand out the old files again
      await Promise.all(APP_FILES.map((u) => fetch(u, { cache: 'reload' })));
    } catch (e) { log('warn', 'Update: Dateien neu laden fehlgeschlagen', { msg: e.message }); }
    window.location.reload();
  },
  testshortcut() { log('info', 'Kurzbefehl-Test'); window.location.href = shortcutUrl(settings().shortcut, 10); },
  togglelog() { S.showLog = !S.showLog; render(); },
  copylog() { copyText(logText(), 'Protokoll kopiert'); },
  async sharelog() {
    const text = logText();
    const file = new File([text], `training-protokoll-${M.localDate()}.txt`, { type: 'text/plain' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    copyText(text, 'Teilen nicht möglich – Protokoll kopiert');
  },
  clearlog() { clearLog().then(() => { log('info', 'Protokoll geleert'); render(); }); },
  wipe() {
    modal({
      title: 'Alle Daten löschen?', text: 'Pläne, Trainings, Übungen, Tagebuch, Messungen, Fotos und Einstellungen werden von diesem Gerät gelöscht. Vorher sichern!',
      buttons: [{ label: 'Weiter', style: 'danger', fn: () => modal({
        title: 'Wirklich alles löschen?', text: 'Das lässt sich nicht rückgängig machen.',
        buttons: [{ label: 'Endgültig löschen', style: 'danger', fn: async () => {
          await DB.clearAll();
          Object.assign(S, { exercises: {}, plans: {}, sessions: {}, foodLog: {}, measurements: {}, photos: {}, meta: {}, active: null, view: 'today', diaryTab: 'food' });
          dropPhotoUrls();
          keepAwake(false);
          log('warn', 'Alle Daten gelöscht');
          render();
        } }, { label: 'Abbrechen' }],
      }) }, { label: 'Abbrechen' }],
    });
  },

  // modal
  mbtn({ i }) {
    const b = S.modal.buttons[+i];
    S.modal = null;
    if (b.fn) b.fn(); else render();
  },
};

/** Weight step per exercise (machines differ): 1 → 1,25 → 2 → 2,5 → 5 kg. */
function cycleStep(id) {
  const vals = [1, 1.25, 2, 2.5, 5];
  setMeta('steps', { ...(S.meta.steps || {}), [id]: vals[(vals.indexOf(stepFor(id)) + 1) % vals.length] });
}

/** Sets the weight of the selected set; later open sets of the same kind follow (warm-ups stay apart). */
function setWeight(x, w) {
  const warm = !!x.rows[x.sel].warm;
  x.rows[x.sel].weightKg = w;
  for (let j = x.sel + 1; j < x.rows.length; j++) if (!x.rows[j].done && !!x.rows[j].warm === warm) x.rows[j].weightKg = w;
}

/** Sets a cardio value of the selected row (k is the field name, e.g. damper). */
function setCardio(r, k, v) { r[k] = clampCardio(k, v); }

function adjust(k, dir) {
  const x = curEx();
  const r = curRow();
  if (!r) return;
  if (CARDIO_UI[k]) setCardio(r, k, (r[k] ?? 0) + dir * fieldStep(k, x.exerciseId));
  else if (k === 'w') setWeight(x, Math.max(0, M.roundKg(r.weightKg + dir * stepFor(x.exerciseId))));
  else M.setReps(r, k, Math.max(0, r[k] + dir * fieldStep(k, x.exerciseId)), true);
  saveActive();
  render();
}

const BIND = {
  food(v) { S.food.text = v; },
  fetext(v) { S.foodEdit.draft.text = v; },
  photozoom(v) { const e = S.photoEdit; if (e) { e.t = P.zoomed(e.t, v / 100); drawStage(); } },
  mval(v, el) { S.measEdit.draft[el.dataset.k] = v; },
  paste(v) { S.pasteText = v; },
  exnote(v) { curEx().note = v; saveActiveSoon(); },
  sexnote(v, el) { S.sessEdit.draft.exercises[+el.dataset.i].note = v; },
  senote(v) { S.sessEdit.draft.note = v; },
  snote(v) {
    const s = S.sessions[S.sub];
    if (!s) return;
    s.note = v;
    clearTimeout(BIND.t);
    BIND.t = setTimeout(() => putRecords({ sessions: [s] }, 'Notiz'), 500);
  },
};

const CHANGE = {
  ftime(el) { if (/^\d{2}:\d{2}$/.test(el.value)) S.food.time = el.value; renderSoon(); },
  feval(el) { if (el.value) S.foodEdit.draft[el.dataset.k] = el.value; renderSoon(); },
  async photofile(el) {
    const f = el.files?.[0];
    const e = S.photoEdit;
    if (!f || !e) return;
    e.busy = true;
    if (!e.src) render();
    try {
      const day = P.exifDate(await f.slice(0, 262144).arrayBuffer());
      const src = await P.openImage(f);
      if (S.photoEdit !== e) return;
      Object.assign(e, { src, t: { x: 0, y: 0, z: 1 } });
      e.found = !!day && day <= M.localDate();
      if (e.found) Object.assign(e, { date: day, ghost: false, ghostImg: null });
    } catch (x) {
      log('warn', 'Foto nicht lesbar', { type: f.type, msg: String(x?.message || x) });
      toast('Dieses Foto kann die App nicht öffnen');
    }
    e.busy = false;
    render(); window.scrollTo(0, 0);
  },
  photodate(el) { if (el.value) Object.assign(S.photoEdit, { date: el.value, ghost: false, ghostImg: null }); renderSoon(); },
  photopick(el) {
    const c = S.cmp;
    const list = M.sortedPhotos(S, c.view);
    const now = [S.photos[c.a] || list[0], S.photos[c.b] || list.at(-1)].sort((x, y) => (x.date < y.date ? -1 : 1)).map((p) => p.id);
    now[el.dataset.k === 'a' ? 0 : 1] = el.value;
    if (now[0] === now[1]) toast('Bitte zwei verschiedene Tage wählen');
    else [c.a, c.b] = now;
    render();
  },
  async photoredate(el) {
    const old = S.photos[S.sub];
    if (!old || !el.value || el.value === old.date) return;
    const rec = { ...old, date: el.value, addedAt: M.localISO() };
    rec.id = M.photoId(rec);
    if (rec.date > M.localDate()) { toast('Das Datum liegt in der Zukunft'); return render(); }
    if (S.photos[rec.id]) { toast(`Am ${fmtShort(rec.date)} gibt es schon ein Foto dieser Ansicht`); return render(); }
    try { await DB.putPhotos([{ rec, buf: await DB.getPicture(old.id) }], old.id); } catch (e) { log('error', 'Foto ändern fehlgeschlagen', { msg: e.message }); return toast('Änderung nicht gespeichert'); }
    delete S.photos[old.id];
    S.photos[rec.id] = rec;
    S.sub = rec.id;
    if (S.cmp) Object.assign(S.cmp, { a: null, b: null });
    log('info', 'Fotodatum geändert', { id: rec.id });
    renderSoon();
    toast('Gespeichert');
  },
  mdate(el) { if (el.value) S.measEdit.draft.date = el.value; renderSoon(); },
  num(el) {
    const r = curRow();
    if (!r) return;
    const v = M.parseNum(el.value);
    if (CARDIO_UI[el.dataset.k]) { if (!Number.isNaN(v) && v >= 0) setCardio(r, el.dataset.k, v); }
    else if (el.dataset.k === 'w') { if (!Number.isNaN(v) && v >= 0) setWeight(curEx(), M.roundKg(v)); }
    else if (Number.isInteger(v) && v >= 0) M.setReps(r, el.dataset.k, v, true);
    saveActive();
    renderSoon();
  },
  async file(el) {
    const f = el.files?.[0];
    if (!f) return;
    const p = M.parseText(await f.text());
    if (!p.ok) { S.importDraft = { errors: [p.error] }; log('warn', 'Import: Datei ist kein JSON', { name: f.name }); render(); return; }
    S.pasteText = '';
    prepareImport(p.value, f.name);
  },
  pnum(el) {
    const v = M.parseNum(el.value);
    if (!Number.isNaN(v)) peSet(el.dataset.i, el.dataset.f, v);
    renderSoon();
  },
  async setup(el) {
    const x = curEx();
    if (!x || !x.editSetup) return;
    x.editSetup = false;
    const old = S.exercises[x.exerciseId] || { id: x.exerciseId, name: x.name, load: 'total', aliases: [] };
    const v = el.value.trim();
    if (v !== (old.setup || '')) {
      const rec = { ...old };
      if (v) rec.setup = v; else delete rec.setup;
      if (await putRecords({ exercises: [rec] }, 'Geräte-Einstellung')) { S.exercises[x.exerciseId] = rec; log('info', 'Geräte-Einstellung gespeichert', { exercise: x.exerciseId }); }
    }
    renderSoon();
  },
  archive(el) { S.importDraft.archive = el.checked; },
  senum(el) { seSet(el.dataset.i, el.dataset.j, el.dataset.k, M.parseNum(el.value)); renderSoon(); },
  seaddex(el) {
    const se = S.sessEdit;
    const add = M.addableExercises(S, se.draft);
    const q = [...add.plan, ...add.subs, ...add.other].find((y) => y.exerciseId === el.value);
    if (!q) return;
    const x = { exerciseId: q.exerciseId, name: exName(q.exerciseId), target: q.target, sets: M.setsToAdd(S, S.sessions[se.id], q), note: '' };
    if (q.replaces) {
      x.replaces = q.replaces;
      // the planned exercise was replaced, not left out
      se.draft.exercises = se.draft.exercises.filter((y) => y.exerciseId !== q.replaces || y.sets.length || y.note);
    }
    se.draft.exercises.push(x);
    se.open = se.draft.exercises.length - 1;
    render();
  },
  async planend(el) {
    const old = S.plans[el.dataset.id];
    if (!old) return;
    const v = el.value;
    if (v && (!/^\d{4}-\d{2}-\d{2}$/.test(v) || v < old.startDate)) { toast('Das Ende liegt vor dem Start'); return render(); }
    if ((v || null) === (old.endDate || null)) return;
    const rec = { ...old };
    if (v) rec.endDate = v; else delete rec.endDate;
    if (await putRecords({ plans: [rec] }, 'Gilt bis')) { S.plans[rec.id] = rec; log('info', 'Paketende geändert', { plan: rec.id, endDate: v || null }); toast(v ? `${rec.name}: gilt bis ${fmtShort(v)}` : `${rec.name}: kein Ende`); }
    render();
  },
  async planarea(el) {
    const old = S.plans[el.dataset.id];
    if (!old) return;
    const v = el.value.trim().slice(0, M.AREA_MAX);
    const rec = { ...old };
    if (v) rec.area = v; else delete rec.area;
    if (M.areaOf(rec) === M.areaOf(old) && rec.area === old.area) return;
    if (await putRecords({ plans: [rec] }, 'Bereich')) {
      const from = M.areaOf(old);
      S.plans[rec.id] = rec;
      // a renamed area keeps its place and its open/closed state
      if (!M.areas(S).some((a) => a.name === from)) {
        const to = M.areaOf(rec);
        const swap = (list) => [...new Set((list || []).map((n) => (n === from ? to : n)))];
        if (S.meta.areaOrder?.includes(from)) setMeta('areaOrder', swap(S.meta.areaOrder));
        if (S.meta.areasClosed?.includes(from)) setMeta('areasClosed', swap(S.meta.areasClosed));
      }
      log('info', 'Bereich geändert', { plan: rec.id, area: M.areaOf(rec) });
      toast(`${rec.name}: ${M.areaOf(rec)}`);
    }
    renderSoon();
  },
  set(el) { setMeta('settings', { ...settings(), [el.dataset.k]: el.checked }); if (el.dataset.k === 'awake') keepAwake(el.checked && !!S.active); },
  async nexttime(el) {
    const n = M.plannedNext(S);
    if (!n || !/^\d{2}:\d{2}$/.test(el.value)) return;
    await setMeta('nextTraining', { ...n, time: el.value });
    renderSoon();
  },
  shortcut(el) { const v = el.value.trim(); if (v) setMeta('settings', { ...settings(), shortcut: v }); },
};

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = ACT[el.dataset.act];
  if (!fn) return;
  Promise.resolve()
    .then(() => fn(el.dataset, el))
    .catch((e) => { log('error', `Aktion „${el.dataset.act}“ fehlgeschlagen`, { msg: e.message, stack: e.stack }); toast('Da ist etwas schiefgelaufen'); });
});
document.addEventListener('input', (ev) => { const b = ev.target.dataset?.bind; if (b) BIND[b]?.(ev.target.value, ev.target); });
document.addEventListener('change', (ev) => {
  const c = ev.target.dataset?.change;
  if (!c) return;
  Promise.resolve().then(() => CHANGE[c]?.(ev.target)).catch((e) => log('error', `Eingabe „${c}“ fehlgeschlagen`, { msg: e.message, stack: e.stack }));
});
document.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && (ev.target.classList?.contains('num') || ev.target.dataset?.change === 'setup')) ev.target.blur(); });
document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Enter' || ev.isComposing || ev.target.id !== 'ftext') return;
  ev.preventDefault();
  ev.target.blur();
  ACT.fsave();
});
// the app stays in memory for hours: show the right day, meal and time when coming back
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.view === 'diary' && !S.modal && !S.food.text) render(); });
// nobody else should see the photos: covered again when the app goes to the background
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && S.photosShown) { coverPhotos(); if (S.view !== 'photoedit') render(); } }); // not while picking a file: the picker would lose its field
window.addEventListener('resize', () => drawCharts());
// no accidental zooming: iOS fires gesturestart for two fingers (double tap is off via touch-action)
document.addEventListener('gesturestart', (ev) => ev.preventDefault());

// ---------- start ----------

async function boot() {
  try {
    const st = await DB.loadAll();
    Object.assign(S, { exercises: st.exercises, plans: st.plans, sessions: st.sessions, foodLog: st.foodLog, measurements: st.measurements, photos: st.photos, meta: st.meta });
    initLog(st.meta.log);
    S.active = st.meta.active || null;
  } catch (e) {
    log('error', 'Gespeicherte Daten konnten nicht geladen werden', { msg: e.message });
    $app.innerHTML = `<div class="card errbox"><b>Die gespeicherten Daten konnten nicht geladen werden.</b><p class="small">${esc(e.message)}</p></div>`;
    return;
  }
  log('info', 'App gestartet', { version: APP_VERSION, standalone: isStandalone(), plans: Object.keys(S.plans).length, sessions: Object.keys(S.sessions).length });
  if (S.active) {
    S.view = 'training';
    log('info', 'Laufendes Training wiederhergestellt', { id: S.active.id });
    awake();
  }
  navigator.storage?.persisted?.().then((p) => { S.persisted = p; }).catch(() => {});
  render();
  setInterval(tick, 250);
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    // a new worker takes over right after installing (skipWaiting); offer a reload instead of reloading mid-use
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || S.updateReady) return;
      S.updateReady = true;
      log('info', 'Neue Version bereit');
      render();
    });
    navigator.serviceWorker.register('./sw.js')
      .then((reg) => document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); }))
      .catch((e) => log('warn', 'Service Worker nicht registriert', { msg: e.message }));
  }
}

boot();
