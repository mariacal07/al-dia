// Pestaña "Reto": hábitos en pareja, duelo semanal, métricas y cuerpo
import * as S from './schedule.js';
import * as C from './reto-calc.js';

const COLORS = ['#ec4899', '#f43f5e', '#f97316', '#f59e0b', '#84cc16', '#22c55e', '#14b8a6', '#0ea5e9', '#3b82f6', '#6366f1', '#8b5cf6', '#64748b'];
const AVATARS = ['🦊', '🐻', '🐼', '🦁', '🐯', '🐨', '🐸', '🦄', '🐙', '🦖', '🐝', '🐺', '🦉', '🐬', '🚀', '⚡'];
const ICONS = ['💧', '👟', '🏋️', '💪', '🥗', '🍎', '🍗', '😴', '🧘', '🏃', '🚴', '🏊', '☕', '🍫', '🍺', '🍟', '📵', '📚', '☀️', '💊', '🚭', '🧴', '❤️', '✨'];
const WORKOUTS = ['Fuerza', 'Cardio', 'Pierna', 'Yoga', 'Deporte', 'Otro'];
const WORKOUT_ICON = { Fuerza: '🏋️', Cardio: '🏃', Pierna: '🦵', Yoga: '🧘', Deporte: '🎾', Otro: '✨' };
const TEMPLATES = [
  { name: 'Agua', icon: '💧', color: '#0ea5e9', kind: 'amount', target: 2, unit: 'L', step: 0.25 },
  { name: 'Pasos', icon: '👟', color: '#22c55e', kind: 'amount', target: 10000, unit: 'pasos', step: 1000 },
  { name: 'Entrenar', icon: '🏋️', color: '#f97316', kind: 'check', times_per_week: 4, auto_workout: true },
  { name: 'Comidas limpias', icon: '🥗', color: '#84cc16', kind: 'amount', target: 4, step: 1 },
  { name: 'Dormir', icon: '😴', color: '#6366f1', kind: 'amount', target: 8, unit: 'h', step: 0.5 },
  { name: 'Proteína', icon: '🍗', color: '#f43f5e', kind: 'amount', target: 100, unit: 'g', step: 20 },
  { name: 'Fruta y verdura', icon: '🍎', color: '#ec4899', kind: 'amount', target: 5, unit: 'raciones', step: 1 },
  { name: 'Dulces', icon: '🍫', color: '#8b5cf6', kind: 'limit', target: 0 },
  { name: 'Cafés', icon: '☕', color: '#f59e0b', kind: 'limit', target: 2 },
  { name: 'Alcohol', icon: '🍺', color: '#f59e0b', kind: 'limit', target: 0 },
];
const TABS = [['hoy', 'Hoy'], ['duelo', 'Duelo'], ['metricas', 'Métricas'], ['cuerpo', 'Cuerpo']];
const MEASURES = [['waist', 'Cintura'], ['hip', 'Cadera'], ['chest', 'Pecho']];

let x; // lo que presta app.js: db, app, $, esc, openSheet...
let d = null; // datos
let error = null;
let wired = false;
let rev = 0, pending = 0, queue = Promise.resolve(), loading = null;
let prev = {}; // valores ya pintados, para animar desde ellos
const ui = { tab: 'hoy', date: S.today(), bodyMetric: 'weight' };

const fmt = (n, dec = 2) => Number(n).toLocaleString('es-ES', { maximumFractionDigits: dec });
const signed = (n, dec = 1) => (n > 0 ? '+' : '') + fmt(n, dec);
const pct = (v) => (v == null ? '—' : Math.round(v * 100) + '%');
const color = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#6b5cff');
const store = {
  get(k) { try { return localStorage.getItem(`reto-${d.me}-${k}`); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(`reto-${d.me}-${k}`, v); } catch { /* sin almacenamiento */ } },
};
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ============ Carga ============ */

export function init(ctx) {
  x = ctx;
  if (!wired) {
    wired = true;
    x.app.addEventListener('click', onClick);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(); });
    setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 60000);
  }
  return reload();
}

export function clear() { d = null; error = null; prev = {}; loading = null; rev++; }

/** Al entrar en la pestaña: vuelve a hoy, repite las animaciones y busca novedades */
export function enter() { ui.date = S.today(); prev = {}; if (d || error) refresh(true); }

const sheetOpen = () => x.$('#sheet-root').classList.contains('open') || document.querySelector('.r-overlay');

function refresh(force) {
  if (!x || !x.isActive() && !force) return;
  if (pending || sheetOpen()) return;
  reload();
}

export function reload() {
  if (loading) return loading;
  loading = fetchAll().finally(() => { loading = null; });
  return loading;
}

async function fetchAll() {
  const at = rev;
  try {
    const raw = await x.db.reto.load();
    if (at !== rev || pending) return; // has tocado algo mientras cargaba: no lo piso
    const changed = JSON.stringify(raw) !== d?.raw;
    if (changed || !d) d = build(raw);
    error = null;
    if (changed && x.isActive() && !sheetOpen()) render();
  } catch (e) {
    if (at !== rev) return;
    const first = !d;
    if (first) error = e;
    if (first && x.isActive()) render();
  }
}

function build(raw) {
  const person = (id) => {
    const profile = raw.profiles.find((p) => p.user_id === id);
    if (!profile) return null;
    return {
      id, profile: { ...profile, color: color(profile.color) },
      habits: raw.habits.filter((h) => h.user_id === id).map((h) => ({ ...h, color: color(h.color), target: Number(h.target), step: Number(h.step) })),
      logs: new Map(raw.logs.filter((l) => l.user_id === id).map((l) => [l.habit_id + '|' + l.date, { value: Number(l.value), target: Number(l.target) }])),
      workouts: raw.workouts.filter((w) => w.user_id === id),
    };
  };
  const c = raw.couple;
  const partnerId = c && (c.user_a === raw.me ? c.user_b : c.user_a);
  const me = person(raw.me);
  const partner = partnerId ? person(partnerId) : null;
  if (me && partner && me.profile.color === partner.profile.color) partner.profile.color = me.profile.color === '#f97316' ? '#6366f1' : '#f97316';
  return { raw: JSON.stringify(raw), me: raw.me, mine: me, partner, couple: c, waiting: !!partnerId && !partner, challenge: raw.challenge, bets: raw.bets, body: raw.body, partnerBody: raw.partnerBody, goal: raw.goal == null ? null : Number(raw.goal) };
}

/** Solo mis datos, para la copia de seguridad */
export function exportOwn() {
  if (!d?.mine) return null;
  return {
    profile: d.mine.profile, habits: d.mine.habits, workouts: d.mine.workouts, body: d.body, weight_goal: d.goal, challenge: d.challenge,
    logs: [...d.mine.logs].map(([k, l]) => { const [habit_id, date] = k.split('|'); return { habit_id, date, ...l }; }),
  };
}

/** Guarda en orden; si algo falla, avisa y recupera lo que hay de verdad en la base de datos */
function save(fn) {
  rev++; pending++;
  const p = queue.then(fn);
  queue = p.catch(() => {}).then(() => { pending--; });
  p.catch(async (e) => {
    x.toast(e?.message ? 'No se pudo guardar: ' + e.message : 'No se pudo guardar. ¿Tienes conexión?');
    await queue; d && (d.raw = ''); reload();
  });
  return p;
}

/** Para formularios: guarda, recarga y cierra la hoja */
async function saveForm(fn, msg) {
  try {
    await save(fn);
    x.closeSheet();
    await queue;
    if (loading) await loading;
    await reload(); // vuelve a pintar con lo guardado
    if (msg) x.toast(msg);
    return true;
  } catch { return false; }
}

/* ============ Puntos en común ============ */

/** Lo que cuenta en el duelo: todo menos los hábitos privados */
const shared = (p) => p && { ...p, habits: p.habits.filter((h) => !h.private) };
const first = (p) => x.esc(p.profile.name);
const avatar = (p, cls = '') => `<span class="r-avatar ${cls}" style="--c:${p.profile.color}">${x.esc(p.profile.emoji)}</span>`;

function duel(n = 52) {
  const ws = C.weeks(shared(d.mine), shared(d.partner), S.today(), n);
  const past = ws.filter((w) => !w.current);
  return { ws, past, now: ws[ws.length - 1], mine: past.filter((w) => w.winner === 'me').length, theirs: past.filter((w) => w.winner === 'partner').length };
}

function myMedals() {
  const points = d.body.filter((b) => b.weight != null).map((b) => ({ date: b.date, value: Number(b.weight) }));
  return C.medals(d.mine, { today: S.today(), wins: duel().mine, challenge: d.challenge, goal: C.goalProgress(C.trend(points), d.goal) });
}

/* ============ Render ============ */

export function render() {
  if (!x?.isActive()) return;
  const head = (extra = '') => `${x.demoBanner()}<header class="page-head r-head"><h1>Reto</h1>${extra}</header>`;
  if (error) { x.app.innerHTML = head() + errorCard(); return; }
  if (!d) { x.app.innerHTML = head() + '<div class="loading"><div class="spinner"></div></div>'; return; }
  if (!d.mine) { renderWelcome(head); return; }
  const gear = '<button class="r-gear" data-r="settings" aria-label="Ajustes del reto"><svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2.2"/><circle cx="8" cy="17" r="2.2"/></svg></button>';
  const body = { hoy: viewHoy, duelo: viewDuelo, metricas: viewMetricas, cuerpo: viewCuerpo }[ui.tab]();
  x.app.innerHTML = `${head(gear)}
    <div class="seg r-tabs">${TABS.map(([k, l]) => `<button data-r="tab" data-tab="${k}" class="${k === ui.tab ? 'sel' : ''}">${l}</button>`).join('')}</div>
    ${body}`;
  animate();
  if (ui.tab === 'cuerpo') wireBody();
  announce();
}

/** Cada elemento con data-k pasa del valor que tenía pintado al nuevo */
function animate() {
  const els = [...x.app.querySelectorAll('[data-k]')];
  for (const el of els) el.style.setProperty('--p', prev[el.dataset.k] ?? el.dataset.from ?? 0);
  void x.app.offsetWidth;
  for (const el of els) {
    const to = Number(el.dataset.p);
    el.style.setProperty('--p', to);
    const num = el.querySelector('[data-num]');
    if (num && !calm()) countUp(num, prev[el.dataset.k] ?? 0, to);
    prev[el.dataset.k] = to;
  }
}
function countUp(el, from, to) {
  const scale = Number(el.dataset.num), suffix = el.dataset.suffix || '', end = el.innerHTML;
  if (from === to) return;
  const t0 = performance.now(), ms = 800;
  const tick = (t) => {
    const k = Math.min(1, (t - t0) / ms), e = 1 - (1 - k) ** 3;
    if (k >= 1) { el.innerHTML = end; return; }
    el.textContent = Math.round((from + (to - from) * e) * scale) + suffix;
    if (el.isConnected) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function errorCard() {
  const missing = /PGRST20[25]|42P01/.test(error.code || '') || /schema cache|does not exist/i.test(error.message || '');
  return missing
    ? `<div class="empty card"><div class="empty-emoji">🧩</div><p><b>Falta un paso en la base de datos</b></p><p class="muted">Hay que ejecutar una vez el archivo <b>supabase/reto.sql</b> en el SQL Editor de Supabase.</p><button class="btn primary" data-r="retry">Ya está, reintentar</button></div>`
    : `<div class="empty card"><div class="empty-emoji">😕</div><p>No se pudieron cargar los datos del reto.</p><p class="muted small">${x.esc(error.message || '')}</p><button class="btn primary" data-r="retry">Reintentar</button></div>`;
}

/* ---------- Bienvenida ---------- */

function renderWelcome(head) {
  x.app.innerHTML = `${head()}
    <div class="card pad r-welcome">
      <div class="empty-emoji">🏁</div>
      <h2>Vuestro reto empieza aquí</h2>
      <p class="muted">Cada uno elige sus hábitos. La app os compara por porcentaje, así que da igual que no sean los mismos.</p>
      <form class="form" id="r-profile">${profileFields({ name: '', emoji: '🦊', color: COLORS[10] })}
        <button class="btn primary block" type="submit">Empezar</button></form>
    </div>`;
  const form = x.$('#r-profile');
  wirePicks(form);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const name = f.get('name').trim();
    if (!name) return;
    form.querySelector('[type=submit]').disabled = true;
    const ok = await saveForm(async () => {
      await x.db.reto.saveProfile({ name, emoji: form.dataset.emoji, color: form.dataset.color });
      await x.db.reto.ensureCouple();
    });
    if (!ok) form.querySelector('[type=submit]').disabled = false;
    else if (d.mine && !d.mine.habits.length) templateSheet();
  };
}

function profileFields(p) {
  return `<label class="field"><span>Tu nombre</span><input class="input" name="name" maxlength="20" required value="${x.esc(p.name)}" placeholder="Cómo te verá tu pareja"></label>
    <div class="field-label">Tu avatar</div>${picks('emoji', AVATARS, p.emoji)}
    <div class="field-label">Tu color</div>${picks('color', COLORS, p.color)}`;
}
function picks(name, list, sel) {
  const all = list.includes(sel) ? list : [sel, ...list];
  return name === 'color'
    ? `<div class="swatches" data-pick="color" data-value="${sel}">${all.map((c) => `<button type="button" class="swatch ${c === sel ? 'sel' : ''}" style="--c:${c}" data-v="${c}" aria-label="Color ${c}"></button>`).join('')}</div>`
    : `<div class="emoji-grid" data-pick="${name}" data-value="${x.esc(sel)}">${all.map((c) => `<button type="button" class="emoji ${c === sel ? 'sel' : ''}" data-v="${x.esc(c)}">${x.esc(c)}</button>`).join('')}</div>`;
}
/** Grupos de botones de una sola elección: el valor queda en form.dataset */
function wirePicks(form, onChange = () => {}) {
  form.querySelectorAll('[data-pick]').forEach((g) => {
    form.dataset[g.dataset.pick] = g.dataset.value;
    g.addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]');
      if (!b) return;
      form.dataset[g.dataset.pick] = b.dataset.v;
      g.querySelectorAll('[data-v]').forEach((o) => o.classList.toggle('sel', o === b));
      onChange();
    });
  });
}
const segPick = (name, options, sel) => `<div class="seg" style="grid-template-columns:repeat(${options.length},1fr)" data-pick="${name}" data-value="${sel}">${options.map(([v, l]) => `<button type="button" data-v="${v}" class="${v === sel ? 'sel' : ''}">${l}</button>`).join('')}</div>`;

/* ---------- Hoy ---------- */

function ringSvg(k, v, inner, cls = '') {
  return `<div class="r-ring ${cls} ${v >= 1 ? 'full' : ''} ${v ? '' : 'zero'}" data-k="${k}" data-p="${v}">
    <svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="43" class="bg"/><circle cx="50" cy="50" r="43" class="fg" pathLength="100"/></svg>${inner}</div>`;
}

function challengeBar() {
  const c = d.challenge;
  if (!c) return '<button class="r-challenge empty-c" data-r="challenge">🏁 Poned fecha a vuestro reto <span>›</span></button>';
  const start = S.parseISO(c.start_date), end = S.parseISO(c.end_date), today = S.today();
  const total = S.diffDays(start, end) + 1, day = S.diffDays(start, today) + 1;
  const left = total - day;
  const text = day < 1 ? `Empieza en ${1 - day} ${day === 0 ? 'día' : 'días'}` : day > total ? '¡Terminado! 🎉' : `Día ${day} de ${total}`;
  const right = day < 1 || day > total ? '' : left === 0 ? 'Último día' : left === 1 ? 'Queda 1 día' : `Quedan ${left} días`;
  return `<button class="r-challenge" data-r="challenge"><span class="r-ch-row"><b>${x.esc(c.name)}</b><span>${right}</span></span>
    <span class="r-ch-row big"><span>${text}</span></span>
    <span class="r-bar" data-k="challenge" data-p="${Math.max(0, Math.min(1, day / total))}"><i></i></span></button>`;
}

function versus(iso) {
  const a = C.dayScore(shared(d.mine), iso) ?? 0;
  const side = (p, v, k, lead) => `<div class="r-side ${lead ? 'lead' : ''}" style="--c:${p.profile.color}">
      ${ringSvg(k + iso, v, `<span class="r-face">${x.esc(p.profile.emoji)}</span>`, 'xl')}
      <div class="r-side-name">${lead ? '<span class="r-crown">👑</span>' : ''}${first(p)}</div>
      <div class="r-side-pct" data-k="${k}n${iso}" data-p="${v}"><span data-num="100" data-suffix="%">${pct(v)}</span></div></div>`;
  if (!d.partner) return `<div class="card r-versus solo">${side(d.mine, a, 'me', false)}
    <button class="r-invite" data-r="settings"><b>${d.waiting ? 'Falta su perfil' : 'Invita a tu pareja'}</b><span>${d.waiting ? 'Vuestras cuentas ya están vinculadas. Solo falta que abra esta pestaña y ponga su nombre.' : `Código: <strong>${x.esc(d.couple?.code || '')}</strong>`}</span></button></div>`;
  const b = C.dayScore(shared(d.partner), iso) ?? 0;
  const ra = Math.round(a * 100), rb = Math.round(b * 100);
  const isToday = iso === S.toISO(S.today());
  const name = first(d.partner);
  const line = !ra && !rb ? (isToday ? '¿Quién da el primer paso?' : 'Nadie apuntó nada')
    : ra === rb ? (ra === 100 ? '¡Los dos al 100 %! Equipazo 🎉' : 'Empate total')
    : ra > rb ? (isToday ? (ra - rb > 25 ? '¡Vas en cabeza con ventaja!' : 'Vas por delante, no aflojes') : `Ese día ganaste por ${ra - rb} puntos`)
    : (isToday ? (rb - ra > 25 ? `${name} se escapa… ¡a por ello!` : `${name} va delante por muy poco`) : `Ese día ganó ${name} por ${rb - ra} puntos`);
  return `<div class="card r-versus">${side(d.mine, a, 'me', ra > rb)}<div class="r-vs">VS</div>${side(d.partner, b, 'pa', rb > ra)}<p class="r-line">${line}</p></div>`;
}

const unitOf = (h) => (h.unit ? ' ' + x.esc(h.unit) : '');
function valueText(h, log) {
  if (h.kind === 'check') return log?.value >= 1 ? 'Hecho' : 'Sin hacer';
  if (h.kind === 'limit') return log ? `${fmt(log.value)} <small>máx. ${fmt(h.target)}${unitOf(h)}</small>` : `<small>máx. ${fmt(h.target)}${unitOf(h)}</small>`;
  return `${fmt(log?.value || 0)} <small>/ ${fmt(h.target)}${unitOf(h)}</small>`;
}

function habitTile(h, iso) {
  const log = C.logOf(d.mine, h, iso), v = C.progress(h, log), id = `data-id="${h.id}"`;
  const st = C.habitStreak(d.mine, h, S.today());
  const over = h.kind === 'limit' && log && v < 1;
  const water = h.kind === 'amount' && /^(l|ml|cl|vasos?)$/i.test(h.unit);
  const visual = water
    ? `<div class="r-glass ${v >= 1 ? 'full' : ''}" data-k="h${h.id}${iso}" data-p="${v}"><div class="r-water"></div><span>${x.esc(h.icon)}</span></div>`
    : ringSvg(`h${h.id}${iso}`, over ? 1 : v, `<span class="r-icon">${x.esc(h.icon)}</span>`);
  const step = (dir, sym, dis) => `<button class="r-step" data-r="step" data-dir="${dir}" ${id} ${dis ? 'disabled' : ''} aria-label="${dir > 0 ? 'Sumar' : 'Restar'} ${x.esc(h.name)}">${sym}</button>`;
  const controls = h.kind === 'check'
    ? `<button class="r-do ${v >= 1 ? 'on' : ''}" data-r="check" ${id}>${v >= 1 ? '✓ Hecho' : h.auto_workout ? 'Apuntar entreno' : 'Marcar'}</button>`
    : h.kind === 'limit' && !log
      ? `<button class="r-do" data-r="zero" ${id}>Hoy ninguno</button>${step(1, '+')}`
      : `${step(-1, '−', !log || (h.kind === 'amount' && log.value <= 0))}<button class="r-type" data-r="type" ${id}>Escribir</button>${step(1, '+')}`;
  let week = '';
  if (h.times_per_week) {
    const n = C.weekDone(d.mine, h, S.startOfWeek(ui.date));
    week = `<div class="r-dots" aria-label="${n} de ${h.times_per_week} esta semana">${Array.from({ length: Math.max(h.times_per_week, n) }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}<span>${n}/${h.times_per_week} sem.</span></div>`;
  }
  return `<div class="card r-tile ${v >= 1 ? 'done' : ''} ${over ? 'over' : ''}" style="--c:${h.color}" data-tile="${h.id}">
    ${st.current >= 2 ? `<span class="r-flame" title="Racha">🔥${st.current}${st.unit === 'sem' ? ' sem' : ''}</span>` : ''}${h.private ? '<span class="r-lock" title="Privado">🔒</span>' : ''}
    <button class="r-tile-top" data-r="habit" ${id} aria-label="Editar ${x.esc(h.name)}">${visual}<span class="r-tile-name">${x.esc(h.name)}</span><span class="r-tile-val">${valueText(h, log)}</span></button>
    ${week}<div class="r-controls">${controls}</div></div>`;
}

const workoutRow = (w, own) => `<div class="r-wk"><span>${WORKOUT_ICON[w.type] || '✨'}</span><b>${x.esc(w.type)}</b><span class="muted">${w.minutes} min</span>${own ? `<button data-r="del-workout" data-id="${w.id}" aria-label="Borrar entreno">✕</button>` : ''}</div>`;

function viewHoy() {
  const today = S.today(), iso = S.toISO(ui.date), isToday = iso === S.toISO(today);
  const habits = d.mine.habits.filter((h) => C.activeOn(h, iso));
  const streak = C.dayStreak(d.mine, today);
  const wk = d.mine.workouts.filter((w) => w.date === iso);
  const label = isToday ? 'Hoy' : `${S.relative(ui.date, today)} · ${S.DOW_SHORT[ui.date.getDay()]}`;
  let theirs = '';
  if (d.partner) {
    const ph = d.partner.habits.filter((h) => C.activeOn(h, iso));
    const pw = d.partner.workouts.filter((w) => w.date === iso);
    theirs = `<div class="card pad"><div class="card-title r-person">${avatar(d.partner)} Así va ${first(d.partner)}</div>
      ${ph.map((h) => { const log = C.logOf(d.partner, h, iso), v = C.progress(h, log); return `<div class="r-prow" style="--c:${h.color}"><span class="cat-badge sm">${x.esc(h.icon)}</span><span class="r-prow-name">${x.esc(h.name)}</span><span class="r-prow-val">${valueText(h, log)}</span><span class="r-bar" data-k="p${h.id}${iso}" data-p="${v}"><i></i></span></div>`; }).join('') || '<p class="muted small">Todavía no tiene hábitos.</p>'}
      ${pw.map((w) => workoutRow(w, false)).join('')}</div>`;
  }
  return `${challengeBar()}
    <div class="r-date"><button data-r="day" data-dir="-1" aria-label="Día anterior">‹</button><b>${label}</b><button data-r="day" data-dir="1" ${isToday ? 'disabled' : ''} aria-label="Día siguiente">›</button></div>
    ${versus(iso)}
    ${streak.current >= 1 ? `<div class="r-streak"><span class="r-fire" style="--s:${Math.min(1.5, 0.8 + streak.current * 0.05)}">🔥</span><span><b>${streak.current} ${streak.current === 1 ? 'día' : 'días'} de racha</b><small>Días al 80 % o más · récord ${streak.best}</small></span></div>` : ''}
    ${habits.length ? `<div class="r-grid">${habits.map((h) => habitTile(h, iso)).join('')}<button class="r-add" data-r="new-habit"><span>＋</span>Añadir hábito</button></div>`
      : '<div class="empty card"><div class="empty-emoji">🌱</div><p><b>Elige tus primeros hábitos</b></p><p class="muted">Agua, pasos, deporte… lo que quieras mejorar.</p><button class="btn primary" data-r="new-habit">Elegir hábitos</button></div>'}
    <div class="card pad r-workouts"><div class="card-title">Entrenos <button class="link" data-r="workout">＋ Añadir</button></div>${wk.map((w) => workoutRow(w, true)).join('') || '<p class="muted small">Ninguno este día.</p>'}</div>
    ${theirs}`;
}

/* ---------- Duelo ---------- */

function viewDuelo() {
  const today = S.today(), monday = S.startOfWeek(today), week = S.toISO(monday);
  if (!d.partner) return `<div class="empty card"><div class="empty-emoji">🤝</div><p><b>El duelo necesita dos personas</b></p><p class="muted">Dale este código a tu pareja para que lo escriba en su app, en Reto.</p>${d.couple?.code ? `<div class="r-code">${x.esc(d.couple.code)}</div>` : ''}<button class="btn primary" data-r="settings">Tengo un código</button></div>${medalCard(d.mine, myMedals())}`;
  const u = duel(), a = u.now.me ?? 0, b = u.now.partner ?? 0, diff = a - b, left = 6 - S.diffDays(monday, today);
  const knot = 0.5 - Math.max(-30, Math.min(30, diff)) / 30 * 0.36; // hacia la izquierda si voy ganando yo
  const bet = d.bets.find((y) => y.week_start === week);
  const name = first(d.partner);
  const msg = !a && !b ? 'La cuerda está quieta. ¿Quién tira primero?' : diff === 0 ? 'Igualados. Cualquier detalle decide.' : diff > 0 ? `Vas ganando por <b>${diff}</b> ${diff === 1 ? 'punto' : 'puntos'}` : `${name} gana por <b>${-diff}</b> ${diff === -1 ? 'punto' : 'puntos'}`;
  const history = u.past.filter((w) => w.winner).slice(-8).reverse();
  const wm = C.medals(shared(d.partner), { today, wins: u.theirs, challenge: d.challenge }).filter((m) => d.partner.profile.share_workouts || !['t10', 't1000'].includes(m.id));
  return `<div class="card pad r-duel" style="--a:${d.mine.profile.color};--b:${d.partner.profile.color}">
      <div class="r-duel-top"><span>Esta semana</span><span>${left === 0 ? 'Último día' : left === 1 ? 'Queda 1 día' : `Quedan ${left} días`}</span></div>
      <div class="r-score">
        <div data-k="da" data-p="${a / 100}"><b data-num="100">${a}</b><span>${first(d.mine)}</span></div>
        <div data-k="db" data-p="${b / 100}"><b data-num="100">${b}</b><span>${name}</span></div>
      </div>
      <div class="r-tug ${diff > 0 ? 'left' : diff < 0 ? 'right' : ''}" data-k="tug" data-from="0.5" data-p="${knot}">
        ${avatar(d.mine, 'l')}<div class="r-rope"><i class="r-mid"></i><i class="r-knot"></i></div>${avatar(d.partner, 'r')}</div>
      <p class="r-line">${msg}</p>
      <p class="muted small center">Cada hábito cumplido suma. El máximo son 100 puntos por semana.</p>
    </div>
    <button class="card r-bet" data-r="bet"><span class="r-bet-icon">🎲</span><span><small>Apuesta de la semana</small><b>${bet ? x.esc(bet.stake) : '¿Qué os jugáis?'}</b></span><span class="free-arrow">›</span></button>
    <div class="r-crowns">
      <div class="card ${u.mine > u.theirs ? 'lead' : ''}"><span>👑</span><b>${u.mine}</b><small>${first(d.mine)}</small></div>
      <div class="card ${u.theirs > u.mine ? 'lead' : ''}"><span>👑</span><b>${u.theirs}</b><small>${name}</small></div>
      <div class="card"><span>🤝</span><b>${Math.round((a + b) / 2)}</b><small>Media en equipo</small></div>
    </div>
    ${history.length ? `<div class="card pad"><div class="card-title">Semanas anteriores</div>${history.map((w) => {
      const st = d.bets.find((y) => y.week_start === w.iso);
      return `<div class="r-week"><span class="r-week-date">${S.fmtShort(w.monday)}</span><span class="r-week-score"><b class="${w.winner === 'me' ? 'win' : ''}" style="--c:${d.mine.profile.color}">${w.me}</b><i>–</i><b class="${w.winner === 'partner' ? 'win' : ''}" style="--c:${d.partner.profile.color}">${w.partner}</b></span><span class="r-week-win">${w.winner === 'tie' ? '🤝 Empate' : `👑 ${w.winner === 'me' ? first(d.mine) : name}`}${st ? `<small>${x.esc(st.stake)}</small>` : ''}</span></div>`;
    }).join('')}</div>` : ''}
    ${medalCard(d.mine, myMedals())}${medalCard(d.partner, wm)}`;
}

function medalCard(p, list) {
  const got = list.filter((m) => m.got).length;
  return `<div class="card pad"><div class="card-title r-person">${avatar(p)} Medallas de ${first(p)} <span class="muted r-right">${got}/${list.length}</span></div>
    <div class="r-medals">${list.map((m) => `<div class="r-medal ${m.got ? 'got' : ''}"><span>${m.icon}</span><small>${m.name}</small>${m.got ? '' : `<em>${fmt(m.value)}/${fmt(m.need)}</em>`}</div>`).join('')}</div></div>`;
}

/* ---------- Métricas ---------- */

/** Gráfico de líneas. series: [{color, label, points: [número|null], dash, dots}] */
function lineChart(series, labels, { min, max, unit = '' }) {
  const W = 340, H = 170, L = 34, R = 10, T = 12, B = 22;
  const n = labels.length, X = (i) => L + (n === 1 ? (W - L - R) / 2 : (i / (n - 1)) * (W - L - R)), Y = (v) => T + (1 - (v - min) / (max - min || 1)) * (H - T - B);
  const grid = [0, 0.5, 1].map((k) => { const v = min + (max - min) * k; return `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${L - 6}" y="${Y(v) + 3}" text-anchor="end">${fmt(v, 1)}${unit}</text>`; }).join('');
  const every = Math.max(1, Math.ceil(n / 5));
  const xl = labels.map((l, i) => ((n - 1 - i) % every === 0 ? `<text x="${X(i)}" y="${H - 6}" text-anchor="${n > 1 && i === n - 1 ? 'end' : n > 1 && i === 0 ? 'start' : 'middle'}">${l}</text>` : '')).join('');
  const lines = series.map((s) => {
    if (s.dots) return s.points.map((v, i) => (v == null ? '' : `<circle cx="${X(i)}" cy="${Y(v)}" r="2.4" fill="${s.color}" opacity=".35"/>`)).join('');
    const pts = s.points.map((v, i) => (v == null ? null : [X(i), Y(v)])).filter(Boolean);
    if (!pts.length) return '';
    const end = pts[pts.length - 1];
    return `<polyline points="${pts.map((p) => p.map((c) => c.toFixed(1)).join(',')).join(' ')}" stroke="${s.color}" class="${s.dash ? 'dash' : 'line'}" ${s.dash ? '' : 'pathLength="1"'}/>${s.dash ? '' : `<circle cx="${end[0]}" cy="${end[1]}" r="4.5" fill="${s.color}" class="end"/>`}`;
  }).join('');
  return `<svg class="r-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${series.map((s) => s.label).filter(Boolean).join(' y ')}">${grid}${xl}${lines}</svg>`;
}
const legend = (items) => `<div class="legend r-legend">${items.map(([c, l]) => `<i class="key" style="background:${c}"></i><span>${l}</span>`).join('')}</div>`;

function heatmap(p) {
  const today = S.today(), start = S.addDays(S.startOfWeek(today), -7 * 15), tISO = S.toISO(today);
  const cols = Array.from({ length: 16 }, (_, w) => `<div class="heat-col">${Array.from({ length: 7 }, (_, j) => {
    const day = S.addDays(start, w * 7 + j), iso = S.toISO(day);
    const s = iso > tISO ? null : C.dayScore(p, iso);
    return `<span class="cell ${iso > tISO ? 'future' : s == null ? 'none' : ''}" ${s == null ? '' : `style="background:color-mix(in srgb, var(--c) ${Math.round(s * 100)}%, var(--heat-0))"`} title="${S.fmtShort(day)}: ${pct(s)}"></span>`;
  }).join('')}</div>`).join('');
  return `<div class="r-heat" style="--c:${p.profile.color}"><div class="r-person small">${avatar(p)} <b>${first(p)}</b></div><div class="heat">${cols}</div></div>`;
}

function viewMetricas() {
  const today = S.today(), a = shared(d.mine), b = shared(d.partner), people = b ? [a, b] : [a];
  if (!d.mine.habits.length && !d.partner?.habits.length) return '<div class="empty card"><div class="empty-emoji">📊</div><p>Cuando apuntéis hábitos, aquí veréis cómo vais.</p></div>';
  let ws = C.weeks(a, b, today, 12);
  while (ws.length > 2 && ws[0].me == null && ws[0].partner == null) ws = ws.slice(1);
  const now = ws[ws.length - 1], last = ws[ws.length - 2];
  const delta = (k) => (now[k] == null || last?.[k] == null ? '' : `<small>semana pasada: ${last[k]}</small>`);
  const summary = `<div class="r-sum">${people.map((p, i) => { const k = i ? 'partner' : 'me'; return `<div class="card" style="--c:${p.profile.color}">${avatar(p)}<b>${now[k] ?? '—'}</b><span>puntos esta semana</span>${delta(k)}</div>`; }).join('')}</div>`;
  const full = ws.filter((w) => !w.current && (w.me != null || w.partner != null)); // la actual aún no ha terminado: bajaría sin motivo
  const line = full.length < 2 ? '<div class="card pad"><div class="card-title">Puntos por semana</div><p class="muted small">Con dos semanas completas veréis aquí quién va en cabeza.</p></div>' : `<div class="card pad"><div class="card-title">Puntos por semana</div>
    ${lineChart([{ color: a.profile.color, label: first(a), points: full.map((w) => w.me) }, ...(b ? [{ color: b.profile.color, label: first(b), points: full.map((w) => w.partner) }] : [])], full.map((w) => S.fmtShort(w.monday)), { min: Math.max(0, Math.floor((Math.min(...full.flatMap((w) => [w.me, w.partner]).filter((v) => v != null)) - 5) / 20) * 20), max: 100 })}
    ${legend(people.map((p) => [p.profile.color, first(p)]))}<p class="muted small">Solo semanas terminadas.</p></div>`;
  const heat = `<div class="card pad"><div class="card-title">Constancia <span class="muted">· 16 semanas</span></div>${people.map(heatmap).join('')}<p class="muted small">Más color, mejor día.</p></div>`;
  const rank = people.map((p) => {
    const r = C.habitRanking(p, today);
    return r.length ? `<div class="card pad"><div class="card-title r-person">${avatar(p)} Hábitos de ${first(p)} <span class="muted r-right">4 semanas</span></div>${r.map(({ habit: h, rate }, i) => `<div class="hrow" style="--c:${h.color}"><div class="hrow-head"><span><span class="cat-badge sm">${x.esc(h.icon)}</span>${x.esc(h.name)}${i === 0 && r.length > 1 && rate >= 0.5 ? ' 🌟' : ''}</span><b>${pct(rate)}</b></div><div class="r-bar" data-k="r${h.id}" data-p="${rate}"><i></i></div></div>`).join('')}</div>` : '';
  }).join('');

  const monday = S.startOfWeek(today);
  const wkPeople = people.filter((p, i) => !i || p.profile.share_workouts);
  const wk = Array.from({ length: 8 }, (_, i) => {
    const m = S.addDays(monday, -7 * (7 - i)), from = S.toISO(m), to = S.toISO(S.addDays(m, 6));
    return { m, v: wkPeople.map((p) => p.workouts.filter((w) => w.date >= from && w.date <= to).reduce((s, w) => s + w.minutes, 0)) };
  });
  const maxW = Math.max(...wk.flatMap((w) => w.v));
  const workouts = maxW ? `<div class="card pad"><div class="card-title">Minutos de entreno por semana</div><div class="r-bars">${wk.map((w, i) => `<div><div class="r-bars-col">${w.v.map((v, j) => `<span style="--c:${wkPeople[j].profile.color}" data-k="w${j}${i}" data-p="${v / maxW}" title="${v} min"><i></i></span>`).join('')}</div><small>${i === 7 ? 'Esta' : i % 2 ? S.fmtShort(w.m) : ''}</small></div>`).join('')}</div>
    <p class="r-totals">${wkPeople.map((p, j) => `<span><i class="key" style="background:${p.profile.color}"></i>${first(p)}: <b>${wk[7].v[j]} min</b> esta semana</span>`).join('')}</p></div>` : '';

  const rec = people.map((p) => C.records(p, today));
  const cell = (r, f) => rec.map((y) => `<td>${f(y)}</td>`).join('');
  const recs = `<div class="card pad"><div class="card-title">Récords</div><table class="r-table"><thead><tr><th></th>${people.map((p) => `<th>${x.esc(p.profile.emoji)} ${first(p)}</th>`).join('')}</tr></thead><tbody>
    <tr><th>Mejor semana</th>${cell(rec, (r) => `${r.bestWeek} pts`)}</tr>
    <tr><th>Mejor racha</th>${cell(rec, (r) => `${r.streak.best} ${r.streak.best === 1 ? 'día' : 'días'}`)}</tr>
    <tr><th>Mejor hábito</th>${cell(rec, (r) => (r.bestHabit ? `${x.esc(r.bestHabit.habit.icon)} ${r.bestHabit.best} ${r.bestHabit.unit === 'sem' ? 'sem.' : 'días'}` : '—'))}</tr>
    <tr><th>Máximo en un día</th>${cell(rec, (r) => r.maxes.map((m) => `${x.esc(m.habit.icon)} ${fmt(m.max)}${m.habit.unit === 'pasos' ? '' : unitOf(m.habit)}`).join('<br>') || '—')}</tr></tbody></table></div>`;
  return summary + line + rank + heat + workouts + recs;
}

/* ---------- Cuerpo ---------- */

function bodySeries(rows, key) { return rows.filter((b) => b[key] != null).map((b) => ({ date: b.date, value: Number(b[key]) })); }

function bodyChart(points, col, goal, unit) {
  const cut = S.toISO(S.addDays(S.today(), -120));
  const tr = C.trend(points), recent = points.filter((p) => p.date >= cut), tRecent = tr.filter((p) => p.date >= cut);
  if (recent.length < 2) return '<p class="muted small">Con dos registros ya verás aquí la gráfica.</p>';
  // eje temporal real: un hueco por día
  const start = S.parseISO(recent[0].date), n = S.diffDays(start, S.parseISO(recent[recent.length - 1].date)) + 1;
  const fill = (list) => { const m = new Map(list.map((p) => [p.date, p.value])); return Array.from({ length: n }, (_, i) => m.get(S.toISO(S.addDays(start, i))) ?? null); };
  const vals = [...recent.map((p) => p.value), ...(goal ? [goal] : [])];
  const lo = Math.min(...vals), hi = Math.max(...vals), pad = Math.max(0.5, (hi - lo) * 0.1);
  return lineChart([{ color: col, points: fill(recent), dots: true }, { color: col, label: 'Tendencia', points: fill(tRecent) }, ...(goal ? [{ color: 'var(--good)', label: 'Objetivo', points: Array(n).fill(goal), dash: true }] : [])],
    Array.from({ length: n }, (_, i) => S.fmtShort(S.addDays(start, i))), { min: lo - pad, max: hi + pad, unit })
    + legend([[col, 'Tendencia (media de 7 días)'], ...(goal ? [['var(--good)', 'Objetivo']] : [])]);
}

function viewCuerpo() {
  const todayISO = S.toISO(S.today()), p = d.mine.profile;
  const now = d.body.find((b) => b.date === todayISO);
  const pts = bodySeries(d.body, 'weight'), tr = C.trend(pts);
  const cur = tr[tr.length - 1]?.value, rate = C.weeklyRate(tr), prog = C.goalProgress(tr, d.goal);
  const stats = tr.length ? `<div class="mini-kpis">
      <div><b>${fmt(cur, 1)}<small> kg</small></b><span>tendencia</span></div>
      <div><b>${signed(cur - tr[0].value)}<small> kg</small></b><span>desde el inicio</span></div>
      <div><b>${d.goal ? fmt(Math.abs(cur - d.goal), 1) + '<small> kg</small>' : '—'}</b><span>${d.goal ? 'para el objetivo' : 'sin objetivo'}</span></div></div>
      ${prog != null ? `<div class="r-goal"><span class="r-bar" data-k="goal" data-p="${prog}"><i></i></span><b>${pct(prog)}</b></div>` : ''}` : '';
  const fast = rate != null && rate < -1 ? `<div class="r-note">⚠️ Estás bajando un ${fmt(-rate, 1)} % por semana. En definición se suele recomendar no pasar del 1 %, para no perder músculo ni energía.</div>` : '';
  const m = ui.bodyMetric === 'weight' ? 'waist' : ui.bodyMetric, mp = bodySeries(d.body, m);
  const measures = `<div class="card pad"><div class="card-title">Medidas</div>
      <div class="pills r-mini-pills">${MEASURES.map(([k, l]) => `<button class="pill ${k === m ? 'sel' : ''}" data-r="metric" data-m="${k}">${l}</button>`).join('')}</div>
      ${mp.length ? `<p class="r-big">${fmt(mp[mp.length - 1].value, 1)} cm <small>${mp.length > 1 ? signed(mp[mp.length - 1].value - mp[0].value) + ' cm desde el inicio' : ''}</small></p>${bodyChart(mp, p.color, null, '')}` : '<p class="muted small">Sin registros. A veces bajan los centímetros aunque la báscula no se mueva.</p>'}</div>`;

  let theirs = '';
  if (d.partner) {
    const pp = d.partner.profile, parts = [];
    const show = (key, label, mode, unit) => {
      const s = bodySeries(d.partnerBody, key);
      if (!s.length) return;
      const v = C.trend(s)[s.length - 1].value;
      parts.push(`<p class="r-big">${mode === 'pct' ? signed(v) + ' %' : fmt(v, 1) + ' ' + unit} <small>${label}${mode === 'pct' ? ' desde el inicio' : ''}</small></p>${key === 'weight' ? bodyChart(s, pp.color, null, mode === 'pct' ? '%' : '') : ''}`);
    };
    if (pp.share_weight !== 'none') show('weight', 'de peso', pp.share_weight, 'kg');
    if (pp.share_measures !== 'none') for (const [k, l] of MEASURES) show(k, `de ${l.toLowerCase()}`, pp.share_measures, 'cm');
    const hidden = pp.share_weight === 'none' && pp.share_measures === 'none';
    theirs = `<div class="card pad"><div class="card-title r-person">${avatar(d.partner)} ${first(d.partner)}</div>${parts.join('') || `<p class="muted small">${hidden ? 'Prefiere no compartir su peso ni sus medidas.' : 'Todavía no ha registrado nada.'}</p>`}</div>`;
  }
  const L = { none: 'nada', pct: 'solo el %', full: 'el número' };
  return `<form class="card pad r-body-form" id="r-body">
      <div class="card-title">Registrar <input type="date" name="date" value="${todayISO}" max="${todayISO}" aria-label="Fecha del registro"></div>
      <div class="r-weigh"><input class="input big" name="weight" inputmode="decimal" placeholder="0,0" value="${now?.weight != null ? fmt(now.weight) : ''}" aria-label="Peso en kilos"><span>kg</span><button class="btn primary" type="submit">Guardar</button></div>
      <details><summary>Añadir medidas (cm)</summary><div class="r-measures">${MEASURES.map(([k, l]) => `<label class="field"><span>${l}</span><input class="input" name="${k}" inputmode="decimal" value="${now?.[k] != null ? fmt(now[k]) : ''}"></label>`).join('')}</div></details>
      <button type="button" class="link r-del-body" data-r="del-body" hidden>Borrar este registro</button>
    </form>
    <div class="card pad"><div class="card-title">Peso <button class="link" data-r="goal">${d.goal ? 'Cambiar objetivo' : '＋ Objetivo'}</button></div>${stats}${fast}${bodyChart(pts, p.color, d.goal, '')}
      <p class="muted small">El peso sube y baja cada día por el agua. Fíjate en la línea, no en los puntos.</p></div>
    ${measures}
    ${d.partner ? `<button class="card r-bet" data-r="settings"><span class="r-bet-icon">🔒</span><span><small>Qué ve ${first(d.partner)}</small><b>Peso: ${L[p.share_weight]} · Medidas: ${L[p.share_measures]}</b></span><span class="free-arrow">›</span></button>` : ''}
    ${theirs}`;
}

const parseNum = (s) => { const t = String(s ?? '').trim(); if (!t) return null; const n = Number(t.replace(',', '.')); return Number.isFinite(n) ? n : NaN; };

function wireBody() {
  const form = x.$('#r-body'), del = form.querySelector('.r-del-body');
  const fill = () => {
    const row = d.body.find((b) => b.date === form.date.value);
    for (const k of ['weight', 'waist', 'hip', 'chest']) form[k].value = row?.[k] != null ? fmt(row[k]) : '';
    del.hidden = !row;
  };
  form.date.addEventListener('change', fill);
  fill();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const date = form.date.value;
    const vals = Object.fromEntries(['weight', 'waist', 'hip', 'chest'].map((k) => [k, parseNum(form[k].value)]));
    const limits = { weight: [20, 400], waist: [20, 300], hip: [20, 300], chest: [20, 300] };
    if (!date || date > S.toISO(S.today())) return x.toast('Elige una fecha válida');
    if (Object.values(vals).every((v) => v == null)) return x.toast('Escribe al menos un dato');
    for (const [k, v] of Object.entries(vals)) if (v != null && !(v >= limits[k][0] && v <= limits[k][1])) return x.toast('Revisa los números, hay alguno raro');
    await saveForm(() => x.db.reto.saveBody({ date, ...vals }), 'Guardado');
  };
}

/* ============ Celebraciones ============ */

function confetti() {
  if (calm()) return;
  const c = document.createElement('canvas');
  c.className = 'r-confetti';
  c.width = innerWidth; c.height = innerHeight;
  document.body.append(c);
  const g = c.getContext('2d');
  const bits = Array.from({ length: 130 }, () => ({ x: c.width / 2 + (Math.random() - 0.5) * 80, y: c.height * 0.45, vx: (Math.random() - 0.5) * 15, vy: -7 - Math.random() * 11, s: 5 + Math.random() * 6, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.35, c: COLORS[Math.floor(Math.random() * 11)] }));
  const t0 = performance.now();
  let lastT = t0;
  const tick = (t) => {
    const k = Math.min(2.5, (t - lastT) / 16.7), age = t - t0;
    lastT = t;
    g.clearRect(0, 0, c.width, c.height);
    g.globalAlpha = Math.max(0, Math.min(1, (2600 - age) / 600));
    for (const b of bits) {
      b.vy += 0.38 * k; b.vx *= 0.985 ** k; b.x += b.vx * k; b.y += b.vy * k; b.r += b.vr * k;
      g.save(); g.translate(b.x, b.y); g.rotate(b.r); g.fillStyle = b.c; g.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2); g.restore();
    }
    if (age < 2600) requestAnimationFrame(tick); else c.remove();
  };
  requestAnimationFrame(tick);
}

function overlay(emoji, title, text) {
  document.querySelector('.r-overlay')?.remove();
  const el = document.createElement('div');
  el.className = 'r-overlay';
  el.innerHTML = `<div class="r-pop" role="dialog" aria-modal="true"><div class="r-pop-emoji">${emoji}</div><h2>${title}</h2><p>${text}</p><button class="btn primary block">¡Vamos!</button></div>`;
  el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('button')) { el.remove(); announce(); } });
  document.body.append(el);
  el.querySelector('button').focus();
}

/** Al abrir: ganador de la semana pasada y medallas nuevas. Cada cosa se enseña una sola vez. */
function announce() {
  if (!x.isActive() || sheetOpen() || !d?.mine) return;
  if (d.partner) {
    const u = duel(2), last = u.ws[0];
    if (last.winner && store.get('week') !== last.iso) {
      store.set('week', last.iso);
      const bet = d.bets.find((b) => b.week_start === last.iso);
      const stake = bet ? `<br><br>Os jugabais: <b>${x.esc(bet.stake)}</b>` : '';
      const score = `${first(d.mine)} ${last.me} · ${last.partner} ${first(d.partner)}`;
      if (last.winner === 'tie') overlay('🤝', 'Semana empatada', score + stake);
      else if (last.winner === 'me') { overlay('👑', '¡La semana es tuya!', score + stake); confetti(); }
      else overlay('👑', `La semana es de ${first(d.partner)}`, `${score}${stake}<br><br>Esta semana empezáis de cero.`);
      return;
    }
  }
  const got = myMedals().filter((m) => m.got);
  const seen = store.get('medals');
  store.set('medals', JSON.stringify([...new Set([...(seen ? JSON.parse(seen) : []), ...got.map((m) => m.id)])]));
  if (seen == null) return; // primera vez en este móvil: no repasar medallas antiguas
  const fresh = got.filter((m) => !JSON.parse(seen).includes(m.id));
  if (fresh.length) { overlay(fresh.map((m) => m.icon).join(' '), fresh.length === 1 ? '¡Medalla nueva!' : '¡Medallas nuevas!', fresh.map((m) => m.name).join('<br>')); confetti(); }
}

/* ============ Acciones ============ */

function setLog(h, iso, value) {
  const k = h.id + '|' + iso, before = C.dayScore(d.mine, iso) ?? 0, was = C.progressOn(d.mine, h, iso);
  const log = value == null ? null : { value: Math.max(0, Math.round(value * 1000) / 1000), target: h.target };
  if (log) d.mine.logs.set(k, log); else d.mine.logs.delete(k);
  d.raw = '';
  save(() => x.db.reto.setLog(h.id, iso, log)).catch(() => {});
  navigator.vibrate?.(8);
  render();
  const now = C.progressOn(d.mine, h, iso);
  if (was < 1 && now >= 1) {
    x.app.querySelector(`[data-tile="${h.id}"]`)?.classList.add('pop');
    const after = C.dayScore(d.mine, iso);
    const dailies = d.mine.habits.filter((y) => C.activeOn(y, iso) && !y.times_per_week);
    if (before < 1 && after >= 1 && dailies.length) { confetti(); x.toast('¡Día completo! 🎉'); }
  }
}

async function onClick(e) {
  const b = e.target.closest('[data-r]');
  if (!b || !x.isActive()) return;
  const act = b.dataset.r, iso = S.toISO(ui.date);
  if (act === 'retry') { error = null; render(); await reload(); return; }
  if (!d) return;
  const h = d.mine?.habits.find((y) => y.id === b.dataset.id);
  const log = h && C.logOf(d.mine, h, iso);
  if (act === 'tab') { ui.tab = b.dataset.tab; prev = {}; render(); scrollTo(0, 0); }
  else if (act === 'day') { const n = S.addDays(ui.date, +b.dataset.dir); if (n <= S.today()) { ui.date = n; render(); } }
  else if (act === 'check') {
    if (log?.value >= 1) { if (h.auto_workout && d.mine.workouts.some((w) => w.date === iso)) x.toast('Borra el entreno de ese día para desmarcarlo'); else setLog(h, iso, null); }
    else if (h.auto_workout) workoutSheet(); else setLog(h, iso, 1);
  } else if (act === 'zero') setLog(h, iso, 0);
  else if (act === 'step') {
    const dir = +b.dataset.dir;
    if (dir < 0 && h.kind === 'limit' && log?.value === 0) setLog(h, iso, null);
    else { const v = (log?.value || 0) + dir * h.step; setLog(h, iso, v <= 0 && h.kind === 'amount' ? null : v); }
  } else if (act === 'type') valueSheet(h, iso);
  else if (act === 'habit') habitSheet(h);
  else if (act === 'new-habit') templateSheet();
  else if (act === 'workout') workoutSheet();
  else if (act === 'del-workout') { if (confirm('¿Borrar este entreno?')) removeWorkout(b.dataset.id); }
  else if (act === 'settings') settingsSheet();
  else if (act === 'challenge') challengeSheet();
  else if (act === 'bet') betSheet();
  else if (act === 'goal') goalSheet();
  else if (act === 'metric') { ui.bodyMetric = b.dataset.m; render(); }
  else if (act === 'del-body') { const date = x.$('#r-body').date.value; if (confirm('¿Borrar el registro de ese día?')) await saveForm(() => x.db.reto.deleteBody(date, d.me)); }
}

/* ============ Hojas ============ */

const actions = (extra = '') => `<div class="sheet-actions">${extra}<button type="button" class="btn ghost" data-close>Cancelar</button><button class="btn primary" type="submit">Guardar</button></div>`;

/** Abre una hoja con formulario. onSave devuelve la promesa de saveForm (o nada si no valida) */
function formSheet(html, onSave, onChange) {
  const el = x.openSheet(html);
  const form = el.querySelector('form');
  wirePicks(form, onChange);
  el.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) x.closeSheet(); });
  form.onsubmit = async (e) => {
    e.preventDefault();
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    await onSave(form, new FormData(form));
    btn.disabled = false;
  };
  return form;
}

function valueSheet(h, iso) {
  const log = C.logOf(d.mine, h, iso);
  const form = formSheet(`<h2>${x.esc(h.icon)} ${x.esc(h.name)}</h2><form class="form"><div class="r-weigh"><input class="input big" name="v" inputmode="decimal" value="${log ? String(log.value).replace('.', ',') : ''}" placeholder="0"><span>${x.esc(h.unit)}</span></div>${actions()}</form>`,
    (f, data) => {
      // "10.500" son diez mil quinientos; "1.5" es uno y medio
      const raw = data.get('v').trim().replace(/^(\d{1,3})((?:\.\d{3})+)(?=,|$)/, (m) => m.replace(/\./g, ''));
      const v = parseNum(raw);
      if (v != null && !(v >= 0)) return x.toast('Escribe un número');
      x.closeSheet();
      setLog(h, iso, v);
    });
  form.v.focus(); form.v.select();
}

function templateSheet() {
  const have = new Set(d.mine.habits.filter((h) => !h.archived_on).map((h) => h.name));
  const list = TEMPLATES.filter((t) => !have.has(t.name));
  const info = (t) => (t.times_per_week ? `${t.times_per_week} veces por semana` : t.kind === 'limit' ? `Máximo ${t.target} al día` : `${fmt(t.target)} ${t.unit || 'al día'}`);
  const el = x.openSheet(`<h2>¿Qué quieres mejorar?</h2><p class="sheet-sub">Toca para añadir. Luego puedes cambiar el objetivo.</p>
    <div class="r-templates">${list.map((t, i) => `<button data-t="${i}" style="--c:${t.color}"><span class="cat-badge">${t.icon}</span><span><b>${t.name}</b><small>${info(t)}</small></span><em>＋</em></button>`).join('')}</div>
    <div class="sheet-actions"><button class="btn ghost" id="r-own">Crear uno propio</button><button class="btn primary" id="r-ok">Listo</button></div>`);
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-t]');
    if (!b || b.disabled) return;
    b.disabled = true; b.querySelector('em').textContent = '✓';
    const position = d.mine.habits.length + el.querySelectorAll('[data-t]:disabled').length;
    try { await save(() => x.db.reto.saveHabit({ unit: '', step: 1, times_per_week: null, auto_workout: false, private: false, ...list[+b.dataset.t], start_date: S.toISO(S.today()), position })); }
    catch { b.disabled = false; b.querySelector('em').textContent = '＋'; }
  });
  const done = async () => { await queue; if (loading) await loading; await reload(); };
  x.$('#r-own').onclick = async () => { x.closeSheet(); await done(); habitSheet(); };
  x.$('#r-ok').onclick = async () => { x.closeSheet(); await done(); };
  x.$('.sheet-backdrop').addEventListener('click', done);
}

function habitSheet(h) {
  const isNew = !h, todayISO = S.toISO(S.today());
  const t = h || { name: '', icon: '✨', color: COLORS[d.mine.habits.length % COLORS.length], kind: 'check', target: 1, unit: '', step: 1, times_per_week: null, auto_workout: false, private: false };
  const form = formSheet(`<h2>${isNew ? 'Nuevo hábito' : 'Editar hábito'}</h2><form class="form">
      <input class="input big" name="name" placeholder="¿Qué hábito?" value="${x.esc(t.name)}" required maxlength="30">
      ${isNew ? `<div class="field-label">¿Cómo se mide?</div>${segPick('kind', [['check', 'Sí / no'], ['amount', 'Cantidad'], ['limit', 'Máximo']], t.kind)}` : `<input type="hidden" data-fixed="${t.kind}">`}
      <div class="r-row" data-show="amount limit">
        <label class="field"><span data-target>Objetivo</span><input class="input" name="target" inputmode="decimal" value="${String(t.target).replace('.', ',')}"></label>
        <label class="field"><span>Unidad</span><input class="input" name="unit" value="${x.esc(t.unit)}" maxlength="10" placeholder="L, pasos…"></label>
        <label class="field"><span>Sumar de</span><input class="input" name="step" inputmode="decimal" value="${String(t.step).replace('.', ',')}"></label></div>
      <div class="field-label">¿Cada cuánto?</div>${segPick('freq', [['day', 'Cada día'], ['week', 'Veces por semana']], t.times_per_week ? 'week' : 'day')}
      <div class="inline" data-freq="week"><input class="input num" type="number" name="times" min="1" max="7" value="${t.times_per_week || 4}"> veces por semana</div>
      <div class="field-label">Icono</div>${picks('icon', ICONS, t.icon)}
      <div class="field-label">Color</div>${picks('color', COLORS, t.color)}
      <label class="r-switch" data-show="check"><input type="checkbox" name="auto" ${t.auto_workout ? 'checked' : ''}><span><b>Es mi entreno</b><small>Se marca solo al apuntar un entreno</small></span></label>
      <label class="r-switch"><input type="checkbox" name="private" ${t.private ? 'checked' : ''}><span><b>Privado</b><small>Tu pareja no lo ve y no cuenta para el duelo</small></span></label>
      ${actions(isNew ? '' : '<button type="button" class="btn ghost danger" id="r-del">Quitar</button>')}</form>`,
  (f, data) => {
    const kind = f.dataset.kind || t.kind, name = data.get('name').trim();
    const target = kind === 'check' ? 1 : parseNum(data.get('target')), step = kind === 'check' ? 1 : parseNum(data.get('step'));
    if (!name) return;
    if (!(target >= 0) || target == null || (kind === 'amount' && !(target > 0))) return x.toast('Revisa el objetivo');
    if (!(step > 0)) return x.toast('Revisa el "Sumar de"');
    const payload = {
      id: h?.id, name, kind, target, step, icon: f.dataset.icon, color: f.dataset.color, unit: kind === 'check' ? '' : data.get('unit').trim(),
      times_per_week: f.dataset.freq === 'week' ? Math.min(7, Math.max(1, parseInt(data.get('times'), 10) || 1)) : null,
      auto_workout: kind === 'check' && !!data.get('auto'), private: !!data.get('private'),
      ...(isNew ? { start_date: todayISO, position: d.mine.habits.length } : {}),
    };
    const log = h && C.logOf(d.mine, h, todayISO);
    return saveForm(async () => {
      await x.db.reto.saveHabit(payload);
      if (log && log.target !== target) await x.db.reto.setLog(h.id, todayISO, { value: log.value, target }); // el objetivo nuevo vale ya para hoy
    }, isNew ? 'Hábito creado' : 'Cambios guardados');
  }, () => sync());
  const sync = () => {
    const kind = form.dataset.kind || t.kind;
    form.querySelectorAll('[data-show]').forEach((el) => { el.hidden = !el.dataset.show.split(' ').includes(kind); });
    form.querySelector('[data-freq="week"].inline').hidden = form.dataset.freq !== 'week';
    form.querySelector('[data-target]').textContent = kind === 'limit' ? 'Máximo' : 'Objetivo';
  };
  sync();
  x.$('#r-del')?.addEventListener('click', async () => {
    const used = [...d.mine.logs.keys()].some((k) => k.startsWith(h.id + '|') && !k.endsWith(todayISO));
    if (!confirm(used ? `¿Quitar "${h.name}"? Deja de aparecer desde hoy. Lo que ya hiciste sigue contando en tus métricas.` : `¿Eliminar "${h.name}"?`)) return;
    await saveForm(() => (used ? x.db.reto.saveHabit({ id: h.id, archived_on: todayISO }) : x.db.reto.deleteHabit(h.id)));
  });
}

function workoutSheet() {
  const iso = S.toISO(ui.date);
  formSheet(`<h2>Apuntar entreno</h2><p class="sheet-sub">${S.relative(ui.date, S.today())}</p><form class="form">
      <div class="r-wtypes" data-pick="type" data-value="Fuerza">${WORKOUTS.map((w, i) => `<button type="button" data-v="${w}" class="${i ? '' : 'sel'}"><span>${WORKOUT_ICON[w]}</span>${w}</button>`).join('')}</div>
      <div class="field-label">Minutos</div><div class="r-weigh"><input class="input big" name="min" type="number" inputmode="numeric" min="1" max="1000" value="45" required><span>min</span></div>${actions()}</form>`,
  async (f, data) => {
    const minutes = parseInt(data.get('min'), 10);
    if (!(minutes >= 1 && minutes <= 1000)) return x.toast('Revisa los minutos');
    try {
      const w = await save(() => x.db.reto.addWorkout({ date: iso, type: f.dataset.type, minutes }));
      d.mine.workouts.push(w); d.raw = '';
      x.closeSheet();
      const autos = d.mine.habits.filter((h) => h.auto_workout && C.activeOn(h, iso) && C.progressOn(d.mine, h, iso) < 1);
      autos.forEach((h) => setLog(h, iso, 1));
      if (!autos.length) render();
      x.toast('Entreno apuntado 💪');
    } catch { /* ya avisado */ }
  });
}

async function removeWorkout(id) {
  const w = d.mine.workouts.find((y) => y.id === id);
  if (!w) return;
  try { await save(() => x.db.reto.deleteWorkout(id)); } catch { return; }
  d.mine.workouts = d.mine.workouts.filter((y) => y.id !== id); d.raw = '';
  if (!d.mine.workouts.some((y) => y.date === w.date)) d.mine.habits.filter((h) => h.auto_workout && C.logOf(d.mine, h, w.date)).forEach((h) => setLog(h, w.date, null));
  render();
}

function challengeSheet() {
  if (!d.couple) return settingsSheet();
  const c = d.challenge, today = S.today();
  formSheet(`<h2>Vuestro reto</h2><form class="form">
      <label class="field"><span>Nombre</span><input class="input" name="name" value="${x.esc(c?.name || 'Definición')}" maxlength="30" required></label>
      <div class="r-row two"><label class="field"><span>Empieza</span><input class="input" type="date" name="start" value="${c?.start_date || S.toISO(today)}" required></label>
      <label class="field"><span>Termina</span><input class="input" type="date" name="end" value="${c?.end_date || S.toISO(S.addDays(today, 83))}" required></label></div>
      <p class="muted small">Lo veis y lo podéis cambiar los dos.</p>${actions(c ? '<button type="button" class="btn ghost danger" id="r-end">Quitar</button>' : '')}</form>`,
  (f, data) => {
    if (data.get('end') <= data.get('start')) return x.toast('El final tiene que ser después del inicio');
    return saveForm(() => x.db.reto.saveChallenge({ couple_id: d.couple.id, name: data.get('name').trim() || 'Reto', start_date: data.get('start'), end_date: data.get('end') }));
  });
  x.$('#r-end')?.addEventListener('click', () => { if (confirm('¿Quitar el reto? Vuestros hábitos y registros no se borran.')) saveForm(() => x.db.reto.deleteChallenge(d.couple.id)); });
}

function betSheet() {
  const week = S.toISO(S.startOfWeek(S.today())), bet = d.bets.find((b) => b.week_start === week);
  const ideas = ['Quien pierda hace la cena', 'Desayuno en la cama', 'Elegir la película', 'Masaje de 15 minutos', 'Quien pierda friega dos días'];
  const form = formSheet(`<h2>¿Qué os jugáis?</h2><p class="sheet-sub">Se decide el domingo por la noche.</p><form class="form"><input class="input" name="stake" maxlength="80" required value="${x.esc(bet?.stake || '')}" placeholder="Escribe la apuesta">
      <div class="chips wrap">${ideas.map((i) => `<button type="button" class="chip" data-idea>${i}</button>`).join('')}</div>${actions()}</form>`,
  (f, data) => { const stake = data.get('stake').trim(); return stake && saveForm(() => x.db.reto.saveBet({ couple_id: d.couple.id, week_start: week, stake })); });
  form.addEventListener('click', (e) => { const i = e.target.closest('[data-idea]'); if (i) form.stake.value = i.textContent; });
}

function goalSheet() {
  formSheet(`<h2>Peso objetivo</h2><p class="sheet-sub">Solo lo ves tú.</p><form class="form"><div class="r-weigh"><input class="input big" name="goal" inputmode="decimal" value="${d.goal ? fmt(d.goal) : ''}" placeholder="0,0"><span>kg</span></div><p class="muted small">Déjalo vacío para no tener objetivo.</p>${actions()}</form>`,
    (f, data) => { const g = parseNum(data.get('goal')); if (g != null && !(g >= 20 && g <= 400)) return x.toast('Revisa el peso'); return saveForm(() => x.db.reto.saveGoal(g)); });
}

function settingsSheet() {
  const p = d.mine.profile, linked = d.partner || d.waiting;
  const modes = [['none', 'Nada'], ['pct', 'Solo el %'], ['full', 'El número']];
  const form = formSheet(`<h2>Ajustes del reto</h2><form class="form">
      ${linked ? `<div class="r-link">🤝 ${d.partner ? `Compites con <b>${first(d.partner)}</b>` : 'Cuenta vinculada'} <button type="button" class="link danger" id="r-leave">Desvincular</button></div>`
        : `<div class="r-link col"><b>Vincular a tu pareja</b>${d.couple?.code ? `<span class="muted small">Que escriba este código en su app:</span><button type="button" class="r-code" id="r-copy">${x.esc(d.couple.code)}</button>` : ''}
          <span class="muted small">O escribe aquí el suyo:</span><div class="r-join"><input class="input" id="r-invite" maxlength="8" autocapitalize="characters" autocomplete="off" placeholder="Código"><button type="button" class="btn primary" id="r-join">Unirme</button></div></div>`}
      <h3 class="r-h3">Qué ve tu pareja</h3>
      <div class="field-label">Mi peso</div>${segPick('share_weight', modes, p.share_weight)}
      <div class="field-label">Mis medidas</div>${segPick('share_measures', modes, p.share_measures)}
      <label class="r-switch"><input type="checkbox" name="share_workouts" ${p.share_workouts ? 'checked' : ''}><span><b>Mis entrenos</b><small>Tipo y minutos</small></span></label>
      <p class="muted small">Los hábitos se ven, salvo los que marques como privados. Tu peso objetivo, tus tareas y tus pendientes no los ve nunca.</p>
      <h3 class="r-h3">Tu perfil</h3>${profileFields(p)}${actions()}</form>`,
  (f, data) => {
    const name = data.get('name').trim();
    return name && saveForm(() => x.db.reto.saveProfile({ name, emoji: f.dataset.emoji, color: f.dataset.color, share_weight: f.dataset.share_weight, share_measures: f.dataset.share_measures, share_workouts: !!data.get('share_workouts') }), 'Cambios guardados');
  });
  x.$('#r-copy')?.addEventListener('click', async () => { try { await navigator.clipboard.writeText(d.couple.code); x.toast('Código copiado'); } catch { x.toast('Cópialo a mano'); } });
  x.$('#r-join')?.addEventListener('click', async () => {
    const code = x.$('#r-invite').value.trim();
    if (!code) return x.toast('Escribe el código');
    if (d.challenge && !confirm('Al unirte se usará el reto de tu pareja en lugar del tuyo. ¿Seguimos?')) return;
    if (await saveForm(() => x.db.reto.joinCouple(code), '¡Ya estáis vinculados!')) confetti();
  });
  x.$('#r-leave')?.addEventListener('click', async () => {
    if (!confirm('¿Desvincular las cuentas? Dejaréis de veros. Los hábitos de cada uno no se borran.')) return;
    await saveForm(async () => { await x.db.reto.leaveCouple(); await x.db.reto.ensureCouple(); });
  });
  return form;
}
