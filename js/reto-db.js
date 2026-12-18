// Datos de la pestaña Reto: Supabase (real) o localStorage (demo).
// load() devuelve siempre lo mismo: lo mío y lo que mi pareja me deja ver.
import { today, addDays, toISO, startOfWeek } from './schedule.js';
import { HISTORY } from './reto-calc.js';

const fromISO = () => toISO(addDays(today(), -HISTORY - 7));

/* ---------------- Supabase ---------------- */

export function createRetoSupabase(sb, q) {
  const all = async (table, build) => { // Supabase devuelve como mucho 1000 filas por consulta
    const out = [];
    for (let i = 0; ; i += 1000) {
      const rows = await q(build(sb.from(table).select('*')).range(i, i + 999));
      out.push(...rows);
      if (rows.length < 1000) return out;
    }
  };
  const save = ({ id, ...rest }, table) => (id
    ? q(sb.from(table).update(rest).eq('id', id).select().single())
    : q(sb.from(table).insert(rest).select().single()));

  return {
    async load() {
      const { data } = await sb.auth.getSession();
      const me = data.session?.user.id;
      const from = fromISO();
      const [profiles, couples, habits, logs, workouts, challenges, bets, body, partnerBody, goals] = await Promise.all([
        q(sb.from('profiles').select('*')),
        q(sb.from('couples').select('*')),
        q(sb.from('habits').select('*').order('position').order('created_at')),
        all('habit_logs', (s) => s.gte('date', from).order('date').order('habit_id')),
        all('workouts', (s) => s.gte('date', from).order('date').order('id')),
        q(sb.from('challenges').select('*')),
        q(sb.from('bets').select('*')),
        all('body_logs', (s) => s.order('date')),
        q(sb.rpc('partner_body')),
        q(sb.from('body_goals').select('*')),
      ]);
      return { me, profiles, couple: couples[0] || null, habits, logs, workouts, challenge: challenges[0] || null, bets, body, partnerBody, goal: goals[0]?.weight_goal ?? null };
    },
    saveProfile: (p) => q(sb.from('profiles').upsert(p, { onConflict: 'user_id' })),
    saveHabit: (h) => save(h, 'habits'),
    deleteHabit: (id) => q(sb.from('habits').delete().eq('id', id)),
    setLog: (habit_id, date, log) => (log
      ? q(sb.from('habit_logs').upsert({ habit_id, date, value: log.value, target: log.target }, { onConflict: 'habit_id,date' }))
      : q(sb.from('habit_logs').delete().eq('habit_id', habit_id).eq('date', date))),
    addWorkout: (w) => save(w, 'workouts'),
    deleteWorkout: (id) => q(sb.from('workouts').delete().eq('id', id)),
    saveBody: (b) => q(sb.from('body_logs').upsert(b, { onConflict: 'user_id,date' })),
    deleteBody: (date, me) => q(sb.from('body_logs').delete().eq('user_id', me).eq('date', date)),
    saveGoal: (weight_goal) => q(sb.from('body_goals').upsert({ weight_goal }, { onConflict: 'user_id' })),
    saveChallenge: (c) => q(sb.from('challenges').upsert(c, { onConflict: 'couple_id' })),
    deleteChallenge: (id) => q(sb.from('challenges').delete().eq('couple_id', id)),
    saveBet: (b) => q(sb.from('bets').upsert(b, { onConflict: 'couple_id,week_start' })),
    ensureCouple: () => q(sb.rpc('ensure_couple')),
    joinCouple: (invite) => q(sb.rpc('join_couple', { invite })),
    leaveCouple: () => q(sb.rpc('leave_couple')),
  };
}

/* ---------------- Demo ---------------- */

const KEY = 'aldia-demo-reto-v1';
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));

function seed() {
  const t0 = today(), DAYS = 66;
  const start = toISO(addDays(startOfWeek(addDays(t0, -DAYS)), 0));
  const base = { unit: '', step: 1, times_per_week: null, auto_workout: false, private: false, archived_on: null, start_date: start, target: 1 };
  const H = (user_id, defs) => defs.map(([h, p], i) => ({ h: { ...base, ...h, id: uid(), user_id, position: i }, p }));
  const defs = [
    ...H('me', [
      [{ name: 'Agua', icon: '💧', color: '#0ea5e9', kind: 'amount', target: 2, unit: 'L', step: 0.25 }, 0.8],
      [{ name: 'Pasos', icon: '👟', color: '#22c55e', kind: 'amount', target: 10000, unit: 'pasos', step: 1000 }, 0.72],
      [{ name: 'Entrenar', icon: '🏋️', color: '#f97316', kind: 'check', times_per_week: 4, auto_workout: true }, 0.55],
      [{ name: 'Comidas limpias', icon: '🥗', color: '#84cc16', kind: 'amount', target: 4, step: 1 }, 0.78],
      [{ name: 'Dulces', icon: '🍫', color: '#8b5cf6', kind: 'limit', target: 0 }, 0.8],
    ]),
    ...H('partner', [
      [{ name: 'Agua', icon: '💧', color: '#0ea5e9', kind: 'amount', target: 3, unit: 'L', step: 0.5 }, 0.7],
      [{ name: 'Proteína', icon: '🍗', color: '#f43f5e', kind: 'amount', target: 150, unit: 'g', step: 25 }, 0.8],
      [{ name: 'Gimnasio', icon: '💪', color: '#f97316', kind: 'check', times_per_week: 5, auto_workout: true }, 0.65],
      [{ name: 'Dormir', icon: '😴', color: '#6366f1', kind: 'amount', target: 8, unit: 'h', step: 0.5 }, 0.66],
    ]),
  ];
  const logs = [], workouts = [];
  for (let i = DAYS; i >= 0; i--) {
    const iso = toISO(addDays(t0, -i));
    if (iso < start) continue;
    for (const { h, p } of defs) {
      if (i === 0 && Math.random() < 0.5) continue;
      const ok = Math.random() < p + 0.12 * (1 - i / DAYS);
      let value = null;
      if (h.kind === 'check') value = ok ? 1 : null;
      else if (h.kind === 'limit') value = ok ? 0 : 1;
      else {
        const f = ok ? 1 + Math.random() * 0.2 : 0.3 + Math.random() * 0.6;
        value = Math.round((h.target * f) / h.step) * h.step;
        if (h.unit === 'pasos') value = Math.round(h.target * f);
      }
      if (value == null) continue;
      logs.push({ habit_id: h.id, user_id: h.user_id, date: iso, value, target: h.target });
      if (h.auto_workout) workouts.push({ id: uid(), user_id: h.user_id, date: iso, type: ['Fuerza', 'Cardio', 'Pierna'][i % 3], minutes: 35 + Math.round(Math.random() * 8) * 5 });
    }
  }
  const body = [], partnerBody = [];
  for (let i = DAYS; i >= 0; i -= 2) {
    const k = 1 - i / DAYS, date = toISO(addDays(t0, -i));
    const noise = () => (Math.random() - 0.5) * 1.1;
    body.push({ user_id: 'me', date, weight: +(66 - 2.6 * k + noise()).toFixed(1), waist: i % 14 === 0 ? +(74 - 3 * k).toFixed(1) : null, hip: i % 14 === 0 ? +(99 - 2 * k).toFixed(1) : null, chest: null });
    partnerBody.push({ date, weight: +(-3.4 * k + (i === DAYS ? 0 : noise())).toFixed(1), waist: null, hip: null, chest: null });
  }
  const ws = startOfWeek(t0);
  return {
    me: 'me',
    profiles: [
      { user_id: 'me', name: 'Ana', emoji: '🦊', color: '#6b5cff', share_weight: 'pct', share_measures: 'none', share_workouts: true },
      { user_id: 'partner', name: 'Álex', emoji: '🐻', color: '#f97316', share_weight: 'pct', share_measures: 'none', share_workouts: true },
    ],
    couple: { id: 'c', code: null, user_a: 'me', user_b: 'partner' },
    habits: defs.map((d) => d.h), logs, workouts,
    challenge: { couple_id: 'c', name: 'Definición', start_date: start, end_date: toISO(addDays(t0, 32)) },
    bets: [{ couple_id: 'c', week_start: toISO(ws), stake: 'Quien pierda hace la cena del domingo' }, { couple_id: 'c', week_start: toISO(addDays(ws, -7)), stake: 'Elegir la película del viernes' }],
    body, partnerBody, goal: 61,
  };
}

export function createRetoLocal() {
  let d;
  const commit = () => { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* sin almacenamiento */ } };
  try { d = JSON.parse(localStorage.getItem(KEY)); } catch { d = null; }
  if (!d) { d = seed(); commit(); }
  const put = (list, same, obj) => { const cur = list.find(same); if (cur) Object.assign(cur, obj); else list.push(obj); commit(); };
  return {
    async load() { return JSON.parse(JSON.stringify(d)); },
    async reset() { d = seed(); commit(); },
    async saveProfile(p) { put(d.profiles, (x) => x.user_id === 'me', { user_id: 'me', ...p }); },
    async saveHabit(h) {
      const obj = { ...h, id: h.id || uid(), user_id: 'me' };
      put(d.habits, (x) => x.id === obj.id, obj);
      return { ...d.habits.find((x) => x.id === obj.id) };
    },
    async deleteHabit(id) { d.habits = d.habits.filter((h) => h.id !== id); d.logs = d.logs.filter((l) => l.habit_id !== id); commit(); },
    async setLog(habit_id, date, log) {
      d.logs = d.logs.filter((l) => !(l.habit_id === habit_id && l.date === date));
      if (log) d.logs.push({ habit_id, user_id: 'me', date, value: log.value, target: log.target });
      commit();
    },
    async addWorkout(w) { const r = { ...w, id: uid(), user_id: 'me' }; d.workouts.push(r); commit(); return { ...r }; },
    async deleteWorkout(id) { d.workouts = d.workouts.filter((w) => w.id !== id); commit(); },
    async saveBody(b) { put(d.body, (x) => x.date === b.date, { user_id: 'me', ...b }); d.body.sort((a, c) => a.date.localeCompare(c.date)); commit(); },
    async deleteBody(date) { d.body = d.body.filter((b) => b.date !== date); commit(); },
    async saveGoal(g) { d.goal = g; commit(); },
    async saveChallenge(c) { d.challenge = c; commit(); },
    async deleteChallenge() { d.challenge = null; commit(); },
    async saveBet(b) { put(d.bets, (x) => x.week_start === b.week_start, b); },
    async ensureCouple() { if (!d.couple) { d.couple = { id: 'c', code: 'DEMO1234', user_a: 'me', user_b: null }; commit(); } },
    async joinCouple() { throw new Error('En el modo demo no se puede vincular otra cuenta'); },
    async leaveCouple() { d.couple = { ...d.couple, user_b: null, code: 'DEMO1234' }; d.profiles = d.profiles.filter((p) => p.user_id === 'me'); d.partnerBody = []; commit(); },
  };
}
