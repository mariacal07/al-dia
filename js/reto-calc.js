// Cálculos de la pestaña Reto (sin pantalla): puntos, rachas, récords, medallas y tendencia de peso.
//
// Una "persona" es { habits: [...], logs: Map('habitId|fecha' -> {value, target}), workouts: [...] }
import { addDays, toISO, parseISO, diffDays, startOfWeek } from './schedule.js';

export const HISTORY = 400;
export const GOOD_DAY = 0.8; // a partir de aquí un día cuenta para la racha general

export const activeOn = (h, iso) => h.start_date <= iso && (!h.archived_on || iso < h.archived_on);
export const logOf = (p, h, iso) => p.logs.get(h.id + '|' + iso);

/** Progreso de 0 a 1. En los de límite, un día sin apuntar no cuenta como cumplido. */
export function progress(h, log) {
  if (!log) return 0;
  const target = Number(log.target ?? h.target);
  if (h.kind === 'check') return log.value >= 1 ? 1 : 0;
  if (h.kind === 'limit') return log.value <= target ? 1 : 0;
  return target > 0 ? Math.min(1, log.value / target) : 1;
}
export const progressOn = (p, h, iso) => progress(h, logOf(p, h, iso));

/** Nota del día (0-1). Los hábitos semanales solo suman si se hacen: descansar no penaliza. */
export function dayScore(p, iso) {
  const vals = [];
  for (const h of p.habits) {
    if (!activeOn(h, iso)) continue;
    const v = progressOn(p, h, iso);
    if (h.times_per_week && v < 1) continue;
    vals.push(v);
  }
  if (!vals.length) return p.habits.some((h) => activeOn(h, iso)) ? 0 : null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

export function weekDone(p, h, monday) {
  let n = 0;
  for (let i = 0; i < 7; i++) {
    const iso = toISO(addDays(monday, i));
    if (activeOn(h, iso) && progressOn(p, h, iso) >= 1) n++;
  }
  return n;
}

/** Parte de la semana conseguida por un hábito (0-1), o null si esa semana no existía */
export function habitWeek(p, h, monday) {
  let days = 0, sum = 0, done = 0;
  for (let i = 0; i < 7; i++) {
    const iso = toISO(addDays(monday, i));
    if (!activeOn(h, iso)) continue;
    const v = progressOn(p, h, iso);
    days++; sum += v; if (v >= 1) done++;
  }
  if (!days) return null;
  return h.times_per_week ? Math.min(1, done / Math.min(h.times_per_week, days)) : sum / days;
}

/** Puntos de la semana: de 0 a 100, se van acumulando de lunes a domingo */
export function weekPoints(p, monday) {
  const vals = p.habits.map((h) => habitWeek(p, h, monday)).filter((v) => v != null);
  return vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) : null;
}

/** Semanas, de la más antigua a la actual */
export function weeks(me, partner, today, n) {
  const now = startOfWeek(today);
  return Array.from({ length: n }, (_, i) => {
    const monday = addDays(now, -7 * (n - 1 - i));
    const a = weekPoints(me, monday), b = partner ? weekPoints(partner, monday) : null;
    const winner = a == null || b == null || (!a && !b) ? null : a > b ? 'me' : b > a ? 'partner' : 'tie';
    return { monday, iso: toISO(monday), me: a, partner: b, current: i === n - 1, winner };
  });
}

function run(values) { // values: true / false / null (no cuenta), de antiguo a reciente
  let best = 0, cur = 0;
  for (const v of values) {
    if (v == null) continue;
    if (v) { cur++; best = Math.max(best, cur); } else cur = 0;
  }
  return { current: cur, best };
}

export function habitStreak(p, h, today) {
  const tISO = toISO(today);
  const first = parseISO(h.start_date) > addDays(today, -HISTORY) ? parseISO(h.start_date) : addDays(today, -HISTORY);
  const vals = [];
  if (h.times_per_week) {
    const now = startOfWeek(today);
    for (let m = startOfWeek(first); m <= now; m = addDays(m, 7)) {
      const r = habitWeek(p, h, m);
      vals.push(r == null ? null : r >= 1 ? true : toISO(m) === toISO(now) ? null : false);
    }
    return { ...run(vals), unit: 'sem' };
  }
  for (let d = first; d <= today; d = addDays(d, 1)) {
    const iso = toISO(d);
    if (!activeOn(h, iso)) { vals.push(null); continue; }
    const ok = progressOn(p, h, iso) >= 1;
    vals.push(ok ? true : iso === tISO ? null : false);
  }
  return { ...run(vals), unit: 'd' };
}

/** Racha general: días seguidos con nota >= 80 % */
export function dayStreak(p, today) {
  const vals = [];
  for (let i = HISTORY; i >= 0; i--) {
    const s = dayScore(p, toISO(addDays(today, -i)));
    vals.push(s == null ? null : s >= GOOD_DAY ? true : i === 0 ? null : false);
  }
  return run(vals);
}

export function habitRanking(p, today, days = 28) {
  return p.habits.filter((h) => !h.archived_on).map((h) => {
    const vals = [];
    if (h.times_per_week) {
      const now = startOfWeek(today);
      for (let i = Math.round(days / 7); i >= 1; i--) { const v = habitWeek(p, h, addDays(now, -7 * i)); if (v != null) vals.push(v); }
      if (!vals.length) vals.push(habitWeek(p, h, now) ?? 0);
    } else {
      for (let i = days - 1; i >= 0; i--) {
        const iso = toISO(addDays(today, -i));
        if (!activeOn(h, iso)) continue;
        const v = progressOn(p, h, iso);
        if (i === 0 && v < 1) continue; // hoy aún no ha terminado
        vals.push(v);
      }
    }
    return { habit: h, rate: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null };
  }).filter((x) => x.rate != null).sort((a, b) => b.rate - a.rate);
}

export function records(p, today) {
  const ws = weeks(p, null, today, 52);
  const bestWeek = Math.max(0, ...ws.map((w) => w.me ?? 0));
  let bestHabit = null;
  for (const h of p.habits) {
    const s = habitStreak(p, h, today);
    if (s.best && (!bestHabit || s.best * (s.unit === 'sem' ? 7 : 1) > bestHabit.best * (bestHabit.unit === 'sem' ? 7 : 1))) bestHabit = { habit: h, ...s };
  }
  const maxes = p.habits.filter((h) => h.kind === 'amount' && !h.archived_on).map((h) => {
    let max = 0;
    for (const [k, l] of p.logs) if (k.startsWith(h.id + '|')) max = Math.max(max, l.value);
    return { habit: h, max };
  }).filter((x) => x.max > 0);
  return { bestWeek, bestHabit, maxes, streak: dayStreak(p, today) };
}

/** Media de los 7 días anteriores a cada registro: quita el ruido del día a día */
export function trend(points) {
  return points.map((pt) => {
    const from = toISO(addDays(parseISO(pt.date), -6));
    const win = points.filter((x) => x.date >= from && x.date <= pt.date);
    return { date: pt.date, value: win.reduce((a, b) => a + b.value, 0) / win.length };
  });
}

/** % de cambio de la tendencia por semana, mirando unas 2 semanas atrás */
export function weeklyRate(tr) {
  if (tr.length < 2) return null;
  const last = tr[tr.length - 1];
  const prev = [...tr].reverse().find((x) => { const n = diffDays(parseISO(x.date), parseISO(last.date)); return n >= 10 && n <= 28; });
  if (!prev) return null;
  return ((last.value / prev.value - 1) * 100 * 7) / diffDays(parseISO(prev.date), parseISO(last.date));
}

/** Camino recorrido hacia el objetivo (0-1) */
export function goalProgress(tr, goal) {
  if (!goal || !tr.length) return null;
  const start = tr[0].value, now = tr[tr.length - 1].value;
  if (Math.abs(start - goal) < 0.1) return 1;
  return Math.max(0, Math.min(1, (start - now) / (start - goal)));
}

export function medals(p, { today, wins = 0, challenge = null, goal = null }) {
  let perfectDays = 0;
  for (let i = HISTORY; i >= 0; i--) if (dayScore(p, toISO(addDays(today, -i))) >= 1) perfectDays++;
  const r = records(p, today);
  const daily = Math.max(0, ...p.habits.filter((h) => !h.times_per_week).map((h) => habitStreak(p, h, today).best));
  const minutes = (p.workouts || []).reduce((a, w) => a + w.minutes, 0);
  const list = [
    ['day1', '🌱', 'Primer día perfecto', perfectDays, 1],
    ['day10', '💎', '10 días perfectos', perfectDays, 10],
    ['day50', '🏔️', '50 días perfectos', perfectDays, 50],
    ['s7', '🔥', '7 días seguidos un hábito', daily, 7],
    ['s30', '🌋', '30 días seguidos un hábito', daily, 30],
    ['s100', '☄️', '100 días seguidos un hábito', daily, 100],
    ['w90', '🚀', 'Semana de 90 puntos', r.bestWeek, 90],
    ['c1', '👑', 'Primera corona', wins, 1],
    ['c5', '🏆', '5 coronas', wins, 5],
  ];
  if (p.workouts) list.push(
    ['t10', '🏋️', '10 entrenos', p.workouts.length, 10],
    ['t1000', '⏱️', '1.000 minutos de entreno', minutes, 1000]);
  if (challenge) {
    const total = diffDays(parseISO(challenge.start_date), parseISO(challenge.end_date)) + 1;
    const day = Math.max(0, Math.min(total, diffDays(parseISO(challenge.start_date), today) + 1));
    list.push([`r50-${challenge.start_date}`, '⛰️', 'Mitad del reto', day, Math.ceil(total / 2)], [`r100-${challenge.start_date}`, '🎌', 'Reto terminado', day, total]);
  }
  if (goal != null) list.push(
    ['g25', '🌤️', 'Un cuarto del camino al objetivo', Math.round(goal * 100), 25],
    ['g50', '☀️', 'Mitad del camino al objetivo', Math.round(goal * 100), 50],
    ['g100', '🎯', 'Objetivo conseguido', Math.round(goal * 100), 100]);
  return list.map(([id, icon, name, value, need]) => ({ id, icon, name, value: Math.min(value, need), need, got: value >= need }));
}
