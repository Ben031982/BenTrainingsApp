// Pure data logic for the training app: no DOM, no storage.
// The file format is described in DATENFORMAT_FITNESSCOACH.md (version 1).

export const FORMAT = 'trainingsapp';
export const VERSION = 1;
export const DEFAULT_STEP = 2.5;
export const EFFORTS = ['easy', 'ok', 'hard'];
export const EFFORT_LABEL = { easy: 'locker', ok: 'passt', hard: 'am Limit' };
const LOADS = ['total', 'perHand', 'bodyweightPlus', 'bodyweight', 'band'];
/** Suggested resistance bands; the plan may name another one, e.g. a color. */
export const BANDS = ['leicht', 'mittel', 'schwer'];
const BAND_MAX = 20;
/** Catalog exercises without a weight: body weight only, or a resistance band. Their sets have no weightKg. */
export const isFree = (e) => e?.load === 'bodyweight' || e?.load === 'band';
const KINDS = ['strength', 'cardio'];
/** Cardio values: minutes always; treadmill incline and speed; rower damper level, stroke rate and distance. */
export const CARDIO_KEYS = ['minutes', 'inclinePct', 'speedKmh', 'damper', 'strokesPerMin', 'distanceM'];
const TREADMILL_KEYS = ['inclinePct', 'speedKmh'];

/** Cardio targets and sets carry minutes (plus optional machine values) instead of sets, reps and weight. */
export const isCardio = (x) => x?.minutes != null;

// exercises done one arm or leg after the other (catalog: perSide): a set keeps both sides, `reps` is the weaker one
export const hasSides = (s) => s?.repsLeft != null;
/** Exercises held for a time (catalog: timed): targets have secMin/secMax, sets seconds instead of reps. */
export const isTimed = (x) => x?.seconds != null || x?.secMin != null;
/** What counts in a set: seconds or repetitions. */
export const amountOf = (s) => s.seconds ?? s.reps;
/** The values of a strength set (from a set or a plain object), both sides alike when perSide. */
export const setOf = (s, perSide = false) => ({
  ...(s.weightKg != null ? { weightKg: s.weightKg } : {}),
  ...(s.seconds != null ? { seconds: s.seconds } : { reps: s.reps, ...(perSide ? { repsLeft: s.reps, repsRight: s.reps } : {}) }),
  ...(s.band ? { band: s.band } : {}),
});
export const strengthSet = (weightKg, reps, perSide = false) => setOf({ weightKg, reps }, perSide);
/** First set of a target, before there is any history. */
export const firstSet = (t, perSide = false) => setOf({ weightKg: t.weightKg, band: t.band, ...(isTimed(t) ? { seconds: t.secMin } : { reps: t.repsMin }) }, perSide);
/** Same kind of values, so one can be pre-filled from the other. */
const sameForm = (a, b) => isCardio(a) === isCardio(b) && (isCardio(a) || (isTimed(a) === isTimed(b) && (a.weightKg == null) === (b.weightKg == null)));
/** Highest weight of some sets, null without any. */
export const topKg = (sets) => { const w = sets.filter((s) => !isCardio(s) && s.weightKg != null).map((s) => s.weightKg); return w.length ? Math.max(...w) : null; };
const sidesOf = (s) => (hasSides(s) ? { repsLeft: s.repsLeft, repsRight: s.repsRight } : {});
/** Sets the repetitions of a set. k: reps (both sides), repsLeft, repsRight or seconds. follow: right goes along with left until it was changed itself. */
export function setReps(s, k, v, follow = false) {
  if (k === 'seconds') { s.seconds = v; return; }
  if (!hasSides(s)) { s.reps = v; return; }
  const together = k === 'reps' || (follow && k === 'repsLeft' && !s.ownRight && s.repsLeft === s.repsRight);
  if (k !== 'repsRight') s.repsLeft = v;
  if (k === 'repsRight' || together) s.repsRight = v;
  if (follow && k === 'repsRight') s.ownRight = true;
  s.reps = Math.min(s.repsLeft, s.repsRight);
}

/**
 * The cardio values to show and record for a target: minutes plus every value the plan sets.
 * Incline and speed come as a pair, so a treadmill always shows both.
 */
export function cardioKeysOf(t) {
  const tread = TREADMILL_KEYS.some((k) => t?.[k] != null);
  return CARDIO_KEYS.filter((k) => k === 'minutes' || t?.[k] != null || (tread && TREADMILL_KEYS.includes(k)));
}

/** The target fields of a plan exercise, as used in a training. */
export function targetOf(x) {
  const keys = isCardio(x) ? CARDIO_KEYS : ['sets', 'repsMin', 'repsMax', 'secMin', 'secMax', 'weightKg', 'band'];
  const t = {};
  for (const k of keys) if (x[k] != null) t[k] = x[k];
  return t;
}

/**
 * Target of a substitute exercise: its own fields win, missing ones come from the main exercise
 * (sets and rep range for strength, minutes for cardio). Weight and band always come from the substitute.
 * ex: catalog entry of the substitute, it decides about weight and time.
 */
export function altTarget(main, alt, ex = null) {
  if (isCardio(alt) || (isCardio(main) && alt.weightKg == null && !isFree(ex) && !ex?.timed)) {
    const t = { minutes: alt.minutes ?? main.minutes };
    for (const k of CARDIO_KEYS) if (k !== 'minutes' && alt[k] != null) t[k] = alt[k];
    return t;
  }
  return {
    sets: alt.sets ?? main.sets ?? 2,
    ...(ex?.timed
      ? { secMin: alt.secMin ?? main.secMin ?? 30, secMax: alt.secMax ?? main.secMax ?? 45 }
      : { repsMin: alt.repsMin ?? main.repsMin ?? 8, repsMax: alt.repsMax ?? main.repsMax ?? 12 }),
    ...(isFree(ex) ? {} : { weightKg: alt.weightKg }),
    ...(alt.band ? { band: alt.band } : {}),
  };
}

/** Warm-up before the first working set: 50 % × 8 and 75 % × 6, rounded to the exercise's weight step. */
export const WARMUP = [{ pct: 0.5, reps: 8 }, { pct: 0.75, reps: 6 }];
export function warmupSets(workKg, step = DEFAULT_STEP) {
  return WARMUP.map(({ pct, reps }) => ({ weightKg: roundKg(Math.round((workKg * pct) / step) * step), reps }));
}

/** Copies the cardio fields that are set. */
function cardioPart(x) {
  const o = {};
  for (const k of CARDIO_KEYS) if (x[k] != null) o[k] = x[k];
  return o;
}

// ---------- dates and numbers ----------

const pad = (n) => String(n).padStart(2, '0');

/** Local time as ISO 8601 with offset, e.g. 2026-12-08T17:32:00+01:00. */
export function localISO(d = new Date()) {
  const off = -d.getTimezoneOffset();
  const a = Math.abs(off);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${off >= 0 ? '+' : '-'}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}

/** Local calendar date, e.g. 2026-12-08. */
export function localDate(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Calendar date of an ISO timestamp as written (its own local date). */
export const dateOf = (iso) => String(iso).slice(0, 10);

export const ms = (iso) => Date.parse(iso);

export function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return localDate(new Date(y, m - 1, d + days));
}

export const roundKg = (x) => Math.round(x * 100) / 100;

/** Parses "12,5" or "12.5"; returns NaN for anything else. */
export function parseNum(v) {
  if (typeof v === 'number') return v;
  const s = String(v).trim().replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}

// ---------- parsing and validation ----------

/** Parses pasted text: tolerates a surrounding ```json fence and text around the object. */
export function parseText(text) {
  let s = String(text || '').trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  if (!s.startsWith('{')) {
    const i = s.indexOf('{');
    const j = s.lastIndexOf('}');
    if (i >= 0 && j > i) s = s.slice(i, j + 1);
  }
  if (!s) return { ok: false, error: 'Es wurde nichts eingefügt.' };
  try {
    return { ok: true, value: JSON.parse(s) };
  } catch (e) {
    return { ok: false, error: `Kein gültiges JSON: ${e.message}` };
  }
}

const isId = (v) => typeof v === 'string' && /^[a-z0-9-]+$/.test(v);
const isStr = (v) => typeof v === 'string' && v.trim() !== '';
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => Number.isInteger(v);
const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
/** Exercise picture: inline SVG, small, no scripts or event handlers (it is shown through <img>, which runs none anyway). */
export const IMAGE_MAX = 20000;
const isImage = (v) => typeof v === 'string' && /^<svg[\s>]/.test(v.trim()) && v.length <= IMAGE_MAX && !/<script|\son[a-z]+\s*=|javascript:|<foreignObject/i.test(v);
const isTs = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?([+-]\d{2}:\d{2}|Z)$/.test(v) && !Number.isNaN(Date.parse(v));

/**
 * Checks a parsed file against format version 1.
 * knownExerciseIds: exercises already in the app (references to them are accepted); known: their catalog entries.
 */
export function validateFile(obj, knownExerciseIds = new Set(), known = {}) {
  const errors = [];
  const err = (m) => { if (errors.length < 25) errors.push(m); };
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, errors: ['Die Datei ist kein JSON-Objekt.'], data: null };
  }
  if (obj.format !== FORMAT) err('„format“ muss "trainingsapp" sein.');
  if (obj.version !== VERSION) err(`„version“ ${JSON.stringify(obj.version)} wird nicht unterstützt (erwartet: 1).`);
  const list = (v, name) => {
    if (v == null) return [];
    if (!Array.isArray(v)) { err(`„${name}“ muss eine Liste sein.`); return []; }
    return v;
  };
  const exercises = list(obj.exercises, 'exercises');
  const plans = list(obj.plans, 'plans');
  const sessions = list(obj.sessions, 'sessions');
  const foodLog = list(obj.foodLog, 'foodLog');
  const measurements = list(obj.measurements, 'measurements');
  const photoFiles = list(obj.photoFiles, 'photoFiles');
  if (![exercises, plans, sessions, foodLog, measurements, photoFiles].some((l) => l.length)) err('Die Datei enthält weder Übungen noch Pläne, Trainings, Tagebucheinträge, Messungen oder Fotos.');

  const ids = new Set(knownExerciseIds);
  const seenEx = new Set();
  const cardioIds = new Set();
  exercises.forEach((e, i) => {
    const w = `Übung ${i + 1}${e && e.id ? ` (${e.id})` : ''}`;
    if (!isId(e?.id)) err(`${w}: „id“ fehlt oder enthält andere Zeichen als a–z, 0–9 und -.`);
    else if (seenEx.has(e.id)) err(`${w}: „id“ kommt doppelt vor.`);
    if (!isStr(e?.name)) err(`${w}: „name“ fehlt.`);
    if (e?.kind != null && !KINDS.includes(e.kind)) err(`${w}: „kind“ muss strength oder cardio sein.`);
    if (e?.kind === 'cardio' ? e?.load != null && !LOADS.includes(e.load) : !LOADS.includes(e?.load)) err(`${w}: „load“ muss total, perHand, bodyweight, band oder bodyweightPlus sein.`);
    if (e?.stepKg != null && !(isNum(e.stepKg) && e.stepKg > 0)) err(`${w}: „stepKg“ muss eine Zahl > 0 sein.`);
    if (e?.perSide != null && typeof e.perSide !== 'boolean') err(`${w}: „perSide“ muss true oder false sein.`);
    else if (e?.perSide && e.kind === 'cardio') err(`${w}: „perSide“ gibt es nur bei Kraftübungen.`);
    if (e?.timed != null && typeof e.timed !== 'boolean') err(`${w}: „timed“ muss true oder false sein.`);
    else if (e?.timed && e.kind === 'cardio') err(`${w}: „timed“ gibt es nur bei Kraftübungen; Ausdauer hat „minutes“.`);
    else if (e?.timed && e.perSide) err(`${w}: „timed“ und „perSide“ gehen nicht zusammen. Für jede Seite einen eigenen Satz planen.`);
    if (e?.aliases != null && !Array.isArray(e.aliases)) err(`${w}: „aliases“ muss eine Liste sein.`);
    if (e?.setup != null && typeof e.setup !== 'string') err(`${w}: „setup“ muss Text sein.`);
    if (e?.image != null && !isImage(e.image)) err(`${w}: „image“ muss eine SVG-Zeichnung sein (beginnt mit <svg, höchstens 20 KB, ohne Skripte).`);
    if (isId(e?.id)) { ids.add(e.id); seenEx.add(e.id); if (e.kind === 'cardio') cardioIds.add(e.id); }
  });
  const ref = (id, w) => { if (!ids.has(id)) err(`${w}: Übung „${id}“ fehlt im Katalog („exercises“).`); };
  const inFile = Object.fromEntries(exercises.filter((e) => e?.id).map((e) => [e.id, e]));
  // "timed" left out in an update keeps what the app has, as with perSide
  const exOf = (id) => ({ ...inFile[id] || known[id], timed: inFile[id]?.timed ?? known[id]?.timed });
  const range = (x, min, max) => isInt(x?.[min]) && isInt(x?.[max]) && x[min] > 0 && x[max] >= x[min];
  /** Reps or seconds and the band of a plan exercise or substitute. need: the range must be given. */
  const strengthFields = (x, w, need) => {
    const e = exOf(x?.exerciseId);
    const [min, max, oMin, oMax] = e.timed ? ['secMin', 'secMax', 'repsMin', 'repsMax'] : ['repsMin', 'repsMax', 'secMin', 'secMax'];
    if (x?.[oMin] != null || x?.[oMax] != null) err(e.timed ? `${w}: Übung auf Zeit („timed“) braucht „secMin“/„secMax“ statt „repsMin“/„repsMax“.` : `${w}: „secMin“/„secMax“ gibt es nur bei Übungen mit "timed": true im Katalog.`);
    else if ((need || x?.[min] != null || x?.[max] != null) && !range(x, min, max)) err(`${w}: „${min}“/„${max}“ sind ungültig.`);
    if (x?.band != null && !(e.load === 'band' && isStr(x.band) && x.band.trim().length <= BAND_MAX)) err(`${w}: „band“ ist ein kurzer Text wie "mittel" und gibt es nur bei "load": "band".`);
    if (isFree(e) && x?.weightKg != null) err(`${w}: Übung ohne Gewicht („load“ ${e.load}), „weightKg“ weglassen.`);
  };
  const cardioOptional = (x, w) => {
    if (x.inclinePct != null && !(isNum(x.inclinePct) && x.inclinePct >= 0)) err(`${w}: „inclinePct“ muss eine Zahl ≥ 0 sein.`);
    if (x.speedKmh != null && !(isNum(x.speedKmh) && x.speedKmh >= 0)) err(`${w}: „speedKmh“ muss eine Zahl ≥ 0 sein.`);
    if (x.damper != null && !(isInt(x.damper) && x.damper >= 1 && x.damper <= 10)) err(`${w}: „damper“ muss eine ganze Zahl von 1 bis 10 sein.`);
    if (x.strokesPerMin != null && !(isInt(x.strokesPerMin) && x.strokesPerMin >= 0)) err(`${w}: „strokesPerMin“ muss eine ganze Zahl ≥ 0 sein.`);
    if (x.distanceM != null && !(isNum(x.distanceM) && x.distanceM >= 0)) err(`${w}: „distanceM“ muss eine Zahl ≥ 0 sein (Meter).`);
  };

  plans.forEach((p, i) => {
    const w = `Plan „${p?.name || p?.id || i + 1}“`;
    if (!isId(p?.id)) err(`${w}: „id“ fehlt oder ist ungültig.`);
    if (!isStr(p?.name)) err(`${w}: „name“ fehlt.`);
    if (!isDate(p?.startDate)) err(`${w}: „startDate“ muss JJJJ-MM-TT sein.`);
    if (!['double', 'none'].includes(p?.progression)) err(`${w}: „progression“ muss double oder none sein.`);
    if (!(isInt(p?.defaultRestSec) && p.defaultRestSec > 0)) err(`${w}: „defaultRestSec“ muss eine ganze Zahl > 0 sein.`);
    if (p?.status != null && !['active', 'archived'].includes(p.status)) err(`${w}: „status“ muss active oder archived sein.`);
    if (p?.perWeek != null && !(isInt(p.perWeek) && p.perWeek >= 1 && p.perWeek <= 7)) err(`${w}: „perWeek“ muss eine ganze Zahl von 1 bis 7 sein.`);
    if (p?.endDate != null && !(isDate(p.endDate) && !(isDate(p?.startDate) && p.endDate < p.startDate))) err(`${w}: „endDate“ muss JJJJ-MM-TT sein und darf nicht vor „startDate“ liegen.`);
    if (p?.area != null && !(typeof p.area === 'string' && p.area.trim().length <= AREA_MAX)) err(`${w}: „area“ muss ein Text mit höchstens ${AREA_MAX} Zeichen sein.`);
    if (!Array.isArray(p?.days) || !p.days.length) { err(`${w}: „days“ fehlt oder ist leer.`); return; }
    const dayIds = new Set();
    p.days.forEach((d, j) => {
      const wd = `${w}, ${d?.name || d?.id || `Tag ${j + 1}`}`;
      if (!isStr(d?.id)) err(`${wd}: „id“ fehlt.`);
      else if (dayIds.has(d.id)) err(`${wd}: „id“ kommt doppelt vor.`);
      else dayIds.add(d.id);
      if (!isStr(d?.name)) err(`${wd}: „name“ fehlt.`);
      if (!Array.isArray(d?.exercises) || !d.exercises.length) { err(`${wd}: keine Übungen.`); return; }
      d.exercises.forEach((x, k) => {
        const wx = `${wd}, Übung ${k + 1}`;
        ref(x?.exerciseId, wx);
        if (isCardio(x)) {
          if (!(isNum(x.minutes) && x.minutes > 0)) err(`${wx}: „minutes“ muss eine Zahl > 0 sein.`);
          cardioOptional(x, wx);
        } else if (cardioIds.has(x?.exerciseId)) {
          err(`${wx}: Ausdauer-Übung braucht „minutes“ statt Sätzen und Wiederholungen.`);
        } else {
          if (!(isInt(x?.sets) && x.sets > 0)) err(`${wx}: „sets“ muss eine ganze Zahl > 0 sein.`);
          strengthFields(x, wx, true);
          if (!isFree(exOf(x?.exerciseId)) && !(isNum(x?.weightKg) && x.weightKg >= 0)) err(`${wx}: „weightKg“ muss eine Zahl sein, z. B. 12.5.`);
        }
        if (x?.restSec != null && !(isInt(x.restSec) && x.restSec > 0)) err(`${wx}: „restSec“ muss eine ganze Zahl > 0 sein.`);
        if (x?.warmup != null && typeof x.warmup !== 'boolean') err(`${wx}: „warmup“ muss true oder false sein.`);
        if (x?.alternatives != null) {
          if (!Array.isArray(x.alternatives)) err(`${wx}: „alternatives“ muss eine Liste sein.`);
          else x.alternatives.forEach((a, n) => {
            const wa = `${wx}, Ersatz ${n + 1}`;
            ref(a?.exerciseId, wa);
            const ea = exOf(a?.exerciseId);
            if (isCardio(a) || (isCardio(x) && a?.weightKg == null && !isFree(ea) && !ea.timed)) {
              if (a?.minutes != null && !(isNum(a.minutes) && a.minutes > 0)) err(`${wa}: „minutes“ muss eine Zahl > 0 sein.`);
              cardioOptional(a ?? {}, wa);
            } else {
              if (!isFree(ea) && !(isNum(a?.weightKg) && a.weightKg >= 0)) err(`${wa}: „weightKg“ fehlt (Startgewicht der Ersatzübung).`);
              if (a?.sets != null && !(isInt(a.sets) && a.sets > 0)) err(`${wa}: „sets“ muss eine ganze Zahl > 0 sein.`);
              strengthFields(a, wa, false);
            }
          });
        }
        if (x?.changedAt != null && !isTs(x.changedAt)) err(`${wx}: „changedAt“ ist kein gültiger Zeitpunkt.`);
      });
    });
  });

  sessions.forEach((s, i) => {
    const w = `Training ${s?.id || i + 1}`;
    if (!isStr(s?.id)) err(`${w}: „id“ fehlt.`);
    if (!['app', 'gainsfire'].includes(s?.source)) err(`${w}: „source“ muss app oder gainsfire sein.`);
    if (!isTs(s?.startedAt)) err(`${w}: „startedAt“ ist kein gültiger Zeitpunkt.`);
    if (s?.endedAt != null && !isTs(s.endedAt)) err(`${w}: „endedAt“ ist kein gültiger Zeitpunkt.`);
    if (s?.reentry != null && typeof s.reentry !== 'boolean') err(`${w}: „reentry“ muss true oder false sein.`);
    if (s?.soreness != null && !(isInt(s.soreness) && s.soreness >= 0 && s.soreness <= 10)) err(`${w}: „soreness“ muss eine ganze Zahl von 0 bis 10 sein.`);
    if (s?.energy != null && !(isInt(s.energy) && s.energy >= 1 && s.energy <= 5)) err(`${w}: „energy“ muss eine ganze Zahl von 1 bis 5 sein.`);
    if (s?.sharedAt != null && !isTs(s.sharedAt)) err(`${w}: „sharedAt“ ist kein gültiger Zeitpunkt.`);
    if (s?.editedAt != null && !isTs(s.editedAt)) err(`${w}: „editedAt“ ist kein gültiger Zeitpunkt.`);
    if (!isStr(s?.dayName)) err(`${w}: „dayName“ fehlt.`);
    if (!Array.isArray(s?.exercises)) { err(`${w}: „exercises“ fehlt.`); return; }
    s.exercises.forEach((x, k) => {
      const wx = `${w}, Übung ${k + 1}`;
      ref(x?.exerciseId, wx);
      if (x?.replaces != null && !isId(x.replaces)) err(`${wx}: „replaces“ ist keine gültige Übungs-ID.`);
      if (x?.warmupSets != null) {
        if (!Array.isArray(x.warmupSets)) err(`${wx}: „warmupSets“ muss eine Liste sein.`);
        else x.warmupSets.forEach((st, m) => { if (!(isNum(st?.weightKg) && st.weightKg >= 0 && isInt(st?.reps) && st.reps >= 0)) err(`${wx}, Aufwärmsatz ${m + 1}: „weightKg“ oder „reps“ ungültig.`); });
      }
      if (!Array.isArray(x?.sets)) { err(`${wx}: „sets“ fehlt.`); return; }
      x.sets.forEach((st, m) => {
        if (isCardio(st)) {
          if (!(isNum(st.minutes) && st.minutes >= 0)) err(`${wx}, Satz ${m + 1}: „minutes“ ungültig.`);
          cardioOptional(st, `${wx}, Satz ${m + 1}`);
        } else if (!(isInt(st?.seconds ?? st?.reps) && (st.seconds ?? st.reps) >= 0 && (st.weightKg == null ? obj.source === 'app' || isFree(exOf(x?.exerciseId)) : isNum(st.weightKg) && st.weightKg >= 0))) err(`${wx}, Satz ${m + 1}: „weightKg“, „reps“ oder „seconds“ ungültig.`);
        else if (st.band != null && !(isStr(st.band) && st.band.length <= BAND_MAX)) err(`${wx}, Satz ${m + 1}: „band“ muss ein kurzer Text sein.`);
        else if (st.repsLeft != null || st.repsRight != null) {
          if (![st.repsLeft, st.repsRight].every((n) => isInt(n) && n >= 0)) err(`${wx}, Satz ${m + 1}: „repsLeft“ und „repsRight“ müssen beide ganze Zahlen ≥ 0 sein.`);
          else if (st.reps !== Math.min(st.repsLeft, st.repsRight)) err(`${wx}, Satz ${m + 1}: „reps“ muss die schwächere Seite sein (${Math.min(st.repsLeft, st.repsRight)}).`);
        }
        if (st?.effort != null && !EFFORTS.includes(st.effort)) err(`${wx}, Satz ${m + 1}: „effort“ muss easy, ok oder hard sein.`);
      });
    });
  });

  const ownIds = (what) => {
    const seen = new Set();
    return (x, w) => {
      if (!isId(x?.id)) err(`${w}: „id“ fehlt oder enthält andere Zeichen als a–z, 0–9 und -.`);
      else if (seen.has(x.id)) err(`${w}: „id“ kommt in „${what}“ doppelt vor.`);
      else seen.add(x.id);
      for (const k of ['sharedAt', 'editedAt']) if (x?.[k] != null && !isTs(x[k])) err(`${w}: „${k}“ ist kein gültiger Zeitpunkt.`);
    };
  };
  const foodId = ownIds('foodLog');
  foodLog.forEach((f, i) => {
    const w = `Tagebucheintrag ${f?.id || i + 1}`;
    foodId(f, w);
    if (!isTs(f?.at)) err(`${w}: „at“ ist kein gültiger Zeitpunkt.`);
    if (!MEALS.includes(f?.type)) err(`${w}: „type“ muss breakfast, lunch, dinner, snack oder drink sein.`);
    if (!isStr(f?.text)) err(`${w}: „text“ fehlt.`);
  });
  const measureId = ownIds('measurements');
  measurements.forEach((m, i) => {
    const w = `Messung ${m?.id || i + 1}`;
    measureId(m, w);
    if (!isDate(m?.date) || addDays(m.date, 0) !== m.date) err(`${w}: „date“ muss ein gültiges Datum JJJJ-MM-TT sein.`);
    for (const k of MEASURE_KEYS) if (m?.[k] != null && !(isNum(m[k]) && m[k] > 0)) err(`${w}: „${k}“ muss eine Zahl > 0 sein, z. B. 84.6.`);
    if (!MEASURE_KEYS.some((k) => m?.[k] != null)) err(`${w}: mindestens einer der Werte weightKg, bodyFatPct oder waistCm muss angegeben sein.`);
    if (m?.note != null && typeof m.note !== 'string') err(`${w}: „note“ muss Text sein.`);
  });

  // photo backup: the pictures themselves (the coach's export only names the days, under "photos")
  photoFiles.forEach((p, i) => {
    const w = `Foto ${i + 1}`;
    if (!isDate(p?.date) || addDays(p.date, 0) !== p.date) err(`${w}: „date“ muss ein gültiges Datum JJJJ-MM-TT sein.`);
    if (!PHOTO_VIEWS.includes(p?.view)) err(`${w}: „view“ muss front oder side sein.`);
    if (typeof p?.data !== 'string' || p.data.length > PHOTO_MAX || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(p.data)) err(`${w}: das Bild fehlt oder ist beschädigt.`);
  });

  return { ok: errors.length === 0, errors, data: { exercises, plans, sessions, foodLog, measurements, photoFiles, source: obj.source } };
}

// ---------- import ----------

const activePlans = (state) => Object.values(state.plans).filter((p) => p.status !== 'archived');
/** A replacing plan without "area" or "endDate" keeps what the user set on the old one. */
const withArea = (old, p) => {
  const keep = {};
  if (p.area == null && old?.area) keep.area = old.area;
  if (p.endDate == null && old?.endDate) keep.endDate = old.endDate;
  return Object.keys(keep).length ? { ...p, ...keep } : p;
};

// ---------- areas ----------

export const AREA_MAX = 30;
/** Area of a plan package ("Gym", "Zuhause" …): its own "area", else Gym if it has strength exercises, else Ausdauer. */
export function areaOf(plan) {
  const a = typeof plan?.area === 'string' ? plan.area.trim() : '';
  if (a) return a;
  return plan?.days?.some((d) => d.exercises.some((x) => !isCardio(x))) ? 'Gym' : 'Ausdauer';
}

/** Area a session counts for: its plan's area; without a known plan by its exercises. */
export function sessionArea(state, s) {
  const p = s.planId && state.plans[s.planId];
  if (p) return areaOf(p);
  const sets = s.exercises.flatMap((x) => x.sets || []);
  return sets.length && sets.every(isCardio) ? 'Ausdauer' : 'Gym';
}

const GYM = 'Gym';
/** Training without machines, e.g. on holiday. Its full version counts for the weekly goal of Gym (the coach's rule). */
export const isTravel = (area) => String(area || '').trim().toLowerCase() === 'unterwegs';
/** Sessions that count for the weekly goal of the main area: Gym and Unterwegs together, Unterwegs not as short version. */
export function goalSessions(state, sessions, main) {
  const pair = main === GYM || isTravel(main);
  return sessions.filter((s) => {
    const a = sessionArea(state, s);
    return isTravel(a) ? pair && !s.short : a === main || (pair && a === GYM);
  });
}

/** Trainings per week a set of plans aims for (the highest perWeek, default 2). */
const goalOf = (plans) => {
  const goals = plans.map((p) => p.perWeek).filter((n) => n > 0);
  return goals.length ? Math.max(...goals) : DEFAULT_PER_WEEK;
};

/**
 * Active plan packages grouped by area, in the user's order (meta.areaOrder; new areas after it,
 * Gym first, then by their oldest package): [{ name, plans (newest package first), goal }].
 */
export function areas(state) {
  const map = new Map();
  for (const p of activePlans(state)) {
    const a = areaOf(p);
    if (!map.has(a)) map.set(a, []);
    map.get(a).push(p);
  }
  const order = state.meta?.areaOrder || [];
  const rank = (n) => (order.includes(n) ? order.indexOf(n) : order.length + (n === 'Gym' ? 0 : 1));
  const oldest = (ps) => ps.reduce((m, p) => (p.startDate < m ? p.startDate : m), '9999-12-31');
  return [...map].map(([name, plans]) => ({
    name,
    plans: plans.sort((a, b) => b.startDate.localeCompare(a.startDate) || a.name.localeCompare(b.name)),
    goal: goalOf(plans),
  })).sort((a, b) => rank(a.name) - rank(b.name) || oldest(a.plans).localeCompare(oldest(b.plans)) || a.name.localeCompare(b.name));
}

/**
 * Where an exercise is in the active plans: [{ area, plan, day, replaces? }], replaces = the
 * exercise it stands in for when it is only a substitute there.
 */
export function exercisePlaces(state, exerciseId) {
  const out = [];
  for (const a of areas(state)) for (const plan of a.plans) for (const day of plan.days) for (const x of day.exercises) {
    if (x.exerciseId === exerciseId) out.push({ area: a.name, plan, day });
    else if (x.alternatives?.some((q) => q.exerciseId === exerciseId)) out.push({ area: a.name, plan, day, replaces: x.exerciseId });
  }
  return out;
}

/**
 * Exercises (ids, e.g. those with history, in the order wanted for the rest) grouped for the history
 * list: one group per plan day in area order with the day's exercise order, then substitutes
 * ({ id, replaces }), then exercises in no active plan. Every exercise appears once.
 */
export function exerciseGroups(state, ids) {
  const left = new Set(ids);
  const groups = [];
  const list = areas(state);
  for (const a of list) for (const plan of a.plans) for (const day of plan.days) {
    const items = [];
    for (const x of day.exercises) if (left.has(x.exerciseId)) { left.delete(x.exerciseId); items.push({ id: x.exerciseId }); }
    if (items.length) groups.push({ kind: 'day', area: a.name, plan, day, multi: a.plans.length > 1, items });
  }
  const alts = [];
  for (const a of list) for (const plan of a.plans) for (const day of plan.days) for (const x of day.exercises) {
    for (const q of x.alternatives || []) if (left.has(q.exerciseId)) { left.delete(q.exerciseId); alts.push({ id: q.exerciseId, replaces: x.exerciseId }); }
  }
  if (alts.length) groups.push({ kind: 'alt', items: alts });
  const rest = ids.filter((id) => left.has(id)).map((id) => ({ id }));
  if (rest.length) groups.push({ kind: 'none', items: rest });
  return groups;
}

/** Days before a package's endDate from which the app reminds to ask for the next one. */
export const REMIND_DAYS = 3;

/** Days after which the app reminds of a backup (when there is something new) and of measuring. */
export const BACKUP_DAYS = 7;
export const BACKUP_SESSIONS = 4;
export const MEASURE_DAYS = 7;
/** What came in since the last backup, if it is time for the next one; otherwise null. */
export function backupDue(state, lastAt, today = localDate()) {
  const after = (t) => !lastAt || ms(t) > ms(lastAt);
  const changed = (x) => !!x.editedAt && after(x.editedAt);
  const sessions = Object.values(state.sessions).filter((s) => s.source === 'app' && (after(s.startedAt) || changed(s)));
  const foodLog = sortedFood(state).filter((f) => after(f.at) || changed(f));
  // a measurement has no time of day: one from the day of the backup counts, rather once too often than lost
  const measurements = sortedMeasurements(state).filter((m) => !lastAt || m.date >= dateOf(lastAt) || changed(m));
  if (!sessions.length && !foodLog.length && !measurements.length) return null;
  if (lastAt && sessions.length < BACKUP_SESSIONS && dayDiff(dateOf(lastAt), today) < BACKUP_DAYS) return null;
  return { sessions, foodLog, measurements };
}
/** Days since the last measurement once it is time for the next one, else 0. Without any measurement the app does not ask. */
export function measureDue(state, today = localDate()) {
  const last = sortedMeasurements(state).at(-1);
  const days = last ? dayDiff(last.date, today) : 0;
  return days >= MEASURE_DAYS ? days : 0;
}
/**
 * Packages that run out soon or have run out: the newest package of each area with an endDate
 * at most REMIND_DAYS away. A newer package in the same area ends the reminder.
 * [{ area, plan, daysLeft }] (daysLeft < 0: over).
 */
export function packageReminders(state, today = localDate()) {
  const out = [];
  for (const a of areas(state)) {
    const plan = a.plans[0];
    if (!plan.endDate) continue;
    const daysLeft = dayDiff(today, plan.endDate);
    if (daysLeft <= REMIND_DAYS) out.push({ area: a.name, plan, daysLeft });
  }
  return out;
}

/** Whole days from date a to date b (JJJJ-MM-TT). */
export function dayDiff(a, b) {
  const u = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((u(b) - u(a)) / 86400000);
}

// ---------- personal bests ----------

/** Best set of a list: highest weight, at the same weight most reps (or seconds). Cardio and empty → null. */
export function bestSet(sets) {
  let best = null;
  for (const s of sets || []) {
    if (isCardio(s)) continue;
    if (!best || beats(s, best)) best = s;
  }
  return best ? setOf(best) : null;
}
export const beats = (a, b) => (a.weightKg ?? 0) > (b.weightKg ?? 0) || ((a.weightKg ?? 0) === (b.weightKg ?? 0) && amountOf(a) > amountOf(b));

/**
 * Best set of an exercise over history entries ({ session, entry }), optionally only since a date:
 * { weightKg, reps, session } or null. like: only sets of the same kind and with the same band as this one.
 */
export function bestSince(hist, fromDate = null, like = null) {
  let best = null;
  for (const h of hist) {
    if (fromDate && dateOf(h.session.startedAt) < fromDate) continue;
    const b = bestSet(like ? h.entry.sets.filter((s) => sameForm(s, like) && s.band === like.band) : h.entry.sets);
    if (b && (!best || beats(b, best))) best = { ...b, session: h.session };
  }
  return best;
}

/**
 * New personal bests of a session, counted since its plan package started (after a break the old
 * values would otherwise all count as records). The first training of an exercise in a package only
 * sets the baseline. [{ exerciseId, name, weightKg, reps, before: { weightKg, reps } }]
 */
export function personalBests(state, session, sessionsDesc) {
  const plan = state.plans[session.planId];
  if (!plan) return [];
  const earlier = sessionsDesc.filter((s) => s.id !== session.id && ms(s.startedAt) < ms(session.startedAt));
  const out = [];
  for (const x of session.exercises) {
    const now = bestSet(x.sets);
    if (!now) continue;
    const before = bestSince(exerciseHistory(earlier, x.exerciseId), plan.startDate, now);
    if (before && beats(now, before)) out.push({ exerciseId: x.exerciseId, name: x.name, ...now, before: setOf(before) });
  }
  return out;
}

/**
 * The main area: Gym, or the first area if there is none called Gym. Only it has a weekly goal and
 * a streak and is suggested as next; training in all other areas (e.g. rowing at home) is optional.
 */
export function streakArea(list) {
  return list.find((a) => a.name === 'Gym') || list[0] || null;
}

/** Sessions that count for an area. */
export const areaSessions = (state, sessions, name) => sessions.filter((s) => sessionArea(state, s) === name);

/** What to train next: the suggested day of the main area's newest package; done: its weekly goal is reached. */
export function nextUp(state, sessionsDesc, today = localDate()) {
  const a = streakArea(areas(state));
  if (!a) return null;
  const { count } = weeks(goalSessions(state, sessionsDesc, a.name), 1, today)[0];
  const plan = a.plans[0];
  return { area: a.name, plan, dayId: suggestedDayId(plan, sessionsDesc), count, goal: a.goal, done: count >= a.goal };
}

// ---------- next training date ----------

/** Suggested training days: Tuesday and Friday (0 = Sunday). Only a suggestion, any other day can be picked. */
const SUGGEST_DAYS = [2, 5];
export function nextDates(today = localDate(), n = 2) {
  const out = [];
  for (let d = addDays(today, 1); out.length < n; d = addDays(d, 1)) {
    const [y, m, dd] = d.split('-').map(Number);
    if (SUGGEST_DAYS.includes(new Date(y, m - 1, dd).getDay())) out.push(d);
  }
  return out;
}

/** Time to start with: the last training of the main area, rounded to half an hour. */
export function usualTime(sessionsDesc) {
  const s = sessionsDesc.find((q) => q.source === 'app');
  if (!s) return '17:00';
  const [h, m] = String(s.startedAt).slice(11, 16).split(':').map(Number);
  const t = Math.min(47, Math.round((h * 60 + m) / 30));
  return `${pad(Math.floor(t / 2))}:${t % 2 ? '30' : '00'}`;
}

/** The planned next training ({ date, time }) as long as its day is not over, otherwise null. */
export function plannedNext(state, today = localDate()) {
  const n = state.meta?.nextTraining;
  return n && n.date >= today ? n : null;
}

/** Local date and time as a timestamp with offset. */
export function timestampOf(date, time) {
  const [y, m, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  return localISO(new Date(y, m - 1, d, h, mi));
}

/** What an import would change, for the preview. */
export function planImport(state, data) {
  const exAdded = [];
  const exUpdated = [];
  for (const e of data.exercises) (state.exercises[e.id] ? exUpdated : exAdded).push(e);
  const plAdded = [];
  const plReplaced = [];
  for (const p of data.plans) (state.plans[p.id] ? plReplaced : plAdded).push(p);
  const seen = new Set(Object.keys(state.sessions));
  const seAdded = [];
  let seDupes = 0;
  for (const s of data.sessions) {
    if (seen.has(s.id)) seDupes++;
    else { seAdded.push(s); seen.add(s.id); }
  }
  const incoming = new Set(data.plans.map((p) => p.id));
  // only packages of the same area go to the archive: a new gym package leaves the cardio plan at home alone
  const inAreas = new Set(data.plans.map((p) => areaOf(withArea(state.plans[p.id], p))));
  const otherActive = activePlans(state).filter((p) => !incoming.has(p.id) && inAreas.has(areaOf(p)));
  // exercises of the incoming plans that already have history (in the app or in this file)
  const withHistory = new Set();
  const hasHist = new Set();
  for (const s of [...Object.values(state.sessions), ...seAdded]) for (const x of s.exercises) if (x.sets?.length) hasHist.add(x.exerciseId);
  for (const p of data.plans) for (const d of p.days) for (const x of d.exercises) if (hasHist.has(x.exerciseId)) withHistory.add(x.exerciseId);
  const targetChanges = plReplaced.reduce((n, p) => n + countTargetChanges(state.plans[p.id], p), 0);
  const images = data.exercises.filter((e) => e.image).length;
  const split = (key) => {
    const list = data[key] || [];
    const replaced = list.filter((x) => state[key]?.[x.id]).length;
    return { added: list.length - replaced, replaced };
  };
  const files = data.photoFiles || [];
  const photosOld = files.filter((p) => state.photos?.[photoId(p)]).length;
  return { food: split('foodLog'), measure: split('measurements'), photos: { added: files.length - photosOld, replaced: photosOld }, exAdded, exUpdated, plAdded, plReplaced, seAdded, seDupes, otherActive, withHistory: withHistory.size, targetChanges, images };
}

/** Applies an import to the in-memory state. Returns the records to persist. */
export function applyImport(state, data, { archiveOthers = false } = {}) {
  const out = { exercises: [], plans: [], sessions: [], foodLog: [], measurements: [] };
  // diary and measurements: an entry with a known id is replaced; what the coach sends needs no sending back
  for (const key of ['foodLog', 'measurements']) {
    if (!state[key]) state[key] = {};
    for (const x of data[key] || []) {
      const sharedAt = x.sharedAt || state[key][x.id]?.sharedAt || (data.source === 'fitnesscoach' ? localISO() : null);
      state[key][x.id] = sharedAt ? { ...x, sharedAt } : x;
      out[key].push(state[key][x.id]);
    }
  }
  for (const e of data.exercises) {
    const old = state.exercises[e.id];
    // the graphics catalog only brings pictures: known exercises keep their name, load, settings and note
    const rec = data.source === 'grafikkatalog' && old
      ? { ...old, ...(e.image ? { image: e.image } : {}), note: old.note || e.note || '' }
      : { ...(old || {}), ...e, aliases: e.aliases || [] };
    state.exercises[e.id] = rec;
    out.exercises.push(rec);
  }
  const preview = planImport(state, data);
  if (archiveOthers && data.plans.length) {
    for (const p of preview.otherActive) {
      const rec = { ...p, status: 'archived' };
      state.plans[p.id] = rec;
      out.plans.push(rec);
    }
  }
  for (const p of data.plans) {
    const old = state.plans[p.id];
    const rec = { ...(old ? markTargetChanges(old, withArea(old, p)) : p), status: p.status || 'active' };
    state.plans[p.id] = rec;
    out.plans.push(rec);
  }
  for (const s of preview.seAdded) {
    const rec = {
      ...s,
      exercises: s.exercises.map((x) => ({ ...x, name: x.name || state.exercises[x.exerciseId]?.name || x.exerciseId })),
    };
    state.sessions[s.id] = rec;
    out.sessions.push(rec);
  }
  return out;
}

// ---------- plan targets ----------

// ---------- what an import changes ----------

const CARDIO_FIELDS = CARDIO_KEYS.join(' ');
const KNOWN = Object.fromEntries(Object.entries({
  exercise: 'id name kind load perSide timed stepKg aliases setup note image',
  plan: 'id name createdAt startDate endDate status progression defaultRestSec area perWeek note days',
  day: 'id name exercises',
  entry: `exerciseId sets repsMin repsMax secMin secMax weightKg band restSec note warmup alternatives changedAt ${CARDIO_FIELDS}`,
  alt: `exerciseId sets repsMin repsMax secMin secMax weightKg band note ${CARDIO_FIELDS}`,
}).map(([k, v]) => [k, new Set(v.split(' '))]));
/** Fields of exercises and plans this app version does not know: they would be ignored without a word. */
export function unknownFields(data) {
  const out = new Set();
  const check = (o, kind) => { for (const k of Object.keys(o || {})) if (!KNOWN[kind].has(k)) out.add(k); };
  for (const e of data.exercises) check(e, 'exercise');
  for (const p of data.plans) {
    check(p, 'plan');
    for (const d of p.days) {
      check(d, 'day');
      for (const x of d.exercises) { check(x, 'entry'); for (const a of x.alternatives || []) check(a, 'alt'); }
    }
  }
  return [...out].sort();
}
const ENTRY_KEYS = ['weightKg', 'band', 'sets', 'repsMin', 'repsMax', 'secMin', 'secMax', ...CARDIO_KEYS, 'restSec', 'warmup'];
const HEAD_KEYS = ['name', 'startDate', 'endDate', 'perWeek', 'defaultRestSec', 'progression', 'note'];
const valueOf = (o, k) => (o?.[k] === '' || o?.[k] === false ? null : o?.[k] ?? null);
const diffOf = (a, b, keys) => keys.map((k) => ({ k, from: valueOf(a, k), to: valueOf(b, k) })).filter((c) => c.from !== c.to);
const altKey = (x) => JSON.stringify((x.alternatives || []).map((a) => [a.exerciseId, a.weightKg ?? null, a.minutes ?? null, a.sets ?? null, a.repsMin ?? null, a.repsMax ?? null, a.secMin ?? null, a.secMax ?? null, a.band ?? null, a.note || '']));
/**
 * What each incoming plan package changes, for the preview. A known package is compared with itself, a new one
 * with the active packages of its area, which it usually takes over from. compared: false = nothing to compare with.
 */
export function planChanges(state, data) {
  const { otherActive } = planImport(state, data);
  const incoming = Object.fromEntries(data.exercises.map((e) => [e.id, e]));
  const sess = sortedSessions(state);
  const nameOf = (id) => incoming[id]?.name || state.exercises[id]?.name || id;
  return data.plans.map((raw) => {
    const old = state.plans[raw.id];
    const p = withArea(old, raw);
    const bases = old ? [old] : otherActive.filter((q) => areaOf(q) === areaOf(p));
    const before = bases.flatMap((b) => b.days.flatMap((day) => day.exercises.map((x) => ({ day, x }))));
    const here = new Set(p.days.flatMap((d) => d.exercises.map((x) => x.exerciseId)));
    return {
      id: p.id,
      compared: before.length > 0,
      // a new package has its own name, start and note, shown anyway
      head: old ? diffOf(old, p, HEAD_KEYS) : [...diffOf({}, p, ['endDate']), ...(bases[0] ? diffOf(bases[0], p, ['defaultRestSec', 'progression']) : [])],
      days: p.days.map((d) => {
        const items = d.exercises.map((x) => {
          const id = x.exerciseId;
          const hit = before.find((q) => q.day.id === d.id && q.x.exerciseId === id) || before.find((q) => q.x.exerciseId === id);
          const done = exerciseHistory(sess, id)[0];
          const lastKg = x.weightKg != null ? topKg(done?.entry.sets || []) : null;
          const item = { exerciseId: id, name: nameOf(id), target: targetOf(x), isNew: !hit, fields: hit ? diffOf(hit.x, x, ENTRY_KEYS) : [] };
          // weights Ben changed while training are not in the old plan
          if (lastKg != null && lastKg !== x.weightKg && lastKg !== hit?.x.weightKg) item.last = { weightKg: lastKg, at: done.session.startedAt };
          if ((hit?.x.note || '') !== (x.note || '')) item.note = x.note || '';
          if (hit && hit.day.id !== d.id) item.movedFrom = hit.day.name;
          if (hit && altKey(hit.x) !== altKey(x)) item.alternatives = (x.alternatives || []).map((a) => nameOf(a.exerciseId));
          if (hit && incoming[id]?.perSide != null && !!incoming[id].perSide !== !!state.exercises[id]?.perSide) item.perSide = incoming[id].perSide;
          return item;
        });
        const changed = items.filter((i) => i.isNew || i.fields.length || ['note', 'movedFrom', 'alternatives', 'perSide'].some((k) => k in i));
        return { name: d.name, items: changed, same: items.length - changed.length };
      }),
      removed: [...new Set(before.map((q) => q.x.exerciseId))].filter((id) => !here.has(id)).map(nameOf),
    };
  });
}

/** Ben's note from the last time this exercise was on (also when it was skipped with a reason), else null. */
export function lastNote(sessionsDesc, exerciseId) {
  for (const s of sessionsDesc) {
    const x = s.exercises.find((q) => q.exerciseId === exerciseId && (q.sets?.length || q.note?.trim()));
    if (x) return x.note?.trim() ? { text: x.note.trim(), at: s.startedAt } : null;
  }
  return null;
}

const TARGET_KEYS = ['weightKg', 'repsMin', 'repsMax', 'secMin', 'secMax', 'band', ...CARDIO_KEYS];
export const targetDiffers = (a, b) => TARGET_KEYS.some((k) => a[k] !== b[k]);

/**
 * Returns newPlan with changedAt set on every exercise whose target (weight or rep range)
 * differs from the same exercise on the same day of oldPlan. Unchanged exercises keep their
 * previous changedAt. Exercises new to a day get no changedAt.
 */
export function markTargetChanges(oldPlan, newPlan, now = localISO()) {
  return {
    ...newPlan,
    days: newPlan.days.map((d) => {
      const od = oldPlan.days.find((q) => q.id === d.id);
      return {
        ...d,
        exercises: d.exercises.map((x) => {
          const ox = od?.exercises.find((q) => q.exerciseId === x.exerciseId);
          const y = { ...x };
          delete y.changedAt;
          if (ox && targetDiffers(ox, x)) y.changedAt = now;
          else if (ox?.changedAt) y.changedAt = ox.changedAt;
          else if (!ox && x.changedAt) y.changedAt = x.changedAt;
          return y;
        }),
      };
    }),
  };
}

/** Counts exercises whose target differs between two versions of a plan (for the import preview). */
export function countTargetChanges(oldPlan, newPlan) {
  let n = 0;
  for (const d of newPlan.days) {
    const od = oldPlan.days.find((q) => q.id === d.id);
    for (const x of d.exercises) {
      const ox = od?.exercises.find((q) => q.exerciseId === x.exerciseId);
      if (ox && targetDiffers(ox, x)) n++;
    }
  }
  return n;
}

// ---------- history and suggestions ----------

export const sortedSessions = (state) => Object.values(state.sessions).sort((a, b) => ms(b.startedAt) - ms(a.startedAt));

/** All entries of one exercise, newest first: [{ session, entry }]. */
export function exerciseHistory(sessionsDesc, exerciseId) {
  const out = [];
  for (const s of sessionsDesc) {
    for (const x of s.exercises) if (x.exerciseId === exerciseId && x.sets?.length) out.push({ session: s, entry: x });
  }
  return out;
}

/** Most recent session of a plan day; falls back to the same day name in another plan package. */
export function lastDaySession(plan, day, sessionsDesc) {
  return sessionsDesc.find((s) => s.planId === plan.id && s.dayId === day.id)
    || sessionsDesc.find((s) => s.source === 'app' && s.dayName === day.name)
    || null;
}

/** The day that would come next in rotation (only a suggestion). */
export function suggestedDayId(plan, sessionsDesc) {
  const names = new Set(plan.days.map((d) => d.name));
  const last = sessionsDesc.find((s) => s.planId === plan.id && plan.days.some((d) => d.id === s.dayId))
    || sessionsDesc.find((s) => s.source === 'app' && names.has(s.dayName));
  if (!last) return plan.days[0].id;
  const i = last.planId === plan.id ? plan.days.findIndex((d) => d.id === last.dayId) : plan.days.findIndex((d) => d.name === last.dayName);
  return plan.days[(i + 1) % plan.days.length].id;
}

/**
 * Latest entry that counts for pre-filling: trained since the plan started and, if the target
 * was changed (target.changedAt), after that change. Otherwise the plan values apply.
 */
function sincePlanStart(plan, hist, target = {}) {
  const h = hist.find((e) => dateOf(e.session.startedAt) >= plan.startDate) || null;
  if (h && target.changedAt && ms(h.session.startedAt) < ms(target.changedAt)) return null;
  return h;
}

/** Pre-filled sets: last values since the plan started, otherwise the plan target. */
export function prefillSets(target, plan, hist, perSide = false) {
  let since = sincePlanStart(plan, hist, target);
  // last time logged in another form (e.g. treadmill as reps before cardio fields existed): use the plan
  if (since && !since.entry.sets.every((s) => sameForm(s, target))) since = null;
  if (isCardio(target)) {
    const src = since ? since.entry.sets[0] : target;
    const row = {};
    for (const k of cardioKeysOf(target)) row[k] = src[k] ?? target[k] ?? 0;
    return [row];
  }
  const rows = [];
  for (let i = 0; i < target.sets; i++) {
    if (since) {
      const s = since.entry.sets[Math.min(i, since.entry.sets.length - 1)];
      rows.push(setOf(s, perSide));
    } else {
      rows.push(firstSet(target, perSide));
    }
  }
  return rows;
}

/**
 * Easy restart after a break (the coach's rule): more than 10 days without strength training in the gym, then every
 * training day once with 85 % of the weight and 2 sets.
 */
export const EASE = { days: 10, factor: 0.85, sets: 2 };
/**
 * Offer for this plan day, or null: { days, lastAt, later }. later: the break is over, but this day comes for
 * the first time since; only asked if Ben restarted easily. Not for a package that starts after the last
 * training before the break: its weights are made for now, cutting them again would be too little.
 * Training without machines in between does not keep up the weights, so only Gym counts.
 */
export function easeOffer(state, plan, dayId, today = localDate()) {
  if (areaOf(plan) !== GYM) return null;
  const list = areaSessions(state, sortedSessions(state), GYM).filter((s) => s.exercises.some((x) => strengthSets(x.sets)));
  let next = today;
  const i = list.findIndex((s) => { const gap = dayDiff(dateOf(s.startedAt), next); next = dateOf(s.startedAt); return gap > EASE.days; });
  if (i < 0) return null;
  const last = list[i];
  const since = list.slice(0, i);
  if (since.length && (!since.some((s) => s.reentry) || since.some((s) => s.planId === plan.id && s.dayId === dayId))) return null;
  if (plan.startDate > dateOf(last.startedAt)) return null;
  const day = plan.days.find((d) => d.id === dayId);
  if (!day?.exercises.some((x) => x.weightKg != null && easeApplies(x, last.startedAt))) return null;
  return { days: dayDiff(dateOf(last.startedAt), since.length ? dateOf(since.at(-1).startedAt) : today), lastAt: last.startedAt, later: since.length > 0 };
}
/**
 * Trainings the easy weights are taken from: the normal ones before the break, so nothing is cut twice.
 * null: trained normally since the break, so no need to go lighter again.
 */
export function easeHistory(hist, lastAt) {
  const after = (h) => ms(h.session.startedAt) > ms(lastAt);
  if (hist.some((h) => after(h) && !h.session.reentry)) return null;
  return hist.filter((h) => !h.session.reentry);
}
/** A target changed during the break is already meant for now. */
export const easeApplies = (target, lastAt) => !(target.changedAt && ms(target.changedAt) > ms(lastAt));
/** About 85 % in whole steps from the weight itself, so it stays one the machine has (31 kg → 26 kg). */
export function easeWeight(weightKg, step = DEFAULT_STEP) {
  const steps = Math.round((weightKg * (1 - EASE.factor)) / step);
  const w = roundKg(weightKg - steps * step);
  return w > 0 ? w : weightKg;
}
export const easeRows = (rows, step) => rows.slice(0, EASE.sets).map((r) => (r.weightKg == null ? r : { ...r, weightKg: easeWeight(r.weightKg, step) }));
/** After an easy restart: the weight from before the break, offered at the next training. */
export function backHint(target, plan, hist) {
  if (isCardio(target) || isTimed(target) || target.weightKg == null) return null;
  const top = (h) => topKg(h.entry.sets) ?? 0;
  const last = sincePlanStart(plan, hist, target);
  if (!last?.session.reentry) return null;
  const before = sincePlanStart(plan, hist.filter((h) => !h.session.reentry), target);
  if (!before || !(top(before) > top(last))) return null;
  return { fromKg: top(last), toKg: top(before), reps: target.repsMin, repsMax: target.repsMax, back: true };
}

/**
 * Double progression: all target sets reached the upper end last time → suggest +step. Without a weight
 * ({ variant: true }) only a note that a harder variant is due; which one, the coach says in the next plan.
 */
export function progressionHint(target, plan, hist, step = DEFAULT_STEP) {
  if (plan.progression !== 'double' || isCardio(target)) return null;
  const since = sincePlanStart(plan, hist, target);
  if (!since) return null;
  const sets = since.entry.sets;
  if (!sets.every((s) => sameForm(s, target))) return null;
  if (sets.length < target.sets) return null;
  const first = sets.slice(0, target.sets);
  const timed = isTimed(target);
  const max = timed ? target.secMax : target.repsMax;
  if (!first.every((s) => amountOf(s) >= max)) return null;
  const unit = timed ? { seconds: target.secMin, secMax: max } : { reps: target.repsMin, repsMax: max };
  if (target.weightKg == null) return { variant: true, ...unit };
  const from = topKg(first);
  return { fromKg: from, toKg: roundKg(from + step), ...unit };
}

/**
 * Offer to add weight for the remaining sets: the last done working set was rated "locker" and the
 * selected open set is not heavier yet. Null for warm-ups, cardio and sets without extra weight.
 */
export function raiseOffer(rows, sel, step = DEFAULT_STEP) {
  const r = rows[sel];
  if (!r || r.done || r.warm || isCardio(r)) return null;
  const prev = rows.slice(0, sel).filter((q) => q.done && !q.warm).pop();
  if (prev?.effort !== 'easy' || !prev.weightKg || r.weightKg > prev.weightKg) return null;
  return { fromKg: prev.weightKg, toKg: roundKg(prev.weightKg + step) };
}

/**
 * Where "Weiter" leads: the next open exercise after the current one, then the ones left out before.
 * Cardio at the very end of the plan stays the finish: it comes last, after all open exercises.
 * list: [{ open, cardio }]; returns an index or -1 when nothing else is open.
 */
export function nextOpen(list, cur) {
  let tail = list.length; // start of the cardio block at the end
  while (tail > 0 && list[tail - 1].cardio) tail--;
  const order = list.map((_, i) => i).filter((i) => i !== cur && list[i].open);
  const rank = (i) => (i >= tail ? 2 : 0) + (i < cur ? 1 : 0);
  return order.sort((a, b) => rank(a) - rank(b) || a - b)[0] ?? -1;
}

// ---------- weeks and streak ----------

export const DEFAULT_PER_WEEK = 2;

/** Monday of the week a date (JJJJ-MM-TT) falls in. */
export function weekStart(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const wd = new Date(y, m - 1, d).getDay();
  return addDays(dateStr, -((wd + 6) % 7));
}

/** Trainings per week the active plans aim for (the highest perWeek, default 2). */
export function weeklyGoal(state) {
  return goalOf(activePlans(state));
}

/** Trained dates per week (Monday → Set of dates). */
function trainedByWeek(sessions) {
  const map = new Map();
  for (const s of sessions) {
    const d = dateOf(s.startedAt);
    const w = weekStart(d);
    if (!map.has(w)) map.set(w, { count: 0, days: new Set() });
    const e = map.get(w);
    e.count++;
    e.days.add(d);
  }
  return map;
}

/** The last n weeks, newest first: [{ start, count, days: [dates] }]. */
export function weeks(sessions, n = 8, today = localDate()) {
  const map = trainedByWeek(sessions);
  const cur = weekStart(today);
  return Array.from({ length: n }, (_, i) => {
    const start = addDays(cur, -7 * i);
    const e = map.get(start);
    return { start, count: e?.count || 0, days: e ? [...e.days].sort() : [] };
  });
}

/**
 * Weeks in a row that reached the goal. The running week only adds to the streak once its goal
 * is reached; until it is over it never breaks the streak.
 */
export function streak(sessions, goal, today = localDate()) {
  const map = trainedByWeek(sessions);
  const cur = weekStart(today);
  const thisWeek = map.get(cur)?.count || 0;
  let n = 0;
  for (let w = addDays(cur, -7); (map.get(w)?.count || 0) >= goal; w = addDays(w, -7)) n++;
  const done = thisWeek >= goal;
  return { weeks: n + (done ? 1 : 0), thisWeek, done };
}

// ---------- summary of a plan package ----------

/** Nearest of some dated points to a date, the earlier one if two are equally close. */
const nearest = (list, date) => list.reduce((b, p) => (!b || Math.abs(dayDiff(p.date, date)) < Math.abs(dayDiff(b.date, date)) ? p : b), null);

/**
 * What a package brought, also as an interim result while it runs. Easy restarts count as trainings but not for
 * the weights (the coach's rule). Body fat as the average of 4 weeks, single values jump too much.
 * { done, from, to, trainings, easy, weeks: { reached, total, goal } | null, lifts, cardio, open, body }
 */
export function planSummary(state, plan, today = localDate()) {
  const all = sortedSessions(state).reverse();
  const own = all.filter((s) => s.planId === plan.id && s.exercises.some((x) => x.sets?.length));
  const days = own.map((s) => dateOf(s.startedAt));
  const lastDay = days.at(-1) || null;
  const over = !!plan.endDate && plan.endDate < today;
  const done = over || plan.status === 'archived';
  const from = days[0] && days[0] < plan.startDate ? days[0] : plan.startDate;
  const end = over ? (lastDay > plan.endDate ? lastDay : plan.endDate) : done ? lastDay || from : today;
  const to = end < from ? from : end;

  // only the main area has a weekly goal
  const area = areaOf(plan);
  let wk = null;
  if (area === (streakArea(areas(state))?.name || 'Gym') || area === 'Gym') {
    const goal = goalOf([plan]);
    const map = trainedByWeek(goalSessions(state, all, area));
    const cur = weekStart(today);
    // a week belongs to the package that holds its Thursday, so most of its days
    let w = weekStart(from);
    if (addDays(w, 3) < from) w = addDays(w, 7);
    let last = weekStart(to);
    if (over && addDays(last, 3) > to) last = addDays(last, -7);
    wk = { reached: 0, total: 0, goal };
    for (; w <= last; w = addDays(w, 7)) {
      const ok = (map.get(w)?.count || 0) >= goal;
      if (w >= cur && !ok) continue; // the running week is not lost yet
      wk.total++;
      if (ok) wk.reached++;
    }
  }

  const order = [...new Set([...plan.days.flatMap((d) => d.exercises.map((x) => x.exerciseId)), ...own.flatMap((s) => s.exercises.map((x) => x.exerciseId))])];
  const name = (id) => state.exercises[id]?.name || own.flatMap((s) => s.exercises).find((x) => x.exerciseId === id)?.name || id;
  const lifts = [];
  const cardio = [];
  const open = [];
  for (const id of order) {
    const entries = own.flatMap((s) => s.exercises.filter((x) => x.exerciseId === id && x.sets?.length).map((x) => ({ s, x })));
    const runs = entries.map(({ x }) => x.sets.find(isCardio)).filter(Boolean);
    const bests = entries.filter(({ s }) => !s.reentry).map(({ x }) => bestSet(x.sets)).filter(Boolean);
    if (runs.length) cardio.push({ exerciseId: id, name: name(id), n: runs.length, from: runs[0], to: runs.at(-1) });
    if (bests.length) {
      const [a, b] = [bests[0], bests.at(-1)];
      lifts.push({ exerciseId: id, name: name(id), n: bests.length, from: a, to: b, trend: bests.length < 2 ? null : !sameForm(a, b) || a.band !== b.band ? 'other' : beats(b, a) ? 'up' : beats(a, b) ? 'down' : 'same' });
    }
    if (!runs.length && !bests.length) open.push(name(id));
  }

  const body = MEASURE_KEYS.map((key) => {
    const pts = measureSeries(state, key).filter((p) => p.date >= addDays(from, -7) && p.date <= addDays(to, done ? 7 : 0));
    const a = nearest(pts, from);
    const b = nearest(pts.filter((p) => a && p.date > a.date), to);
    const v = (p) => (p ? { date: p.date, value: key === 'bodyFatPct' ? p.avg : p.value } : null);
    return a ? { key, from: v(a), to: v(b) } : null;
  }).filter(Boolean);

  return { done, from, to, trainings: own.length, easy: own.filter((s) => s.reentry).length, weeks: wk, lifts, cardio, open, body };
}

// ---------- sessions ----------

export function newSessionId(state, d = new Date()) {
  const base = `s-${localDate(d)}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  let id = base;
  for (let n = 2; state.sessions[id]; n++) id = `${base}-${n}`;
  return id;
}

/** Turns the in-progress training into a session record (only done sets; exercises without any count as left out). */
export function finishSession(active, endedAt = localISO()) {
  return {
    id: active.id,
    source: 'app',
    planId: active.planId,
    dayId: active.dayId,
    dayName: active.dayName,
    startedAt: active.startedAt,
    endedAt,
    note: active.note || '',
    ...(active.short ? { short: true } : {}),
    ...(active.ease ? { reentry: true } : {}),
    ...(active.soreness != null ? { soreness: active.soreness } : {}),
    ...(active.energy != null ? { energy: active.energy } : {}),
    exercises: active.exercises
      .map((x) => {
        const warm = x.rows.filter((r) => r.done && r.warm).map((r) => {
          const s = { weightKg: r.weightKg, reps: r.reps };
          if (r.at) s.at = r.at;
          return s;
        });
        const sets = x.rows.filter((r) => r.done && !r.warm).map((r) => {
          const s = isCardio(r) ? cardioPart(r) : { ...setOf(r), ...sidesOf(r) };
          if (r.effort) s.effort = r.effort;
          if (r.at) s.at = r.at;
          return s;
        });
        const e = { exerciseId: x.exerciseId, name: x.name, target: x.target, sets, note: x.note || '' };
        if (warm.length) e.warmupSets = warm;
        if (x.replaces) e.replaces = x.replaces;
        if (!sets.length) e.skipped = true;
        return e;
      }),
  };
}

// ---------- editing a past training ----------

/**
 * Exercises that can be added to a past training: those of its plan day that are missing, substitutes
 * of that day, and everything else in the catalog.
 */
export function addableExercises(state, session) {
  const has = new Set(session.exercises.map((x) => x.exerciseId));
  const day = state.plans[session.planId]?.days.find((d) => d.id === session.dayId);
  const plan = [];
  const subs = [];
  const seen = new Set(has);
  const replaced = new Set(session.exercises.map((x) => x.replaces).filter(Boolean)); // done as a substitute, so not missing
  for (const x of day?.exercises || []) if (!seen.has(x.exerciseId) && !replaced.has(x.exerciseId)) { seen.add(x.exerciseId); plan.push({ exerciseId: x.exerciseId, target: targetOf(x) }); }
  for (const x of day?.exercises || []) for (const a of x.alternatives || []) {
    if (seen.has(a.exerciseId)) continue;
    seen.add(a.exerciseId);
    subs.push({ exerciseId: a.exerciseId, target: altTarget(x, a, state.exercises[a.exerciseId]), replaces: x.exerciseId });
  }
  const other = Object.values(state.exercises).filter((e) => !seen.has(e.id)).map((e) => ({ exerciseId: e.id, target: null }));
  return { plan, subs, other };
}

/** Sets to start with when an exercise without sets is filled in later: as pre-filled in a training, all target sets. */
export function setsToAdd(state, session, { exerciseId, target }) {
  const hist = exerciseHistory(sortedSessions(state).filter((s) => ms(s.startedAt) < ms(session.startedAt)), exerciseId);
  const perSide = !!state.exercises[exerciseId]?.perSide;
  if (target) return prefillSets(target, state.plans[session.planId] || { startDate: '0000-01-01' }, hist, perSide);
  if (hist.length) return hist[0].entry.sets.map(({ effort, at, ...s }) => (isCardio(s) ? s : setOf(s, perSide)));
  const e = state.exercises[exerciseId];
  return [e?.kind === 'cardio' ? { minutes: 10 } : setOf({ ...(isFree(e) ? {} : { weightKg: 0 }), ...(e?.timed ? { seconds: 30 } : { reps: 10 }) }, perSide)];
}

/**
 * The session record after editing: exercises without sets count as left out (or vanish when they were
 * not planned), and the training counts as not sent yet, so the coach gets the corrected version.
 */
export function editedSession(old, draft, now = localISO()) {
  const { sharedAt, ...rest } = old;
  return {
    ...rest,
    note: (draft.note || '').trim(),
    editedAt: now,
    exercises: draft.exercises
      .filter((x) => x.sets.length || x.target || x.note)
      .map(({ skipped, ...x }) => ({ ...x, ...(x.sets.length ? {} : { skipped: true }) })),
  };
}

/** Number of strength sets (cardio entries are not sets). */
export const strengthSets = (sets) => sets.filter((s) => !isCardio(s)).length;

/** Numbers for the finish screen. */
export function sessionSummary(session, previousSessionsDesc) {
  let sets = 0;
  let hard = 0;
  const increases = [];
  for (const x of session.exercises) {
    sets += strengthSets(x.sets);
    hard += x.sets.filter((s) => s.effort === 'hard').length;
    if (!x.sets.length || x.sets.some(isCardio)) continue;
    const prev = exerciseHistory(previousSessionsDesc.filter((s) => s.id !== session.id && !s.reentry && ms(s.startedAt) < ms(session.startedAt)), x.exerciseId)[0];
    if (!prev || prev.entry.sets.some(isCardio)) continue;
    const before = topKg(prev.entry.sets);
    const now = topKg(x.sets);
    if (before != null && now > before) increases.push({ name: x.name, from: before, to: now });
  }
  const minutes = session.endedAt ? Math.max(1, Math.round((ms(session.endedAt) - ms(session.startedAt)) / 60000)) : null;
  return { sets, hard, increases, minutes, skipped: session.exercises.filter((x) => x.skipped).map((x) => x.name) };
}

// ---------- food diary ----------

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snack', 'drink'];
export const MEAL_LABEL = { breakfast: 'Frühstück', lunch: 'Mittag', dinner: 'Abend', snack: 'Snack', drink: 'Getränk' };
/** When a meal normally happens (from, to), and the time to suggest without any entries yet. */
const MEAL_TIMES = {
  breakfast: { from: '05:00', to: '10:59', usual: '08:00' },
  lunch: { from: '11:00', to: '14:59', usual: '12:30' },
  dinner: { from: '17:00', to: '21:59', usual: '19:00' },
  snack: { usual: '15:30' },
  drink: { usual: '10:00' },
};
const inMealTime = (type, time) => { const m = MEAL_TIMES[type]; return !m.from || (time >= m.from && time <= m.to); };

export const sortedFood = (state) => Object.values(state.foodLog || {}).sort((a, b) => ms(a.at) - ms(b.at));
export const foodOfDay = (state, date) => sortedFood(state).filter((f) => dateOf(f.at) === date);

/** The meal that fits a time of day: "12:40" → lunch; between the meals it is a snack. */
export const mealAt = (time) => ['breakfast', 'lunch', 'dinner'].find((t) => inMealTime(t, time)) || 'snack';

/** For a past day: the first main meal without an entry, otherwise a snack. */
export function missingMeal(state, date) {
  const had = new Set(foodOfDay(state, date).map((f) => f.type));
  return ['breakfast', 'lunch', 'dinner'].find((t) => !had.has(t)) || 'snack';
}

/** Usual time of a meal: the middle of the last entries, in steps of 5 minutes. */
export function usualMealTime(state, type) {
  const mins = sortedFood(state).filter((f) => f.type === type).slice(-9)
    .map((f) => Number(f.at.slice(11, 13)) * 60 + Number(f.at.slice(14, 16))).sort((a, b) => a - b);
  if (mins.length < 3) return MEAL_TIMES[type].usual;
  const m = Math.min(1435, Math.round(mins[Math.floor(mins.length / 2)] / 5) * 5);
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/** Time to suggest for an entry: now if that fits the meal, otherwise (adding later) its usual time. */
export function suggestMealTime(state, type, date, today, now) {
  if (date !== today) return usualMealTime(state, type);
  if (inMealTime(type, now)) return now;
  const t = usualMealTime(state, type);
  return t < now ? t : now;
}

/** Texts used most for this meal, newest first among equals. */
export function frequentFood(state, type, n = 4) {
  const seen = new Map();
  sortedFood(state).filter((f) => f.type === type).slice(-120).forEach((f, i) => {
    const k = f.text.trim().toLowerCase();
    seen.set(k, { text: f.text.trim(), n: (seen.get(k)?.n || 0) + 1, i });
  });
  return [...seen.values()].sort((a, b) => b.n - a.n || b.i - a.i).slice(0, n).map((x) => x.text);
}

const freeId = (records, base) => {
  let id = base;
  for (let n = 2; records?.[id]; n++) id = `${base}-${n}`;
  return id;
};

/** A changed record keeps its id and counts as new for the coach. */
const changed = (old, values, now) => {
  const { sharedAt, ...rest } = old;
  return { ...rest, ...values, editedAt: now };
};

/** Builds a diary entry from the form ({ type, text, date, time }); with old it is an edit. */
export function foodEntry(state, d, old = null, now = localISO()) {
  const v = { at: timestampOf(d.date, d.time), type: d.type, text: d.text.trim() };
  return old ? changed(old, v, now) : { id: freeId(state.foodLog, `f-${d.date}-${d.time.replace(':', '')}`), ...v };
}

// ---------- body measurements ----------

export const MEASURE_KEYS = ['waistCm', 'weightKg', 'bodyFatPct'];
export const sortedMeasurements = (state) => Object.values(state.measurements || {}).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

/** Builds a measurement from the form ({ date, waistCm, weightKg, bodyFatPct, note }); empty values are left out. */
export function measurement(state, d, old = null, now = localISO()) {
  const v = { date: d.date };
  for (const k of MEASURE_KEYS) if (d[k] != null) v[k] = d[k];
  if (d.note?.trim()) v.note = d.note.trim();
  if (!old) return { id: freeId(state.measurements, `m-${d.date}`), ...v };
  const rest = { ...old };
  for (const k of [...MEASURE_KEYS, 'note']) delete rest[k];
  return changed(rest, v, now);
}

/** Points of one value for the chart (oldest first), each with the average of the 4 weeks up to it. */
export function measureSeries(state, key) {
  const list = sortedMeasurements(state).filter((m) => m[key] != null);
  return list.map((m) => {
    const from = addDays(m.date, -27);
    const win = list.filter((x) => x.date >= from && x.date <= m.date);
    return { date: m.date, value: m[key], avg: Math.round((win.reduce((a, x) => a + x[key], 0) / win.length) * 10) / 10 };
  });
}

// ---------- progress photos ----------

export const PHOTO_VIEWS = ['front', 'side'];
export const PHOTO_LABEL = { front: 'Vorne', side: 'Seitlich' };
/** Weeks between two photo days; the next one is always a Monday, Ben's measuring day. */
export const PHOTO_WEEKS = 4;
/** Longest picture accepted from a photo backup (characters); the app's own copies have about 250,000. */
const PHOTO_MAX = 4000000;
/** A value belongs to a photo when it was measured at most this many days before or after. */
const PHOTO_NEAR = 7;

/** One photo per day and view, so both make the id. */
export const photoId = ({ date, view }) => `p-${date}-${view}`;
export const sortedPhotos = (state, view = null) => Object.values(state.photos || {}).filter((p) => !view || p.view === view)
  .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : PHOTO_VIEWS.indexOf(a.view) - PHOTO_VIEWS.indexOf(b.view)));
/** Photo days for the coach, without the pictures: [{ date, views }]. */
export function photoDays(state, from = null) {
  const days = {};
  for (const p of sortedPhotos(state)) if (!from || p.date >= from) (days[p.date] ||= []).push(p.view);
  return Object.entries(days).map(([date, views]) => ({ date, views }));
}
/** The Monday closest to four weeks after the last photos; null without any photo. */
export function nextPhotoDate(state) {
  const last = sortedPhotos(state).at(-1);
  if (!last) return null;
  const d = addDays(last.date, PHOTO_WEEKS * 7);
  const off = dayDiff(weekStart(d), d); // 0 = Monday
  return addDays(d, off <= 3 ? -off : 7 - off);
}
export const photosDue = (state, today = localDate()) => { const d = nextPhotoDate(state); return !!d && today >= d; };
/** Photos that are not in a photo backup yet. */
export const photosUnsaved = (state, savedAt) => sortedPhotos(state).filter((p) => !savedAt || ms(p.addedAt) > ms(savedAt)).length;

/** Two photos side by side: waist and weight measured around each day, time and trainings in between. */
export function comparePhotos(state, a, b) {
  const near = (date, key) => {
    const gap = (m) => Math.abs(dayDiff(m.date, date));
    const list = sortedMeasurements(state).filter((m) => m[key] != null && gap(m) <= PHOTO_NEAR).sort((x, y) => gap(x) - gap(y));
    return list[0]?.[key] ?? null;
  };
  return {
    values: ['waistCm', 'weightKg'].map((key) => ({ key, from: near(a.date, key), to: near(b.date, key) })),
    days: dayDiff(a.date, b.date),
    sessions: Object.values(state.sessions).filter((s) => dateOf(s.startedAt) >= a.date && dateOf(s.startedAt) < b.date).length,
  };
}

// ---------- export ----------

/** App trainings the coach has not got yet (oldest first). */
export function unsharedSessions(state) {
  return Object.values(state.sessions).filter((s) => s.source === 'app' && !s.sharedAt).sort((a, b) => ms(a.startedAt) - ms(b.startedAt));
}

/** Marks records (trainings, or another store's) as sent to the coach; returns the changed ones. */
export function markShared(state, ids, at = localISO(), store = 'sessions') {
  const out = [];
  for (const id of ids) {
    const s = state[store][id];
    if (!s || s.sharedAt) continue;
    state[store][id] = { ...s, sharedAt: at };
    out.push(state[store][id]);
  }
  return out;
}

/** Is there anything for the coach in this export besides plans and exercises? */
/** How many trainings, diary entries and measurements the coach has not got yet. */
export const newsCount = (state) => unsharedSessions(state).length
  + [...Object.values(state.foodLog || {}), ...Object.values(state.measurements || {})].filter((x) => !x.sharedAt).length;
export const hasNews = (file) => [file.sessions, file.foodLog, file.measurements].some((l) => l?.length);

/**
 * Builds an export file.
 * opts.from: only trainings, diary entries and measurements on/after this date; opts.sessionIds: only
 * these trainings (no diary, no measurements); opts.unshared: only what the coach has not got yet, but
 * the diary always in whole days, as half a day looks like eating too little;
 * opts.day: only the diary of this day, sent or not; opts.full: everything (backup).
 */
export function buildExport(state, opts = {}) {
  let sessions = Object.values(state.sessions).sort((a, b) => ms(a.startedAt) - ms(b.startedAt));
  if (opts.day) sessions = [];
  else if (opts.unshared) sessions = unsharedSessions(state);
  else if (opts.sessionIds) sessions = sessions.filter((s) => opts.sessionIds.includes(s.id));
  else if (opts.from) sessions = sessions.filter((s) => dateOf(s.startedAt) >= opts.from);
  const pick = (list, day) => (opts.day ? list.filter((x) => day(x) === opts.day) : opts.sessionIds ? [] : opts.unshared ? list.filter((x) => !x.sharedAt) : opts.from ? list.filter((x) => day(x) >= opts.from) : list);
  const food = sortedFood(state);
  const newDays = new Set(food.filter((f) => !f.sharedAt).map((f) => dateOf(f.at)));
  const foodLog = opts.unshared ? food.filter((f) => newDays.has(dateOf(f.at))) : pick(food, (f) => dateOf(f.at));
  const measurements = opts.day ? [] : pick(sortedMeasurements(state), (m) => m.date);
  const usedPlans = new Set(sessions.map((s) => s.planId).filter(Boolean));
  const plans = opts.full
    ? Object.values(state.plans)
    : Object.values(state.plans).filter((p) => p.status !== 'archived' || usedPlans.has(p.id));
  const usedEx = new Set();
  for (const s of sessions) for (const x of s.exercises) usedEx.add(x.exerciseId);
  for (const p of plans) for (const d of p.days) for (const x of d.exercises) {
    usedEx.add(x.exerciseId);
    for (const a of x.alternatives || []) usedEx.add(a.exerciseId); // substitutes must be in the catalog too
  }
  // pictures stay in the app: only a backup carries them, the coach's export would just get longer
  const exercises = Object.values(state.exercises).filter((e) => opts.full || usedEx.has(e.id))
    .map((e) => (opts.full || !e.image ? e : (({ image, ...rest }) => rest)(e)));
  const file = {
    format: FORMAT,
    version: VERSION,
    exportedAt: localISO(opts.now || new Date()),
    source: 'app',
  };
  const dates = [...sessions.map((s) => dateOf(s.startedAt)), ...foodLog.map((f) => dateOf(f.at)), ...measurements.map((m) => m.date)].sort();
  if (!opts.full && dates.length) file.range = { from: opts.from || dates[0], to: dates[dates.length - 1] };
  file.exercises = exercises;
  file.plans = plans;
  // "sent to the coach" is the app's own bookkeeping: only the backup keeps it
  const own = (l) => (opts.full ? l : l.map((s) => (s.sharedAt ? (({ sharedAt, ...rest }) => rest)(s) : s)));
  file.sessions = own(sessions);
  if (!opts.sessionIds) { file.foodLog = own(foodLog); file.measurements = own(measurements); }
  // the coach only learns on which days there are photos, always the whole list; the pictures stay on the phone
  const photoList = opts.full || opts.sessionIds || opts.day ? [] : photoDays(state, opts.from);
  if (photoList.length) file.photos = photoList;
  return file;
}
