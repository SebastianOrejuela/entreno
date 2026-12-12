(() => {
  'use strict';

  // =====================================================================
  // Plataforma
  // =====================================================================
  const CFG = window.ENTRENO_CONFIG || {};
  const Cap = window.Capacitor;
  const NATIVE = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  const Plug = (Cap && Cap.Plugins) || {};
  const NOTIF_END = 4242;   // aviso al terminar el descanso
  const NOTIF_LIVE = 4243;  // aviso fijo mientras corre el descanso

  // =====================================================================
  // Almacenamiento
  // =====================================================================
  const NS = 'entreno:v1:';
  // Claves que no cuentan como "tu progreso" (no disparan respaldo ni van en él)
  const NO_BACKUP = (k) => k === 'timer' || k === 'tool' || k === 'gh' || k === 'idx' || k === 'session' || k.startsWith('r:');
  let onChange = null;
  const store = {
    get(k, d) { try { const v = localStorage.getItem(NS + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(NS + k, JSON.stringify(v)); } catch (e) { /* sin espacio o bloqueado */ } if (onChange && !NO_BACKUP(k)) onChange(k); },
    del(k) { try { localStorage.removeItem(NS + k); } catch (e) { /* nada */ } },
    keys(prefix) {
      const out = [];
      try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(NS + prefix)) out.push(k.slice(NS.length)); } } catch (e) { /* nada */ }
      return out;
    }
  };

  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Equipo que puede faltar en tu gimnasio
  const EQUIP = [
    ['barra', 'Barra olímpica y discos'], ['rack', 'Rack o barra baja'], ['barra-dominadas', 'Barra de dominadas'],
    ['paralelas', 'Paralelas'], ['lastre', 'Cinturón de lastre'], ['mancuernas', 'Mancuernas'], ['banco', 'Banco ajustable'],
    ['polea', 'Polea'], ['trx', 'TRX o anillas'], ['banda', 'Banda elástica'], ['balon', 'Balón'],
    ['ski-erg', 'Ski Erg'], ['remo', 'Remo'], ['air-bike', 'Air bike'], ['trineo', 'Trineo'], ['aletas', 'Aletas']
  ];
  const EQUIP_NAME = Object.fromEntries(EQUIP);
  const KIND_NAME = { fuerza: 'fuerza', hibrido: 'híbrido', carrera: 'resistencia', otros: 'movilidad', descanso: 'descanso' };

  // =====================================================================
  // Estado
  // =====================================================================
  const S = {
    index: [],
    date: null,
    routine: null,
    sessionId: store.get('session', null),
    prog: null,
    hist: store.get('hist', {}),       // { logKey: { fecha: { serie: {kg, reps, time} } } }
    hnames: store.get('hnames', {}),   // { logKey: nombre visible }
    vids: store.get('vids', {}),       // { nombre del instructor: url }
    settings: Object.assign({ theme: 'dark', missing: [], rm: {} }, store.get('settings', {})),
    timer: store.get('timer', null),
    tool: Object.assign({ mode: 'emom', cfg: { emom: { min: 10 }, tabata: { work: 20, rest: 10, rounds: 8 }, amrap: { min: 12 } }, run: null, rounds: 0 }, store.get('tool', {})),
    focus: null,
    detail: null,
    openDetails: new Set(['effort'])
  };
  const saveSettings = () => store.set('settings', S.settings);

  // =====================================================================
  // Utilidades
  // =====================================================================
  const pad = (n) => String(n).padStart(2, '0');
  const dstr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const todayStr = () => dstr(new Date());
  const parseDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const wd = (d) => d.toLocaleDateString('es', { weekday: 'short' }).replace('.', '');
  const mon = (d) => d.toLocaleDateString('es', { month: 'short' }).replace('.', '');
  const shortDate = (s) => { const d = parseDate(s); return `${pad(d.getDate())} ${mon(d)}`; };
  const hhmm = (ts) => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  function fmtClock(ms) {
    const t = Math.max(0, Math.round(ms / 1000));
    const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    return h ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  }
  const fmtRestClock = (ms) => fmtClock(Math.ceil(Math.max(0, ms) / 1000) * 1000);
  const count = (c) => `${pad(c.done)}/${pad(c.total)}`;
  const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
  const fmtNum = (n, d = 1) => (Math.round(n * 10 ** d) / 10 ** d).toString().replace('.', ',');
  const yt = (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
  const extLink = NATIVE ? '' : ' target="_blank" rel="noopener"';

  const ti = (d, s = 22) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    swim: ti('<circle cx="16" cy="9" r="1"/><path d="M6 11l4 -2l3.5 3l-1.5 2"/><path d="M3 16.75a2.4 2.4 0 0 0 1 .25a2.4 2.4 0 0 0 2 -1a2.4 2.4 0 0 1 2 -1a2.4 2.4 0 0 1 2 1a2.4 2.4 0 0 0 2 1a2.4 2.4 0 0 0 2 -1a2.4 2.4 0 0 1 2 -1a2.4 2.4 0 0 1 2 1a2.4 2.4 0 0 0 2 1a2.4 2.4 0 0 0 1 -.25"/>', 28),
    gym: ti('<path d="M2 12h1"/><path d="M6 8h-2a1 1 0 0 0 -1 1v6a1 1 0 0 0 1 1h2"/><path d="M6 7v10a1 1 0 0 0 1 1h1a1 1 0 0 0 1 -1v-10a1 1 0 0 0 -1 -1h-1a1 1 0 0 0 -1 1z"/><path d="M9 12h6"/><path d="M15 7v10a1 1 0 0 0 1 1h1a1 1 0 0 0 1 -1v-10a1 1 0 0 0 -1 -1h-1a1 1 0 0 0 -1 1z"/><path d="M18 8h2a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-2"/><path d="M22 12h-1"/>', 28),
    chev: ti('<path d="M6 9l6 6l6 -6"/>').replace('<svg ', '<svg class="bh-chev" '),
    close: ti('<path d="M18 6l-12 12"/><path d="M6 6l12 12"/>'),
    back: ti('<path d="M15 6l-6 6l6 6"/>'),
    play: ti('<path d="M7 4v16l13 -8z"/>', 18),
    video: ti('<path d="M2 8a4 4 0 0 1 4 -4h12a4 4 0 0 1 4 4v8a4 4 0 0 1 -4 4h-12a4 4 0 0 1 -4 -4v-8z"/><path d="M10 9l5 3l-5 3z"/>', 18),
    check: ti('<path d="M5 12l5 5l10 -10"/>', 18),
    run: ti('<circle cx="13" cy="4" r="1"/><path d="M4 17l5 1l.75 -1.5"/><path d="M15 21v-4l-4 -3l1 -6"/><path d="M7 12v-3l5 -1l3 3l3 1"/>', 28),
    food: ti('<path d="M19 3v12h-5c-.023 -3.681 .184 -7.406 5 -12zm0 12v6h-1v-3m-10 -14v17m-3 -17v3a3 3 0 1 0 6 0v-3"/>', 28),
    list: ti('<path d="M9 6h11"/><path d="M9 12h11"/><path d="M9 18h11"/><path d="M5 6v.01"/><path d="M5 12v.01"/><path d="M5 18v.01"/>'),
    refresh: ti('<path d="M20 11a8.1 8.1 0 0 0 -15.5 -2m-.5 -4v4h4"/><path d="M4 13a8.1 8.1 0 0 0 15.5 2m.5 4v-4h-4"/>'),
    moon: ti('<path d="M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446a9 9 0 1 1 -8.313 -12.454z"/>'),
    sun: ti('<circle cx="12" cy="12" r="4"/><path d="M3 12h1m8 -9v1m8 8h1m-9 8v1m-6.4 -15.4l.7 .7m12.1 -.7l-.7 .7m0 11.4l.7 .7m-12.1 -.7l-.7 .7"/>'),
    reset: ti('<path d="M19.95 11a8 8 0 1 0 -.5 4m.5 5v-5h-5"/>'),
    timer: ti('<path d="M5 13a7 7 0 1 0 14 0a7 7 0 0 0 -14 0z"/><path d="M14.5 10.5l-2.5 2.5"/><path d="M17 8l1 -1"/><path d="M14 3h-4"/>'),
    tool: ti('<path d="M7 10h3v-3l-3.5 -3.5a6 6 0 0 1 8 8l6 6a2 2 0 0 1 -3 3l-6 -6a6 6 0 0 1 -8 -8l3.5 3.5"/>'),
    save: ti('<path d="M6 4h10l4 4v10a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2"/><path d="M12 14m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"/><path d="M14 4l0 4l-6 0l0 -4"/>'),
    chart: ti('<path d="M3 21h18"/><path d="M6 21v-7h3v7"/><path d="M11 21v-12h3v12"/><path d="M16 21v-16h3v16"/>')
  };

  ICON.bike = ICON.run;
  ICON.rest = ICON.moon;

  // =====================================================================
  // Imágenes y videos
  // =====================================================================
  window.__imgFb = (el) => {
    const base = CFG.remoteBase;
    if (base && !el.dataset.fb) { el.dataset.fb = '1'; el.src = base + 'img/' + el.dataset.img; return; }
    el.remove();
  };
  function imgTag(id, n) {
    const p = `${id}/${n}.jpg`;
    return `<img src="rutinas/img/${esc(p)}" data-img="${esc(p)}" alt="" loading="lazy" onerror="__imgFb(this)">`;
  }
  const thumbHtml = (img, kind) => (img ? imgTag(img, 0) : `<span class="ph">${ICON[kind] || ICON.gym}</span>`);
  // Si guardaste el video que usa tu instructor, se abre ese; si no, la búsqueda en YouTube
  const videoFor = (ex, query) => (ex && S.vids[ex.name]) || yt(query);

  // =====================================================================
  // Datos (rutinas)
  // =====================================================================
  async function fetchJSON(url, opts) {
    const r = await fetch(url, opts);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }
  function mergeIdx(a, b) {
    const m = new Map();
    [...a, ...b].forEach((r) => m.set(r.date, r));
    return [...m.values()].sort((x, y) => x.date.localeCompare(y.date));
  }
  async function loadIndex() {
    let local = [];
    try { local = (await fetchJSON('rutinas/index.json')).routines || []; } catch (e) { /* sin índice local */ }
    S.index = mergeIdx(local, store.get('idx', []));
  }
  const routineCache = new Map();
  function prep(r) { if (r) r.sessions.forEach((s) => s.blocks.forEach((b) => { b._sid = s.id; })); return r; }
  async function loadRoutine(date) {
    if (routineCache.has(date)) return routineCache.get(date);
    const meta = S.index.find((r) => r.date === date);
    let data = store.get('r:' + date, null);
    if (!data && meta) { try { data = await fetchJSON('rutinas/' + meta.file); } catch (e) { /* no viene incluida */ } }
    if (!data && meta && CFG.remoteBase) {
      try { data = await fetchJSON(CFG.remoteBase + meta.file + '?t=' + Date.now(), { cache: 'no-store' }); store.set('r:' + date, data); } catch (e) { /* sin red */ }
    }
    prep(data);
    if (data) routineCache.set(date, data);
    return data;
  }
  async function syncRemote(manual) {
    const base = CFG.remoteBase;
    if (!base) { if (manual) toast('// sin dirección de actualización'); return; }
    try {
      const idx = (await fetchJSON(base + 'index.json?t=' + Date.now(), { cache: 'no-store' })).routines || [];
      const known = new Set(S.index.map((r) => r.date));
      let fresh = 0, changedCurrent = false;
      const today = todayStr();
      for (const r of idx) {
        const cached = store.get('r:' + r.date, null);
        if (cached && r.date < today && !manual) continue;
        try {
          const data = await fetchJSON(base + r.file + '?t=' + Date.now(), { cache: 'no-store' });
          if (JSON.stringify(data) !== JSON.stringify(cached)) {
            store.set('r:' + r.date, data);
            routineCache.delete(r.date);
            if (!known.has(r.date)) fresh++;
            if (r.date === S.date) changedCurrent = true;
          }
        } catch (e) { /* sigue con las demás */ }
      }
      store.set('idx', idx);
      S.index = mergeIdx(S.index, idx);
      try {
        const v = await fetchJSON(base + '../version.json?t=' + Date.now(), { cache: 'no-store' });
        if (NATIVE && v.v > (CFG.version || 0) && !S.update) { S.update = true; renderMain(); }
      } catch (e) { /* sin dato de versión */ }
      if (fresh && (!S.date || !S.routine)) await selectDate(pickDefaultDate());
      else if (changedCurrent) await selectDate(S.date);
      else renderHeader();
      if (fresh) toast(fresh === 1 ? '// rutina nueva disponible' : `// ${fresh} rutinas nuevas`);
      else if (manual) toast(changedCurrent ? '// rutina actualizada' : '// todo al día');
    } catch (e) {
      if (manual) toast('error: sin conexión. usando lo guardado');
    }
  }
  function pickDefaultDate() {
    if (!S.index.length) return null;
    const t = todayStr();
    if (S.index.some((r) => r.date === t)) return t;
    const next = S.index.find((r) => r.date > t);
    return (next || S.index[S.index.length - 1]).date;
  }

  // =====================================================================
  // Progreso del día
  // =====================================================================
  function normProg(p) {
    p = p || {};
    return { done: p.done || {}, swaps: p.swaps || {}, watches: p.watches || {}, collapsed: p.collapsed || {}, sets: p.sets || {}, meta: p.meta || {}, qs: p.qs || {}, recs: p.recs || {}, food: p.food || {} };
  }
  const loadProg = (date) => normProg(store.get('p:' + date, null));
  const saveProg = () => store.set('p:' + S.date, S.prog);
  const session = () => S.routine && (S.routine.sessions.find((s) => s.id === S.sessionId) || S.routine.sessions[0]);
  const sessionOf = (b) => S.routine.sessions.find((x) => x.id === b._sid);
  const bkey = (b) => `${b._sid}|${b.id}`;
  const keyOf = (b, ex, set) => `${b._sid}|${b.id}|${ex.id}|${set}`;
  const findBlock = (sid, id) => { const s = S.routine.sessions.find((x) => x.id === sid); return s && s.blocks.find((b) => b.id === id); };
  const meta = (sid) => (S.prog.meta[sid] = S.prog.meta[sid] || {});

  function blockKind(b, s) {
    if (b.t) return b.t;
    if (s.kind === 'swim') return 'carrera';
    if (/movilidad/i.test(b.title)) return 'otros';
    if (b.type === 'rounds' || b.type === 'fortime') return 'hibrido';
    return 'fuerza';
  }
  const sessionKind = (s) => s.t || (s.kind === 'swim' ? 'carrera' : 'fuerza');
  // Alimentación del día (pestaña "Comida")
  const FOOD = 'comida';
  const inFood = () => !!(S.routine && S.routine.food && S.sessionId === FOOD);
  const foodCount = () => { const m = S.routine.food.meals; return { done: m.filter((x) => S.prog.food[x.id]).length, total: m.length }; };

  function setsFor(b, ex) {
    if (b.type === 'circuit' || b.type === 'rounds') return b.sets || 1;
    if (b.type === 'straight') return ex.sets || 1;
    return 1;
  }
  function steps(b) {
    const out = [];
    const exs = b.exercises;
    const push = (ex, set, sets) => out.push({ t: 'ex', ex, set, sets, key: keyOf(b, ex, set) });
    if (b.type === 'circuit' || b.type === 'rounds') {
      const n = b.sets || 1;
      for (let r = 1; r <= n; r++) {
        exs.forEach((ex, i) => {
          push(ex, r, n);
          if (b.restEx && i < exs.length - 1) out.push({ t: 'rest', sec: b.restEx, label: 'descanso' });
        });
        if (b.type === 'circuit' && r < n && b.rest) out.push({ t: 'rest', sec: b.rest, label: `descanso ${pad(r)}/${pad(n)}` });
      }
    } else if (b.type === 'straight') {
      exs.forEach((ex, i) => {
        const n = ex.sets || 1;
        for (let s = 1; s <= n; s++) {
          push(ex, s, n);
          const last = s === n && i === exs.length - 1;
          if (!last && ex.rest) out.push({ t: 'rest', sec: ex.rest, label: 'descanso' });
          else if (last && b.restAfter) out.push({ t: 'rest', sec: b.restAfter, label: 'descanso final' });
        }
      });
    } else {
      exs.forEach((ex) => push(ex, 1, 1));
    }
    return out;
  }
  function blockCount(b, prog = S.prog) {
    const st = steps(b).filter((s) => s.t === 'ex');
    return { done: st.filter((s) => prog.done[s.key]).length, total: st.length };
  }
  function sessionCount(s, prog = S.prog) {
    return s.blocks.reduce((a, b) => { const c = blockCount(b, prog); return { done: a.done + c.done, total: a.total + c.total }; }, { done: 0, total: 0 });
  }
  const isDone = (c) => c.total > 0 && c.done === c.total;

  // =====================================================================
  // Equipo y ejercicio efectivo (original, alternativa elegida o automática)
  // =====================================================================
  const missingOf = (needs) => (needs || []).filter((n) => S.settings.missing.includes(n));
  const swapKey = (b, ex) => `${b._sid}|${b.id}|${ex.id}`;
  function eff(b, ex) {
    const manual = S.prog.swaps[swapKey(b, ex)];
    let ai = null, auto = null;
    const miss = missingOf(ex.needs);
    if (manual === -1) ai = null;
    else if (manual != null) ai = manual;
    else if (miss.length) {
      const idx = (ex.alts || []).findIndex((a) => !missingOf(a.needs).length);
      if (idx >= 0) { ai = idx; auto = miss; }
    }
    const alt = ai != null && ex.alts && ex.alts[ai];
    if (!alt) {
      return {
        alt: false, name: ex.es || ex.name, sub: ex.es && ex.es !== ex.name ? `tu instructor: ${ex.name}` : '',
        qty: ex.qty, unit: ex.unit || '', load: ex.load || '', img: ex.img, imgNote: ex.imgNote,
        yt: ex.yt || ex.name, cues: ex.cues || [], logKey: ex.id, track: ex.track,
        lacking: manual === -1 ? [] : miss
      };
    }
    return {
      alt: true, auto, altIdx: ai, name: alt.name, sub: `en lugar de ${ex.es || ex.name}`, qty: alt.qty, unit: '', load: '',
      img: alt.img || null, imgNote: alt.img ? 'imagen de referencia del ejercicio alternativo' : '',
      yt: alt.yt || `${alt.name} técnica`, cues: [alt.why], logKey: `${ex.id}~${ai}`, track: ex.track, lacking: []
    };
  }
  function doseParts(e) {
    if (!e.alt) return { big: e.qty, small: e.unit };
    const m = String(e.qty).match(/^([\d.,:/×x\s]+?)\s+(.*)$/);
    return m ? { big: m[1].trim(), small: m[2] } : { big: e.qty, small: '' };
  }
  const doseBig = (b, ex, d) => (b.type === 'straight' && ex.sets > 1 ? `${ex.sets}×${d.big}` : d.big);
  const cuesHtml = (list) => `<ul class="cues">${list.map((c) => `<li${/^Evita:/.test(c) ? ' class="avoid"' : ''}>${esc(c)}</li>`).join('')}</ul>`;
  function altTag(e) {
    if (!e.alt) return e.lacking.length ? `<span class="tag alt">falta: ${esc(e.lacking.map((n) => EQUIP_NAME[n] || n).join(', ').toLowerCase())}</span>` : '';
    return `<span class="tag alt">${e.auto ? `auto · sin ${esc(e.auto.map((n) => EQUIP_NAME[n] || n).join(', ').toLowerCase())}` : 'alternativa'}</span>`;
  }

  // =====================================================================
  // % RM y discos
  // =====================================================================
  const BAR = 20;
  const PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];
  function rmTarget(ex) {
    const rm = num(S.settings.rm[ex.rmKey]);
    if (!ex.pct || !rm) return null;
    const kg = Math.round((rm * ex.pct) / 100 / 2.5) * 2.5;
    let per = (kg - BAR) / 2;
    const side = [];
    if (per > 0) PLATES.forEach((p) => { while (per >= p - 1e-9) { side.push(p); per -= p; } });
    return { kg, side };
  }
  function calcHtml(ex) {
    if (!ex.pct) return '';
    const t = rmTarget(ex);
    return `<div class="calc">
      <span class="lbl">// ${ex.pct} % de tu rm · ${esc((ex.rmName || ex.name).toLowerCase())}</span>
      <div class="row"><input class="field" id="rmInput" data-rm="${esc(ex.rmKey)}" inputmode="decimal" placeholder="tu RM" value="${esc(S.settings.rm[ex.rmKey] || '')}" aria-label="Tu RM en kg"><span class="lbl">kg</span></div>
      <div class="res" data-calc="${esc(ex.id)}">${calcRes(t)}</div>
    </div>`;
  }
  function calcRes(t) {
    if (!t) return '<span class="lbl">// escribe tu rm para calcular el peso y los discos</span>';
    if (t.kg <= BAR) return `${fmtNum(t.kg)} kg · solo la barra`;
    return `${fmtNum(t.kg)} kg · barra ${BAR} kg + por lado:<div class="plates">${t.side.map((p) => `<span>${fmtNum(p, 2)}</span>`).join('')}</div>`;
  }

  // =====================================================================
  // Registro kg × reps e historial
  // =====================================================================
  function better(a, b) { return a.kg > b.kg || (a.kg === b.kg && (a.reps || 0) > (b.reps || 0)); }
  function bestFor(logKey, skipDate, skipSet) {
    let best = null;
    const byDate = S.hist[logKey] || {};
    Object.entries(byDate).forEach(([date, sets]) => Object.entries(sets).forEach(([set, v]) => {
      if (date === skipDate && String(set) === String(skipSet)) return;
      if (v.kg == null) return;
      const cand = { kg: v.kg, reps: v.reps, date };
      if (!best || better(cand, best)) best = cand;
    }));
    return best;
  }
  function lastFor(logKey, beforeDate) {
    const byDate = S.hist[logKey] || {};
    const d = Object.keys(byDate).filter((x) => x < beforeDate && Object.keys(byDate[x]).length).sort().pop();
    return d ? { date: d, sets: byDate[d] } : null;
  }
  const fmtLog = (v) => (v.time ? v.time : `${v.kg != null ? fmtNum(v.kg) + ' kg' : '—'}${v.reps != null ? ' × ' + v.reps : ''}`);
  function saveSetLog(b, ex, set, vals) {
    const e = eff(b, ex);
    const key = keyOf(b, ex, set);
    const H = S.hist;
    H[e.logKey] = H[e.logKey] || {};
    const day = (H[e.logKey][S.date] = H[e.logKey][S.date] || {});
    const prevBest = bestFor(e.logKey, S.date, set);
    if (vals) { S.prog.sets[key] = vals; day[set] = vals; } else { delete S.prog.sets[key]; delete day[set]; }
    S.hnames[e.logKey] = e.name;
    store.set('hist', H); store.set('hnames', S.hnames);
    let record = false;
    if (vals && vals.kg != null && prevBest && better(vals, prevBest)) {
      record = true;
      S.prog.recs[key] = true;
      toast(`// récord: ${e.name.toLowerCase()} ${fmtLog(vals)}`);
    } else delete S.prog.recs[key];
    saveProg();
    return record;
  }
  function readLogInputs() {
    const kgEl = $('#logKg'), repsEl = $('#logReps'), timeEl = $('#logTime');
    if (timeEl) { const v = timeEl.value.trim(); return v ? { time: v } : null; }
    if (!kgEl && !repsEl) return null;
    const kg = kgEl ? num(kgEl.value) : null;
    const reps = repsEl ? num(repsEl.value) : null;
    return kg == null && reps == null ? null : { kg, reps };
  }
  function logInputs(b, ex, set) {
    const e = eff(b, ex);
    if (!e.track) return '';
    const cur = S.prog.sets[keyOf(b, ex, set)];
    const last = lastFor(e.logKey, S.date);
    const lastSet = last && (last.sets[set] || Object.values(last.sets)[0]);
    const lastLine = last ? `// última vez (${shortDate(last.date)}): ${Object.entries(last.sets).map(([k, v]) => `${pad(k)} ${fmtLog(v)}`).join(' · ')}` : '// primera vez: lo que anotes queda como referencia';
    if (e.track === 'tiempo') {
      return `<div class="setlog one"><label><span class="lbl">// tiempo de esta serie</span><input class="field" id="logTime" inputmode="text" placeholder="07:40" value="${esc(cur ? cur.time || '' : '')}"></label></div><div class="lbl">${esc(lastLine)}</div>`;
    }
    const repsDefault = cur ? cur.reps : (/^\d+/.test(String(e.qty)) ? parseInt(e.qty, 10) : '');
    const prevToday = set > 1 && S.prog.sets[keyOf(b, ex, set - 1)];
    const kgDefault = cur ? cur.kg : (prevToday && prevToday.kg != null ? prevToday.kg : (lastSet && lastSet.kg != null ? lastSet.kg : ''));
    const extra = /lastr/i.test(ex.name + ' ' + (ex.load || '')) ? 'kg extra' : 'kg';
    return `<div class="setlog">
        <label><span class="lbl">// ${extra}</span><input class="field" id="logKg" inputmode="decimal" placeholder="0" value="${esc(kgDefault == null ? '' : String(kgDefault).replace('.', ','))}"></label>
        <span class="x">×</span>
        <label><span class="lbl">// reps</span><input class="field" id="logReps" inputmode="numeric" placeholder="0" value="${esc(repsDefault == null ? '' : repsDefault)}"></label>
      </div><div class="lbl">${esc(lastLine)}</div>`;
  }

  // =====================================================================
  // Cronómetro de bloque
  // =====================================================================
  function W(b) {
    const k = bkey(b);
    if (!S.prog.watches[k]) S.prog.watches[k] = { startAt: null, acc: 0, splits: [], final: null };
    return S.prog.watches[k];
  }
  const elapsed = (w) => w.acc + (w.startAt ? Date.now() - w.startAt : 0);
  function startWatch(b) { const w = W(b); if (!w.startAt) { w.startAt = Date.now(); w.final = null; } saveProg(); }
  function pauseWatch(b) { const w = W(b); if (w.startAt) { w.acc += Date.now() - w.startAt; w.startAt = null; } saveProg(); }
  function finishWatch(b) { const w = W(b); pauseWatch(b); w.final = w.acc; saveProg(); }
  function resetWatch(b) { S.prog.watches[bkey(b)] = { startAt: null, acc: 0, splits: [], final: null }; saveProg(); }

  // =====================================================================
  // Marcar series
  // =====================================================================
  function setDone(b, ex, set, on) {
    const k = keyOf(b, ex, set);
    const s = sessionOf(b);
    const wasBlock = isDone(blockCount(b));
    const wasSess = isDone(sessionCount(s));
    if (on) S.prog.done[k] = Date.now(); else delete S.prog.done[k];
    if (on && !meta(s.id).start) meta(s.id).start = Date.now();
    saveProg();
    if (!on) return;
    afterDone(b, ex, set);
    if (!wasSess && isDone(sessionCount(s))) { meta(s.id).end = Date.now(); saveProg(); sweep(); buzz2(); backupNow('sesión terminada'); }
    else if (!wasBlock && isDone(blockCount(b))) { sweep(); buzz2(); }
    else buzz(30);
  }
  function afterDone(b, ex, set) {
    const st = steps(b);
    const i = st.findIndex((x) => x.key === keyOf(b, ex, set));
    if (b.type === 'rounds') {
      const w = W(b);
      if (!w.startAt && !w.acc) startWatch(b);
      const roundDone = b.exercises.every((x) => S.prog.done[keyOf(b, x, set)]);
      if (roundDone && w.splits.length < set) {
        w.splits.push(elapsed(w));
        if (set === b.sets) finishWatch(b);
        saveProg();
      }
    }
    if (b.type === 'fortime') { const w = W(b); if (w.startAt || w.acc) finishWatch(b); }
    const nx = st[i + 1];
    if (nx && nx.t === 'rest') startRest(nx.sec, nx.label, nextLabel(b, st, i + 2), { sid: b._sid, block: b.id });
  }
  function nextLabel(b, st, from) {
    const n = st.slice(from).find((x) => x.t === 'ex');
    if (n) return eff(b, n.ex).name + (n.sets > 1 ? ` · serie ${pad(n.set)}` : '');
    const s = sessionOf(b);
    const nb = s.blocks[s.blocks.indexOf(b) + 1];
    return nb ? `${nb.title} · ${eff(nb, nb.exercises[0]).name}` : '';
  }

  // =====================================================================
  // Sonido, vibración y barrido
  // =====================================================================
  let audioCtx = null;
  document.addEventListener('pointerdown', () => {
    if (!audioCtx) { try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { /* sin audio */ } }
    else if (audioCtx.state === 'suspended') audioCtx.resume();
  }, { passive: true });
  function tone(freq, start, dur, vol = 0.22) {
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = 'square'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(vol, start + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g).connect(audioCtx.destination);
    o.start(start); o.stop(start + dur + 0.05);
  }
  function beep(times = 3) {
    if (!audioCtx) return;
    const t0 = audioCtx.currentTime + 0.02;
    for (let i = 0; i < times; i++) tone(i === times - 1 ? 1320 : 880, t0 + i * 0.32, i === times - 1 ? 0.45 : 0.18);
  }
  function cue() { if (audioCtx) tone(660, audioCtx.currentTime + 0.01, 0.12, 0.18); }
  function vib(ms) {
    try { if (Plug.Haptics && Plug.Haptics.vibrate) { Plug.Haptics.vibrate({ duration: ms }); return; } } catch (e) { /* sigue */ }
    try { navigator.vibrate && navigator.vibrate(ms); } catch (e) { /* sin vibración */ }
  }
  const buzz = (ms) => vib(ms);
  const buzz2 = () => { vib(40); setTimeout(() => vib(40), 140); };
  const buzzAlarm = () => { vib(400); setTimeout(() => vib(400), 550); setTimeout(() => vib(600), 1100); };
  function sweep() {
    const d = document.createElement('div');
    d.className = 'sweep';
    document.body.appendChild(d);
    setTimeout(() => d.remove(), 260);
  }

  // =====================================================================
  // Descanso: cronómetro regresivo + avisos con el celular bloqueado
  // =====================================================================
  let notifOk = null;
  async function ensureNotif() {
    const LN = Plug.LocalNotifications;
    if (!NATIVE || !LN) return false;
    if (notifOk !== null) return notifOk;
    try {
      let p = await LN.checkPermissions();
      if (p.display !== 'granted') p = await LN.requestPermissions();
      notifOk = p.display === 'granted';
      if (notifOk) {
        try { await LN.createChannel({ id: 'descanso', name: 'Fin del descanso', description: 'Aviso cuando termina un descanso', importance: 5, visibility: 1, vibration: true }); } catch (e) { /* ya existe */ }
        try { await LN.createChannel({ id: 'descanso-curso', name: 'Descanso en curso', description: 'Muestra a qué hora termina el descanso', importance: 2, visibility: 1, vibration: false }); } catch (e) { /* ya existe */ }
      }
    } catch (e) { notifOk = false; }
    return notifOk;
  }
  async function scheduleNotif() {
    const LN = Plug.LocalNotifications;
    if (!S.timer || !(await ensureNotif())) return;
    try { await LN.cancel({ notifications: [{ id: NOTIF_END }, { id: NOTIF_LIVE }] }); } catch (e) { /* nada */ }
    const end = new Date(S.timer.endAt);
    const endTxt = `${pad(end.getHours())}:${pad(end.getMinutes())}:${pad(end.getSeconds())}`;
    try {
      await LN.schedule({ notifications: [
        { id: NOTIF_LIVE, title: `${S.timer.work ? S.timer.label : 'Descanso'} · termina a las ${endTxt}`, body: S.timer.next ? 'Siguiente: ' + S.timer.next : (S.timer.work ? 'En curso' : 'Descansando'), channelId: 'descanso-curso', ongoing: true, autoCancel: false },
        { id: NOTIF_END, title: S.timer.work ? 'Tiempo cumplido' : 'Descanso terminado', body: S.timer.next ? 'Siguiente: ' + S.timer.next : (S.timer.work ? S.timer.label : 'A trabajar'), channelId: 'descanso', schedule: { at: end, allowWhileIdle: true } }
      ] });
    } catch (e) { /* sin notificación: queda el aviso dentro de la app */ }
  }
  async function cancelNotif(delivered) {
    const LN = Plug.LocalNotifications;
    if (!NATIVE || !LN) return;
    try { await LN.cancel({ notifications: [{ id: NOTIF_END }, { id: NOTIF_LIVE }] }); } catch (e) { /* nada */ }
    if (delivered) { try { await LN.removeAllDeliveredNotifications(); } catch (e) { /* nada */ } }
  }
  let lastCue = null;
  function startRest(sec, label, next, ctx, work) {
    S.timer = { endAt: Date.now() + sec * 1000, dur: sec * 1000, label, next, ctx: ctx || null, work: !!work, ended: false };
    lastCue = null;
    store.set('timer', S.timer);
    scheduleNotif();
    renderDock(); renderFocus();
  }
  function adjustRest(d) {
    if (!S.timer) return;
    if (S.timer.ended) { S.timer.ended = false; S.timer.endAt = Date.now(); S.timer.dur = 0; }
    S.timer.endAt += d * 1000;
    S.timer.dur = Math.max(1000, S.timer.dur + d * 1000);
    if (S.timer.endAt <= Date.now() + 1000) S.timer.endAt = Date.now() + 1000;
    lastCue = null;
    store.set('timer', S.timer);
    scheduleNotif();
    renderDock(); renderFocus();
  }
  function clearRest() {
    S.timer = null;
    store.del('timer');
    cancelNotif(true);
    renderDock(); renderFocus();
  }
  function restEnded() {
    S.timer.ended = true;
    store.set('timer', S.timer);
    buzzAlarm(); beep(3);
    cancelNotif(true);
    renderDock(); renderFocus();
    setTimeout(() => { if (S.timer && S.timer.ended) clearRest(); }, 7000);
  }

  // =====================================================================
  // Temporizadores (EMOM, Tabata, AMRAP, cronómetro libre)
  // =====================================================================
  function toolPhases() {
    const c = S.tool.cfg;
    switch (S.tool.mode) {
      case 'emom': return Array.from({ length: c.emom.min }, (_, i) => ({ l: `minuto ${pad(i + 1)}/${pad(c.emom.min)}`, s: 60 }));
      case 'tabata': {
        const out = [];
        for (let r = 1; r <= c.tabata.rounds; r++) {
          out.push({ l: `ronda ${pad(r)}/${pad(c.tabata.rounds)} · trabajo`, s: c.tabata.work, work: true });
          if (r < c.tabata.rounds) out.push({ l: `ronda ${pad(r)}/${pad(c.tabata.rounds)} · descanso`, s: c.tabata.rest });
        }
        return out;
      }
      case 'amrap': return [{ l: `amrap ${pad(c.amrap.min)} min`, s: c.amrap.min * 60 }];
      default: return null;
    }
  }
  const toolElapsed = () => { const r = S.tool.run; return r ? r.acc + (r.startAt ? Date.now() - r.startAt : 0) : 0; };
  function toolState() {
    const ph = toolPhases();
    const e = toolElapsed();
    if (!ph) return { label: 'cronómetro', show: e, idx: 0, done: false };
    let acc = 0;
    for (let i = 0; i < ph.length; i++) {
      const end = acc + ph[i].s * 1000;
      if (e < end) return { label: ph[i].l, show: end - e, idx: i, done: false, left: end - e };
      acc = end;
    }
    return { label: 'terminado', show: 0, idx: ph.length, done: true };
  }
  const saveTool = () => store.set('tool', S.tool);
  let toolLast = { idx: -1, sec: null };
  function toolTick() {
    const r = S.tool.run;
    if (!r || !r.startAt) return;
    const st = toolState();
    if (st.done) {
      r.acc = toolElapsed(); r.startAt = null; saveTool();
      beep(3); buzzAlarm(); renderTools(); return;
    }
    if (toolLast.idx !== -1 && st.idx !== toolLast.idx) { beep(1); vib(200); }
    const sec = st.left != null ? Math.ceil(st.left / 1000) : null;
    if (sec != null && sec <= 3 && sec >= 1 && sec !== toolLast.sec) cue();
    toolLast = { idx: st.idx, sec };
    const t = $('[data-tool-time]'); if (t) t.textContent = st.left != null ? fmtRestClock(st.show) : fmtClock(st.show);
    const l = $('[data-tool-phase]'); if (l) l.textContent = `// ${st.label}`;
  }

  // =====================================================================
  // Bucle de actualización
  // =====================================================================
  function tick() {
    const now = Date.now();
    if (S.timer && !S.timer.ended) {
      const left = S.timer.endAt - now;
      if (left <= 0) {
        if (now - S.timer.endAt > 15000) clearRest();
        else restEnded();
      } else {
        const sec = Math.ceil(left / 1000);
        if (sec <= 3 && sec !== lastCue) { lastCue = sec; cue(); vib(30); }
        const txt = fmtRestClock(left);
        const dt = $('#dockTime'); if (dt) dt.textContent = txt;
        const bar = $('#dockBar'); if (bar) bar.style.width = `${Math.min(100, (1 - left / S.timer.dur) * 100)}%`;
        document.querySelectorAll('[data-rest-time]').forEach((el) => { el.textContent = txt; });
      }
    }
    toolTick();
    if (!S.routine) return;
    document.querySelectorAll('[data-watch]').forEach((el) => {
      const [sid, id] = el.dataset.watch.split('|');
      const b = findBlock(sid, id);
      if (!b) return;
      const w = W(b);
      el.textContent = fmtClock(w.final != null ? w.final : elapsed(w));
    });
    document.querySelectorAll('[data-sess-time]').forEach((el) => {
      const m = S.prog.meta[el.dataset.sessTime];
      if (m && m.start) el.textContent = fmtClock((m.end || now) - m.start);
    });
  }
  setInterval(tick, 250);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });

  // =====================================================================
  // Encabezado
  // =====================================================================
  function renderHeader() {
    const t = todayStr();
    const dates = $('#dates');
    dates.innerHTML = S.index.map((r) => {
      const d = parseDate(r.date);
      const cur = r.date === S.date;
      return `<button class="date-chip${cur ? ' brk' : ''}" data-act="date" data-date="${r.date}" aria-current="${cur}"><span>${esc(r.date === t ? 'hoy' : wd(d))}</span><b>${pad(d.getDate())}</b></button>`;
    }).join('');
    dates.hidden = S.index.length < 2;
    const cur = dates.querySelector('[aria-current="true"]');
    if (cur) cur.scrollIntoView({ inline: 'center', block: 'nearest' });

    if (!S.routine) { $('#dateLabel').textContent = '// 404'; $('#routineTitle').textContent = 'Entreno'; $('#tabs').innerHTML = ''; return; }
    const d = parseDate(S.routine.date);
    const lbl = `${wd(d)} ${pad(d.getDate())} ${mon(d)} ${d.getFullYear()}`;
    $('#dateLabel').textContent = S.routine.date === t ? `// hoy · ${lbl}` : `// ${lbl}`;
    $('#routineTitle').textContent = S.routine.title || 'Entrenamiento';
    $('#tabs').innerHTML = S.routine.sessions.map((s) => {
      const c = sessionCount(s);
      const sel = !inFood() && s.id === session().id;
      return `<button class="tab" role="tab" aria-selected="${sel}" data-act="session" data-sid="${s.id}"><span class="tsq" data-t="${sessionKind(s)}"></span><span class="tab-name disp">${esc(s.name)}</span><span class="tab-count">${isDone(c) ? 'ok' : count(c)}</span></button>`;
    }).join('') + (S.routine.food ? (() => {
      const c = foodCount();
      return `<button class="tab" role="tab" aria-selected="${inFood()}" data-act="session" data-sid="${FOOD}"><span class="tsq" data-t="descanso" style="box-shadow:inset 0 0 0 1px var(--muted)"></span><span class="tab-name disp">Comida</span><span class="tab-count">${isDone(c) ? 'ok' : count(c)}</span></button>`;
    })() : '');
    $('#tabs').classList.toggle('three', $('#tabs').children.length > 2);
  }
  // Encabezado compacto al bajar (con margen para que no titile)
  let compact = false;
  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    const want = compact ? y > 8 : y > 96;
    if (want !== compact) { compact = want; $('#top').classList.toggle('compact', compact); }
  }, { passive: true });

  // =====================================================================
  // Pantalla principal: la rutina completa
  // =====================================================================
  function fmtText(b) {
    const n = b.exercises.length;
    const rest = b.rest ? ` · ${fmtClock(b.rest * 1000)} desc.${b.restInterp ? ' (sugerido)' : ''}` : '';
    switch (b.type) {
      case 'once': return n > 1 ? `${pad(n)} ejercicios · 1 vuelta` : '1 vez';
      case 'circuit': return `${pad(b.sets)} ${n > 2 ? 'vueltas' : 'series'}${rest}`;
      case 'rounds': return `${pad(b.sets)} rondas · por tiempo`;
      case 'fortime': return 'por tiempo';
      case 'straight': return n > 1 ? `${pad(n)} ejercicios · por series` : 'por series';
      default: return '';
    }
  }
  const zoneInfo = (s, z) => (s.effort && z ? s.effort.zones.find((x) => x.zone.startsWith(z)) : null);
  function questionsOf(s) {
    const out = [];
    s.blocks.forEach((b) => {
      if (b.timeNote) out.push({ id: `${s.id}|${b.id}|t`, where: b.title, text: b.timeAsk || b.timeNote, note: b.timeAsk ? b.timeNote : '' });
      b.exercises.forEach((ex) => { if (ex.interp) out.push({ id: `${s.id}|${b.id}|${ex.id}`, where: ex.es || ex.name, text: ex.ask || ex.interp, note: ex.ask ? ex.interp : '' }); });
    });
    return out;
  }

  function renderMain() {
    const main = $('#main');
    if (!S.routine) {
      main.innerHTML = '<div class="empty">// 404<br>// todavía no hay rutinas<br>// manda las capturas de tu instructor</div>';
      return;
    }
    if (inFood()) { main.innerHTML = updateCard() + foodView(S.routine.food); return; }
    const s = session();
    let h = updateCard() + heroCard(s);
    if (s.bring && s.bring.length) h += `<div class="bring"><span class="lbl">// lleva</span>${s.bring.map((x) => `<span class="pill">${esc(x)}</span>`).join('')}</div>`;
    h += questionsCard(s);
    if (s.effort) h += effortCard(s.effort);
    h += s.blocks.map((b, i) => blockCard(b, s, i)).join('');
    h += guideCard(S.routine.guide);
    main.innerHTML = h;
    tick();
  }
  function updateCard() {
    if (!S.update) return '';
    return `<section class="card"><span class="lbl">// hay una versión nueva de la app</span><span class="hint">Descárgala e instálala encima. Tu progreso se queda.</span><a class="btn" href="${esc(CFG.apkUrl)}"${extLink}>Actualizar</a></section>`;
  }
  function guideCard(g) {
    if (!g || !g.length) return '';
    return `<section class="card"><details data-keep="guide"${S.openDetails.has('guide') ? ' open' : ''}><summary>cómo leer el plan</summary><ul class="howto">${g.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details></section>`;
  }

  // =====================================================================
  // Comida del día
  // =====================================================================
  function foodView(fd) {
    const c = foodCount();
    const next = fd.meals.find((m) => !S.prog.food[m.id]);
    const kp = (label, v, unit) => (v == null ? '' : `<div class="kpi"><span class="lbl">// ${label}</span><span class="v"><span class="n disp">${esc(String(v).replace(/\B(?=(\d{3})+$)/g, '.'))}</span><span class="u">${unit}</span></span></div>`);
    return `<section class="card hero"><span class="lbl">// comida del día · cifras aproximadas</span><h2 class="disp">${esc(fd.title)}</h2>
        <div class="bar"><i style="width:${c.total ? (c.done / c.total) * 100 : 0}%"></i></div></section>
      <div class="kpis k3">${kp('energía', fd.kcal, 'kcal')}${kp('carbo', fd.carb, 'g')}${kp('proteína', fd.prot, 'g')}</div>
      <div class="meals">${fd.meals.map((m) => {
        const on = !!S.prog.food[m.id];
        return `<button class="meal${on ? ' on' : ''}${m === next ? ' brk' : ''}" data-act="meal" data-meal="${esc(m.id)}" aria-pressed="${on}"><span class="box">${on ? ICON.check : ''}</span><span><b>${esc(m.name)}</b><span class="tx">${esc(m.text)}</span></span></button>`;
      }).join('')}</div>
      ${fd.notes && fd.notes.length ? `<ul class="notes card-notes">${fd.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
      ${fd.water && fd.water.length ? `<section class="card"><div class="sec-head"><span class="lbl">// hidratación</span><h2 class="disp">Agua</h2></div><dl class="water">${fd.water.map((w) => `<dt>${esc(w.k)}</dt><dd>${esc(w.v)}</dd>`).join('')}</dl></section>` : ''}`;
  }

  function heroCard(s) {
    const c = sessionCount(s);
    const m = S.prog.meta[s.id] || {};
    const pct = c.total ? (c.done / c.total) * 100 : 0;
    const head = `<span class="lbl">// ${esc(s.name.toLowerCase())} · ${s.when ? esc(s.when) : `${pad(s.blocks.length)} bloques · ${pad(c.total)} pasos`}</span>`;
    if (isDone(c)) {
      return `<section class="card hero">${head}
        <h2 class="disp">Sesión completa</h2>
        <span class="lbl">// <span data-sess-time="${s.id}">${m.start ? fmtClock((m.end || Date.now()) - m.start) : '--:--'}</span>${m.rpe ? ` · esfuerzo ${pad(m.rpe)}/10` : ''}</span>
        ${m.note ? `<div class="tape">// ${esc(m.note)}</div>` : ''}
        <button class="btn" data-act="summary" data-sid="${s.id}">Ver resumen</button>
      </section>`;
    }
    const f = flow(s);
    const nx = f[flowStart(s)] || f[0];
    const nextB = nx.b;
    const nextStep = nx.t === 'ex' ? nx : steps(nextB).find((x) => x.t === 'ex' && !S.prog.done[x.key]);
    const started = c.done > 0;
    const ne = nextStep && eff(nextB, nextStep.ex);
    return `<section class="card hero">${head}
      <h2 class="disp">${started ? 'Sigue' : 'Empieza'}: ${esc(nextB.title)}</h2>
      ${ne ? `<span class="lbl">// ${esc(ne.name.toLowerCase())}${nextStep.sets > 1 ? ` · serie ${pad(nextStep.set)}` : ''}${m.start ? ` · llevas <span data-sess-time="${s.id}">${fmtClock(Date.now() - m.start)}</span>` : ''}</span>` : ''}
      <div class="bar"><i style="width:${pct}%"></i></div>
      <button class="btn primary" data-act="start" data-sid="${s.id}">${ICON.play}${esc(s.cta || (started ? 'Continuar entrenamiento' : 'Empezar entrenamiento'))}</button>
      ${S.routine.lead ? `<span class="hint">${esc(S.routine.lead)}</span>` : ''}
    </section>`;
  }

  function questionsCard(s) {
    const qs = questionsOf(s);
    if (!qs.length) return '';
    const open = qs.filter((q) => !S.prog.qs[q.id]).length;
    return `<section class="card">
      <details data-keep="qs"${S.openDetails.has('qs') ? ' open' : ''}>
        <summary>preguntas para tu instructor · ${open ? pad(open) + ' pendientes' : 'ok'}</summary>
        <div class="qs">${qs.map((q) => `<div class="q${S.prog.qs[q.id] ? ' ok' : ''}"><div><span class="lbl">// ${esc(q.where.toLowerCase())}</span><p>${esc(q.text)}</p>${q.note ? `<p class="hint">${esc(q.note)}</p>` : ''}</div>
          <button class="mini" data-act="q" data-q="${esc(q.id)}" aria-pressed="${!!S.prog.qs[q.id]}">${S.prog.qs[q.id] ? 'ok' : 'resuelta'}</button></div>`).join('')}</div>
      </details>
    </section>`;
  }

  function effortCard(e) {
    return `<section class="card">
      <div class="sec-head"><span class="lbl">// sin pulsómetro</span><h2 class="disp">Zonas sin reloj</h2></div>
      <div class="zones">${e.zones.map((z) => `<div class="zone"><div><b>${esc(z.zone)}</b><div class="lbl">${esc(z.bpm)} · esfuerzo ${esc(z.rpe)}</div></div><div class="z-num disp">${esc(z.count15)}<small>latidos en 15 s</small></div><p>${esc(z.feel)}</p></div>`).join('')}</div>
      <details data-keep="effort"${S.openDetails.has('effort') ? ' open' : ''}><summary>cómo medirlo sin reloj</summary><ol class="howto">${e.howto.map((x) => `<li>${esc(x)}</li>`).join('')}</ol></details>
    </section>`;
  }

  function blockTag(b, idx) {
    const t = [`// ${pad(idx + 1)}${b.letter && !/^\d+$/.test(b.letter) ? ' · ' + b.letter.toLowerCase() : ''}`];
    if (b.part) t.push(`parte ${b.part}`);
    return t.join(' · ');
  }
  function blockMeta(b, s) {
    const z = zoneInfo(s, b.zone);
    const m = [fmtText(b)];
    if (b.zone) m.push(z ? `${b.zone.toLowerCase()} · esfuerzo ${z.rpe}` : b.zone.toLowerCase());
    return m.join(' · ');
  }
  function blockCard(b, s, idx) {
    const c = blockCount(b);
    const done = isDone(c);
    const collapsed = !!S.prog.collapsed[bkey(b)];
    const notes = (b.notes || []).length ? `<ul class="notes">${b.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : '';
    const timeNote = b.timeNote ? `<ul class="notes warn"><li>${esc(b.timeNote)}</li></ul>` : '';
    const w = (b.type === 'rounds' || b.type === 'fortime') && S.prog.watches[bkey(b)];
    const wt = w && (w.final != null || w.acc || w.startAt) ? `<span class="lbl">// tiempo <span data-watch="${b._sid}|${esc(b.id)}">${fmtClock(w.final != null ? w.final : elapsed(w))}</span>${w.splits && w.splits.length ? ' · ' + w.splits.map((v, i) => `r${pad(i + 1)} ${fmtClock(v - (i ? w.splits[i - 1] : 0))}`).join(' ') : ''}</span>` : '';
    return `<article class="card${collapsed ? ' collapsed' : ''}" id="blk-${esc(b.id)}">
      <button class="block-head" data-act="collapse" data-sid="${b._sid}" data-block="${esc(b.id)}" aria-expanded="${!collapsed}">
        <span class="bh-line"><span class="tsq" data-t="${blockKind(b, s)}"></span><span class="lbl">${esc(blockTag(b, idx))}</span></span>
        <span><h2 class="bh-title disp">${esc(b.title)}</h2><span class="lbl">${esc(blockMeta(b, s))}</span></span>
        <span class="bh-right">${done ? '<span class="st ok">ok</span>' : `<span class="bh-count">${count(c)}</span>`}${ICON.chev}</span>
      </button>
      <div class="block-body">
        ${notes}${timeNote}${wt}
        <div class="exc-list">${b.exercises.map((ex) => exCompact(b, s, ex)).join('')}</div>
        <div class="block-foot">
          <button class="mini" data-act="start-block" data-sid="${b._sid}" data-block="${esc(b.id)}">${ICON.play} ${done ? 'repasar' : 'empezar aquí'}</button>
        </div>
        ${b.src ? `<details class="src"><summary>texto original del instructor</summary><p>${esc(b.src)}</p></details>` : ''}
      </div>
    </article>`;
  }
  function exCompact(b, s, ex) {
    const e = eff(b, ex);
    const d = doseParts(e);
    const n = setsFor(b, ex);
    const doneN = Array.from({ length: n }, (_, i) => S.prog.done[keyOf(b, ex, i + 1)]).filter(Boolean).length;
    const logs = Array.from({ length: n }, (_, i) => S.prog.sets[keyOf(b, ex, i + 1)]).filter(Boolean);
    const recs = Array.from({ length: n }, (_, i) => S.prog.recs[keyOf(b, ex, i + 1)]).some(Boolean);
    const tags = [];
    if (e.load) tags.push(`<span class="tag load">${esc(e.load)}</span>`);
    const at = altTag(e); if (at) tags.push(at);
    if (!e.alt && ex.interp) tags.push('<span class="tag">// interpretado</span>');
    if (recs) tags.push('<span class="tag load">récord</span>');
    const prog = n > 1 ? `${pad(doneN)}/${pad(n)} ${b.type === 'straight' ? 'series' : b.type === 'rounds' ? 'rondas' : 'series'}` : (doneN ? 'ok' : '');
    const small = [d.small, b.type === 'straight' && ex.rest ? `${fmtClock(ex.rest * 1000)} desc.` : ''].filter(Boolean).join(' · ');
    return `<button class="exc${doneN === n ? ' done' : ''}" data-act="detail" data-sid="${b._sid}" data-block="${esc(b.id)}" data-ex="${esc(ex.id)}">
      <span class="thumb">${thumbHtml(e.img, s.kind)}</span>
      <span class="nm"><b>${esc(e.name)}</b>${e.sub ? `<small class="sub">${esc(e.sub)}</small>` : ''}${logs.length ? `<span class="prog">${esc(logs.map(fmtLog).join(' · '))}</span>` : ''}${tags.length ? `<span class="tags">${tags.join('')}</span>` : ''}</span>
      <span class="ds"><span class="n disp">${esc(doseBig(b, ex, d))}</span>${small ? `<small class="sub">${esc(small)}</small>` : ''}${prog ? `<span class="prog">${esc(prog)}</span>` : ''}</span>
    </button>`;
  }

  // Placa del descanso (abajo, cuando no estás en la sesión guiada)
  function renderDock() {
    const dock = $('#dock');
    const t = S.timer;
    dock.hidden = !t || !!S.focus;
    if (!t) return;
    $('#dockLabel').textContent = t.ended ? (t.work ? '// tiempo cumplido' : '// descanso terminado') : `// ${t.label || 'descanso'}`;
    $('#dockNext').textContent = t.next ? `siguiente: ${t.next}` : '';
    $('#dockSkip').textContent = t.ended ? 'Listo' : (t.work ? 'Parar' : 'Saltar');
    if (t.ended) { $('#dockTime').textContent = '00:00'; $('#dockBar').style.width = '100%'; }
    tick();
  }

  // =====================================================================
  // Detalle del ejercicio
  // =====================================================================
  function openDetail(sid, blockId, exId) {
    S.detail = { sid, blockId, exId };
    renderDetail();
    $('#detail').hidden = false;
    $('#detail').scrollTop = 0;
  }
  function closeDetail() { S.detail = null; $('#detail').hidden = true; }
  function renderDetail() {
    if (!S.detail) return;
    const b = findBlock(S.detail.sid, S.detail.blockId);
    const ex = b && b.exercises.find((x) => x.id === S.detail.exId);
    if (!ex) { closeDetail(); return; }
    const s = sessionOf(b);
    const e = eff(b, ex);
    const d = doseParts(e);
    const frames = e.img
      ? `<div class="frames">${imgTag(e.img, 0)}${imgTag(e.img, 1)}${e.imgNote ? `<span class="cap">// ${esc(e.imgNote.toLowerCase())}</span>` : ''}</div>`
      : `<div class="frames noimg"><span class="ph">${ICON[s.kind] || ICON.gym}</span><span class="cap">// sin imagen. mira el video</span></div>`;
    const n = setsFor(b, ex);
    const today = Array.from({ length: n }, (_, i) => [i + 1, S.prog.sets[keyOf(b, ex, i + 1)]]).filter(([, v]) => v);
    const last = e.track && lastFor(e.logKey, S.date);
    const best = e.track && bestFor(e.logKey);
    const alts = [];
    if (e.alt) alts.push({ idx: -1, name: ex.es || ex.name, qty: `${ex.qty} ${ex.unit || ''}`.trim(), why: `El ejercicio que pidió tu instructor (${ex.name}).`, img: ex.img, needs: ex.needs });
    (ex.alts || []).forEach((a, i) => alts.push({ idx: i, name: a.name, qty: a.qty, why: a.why, img: a.img, needs: a.needs, yt: a.yt, current: e.alt && e.altIdx === i }));
    const hasVid = !!S.vids[ex.name];

    $('#detail').innerHTML = `
      <div class="layer-head">
        <button class="icon-btn" data-act="close-detail" aria-label="Cerrar">${ICON.close}</button>
        <div class="ttl"><span class="lbl">// ${esc(b.title.toLowerCase())}</span><b class="disp">${esc(e.name)}</b></div>
      </div>
      <div class="layer-body">
        ${frames}
        <div>
          <div class="focus-dose"><b class="disp">${esc(d.big)}</b><span>${esc(d.small)}</span></div>
          ${e.load ? `<div class="focus-load">${esc(e.load)}</div>` : ''}
          ${e.sub ? `<div class="sub focus-sub">${esc(e.sub)}</div>` : ''}
        </div>
        ${calcHtml(ex)}
        ${e.alt ? `<div class="callout"><span class="lbl">// ${e.auto ? 'cambiado solo: falta equipo' : 'usando alternativa'}</span><span>Haces «${esc(e.name)}» en lugar de «${esc(ex.es || ex.name)}».</span><div><button class="mini" data-act="swap" data-alt="-1">usar el original</button></div></div>` : ''}
        ${!e.alt && e.lacking.length ? `<div class="callout"><span class="lbl">// falta equipo</span><span>Marcaste que no tienes ${esc(e.lacking.map((x) => EQUIP_NAME[x]).join(', ').toLowerCase())}. Elige una alternativa abajo.</span></div>` : ''}
        ${!e.alt && ex.interp ? `<div class="callout"><span class="lbl">// interpretado</span><span>${esc(ex.interp)}</span></div>` : ''}
        <div><span class="lbl">// ${e.alt ? 'por qué sirve' : 'técnica'}</span>${cuesHtml(e.cues)}</div>
        ${e.yt || hasVid ? `<a class="btn" href="${esc(e.alt ? yt(e.yt) : videoFor(ex, e.yt))}"${extLink}>${ICON.video} ${!e.alt && hasVid ? 'Video de tu instructor' : 'Ver video'}</a>` : ''}
        ${e.track ? `<div class="loglist"><span class="lbl">// registro</span>
          ${today.length ? today.map(([k, v]) => `<span>hoy ${pad(k)} · ${esc(fmtLog(v))}${S.prog.recs[keyOf(b, ex, k)] ? ' · récord' : ''}</span>`).join('') : '<span class="muted">hoy · sin registrar (se anota en la sesión)</span>'}
          ${last ? `<span class="muted">${esc(shortDate(last.date))} · ${esc(Object.entries(last.sets).map(([k, v]) => `${pad(k)} ${fmtLog(v)}`).join(' · '))}</span>` : ''}
          ${best ? `<span class="muted">mejor marca · ${esc(fmtLog(best))} (${esc(shortDate(best.date))})</span>` : ''}
        </div>` : ''}
        ${alts.length ? `<div><span class="lbl">// ${e.alt ? 'otras opciones' : 'alternativas'}</span><div class="alt-list">${alts.map((a) => {
          const miss = missingOf(a.needs);
          return `<div class="alt-card${a.current ? ' brk' : ''}">
            <span class="thumb">${thumbHtml(a.img, s.kind)}</span>
            <div><b>${esc(a.name)}</b><span class="q">${esc(a.qty)}</span><p>${esc(a.why)}</p>
              ${miss.length ? `<p><span class="st error">falta: ${esc(miss.map((x) => EQUIP_NAME[x]).join(', ').toLowerCase())}</span></p>` : ''}
              <div class="row-actions">
                ${a.current ? '<span class="st ok">en uso</span>' : `<button class="mini" data-act="swap" data-alt="${a.idx}">usar esta</button>`}
                <a class="mini" href="${esc(a.idx === -1 ? videoFor(ex, ex.yt || ex.name) : yt(a.yt || a.name + ' técnica'))}"${extLink}>${ICON.video} video</a>
              </div>
            </div>
          </div>`;
        }).join('')}</div></div>` : ''}
        <div><span class="lbl">// video de tu instructor</span>
          <div class="calc"><span class="hint">Si tu instructor tiene un video de «${esc(ex.name)}», pega aquí el enlace y la app lo abrirá siempre que aparezca este ejercicio.</span>
            <div class="row"><input class="field" id="vidInput" style="font-size:14px;height:48px" inputmode="url" placeholder="https://…" value="${esc(S.vids[ex.name] || '')}" data-exname="${esc(ex.name)}"><button class="mini" data-act="save-vid">guardar</button></div>
          </div>
        </div>
      </div>`;
  }

  // =====================================================================
  // Sesión guiada: toda la rutina, bloque a bloque
  // =====================================================================
  function flow(s) {
    const out = [];
    s.blocks.forEach((b, bi) => {
      out.push({ t: 'intro', b, bi });
      steps(b).forEach((x) => out.push(Object.assign({}, x, { b, bi })));
    });
    return out;
  }
  function flowStart(s, blockId) {
    const f = flow(s);
    if (blockId) return f.findIndex((x) => x.t === 'intro' && x.b.id === blockId);
    // Seguir desde lo último que marcaste (aunque hayas saltado bloques antes)
    let lastI = -1, lastTs = 0;
    f.forEach((x, i) => { const ts = x.t === 'ex' && S.prog.done[x.key]; if (ts && ts > lastTs) { lastTs = ts; lastI = i; } });
    if (lastI >= 0) { const j = flowNext(f, lastI); if (j < f.length) return j; }
    for (const b of s.blocks) {
      const c = blockCount(b);
      if (isDone(c)) continue;
      if (c.done === 0) return f.findIndex((x) => x.t === 'intro' && x.b === b);
      return f.findIndex((x) => x.t === 'ex' && x.b === b && !S.prog.done[x.key]);
    }
    return f.length;
  }
  function flowNext(f, i) {
    for (let j = i + 1; j < f.length; j++) {
      const x = f[j];
      if (x.t === 'intro' && !isDone(blockCount(x.b))) return j;
      if (x.t === 'ex' && !S.prog.done[x.key]) return j;
    }
    return f.length;
  }
  function flowPrev(f, i) {
    for (let j = Math.min(i, f.length) - 1; j >= 0; j--) if (f[j].t !== 'rest') return j;
    return i;
  }
  function openFocus(sid, opts = {}) {
    const s = S.routine.sessions.find((x) => x.id === sid);
    let i = opts.summary ? flow(s).length : flowStart(s, opts.block);
    if (i < 0) i = 0;
    S.focus = { sid, i };
    $('#focus').hidden = false;
    $('#focus').scrollTop = 0;
    $('#focus').classList.toggle('pool', s.kind === 'swim');
    renderFocus(); renderDock();
    keepAwake(true);
  }
  function closeFocus() {
    S.focus = null;
    $('#focus').hidden = true;
    renderAll();
    keepAwake(false);
  }
  function serieTag(k, v, rest) {
    return `<div class="serie"><span class="k">${esc(k)}</span><span class="v">${esc(v)}</span>${rest ? `<span class="rest">${esc(rest)}</span>` : ''}</div>`;
  }
  function renderFocus() {
    const el = $('#focus');
    if (!S.focus) return;
    const s = S.routine.sessions.find((x) => x.id === S.focus.sid);
    const f = flow(s);
    const c = sessionCount(s);
    const cur = f[S.focus.i];
    const b = cur ? cur.b : null;
    const head = `<div class="layer-head">
        <button class="icon-btn" data-act="close-focus" aria-label="Ver la rutina completa">${ICON.list}</button>
        <div class="ttl"><span class="lbl">// ${esc(s.name.toLowerCase())}${b ? ` · bloque ${pad(cur.bi + 1)}/${pad(s.blocks.length)}` : ''}</span><b class="disp">${esc(b ? b.title : 'Resumen')}</b></div>
        <span class="bh-count">${count(c)}</span>
      </div>
      <div class="focus-progress"><i style="width:${c.total ? (c.done / c.total) * 100 : 0}%"></i></div>`;
    let body;
    const restHere = S.timer && S.timer.ctx && S.timer.ctx.sid === s.id;
    if (restHere) body = restView(S.timer);
    else if (!cur) body = summaryView(s);
    else if (cur.t === 'intro') body = introView(cur.b, s, cur.bi);
    else body = exView(f, cur, s);
    el.innerHTML = head + `<div class="layer-body">${body}</div>`;
    tick();
  }
  function restView(t) {
    return `<div class="rest-view">
      <div class="rest-plate">
        <span class="lbl">${t.ended ? (t.work ? '// tiempo cumplido' : '// descanso terminado') : `// ${esc(t.label || 'descanso')}`}</span>
        <div class="t disp" data-rest-time>${t.ended ? '00:00' : fmtRestClock(t.endAt - Date.now())}</div>
        ${t.ended ? `<span class="lbl">${t.work ? 'marca hecho' : 'a trabajar'}</span>` : ''}
      </div>
      ${t.next ? `<div class="nxt"><span class="lbl">// siguiente</span><b>${esc(t.next)}</b></div>` : ''}
      <div class="row"><button class="btn" data-act="rest-minus">−15</button><button class="btn" data-act="rest-plus">+15</button></div>
      <button class="btn" data-act="rest-skip">${t.ended ? 'Listo' : (t.work ? 'Detener' : 'Saltar descanso')}</button>
    </div>`;
  }
  function introView(b, s, bi) {
    const c = blockCount(b);
    const notes = (b.notes || []).length ? `<ul class="notes">${b.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : '';
    const timeNote = b.timeNote ? `<ul class="notes warn"><li>${esc(b.timeNote)}</li></ul>` : '';
    const watchNote = b.type === 'rounds' ? '<span class="lbl">// el cronómetro arranca con tu primera serie y guarda el tiempo de cada ronda</span>'
      : b.type === 'fortime' ? '<span class="lbl">// toca iniciar cuando arranques y terminé al acabar</span>' : '';
    return `<div class="focus-stage">
      <div class="sec-head"><span class="lbl"><span class="tsq" data-t="${blockKind(b, s)}"></span> ${esc(blockTag(b, bi))} · ${esc(KIND_NAME[blockKind(b, s)])}</span>
        <h2 class="focus-name disp">${esc(b.title)}</h2><span class="lbl">${esc(blockMeta(b, s))}</span></div>
      ${notes}${timeNote}${watchNote}
      <div class="exc-list">${b.exercises.map((ex) => {
        const e = eff(b, ex); const d = doseParts(e);
        return `<div class="exc" style="grid-template-columns:1fr auto"><span class="nm"><b>${esc(e.name)}</b>${e.load ? `<small class="sub">${esc(e.load)}</small>` : ''}${altTag(e) ? `<span class="tags">${altTag(e)}</span>` : ''}</span><span class="ds"><span class="n disp">${esc(doseBig(b, ex, d))}</span><small class="sub">${esc(d.small)}</small></span></div>`;
      }).join('')}</div>
      <button class="btn primary" data-act="intro-go">${ICON.play}${c.done ? 'Continuar bloque' : 'Empezar bloque'}</button>
      <button class="btn" data-act="intro-skip">Saltar bloque</button>
    </div>`;
  }
  function exView(f, cur, s) {
    const b = cur.b, ex = cur.ex;
    const e = eff(b, ex);
    const d = doseParts(e);
    const exIdx = b.exercises.indexOf(ex) + 1;
    const nEx = b.exercises.length;
    let tag;
    if (b.type === 'circuit') tag = serieTag(nEx > 2 ? 'Vuelta' : 'Serie', pad(cur.set), `/${pad(cur.sets)}${nEx > 1 ? ` · ejercicio ${pad(exIdx)}/${pad(nEx)}` : ''}`);
    else if (b.type === 'rounds') tag = serieTag('Ronda', pad(cur.set), `/${pad(cur.sets)} · ${pad(exIdx)}/${pad(nEx)}`);
    else if (b.type === 'straight') tag = serieTag('Serie', pad(cur.set), `/${pad(cur.sets)}${ex.rest ? ` · ${fmtClock(ex.rest * 1000)} desc.` : ''}`);
    else tag = serieTag('Ejercicio', pad(exIdx), `/${pad(nEx)}`);
    const z = zoneInfo(s, b.zone);
    const done = !!S.prog.done[cur.key];
    const after = (() => { const j = flowNext(f, S.focus.i); const n = f[j]; if (!n) return 'resumen de la sesión'; if (n.t === 'intro') return `bloque: ${n.b.title}`; return eff(n.b, n.ex).name + (n.sets > 1 ? ` · serie ${pad(n.set)}` : ''); })();
    let mainBtn = done ? `${ICON.check} Seguir` : 'Hecho';
    if (b.type === 'fortime' && !done) { const w = W(b); mainBtn = !w.startAt && !w.acc ? `${ICON.play} Iniciar` : 'Terminé'; }
    const prevOk = flowPrev(f, S.focus.i) !== S.focus.i;
    const cues = e.cues.length ? `<div><span class="lbl">// ${e.alt ? 'por qué sirve' : 'cómo hacerlo'}</span>${cuesHtml(e.cues)}</div>` : '';
    const cuesTop = !e.img || !e.track; // si no hay nada que anotar, las indicaciones van antes del botón
    return `<div class="focus-stage">
      ${tag}
      ${b.type === 'rounds' || b.type === 'fortime' ? watchHtml(b, true) : ''}
      ${z ? `<div class="zone-chip">${esc(b.zone.toLowerCase())} · esfuerzo ${esc(z.rpe)} · ${esc(z.count15)} latidos en 15 s</div>` : ''}
      ${e.img ? `<div class="frames">${imgTag(e.img, 0)}${imgTag(e.img, 1)}</div>` : ''}
      <div><h2 class="focus-name disp">${esc(e.name)}</h2>${e.sub ? `<div class="sub focus-sub">${esc(e.sub)}</div>` : ''}${altTag(e) ? `<div class="tags" style="margin-top:8px">${altTag(e)}</div>` : ''}</div>
      <div class="focus-dose"><b class="disp">${esc(d.big)}</b><span>${esc(d.small)}</span></div>
      ${e.load ? `<div class="focus-load">${esc(e.load)}</div>` : ''}
      ${cuesTop ? cues : ''}
      ${calcHtml(ex)}
      ${logInputs(b, ex, cur.set)}
      ${ex.timer ? `<button class="btn" data-act="ex-timer" data-sid="${b._sid}" data-block="${esc(b.id)}" data-ex="${esc(ex.id)}">${ICON.play} Cronómetro ${fmtClock(ex.timer * 1000)}</button>` : ''}
      <div class="focus-actions">
        <button class="btn" data-act="f-prev"${prevOk ? '' : ' disabled'}>Atrás</button>
        <button class="btn primary" data-act="f-done">${mainBtn}</button>
      </div>
      <div class="focus-links">
        <button class="mini" data-act="detail" data-sid="${b._sid}" data-block="${esc(b.id)}" data-ex="${esc(ex.id)}">técnica y alternativas</button>
        <a class="mini" href="${esc(e.alt ? yt(e.yt) : videoFor(ex, e.yt))}"${extLink}>${ICON.video} video</a>
      </div>
      <div class="lbl">// después: ${esc(after.toLowerCase())}</div>
      ${cuesTop ? '' : cues}
    </div>`;
  }
  function watchHtml(b, big) {
    const w = W(b);
    const running = !!w.startAt;
    const t = w.final != null ? w.final : elapsed(w);
    const fresh = !running && !t;
    let splits = '';
    if (b.type === 'rounds' && w.splits.length) {
      const laps = w.splits.map((v, i) => v - (i ? w.splits[i - 1] : 0));
      const sorted = [...laps].sort((x, y) => x - y);
      const med = sorted[Math.floor(sorted.length / 2)];
      splits = `<div class="splits">${laps.map((l, i) => `<span class="split${laps.length > 2 && l > med * 1.15 ? ' slow' : ''}"><small>r${pad(i + 1)}</small>${fmtClock(l)}</span>`).join('')}</div>`;
    }
    const label = b.type === 'rounds'
      ? (w.final != null ? '// rondas terminadas' : `// ronda ${pad(Math.min(w.splits.length + 1, b.sets))} de ${pad(b.sets)}`)
      : (w.final != null ? '// tu tiempo' : '// por tiempo');
    const a = (act, txt) => `<button class="mini" data-act="${act}" data-sid="${b._sid}" data-block="${esc(b.id)}">${txt}</button>`;
    const btns = w.final != null ? a('w-reset', 'reiniciar')
      : fresh ? (b.type === 'fortime' ? '' : a('w-start', `${ICON.play} iniciar`))
        : (running ? a('w-pause', 'pausa') : a('w-start', 'seguir')) + a('w-reset', 'reiniciar');
    return `<div class="watch${running ? ' live' : ''}">
      <span class="lbl">${label}</span>
      <div class="watch-row"><span class="watch-time${big ? ' big' : ''}" data-watch="${b._sid}|${esc(b.id)}">${fmtClock(t)}</span>${btns}</div>
      ${splits}
    </div>`;
  }
  function focusDone() {
    const s = S.routine.sessions.find((x) => x.id === S.focus.sid);
    const f = flow(s);
    const cur = f[S.focus.i];
    if (!cur || cur.t !== 'ex') return;
    const b = cur.b;
    if (b.type === 'fortime' && !S.prog.done[cur.key]) {
      const w = W(b);
      if (!w.startAt && !w.acc) { startWatch(b); if (!meta(s.id).start) { meta(s.id).start = Date.now(); saveProg(); } renderFocus(); return; }
    }
    const vals = readLogInputs();
    if (vals || S.prog.sets[cur.key]) saveSetLog(b, cur.ex, cur.set, vals);
    if (!S.prog.done[cur.key]) setDone(b, cur.ex, cur.set, true);
    S.focus.i = flowNext(f, S.focus.i);
    $('#focus').scrollTop = 0;
    renderFocus(); renderHeader();
  }
  function focusPrev() {
    const s = S.routine.sessions.find((x) => x.id === S.focus.sid);
    S.focus.i = flowPrev(flow(s), S.focus.i);
    renderFocus();
  }
  function introGo() {
    const s = S.routine.sessions.find((x) => x.id === S.focus.sid);
    const f = flow(s);
    if (!meta(s.id).start) { meta(s.id).start = Date.now(); saveProg(); }
    sweep();
    S.focus.i = flowNext(f, S.focus.i);
    // si el bloque ya tenía series hechas, flowNext salta a la primera pendiente
    renderFocus();
  }
  function introSkip() {
    const s = S.routine.sessions.find((x) => x.id === S.focus.sid);
    const f = flow(s);
    const b = f[S.focus.i].b;
    let j = S.focus.i + 1;
    while (j < f.length && f[j].b === b) j++;
    while (j < f.length && f[j].t === 'intro' && isDone(blockCount(f[j].b))) { const nb = f[j].b; j++; while (j < f.length && f[j].b === nb) j++; }
    S.focus.i = j;
    renderFocus();
  }

  // Resumen final de la sesión
  function summaryView(s) {
    const c = sessionCount(s);
    const m = meta(s.id);
    const vol = sessionVolume(s);
    return `<div class="focus-stage">
      <div class="sec-head"><span class="lbl">// ${isDone(c) ? 'sesión terminada' : `resumen parcial · ${count(c)} pasos`}</span><h2 class="focus-name disp">${esc(s.name)}</h2></div>
      <div class="kpis">
        <div class="kpi"><span class="lbl">// duración</span><span class="v"><span class="n disp" data-sess-time="${s.id}" style="font-size:44px">${m.start ? fmtClock((m.end || Date.now()) - m.start) : '--:--'}</span></span></div>
        <div class="kpi"><span class="lbl">// volumen</span><span class="v"><span class="n disp" style="font-size:44px">${fmtNum(vol, 0)}</span><span class="u">kg</span></span></div>
      </div>
      <div><span class="lbl">// esfuerzo de la sesión (1 a 10)</span>
        <div class="rpe" style="margin-top:8px">${Array.from({ length: 10 }, (_, i) => `<button data-act="rpe" data-v="${i + 1}" aria-pressed="${m.rpe === i + 1}">${pad(i + 1)}</button>`).join('')}</div></div>
      <div><span class="lbl">// cómo te sentiste</span>
        <textarea class="note-in" id="noteInput" rows="2" maxlength="80" placeholder="// el burpee 40 no existe">${esc(m.note || '')}</textarea>
        ${m.note ? `<div class="tape" style="margin-top:8px">// ${esc(m.note)}</div>` : ''}</div>
      <button class="btn primary" data-act="share-summary" data-sid="${s.id}">Enviar a tu instructor</button>
      <button class="btn" data-act="copy-summary" data-sid="${s.id}">Copiar resumen</button>
      <button class="btn" data-act="close-focus">Volver a la rutina</button>
    </div>`;
  }
  function sessionVolume(s, date = S.date) {
    let v = 0;
    s.blocks.forEach((b) => b.exercises.forEach((ex) => {
      for (let i = 1; i <= setsFor(b, ex); i++) {
        const x = S.prog.sets[keyOf(b, ex, i)];
        if (x && x.kg != null && x.reps != null) v += x.kg * x.reps;
      }
    }));
    return v;
  }
  function buildSummary(s) {
    const d = parseDate(S.routine.date);
    const m = meta(s.id);
    const c = sessionCount(s);
    const L = [];
    L.push(`Entreno ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} · ${s.name}`);
    const parts = [];
    if (m.start) parts.push(`Duración: ${fmtClock((m.end || Date.now()) - m.start)}`);
    if (m.rpe) parts.push(`Esfuerzo: ${m.rpe}/10`);
    parts.push(`Completado: ${c.done}/${c.total} pasos`);
    L.push(parts.join(' · '));
    L.push('');
    s.blocks.forEach((b, bi) => {
      const bc = blockCount(b);
      let line = `${pad(bi + 1)}. ${b.title}: ${isDone(bc) ? 'completo' : `${bc.done}/${bc.total}`}`;
      const w = S.prog.watches[bkey(b)];
      if (w && (w.final != null || w.acc)) {
        line += ` · tiempo ${fmtClock(w.final != null ? w.final : elapsed(w))}`;
        if (w.splits && w.splits.length) line += ` (${w.splits.map((v, i) => `R${i + 1} ${fmtClock(v - (i ? w.splits[i - 1] : 0))}`).join(', ')})`;
      }
      L.push(line);
      b.exercises.forEach((ex) => {
        const e = eff(b, ex);
        const logs = Array.from({ length: setsFor(b, ex) }, (_, i) => [i + 1, S.prog.sets[keyOf(b, ex, i + 1)]]).filter(([, v]) => v);
        const bits = [];
        if (e.alt) bits.push(`hice ${e.name} en lugar de ${ex.es || ex.name}`);
        if (logs.length) bits.push(logs.map(([k, v]) => `${k}) ${fmtLog(v)}`).join(', '));
        if (bits.length) L.push(`   - ${e.alt ? '' : (ex.es || ex.name) + ': '}${bits.join(' · ')}`);
      });
    });
    if (S.routine.food) { const fc = foodCount(); L.push(''); L.push(`Comidas del día: ${fc.done}/${fc.total}`); }
    if (m.note) { L.push(''); L.push(`Cómo me sentí: ${m.note}`); }
    const open = questionsOf(s).filter((q) => !S.prog.qs[q.id]);
    if (open.length) {
      L.push(''); L.push('Preguntas:');
      open.forEach((q) => L.push(`- ${q.text}`));
    }
    return L.join('\n');
  }

  // =====================================================================
  // Copiar y compartir
  // =====================================================================
  async function copyText(text) {
    try { if (Plug.Clipboard && Plug.Clipboard.write) { await Plug.Clipboard.write({ string: text }); return true; } } catch (e) { /* sigue */ }
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* sigue */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy'); ta.remove(); return ok;
    } catch (e) { return false; }
  }
  async function shareText(title, text) {
    try { if (Plug.Share && Plug.Share.share) { await Plug.Share.share({ title, text, dialogTitle: title }); return true; } } catch (e) { return false; }
    try { if (navigator.share) { await navigator.share({ title, text }); return true; } } catch (e) { return false; }
    const ok = await copyText(text);
    toast(ok ? '// copiado. pégalo en el chat de tu instructor' : 'error: no se pudo copiar. reintenta');
    return ok;
  }

  // =====================================================================
  // Progreso: KPI, gráfica semanal, récords, historial
  // =====================================================================
  async function weekData() {
    const now = new Date();
    const dow = (now.getDay() + 6) % 7;
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dow);
    const days = Array.from({ length: 14 }, (_, i) => dstr(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - 7 + i)));
    const out = [];
    for (const date of days) {
      const day = { date, kinds: { fuerza: 0, hibrido: 0, carrera: 0, otros: 0 }, steps: 0, sessions: 0, ms: 0, vol: 0 };
      const prog = normProg(store.get('p:' + date, null));
      if (Object.keys(prog.done).length || Object.keys(prog.meta).length) {
        const r = await loadRoutine(date);
        if (r) {
          r.sessions.forEach((s) => {
            s.blocks.forEach((b) => {
              const kind = blockKind(b, s);
              steps(b).forEach((x) => { if (x.t === 'ex' && prog.done[x.key]) { day.kinds[kind] = (day.kinds[kind] || 0) + 1; day.steps++; } });
            });
            if (isDone(sessionCount(s, prog))) day.sessions++;
            const m = prog.meta[s.id];
            if (m && m.start && m.end) day.ms += m.end - m.start;
          });
        }
        Object.values(prog.sets).forEach((v) => { if (v.kg != null && v.reps != null) day.vol += v.kg * v.reps; });
      }
      out.push(day);
    }
    return { prev: out.slice(0, 7), cur: out.slice(7) };
  }
  const sum = (arr, k) => arr.reduce((a, d) => a + d[k], 0);
  function cmpTxt(cur, prev, unit = '') {
    if (!prev) return cur ? '// sin datos de la semana pasada' : '// sin datos todavía';
    const p = Math.round(((cur - prev) / prev) * 100);
    return `${p >= 0 ? '↑' : '↓'} ${Math.abs(p)} % vs semana pasada${unit}`;
  }
  function chartSvg(days) {
    const W0 = 340, H0 = 170, top = 18, bottom = 24, left = 4, right = 4;
    const ch = H0 - top - bottom;
    const max = Math.max(4, ...days.map((d) => d.steps));
    const colW = (W0 - left - right) / 7;
    const bw = Math.min(28, colW - 12);
    const order = ['fuerza', 'hibrido', 'carrera', 'otros'];
    const today = todayStr();
    let g = '';
    for (let i = 0; i <= 4; i++) { const y = top + (ch * i) / 4; g += `<line x1="${left}" x2="${W0 - right}" y1="${y}" y2="${y}" style="stroke:var(--grid);stroke-width:1"/>`; }
    days.forEach((d, i) => {
      const x = left + colW * i + (colW - bw) / 2;
      const lbl = ['L', 'M', 'X', 'J', 'V', 'S', 'D'][i];
      g += `<text x="${x + bw / 2}" y="${H0 - 6}" text-anchor="middle" style="fill:var(--muted);font:500 12px var(--f-mono)">${lbl}</text>`;
      if (d.date > today) return;
      if (!d.steps) { g += `<rect x="${x + 0.5}" y="${top + ch - 8.5}" width="${bw - 1}" height="8" style="fill:none;stroke:var(--t-descanso);stroke-width:1"/>`; return; }
      let y = top + ch;
      order.forEach((k) => {
        const v = d.kinds[k] || 0;
        if (!v) return;
        const h = (v / max) * ch;
        y -= h;
        g += `<rect x="${x}" y="${y}" width="${bw}" height="${h}" style="fill:var(--t-${k})"/>`;
      });
      g += `<text x="${x + bw / 2}" y="${y - 4}" text-anchor="middle" style="fill:var(--fg);font:600 12px var(--f-mono)">${pad(d.steps)}</text>`;
    });
    return `<svg viewBox="0 0 ${W0} ${H0}" role="img" aria-label="Pasos completados por día esta semana">${g}</svg>`;
  }
  function recordsList() {
    const out = [];
    Object.keys(S.hist).forEach((k) => {
      const b = bestFor(k);
      if (!b) return;
      // es récord "nuevo" solo si había marcas anteriores que superó
      const beatOld = Object.keys(S.hist[k]).some((d) => d < b.date && Object.keys(S.hist[k][d]).length);
      out.push({ k, name: S.hnames[k] || k, best: b, isNew: beatOld });
    });
    out.sort((a, b) => b.best.date.localeCompare(a.best.date));
    return out.slice(0, 10);
  }
  async function historyList() {
    const dates = store.keys('p:').map((k) => k.slice(2)).sort().reverse();
    const out = [];
    for (const date of dates) {
      const prog = normProg(store.get('p:' + date, null));
      const r = await loadRoutine(date);
      if (!r) continue;
      r.sessions.forEach((s) => {
        const m = prog.meta[s.id];
        if (m && m.start) out.push({ date, s, m, c: sessionCount(s, prog) });
      });
      if (out.length >= 12) break;
    }
    return out;
  }
  async function openProgress() {
    const el = $('#prog');
    el.hidden = false; el.scrollTop = 0;
    el.innerHTML = `<div class="layer-head"><button class="icon-btn" data-act="close-prog" aria-label="Cerrar">${ICON.close}</button><div class="ttl"><span class="lbl">// progreso</span><b class="disp">Tu semana</b></div></div><div class="layer-body"><div class="empty">// calculando</div></div>`;
    const wk = await weekData();
    const recs = recordsList();
    const hist = await historyList();
    const weekStart = wk.cur[0].date;
    const kp = (label, val, unit, prev, dec = 0) => `<div class="kpi"><span class="lbl">// ${label}</span><span class="v"><span class="n disp" data-count="${val}" data-dec="${dec}">0</span><span class="u">${unit}</span></span><span class="cmp">${esc(cmpTxt(val, prev))}</span></div>`;
    const curSteps = sum(wk.cur, 'steps'), prevSteps = sum(wk.prev, 'steps');
    el.innerHTML = `<div class="layer-head"><button class="icon-btn" data-act="close-prog" aria-label="Cerrar">${ICON.close}</button><div class="ttl"><span class="lbl">// progreso</span><b class="disp">Tu semana</b></div></div>
      <div class="layer-body">
        <div class="kpis">
          ${kp('series', curSteps, 'pasos', prevSteps)}
          ${kp('sesiones', sum(wk.cur, 'sessions'), 'completas', sum(wk.prev, 'sessions'))}
          ${kp('volumen', Math.round(sum(wk.cur, 'vol')), 'kg', Math.round(sum(wk.prev, 'vol')))}
          ${kp('tiempo', Math.round(sum(wk.cur, 'ms') / 60000), 'min', Math.round(sum(wk.prev, 'ms') / 60000))}
        </div>
        <div class="chart"><span class="lbl">// pasos por día · semana del ${esc(shortDate(weekStart))}</span>
          ${curSteps ? chartSvg(wk.cur) : '<div class="empty" style="padding:24px 0">// todavía no hay entrenos esta semana</div>'}
          <div class="legend">${['fuerza', 'hibrido', 'carrera', 'otros'].map((k) => `<span><i class="tsq" data-t="${k}"></i>${KIND_NAME[k]}</span>`).join('')}<span><i class="tsq" data-t="descanso"></i>descanso</span></div>
        </div>
        <div class="sec-head"><span class="lbl">// 02</span><h2 class="disp">Récords</h2></div>
        <div class="list">${recs.length ? recs.map((r) => `<div class="rec${r.isNew && r.best.date >= weekStart ? ' brk' : ''}"><div><b>${esc(r.name)}</b><div class="lbl">${esc(shortDate(r.best.date))}</div></div><span class="val">${esc(fmtLog(r.best))}</span></div>`).join('') : '<div class="empty" style="padding:16px 0">// sin récords todavía. anota tus pesos en la sesión</div>'}</div>
        <div class="sec-head"><span class="lbl">// 03</span><h2 class="disp">Historial</h2></div>
        <div class="list">${hist.length ? hist.map((h) => `<div class="hist">
            <div class="top-line"><span class="hh">${hhmm(h.m.start)}</span><span class="sq8"></span><b>${esc(h.s.name)}</b><span class="lbl">· ${esc(shortDate(h.date))}${h.m.end ? ` · ${fmtClock(h.m.end - h.m.start)}` : ''}${h.m.rpe ? ` · esfuerzo ${pad(h.m.rpe)}` : ''}</span>${isDone(h.c) ? '<span class="st ok">ok</span>' : `<span class="st">${count(h.c)}</span>`}</div>
            ${h.m.note ? `<div class="tape">// ${esc(h.m.note)}</div>` : ''}
          </div>`).join('') : '<div class="empty" style="padding:16px 0">// todavía no hay entrenos registrados</div>'}</div>
      </div>`;
    countUp(el);
  }
  function countUp(root) {
    const els = root.querySelectorAll('[data-count]');
    const t0 = performance.now();
    const ease = (x) => 1 - Math.pow(1 - x, 3);
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    function frame(t) {
      const p = reduce ? 1 : Math.min(1, (t - t0) / 400);
      els.forEach((el) => { const v = Number(el.dataset.count) * ease(p); el.textContent = fmtNum(v, p < 1 ? 0 : Number(el.dataset.dec)); });
      if (p < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  // =====================================================================
  // Temporizadores (pantalla)
  // =====================================================================
  function openTools() { $('#tools').hidden = false; $('#tools').scrollTop = 0; renderTools(); keepAwake(true); }
  function closeTools() { $('#tools').hidden = true; if (!S.focus) keepAwake(false); }
  function renderTools() {
    const el = $('#tools');
    if (el.hidden) return;
    const T = S.tool;
    const st = toolState();
    const running = !!(T.run && T.run.startAt);
    const started = !!T.run;
    const stepper = (label, path, val, min, max, step = 1, unit = '') => `<div class="stepper"><span>${label}</span><button data-act="tool-step" data-path="${path}" data-d="${-step}" data-min="${min}" data-max="${max}" aria-label="Menos">−</button><b>${val}${unit}</b><button data-act="tool-step" data-path="${path}" data-d="${step}" data-min="${min}" data-max="${max}" aria-label="Más">+</button></div>`;
    let cfg = '';
    if (T.mode === 'emom') cfg = stepper('Minutos', 'emom.min', T.cfg.emom.min, 1, 60);
    if (T.mode === 'amrap') cfg = stepper('Minutos', 'amrap.min', T.cfg.amrap.min, 1, 60);
    if (T.mode === 'tabata') cfg = stepper('Trabajo', 'tabata.work', T.cfg.tabata.work, 5, 300, 5, ' s') + stepper('Descanso', 'tabata.rest', T.cfg.tabata.rest, 0, 300, 5, ' s') + stepper('Rondas', 'tabata.rounds', T.cfg.tabata.rounds, 1, 50);
    const timeTxt = st.left != null ? fmtRestClock(st.show) : fmtClock(st.show);
    el.innerHTML = `<div class="layer-head"><button class="icon-btn" data-act="close-tools" aria-label="Cerrar">${ICON.close}</button><div class="ttl"><span class="lbl">// herramientas</span><b class="disp">Temporizadores</b></div></div>
      <div class="layer-body">
        <div class="seg">${[['emom', 'EMOM'], ['tabata', 'Tabata'], ['amrap', 'AMRAP'], ['crono', 'Crono']].map(([k, l]) => `<button data-act="tool-mode" data-mode="${k}" aria-pressed="${T.mode === k}"${started ? ' disabled' : ''}>${l}</button>`).join('')}</div>
        <span class="lbl">${{ emom: '// cada minuto empieza una serie nueva; descansas lo que sobre', tabata: '// intervalos de trabajo y descanso', amrap: '// todas las rondas posibles en el tiempo; súmalas con el botón', crono: '// cronómetro libre' }[T.mode]}</span>
        ${started ? '' : cfg}
        <div class="tool-plate${running ? ' live' : ''}">
          <span class="lbl" data-tool-phase>// ${esc(st.label)}</span>
          <div class="t disp" data-tool-time>${timeTxt}</div>
          ${T.mode === 'amrap' ? `<span class="lbl">// rondas: ${pad(T.rounds)}</span>` : ''}
        </div>
        ${T.mode === 'amrap' && started ? '<button class="btn" data-act="tool-round" style="min-height:72px">+1 ronda</button>' : ''}
        <div class="row2">
          <button class="btn${running ? '' : ' primary'}" data-act="${running ? 'tool-pause' : 'tool-start'}">${running ? 'Pausa' : started ? 'Seguir' : 'Empezar'}</button>
          <button class="btn" data-act="tool-reset"${started ? '' : ' disabled'}>Reiniciar</button>
        </div>
      </div>`;
  }

  // =====================================================================
  // Menú, equipo y respaldo
  // =====================================================================
  function menuShell(title, body, view = '') {
    $('#menu').dataset.view = view;
    $('#menu').innerHTML = `<div class="layer-head"><button class="icon-btn" data-act="${title === 'Ajustes' ? 'close-menu' : 'menu'}" aria-label="${title === 'Ajustes' ? 'Cerrar' : 'Volver'}">${title === 'Ajustes' ? ICON.close : ICON.back}</button><div class="ttl"><span class="lbl">// entreno</span><b class="disp">${esc(title)}</b></div></div><div class="layer-body">${body}</div>`;
    $('#menu').hidden = false;
    $('#menu').scrollTop = 0;
  }
  function openMenu(confirmReset) {
    const light = S.settings.theme === 'light';
    const missing = S.settings.missing.length;
    menuShell('Ajustes', `<div class="menu-list">
      <button class="menu-item" data-act="tools"><span>Temporizadores<small>emom, tabata, amrap y cronómetro</small></span>${ICON.timer}</button>
      <button class="menu-item" data-act="equip"><span>Equipo de tu gimnasio<small>${missing ? `${pad(missing)} sin disponible · cambios automáticos` : 'todo disponible'}</small></span>${ICON.tool}</button>
      <button class="menu-item" data-act="sync"><span>Buscar rutinas nuevas<small>${CFG.remoteBase ? 'descarga lo que te preparó Claude' : 'aún sin dirección de actualización'}</small></span>${ICON.refresh}</button>
      <button class="menu-item" data-act="backup"><span>Respaldo<small>${esc(ghReady() ? 'github · ' + backupStatus().txt : 'configura el respaldo automático en github')}</small></span>${ICON.save}</button>
      <button class="menu-item" data-act="theme"><span>Tema<small>${light ? 'claro' : 'oscuro'}</small></span>${light ? ICON.sun : ICON.moon}</button>
      ${S.routine ? (confirmReset
        ? `<div class="confirm"><b>¿Borrar el progreso de este día?</b><span class="hint">Se desmarcan las series, se reinician los cronómetros y se borran los registros de hoy.</span><div class="row"><button class="btn" data-act="menu">Cancelar</button><button class="btn primary" data-act="reset-day">Borrar</button></div></div>`
        : `<button class="menu-item" data-act="reset-ask"><span>Reiniciar progreso de este día<small>desmarca todas las series</small></span>${ICON.reset}</button>`) : ''}
      <div class="lbl" style="padding:8px 0">// imágenes: free-exercise-db (dominio público)<br>// los videos se abren en youtube<br>// entreno v${CFG.version || ''}</div>
    </div>`);
  }
  function openEquip() {
    menuShell('Equipo', `<span class="lbl">// marca lo que hay en tu gimnasio. si falta algo, la app cambia sola el ejercicio por una alternativa que sí puedes hacer</span>
      <div class="toggles">${EQUIP.map(([id, name]) => { const has = !S.settings.missing.includes(id); return `<button class="toggle" data-act="equip-toggle" data-eq="${id}" aria-pressed="${has}"><span>${esc(name)}</span><span class="box">${has ? ICON.check : ''}</span></button>`; }).join('')}</div>`);
  }
  function exportData() {
    const data = {};
    store.keys('').forEach((k) => { if (!NO_BACKUP(k)) { try { data[k] = localStorage.getItem(NS + k); } catch (e) { /* nada */ } } });
    return JSON.stringify({ app: 'entreno', v: 1, at: new Date().toISOString(), data });
  }
  function applyBackup(d) {
    Object.entries(d.data).forEach(([k, v]) => { if (!NO_BACKUP(k)) { try { localStorage.setItem(NS + k, v); } catch (e) { /* nada */ } } });
  }

  // =====================================================================
  // Respaldo automático en GitHub (repositorio privado)
  // =====================================================================
  const GH = Object.assign({ repo: CFG.backupRepo || '', token: '', last: null, status: '', dirty: false }, store.get('gh', {}));
  const saveGH = () => store.set('gh', GH);
  const ghReady = () => !!(GH.repo && GH.token);
  const B64 = {
    enc(str) { const bytes = new TextEncoder().encode(str); let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(bin); },
    dec(s) { return new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), (c) => c.charCodeAt(0))); }
  };
  function ghFetch(method, path, body) {
    return fetch(`https://api.github.com/repos/${GH.repo}/contents/${path}`, {
      method,
      cache: 'no-store',
      headers: Object.assign({ Authorization: `Bearer ${GH.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, body ? { 'Content-Type': 'application/json' } : {}),
      body: body ? JSON.stringify(body) : undefined
    });
  }
  function ghError(status) {
    if (status === 401) return 'error: el token no sirve o venció. crea uno nuevo';
    if (status === 403) return 'error: el token no tiene permiso de escritura';
    if (status === 404) return 'error: no encuentro el repositorio. revisa el nombre y el acceso del token';
    if (status === 409 || status === 422) return 'error: conflicto al guardar. se reintenta luego';
    return 'error: sin conexión. se reintenta luego';
  }
  let ghBusy = false, ghTimer = null;
  onChange = () => {
    if (!GH.dirty) { GH.dirty = true; saveGH(); }
    clearTimeout(ghTimer);
    if (ghReady()) ghTimer = setTimeout(() => backupNow('cambios'), 2 * 60 * 1000);
  };
  async function backupNow(reason, manual) {
    if (!ghReady()) { if (manual) toast('error: falta el token del respaldo'); return false; }
    if (ghBusy) return false;
    ghBusy = true; clearTimeout(ghTimer);
    try {
      let sha;
      const g = await ghFetch('GET', 'respaldo.json');
      if (g.ok) sha = (await g.json()).sha;
      else if (g.status !== 404) throw g;
      const payload = JSON.stringify(JSON.parse(exportData()), null, 1);
      const p = await ghFetch('PUT', 'respaldo.json', { message: `respaldo · ${reason}`, content: B64.enc(payload), sha });
      if (!p.ok) throw p;
      GH.last = Date.now(); GH.status = 'ok'; GH.dirty = false; saveGH();
      if (manual) toast('// respaldo guardado en github');
      return true;
    } catch (e) {
      GH.status = ghError(e && e.status); saveGH();
      if (manual) toast(GH.status);
      return false;
    } finally {
      ghBusy = false;
      if (!$('#menu').hidden && $('#menu').dataset.view === 'backup') openBackup(false);
    }
  }
  async function fetchRemoteBackup() {
    const g = await ghFetch('GET', 'respaldo.json');
    if (!g.ok) throw g;
    const j = await g.json();
    const d = JSON.parse(B64.dec(j.content));
    if (d.app !== 'entreno' || !d.data) throw new Error('formato');
    return d;
  }
  // Respaldar si hay cambios pendientes (al salir de la app, al volver, al abrirla)
  const backupIfDirty = (reason) => { if (ghReady() && GH.dirty) backupNow(reason); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) backupIfDirty('app en segundo plano'); });
  function backupStatus() {
    if (!ghReady()) return { cls: '', txt: 'sin configurar' };
    if (ghBusy) return { cls: '', txt: 'guardando…' };
    if (GH.status && GH.status !== 'ok') return { cls: 'error', txt: GH.status };
    if (GH.last) {
      const d = new Date(GH.last);
      const when = dstr(d) === todayStr() ? `hoy ${hhmm(GH.last)}` : `${shortDate(dstr(d))} ${hhmm(GH.last)}`;
      return { cls: 'ok', txt: `último: ${when}${GH.dirty ? ' · cambios pendientes' : ''}` };
    }
    return { cls: '', txt: 'listo, aún sin respaldos' };
  }
  function openBackup(confirm) {
    const st = backupStatus();
    const confirmBox = (go, what) => `<div class="confirm"><b>¿Restaurar ${what}?</b><span class="hint">Reemplaza el progreso, los registros y los ajustes actuales de este celular.</span><div class="row"><button class="btn" data-act="backup">Cancelar</button><button class="btn primary" data-act="${go}">Restaurar</button></div></div>`;
    menuShell('Respaldo', `
      <div class="sec-head"><span class="lbl">// 01 · automático</span><h2 class="disp">En GitHub</h2></div>
      <span class="lbl">// la app guarda tu progreso en tu repositorio privado al terminar cada sesión, unos minutos después de cada cambio y al cerrarla. cada respaldo queda en el historial</span>
      <div><span class="st ${st.cls}">${esc(st.txt)}</span></div>
      <label class="setlog one"><span class="lbl">// repositorio (dueño/nombre)</span><input class="field" id="ghRepo" style="font-size:14px;height:48px" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(GH.repo)}"></label>
      <label class="setlog one"><span class="lbl">// token de acceso ${GH.token ? '(guardado; escribe uno nuevo para cambiarlo)' : ''}</span><input class="field" id="ghToken" type="password" style="font-size:14px;height:48px" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${GH.token ? '••••••••' : 'github_pat_…'}"></label>
      <button class="btn${ghReady() ? '' : ' primary'}" data-act="gh-save">Guardar y probar</button>
      ${ghReady() ? `<button class="btn primary" data-act="gh-now">Respaldar ahora</button>
        ${confirm === 'gh' ? confirmBox('gh-restore-go', 'el respaldo de GitHub') : '<button class="btn" data-act="gh-restore-ask">Restaurar desde GitHub</button>'}
        <button class="mini" data-act="gh-forget">quitar token de este celular</button>` : ''}
      <details${ghReady() ? '' : ' open'}><summary>cómo crear el token (una sola vez)</summary>
        <ol class="howto">
          <li>Abre <a href="https://github.com/settings/personal-access-tokens/new"${extLink}>github.com/settings/personal-access-tokens/new</a> con tu cuenta.</li>
          <li>Nombre: «Entreno respaldo». Expiración: la más larga que te deje.</li>
          <li>Acceso a repositorios: «Only select repositories» → <b>entreno-respaldo</b>.</li>
          <li>Permisos → Repository permissions → <b>Contents: Read and write</b>. Nada más.</li>
          <li>Genera el token, cópialo y pégalo arriba. Solo queda guardado en este celular.</li>
        </ol>
      </details>

      <div class="sec-head"><span class="lbl">// 02 · manual</span><h2 class="disp">Copia a mano</h2></div>
      <button class="btn" data-act="backup-share">Compartir respaldo</button>
      <button class="btn" data-act="backup-copy">Copiar respaldo</button>
      <div><span class="lbl">// restaurar: pega aquí un respaldo</span>
        <textarea class="note-in" id="restoreInput" rows="3" placeholder='{"app":"entreno",…}'></textarea></div>
      ${confirm === 'paste' ? confirmBox('restore-go', 'este respaldo') : '<button class="btn" data-act="restore-ask">Restaurar</button>'}`, 'backup');
  }
  let pendingRestore = null;
  const closeMenu = () => { $('#menu').hidden = true; };
  function applyTheme() {
    if (S.settings.theme === 'light') document.documentElement.dataset.theme = 'light';
    else delete document.documentElement.dataset.theme;
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.content = S.settings.theme === 'light' ? '#F5F5F0' : '#0B0B0C';
  }

  let toastT;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastT);
    toastT = setTimeout(() => { t.hidden = true; }, 2800);
  }

  // Pantalla encendida (la app nativa la mantiene siempre; esto cubre el navegador)
  let wakeLock = null;
  async function keepAwake(on) {
    try {
      if (on && 'wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); }
      if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
    } catch (e) { wakeLock = null; }
  }

  // =====================================================================
  // Selección
  // =====================================================================
  async function selectDate(date) {
    S.date = date;
    S.routine = date ? await loadRoutine(date) : null;
    if (S.routine) {
      if (!inFood() && !S.routine.sessions.some((s) => s.id === S.sessionId)) S.sessionId = S.routine.sessions[0].id;
      S.prog = loadProg(date);
    }
    renderAll();
    window.scrollTo(0, 0);
  }
  function renderAll() {
    renderHeader(); renderMain(); renderDock();
    if (S.focus) renderFocus();
  }

  // =====================================================================
  // Eventos
  // =====================================================================
  document.addEventListener('click', async (ev) => {
    const t = ev.target.closest('[data-act]');
    if (!t || t.disabled) return;
    const a = t.dataset.act;
    const b = t.dataset.block && S.routine ? findBlock(t.dataset.sid, t.dataset.block) : null;
    switch (a) {
      case 'date': if (t.dataset.date !== S.date) selectDate(t.dataset.date); break;
      case 'session': S.sessionId = t.dataset.sid; store.set('session', S.sessionId); renderAll(); window.scrollTo(0, 0); break;
      case 'collapse': { const k = bkey(b); S.prog.collapsed[k] = !S.prog.collapsed[k]; saveProg(); renderMain(); break; }
      case 'meal': { const id = t.dataset.meal; if (S.prog.food[id]) delete S.prog.food[id]; else { S.prog.food[id] = Date.now(); buzz(30); } saveProg(); renderHeader(); renderMain(); break; }
      case 'start': openFocus(t.dataset.sid); break;
      case 'start-block': openFocus(t.dataset.sid, { block: t.dataset.block }); break;
      case 'summary': openFocus(t.dataset.sid, { summary: true }); break;
      case 'intro-go': introGo(); break;
      case 'intro-skip': introSkip(); break;
      case 'q': { const id = t.dataset.q; if (S.prog.qs[id]) delete S.prog.qs[id]; else S.prog.qs[id] = true; saveProg(); renderMain(); break; }
      case 'ex-timer': { const ex = b.exercises.find((x) => x.id === t.dataset.ex); startRest(ex.timer, eff(b, ex).name, '', { sid: b._sid, block: b.id }, true); break; }
      case 'detail': openDetail(t.dataset.sid, t.dataset.block, t.dataset.ex); break;
      case 'close-detail': closeDetail(); renderAll(); break;
      case 'swap': {
        const bb = findBlock(S.detail.sid, S.detail.blockId);
        const ex = bb.exercises.find((x) => x.id === S.detail.exId);
        const k = swapKey(bb, ex);
        S.prog.swaps[k] = Number(t.dataset.alt);
        saveProg(); renderDetail(); renderAll();
        toast(t.dataset.alt === '-1' ? '// volviste al original' : '// alternativa aplicada');
        break;
      }
      case 'save-vid': {
        const inp = $('#vidInput'); const v = inp.value.trim();
        if (v && !/^https?:\/\//i.test(v)) { toast('error: el enlace debe empezar por https://'); break; }
        if (v) S.vids[inp.dataset.exname] = v; else delete S.vids[inp.dataset.exname];
        store.set('vids', S.vids); renderDetail(); toast(v ? '// video guardado' : '// video quitado'); break;
      }
      case 'close-focus': closeFocus(); break;
      case 'f-done': focusDone(); break;
      case 'f-prev': focusPrev(); break;
      case 'w-start': startWatch(b); renderMain(); renderFocus(); break;
      case 'w-pause': pauseWatch(b); renderMain(); renderFocus(); break;
      case 'w-reset': resetWatch(b); renderMain(); renderFocus(); break;
      case 'rest-minus': adjustRest(-15); break;
      case 'rest-plus': adjustRest(15); break;
      case 'rest-skip': clearRest(); break;
      case 'rpe': { const s = S.routine.sessions.find((x) => x.id === S.focus.sid); meta(s.id).rpe = Number(t.dataset.v); saveProg(); buzz(30); renderFocus(); break; }
      case 'share-summary': case 'copy-summary': {
        const s = S.routine.sessions.find((x) => x.id === t.dataset.sid);
        const note = $('#noteInput'); if (note) { meta(s.id).note = note.value.trim(); saveProg(); }
        const text = buildSummary(s);
        if (a === 'share-summary') await shareText('Resumen del entreno', text);
        else toast((await copyText(text)) ? '// resumen copiado' : 'error: no se pudo copiar. reintenta');
        renderFocus(); break;
      }
      case 'menu': openMenu(false); break;
      case 'close-menu': closeMenu(); break;
      case 'reset-ask': openMenu(true); break;
      case 'reset-day': {
        Object.keys(S.hist).forEach((k) => { if (S.hist[k][S.date]) delete S.hist[k][S.date]; });
        store.set('hist', S.hist);
        S.prog = normProg({ swaps: S.prog.swaps, qs: S.prog.qs });
        saveProg(); clearRest(); closeMenu(); renderAll(); toast('// progreso del día reiniciado'); break;
      }
      case 'theme': S.settings.theme = S.settings.theme === 'light' ? 'dark' : 'light'; saveSettings(); applyTheme(); openMenu(false); break;
      case 'sync': closeMenu(); toast('// buscando'); syncRemote(true); break;
      case 'equip': openEquip(); break;
      case 'equip-toggle': {
        const id = t.dataset.eq; const m = S.settings.missing;
        S.settings.missing = m.includes(id) ? m.filter((x) => x !== id) : m.concat(id);
        saveSettings(); openEquip(); renderAll(); break;
      }
      case 'backup': openBackup(false); break;
      case 'backup-copy': toast((await copyText(exportData())) ? '// respaldo copiado' : 'error: no se pudo copiar. reintenta'); break;
      case 'backup-share': await shareText('Respaldo de Entreno', exportData()); break;
      case 'restore-ask': {
        const raw = ($('#restoreInput') || {}).value || '';
        try { const d = JSON.parse(raw); if (d.app !== 'entreno' || !d.data) throw new Error('x'); pendingRestore = d; openBackup('paste'); $('#restoreInput').value = raw; }
        catch (e) { toast('error: ese texto no es un respaldo de entreno'); }
        break;
      }
      case 'restore-go': case 'gh-restore-go': {
        if (!pendingRestore) break;
        applyBackup(pendingRestore);
        toast('// respaldo restaurado'); setTimeout(() => location.reload(), 600); break;
      }
      case 'gh-save': {
        const repo = $('#ghRepo').value.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '');
        const tok = $('#ghToken').value.trim();
        if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { toast('error: el repositorio va como dueño/nombre'); break; }
        GH.repo = repo;
        if (tok) GH.token = tok;
        GH.status = '';
        saveGH();
        if (!ghReady()) { toast('error: falta pegar el token'); openBackup(false); break; }
        GH.dirty = true;
        openBackup(false);
        await backupNow('prueba de conexión', true);
        break;
      }
      case 'gh-now': await backupNow('manual', true); break;
      case 'gh-restore-ask': {
        toast('// buscando el respaldo');
        try { pendingRestore = await fetchRemoteBackup(); openBackup('gh'); toast(`// respaldo del ${new Date(pendingRestore.at).toLocaleString('es')}`); }
        catch (e) { toast(e && e.status === 404 ? '// 404: aún no hay respaldo en github' : ghError(e && e.status)); }
        break;
      }
      case 'gh-forget': GH.token = ''; GH.status = ''; saveGH(); openBackup(false); toast('// token quitado de este celular'); break;
      case 'tools': closeMenu(); openTools(); break;
      case 'close-tools': closeTools(); break;
      case 'tool-mode': S.tool.mode = t.dataset.mode; saveTool(); renderTools(); break;
      case 'tool-step': {
        const [m, f] = t.dataset.path.split('.');
        const v = Math.max(Number(t.dataset.min), Math.min(Number(t.dataset.max), S.tool.cfg[m][f] + Number(t.dataset.d)));
        S.tool.cfg[m][f] = v; saveTool(); renderTools(); break;
      }
      case 'tool-start': {
        if (!S.tool.run) { S.tool.run = { startAt: Date.now(), acc: 0 }; S.tool.rounds = 0; toolLast = { idx: -1, sec: null }; sweep(); }
        else if (!S.tool.run.startAt) S.tool.run.startAt = Date.now();
        saveTool(); renderTools(); break;
      }
      case 'tool-pause': if (S.tool.run && S.tool.run.startAt) { S.tool.run.acc = toolElapsed(); S.tool.run.startAt = null; } saveTool(); renderTools(); break;
      case 'tool-reset': S.tool.run = null; S.tool.rounds = 0; saveTool(); renderTools(); break;
      case 'tool-round': S.tool.rounds++; saveTool(); buzz(30); renderTools(); break;
      case 'close-prog': $('#prog').hidden = true; break;
      default: break;
    }
  });

  document.addEventListener('toggle', (ev) => {
    const d = ev.target;
    if (d.dataset && d.dataset.keep) { if (d.open) S.openDetails.add(d.dataset.keep); else S.openDetails.delete(d.dataset.keep); }
  }, true);

  document.addEventListener('input', (ev) => {
    const el = ev.target;
    if (el.id === 'rmInput') {
      S.settings.rm[el.dataset.rm] = el.value.trim();
      saveSettings();
      const s = S.routine && S.routine.sessions;
      let ex = null;
      s && s.forEach((x) => x.blocks.forEach((b) => b.exercises.forEach((e) => { if (e.rmKey === el.dataset.rm) ex = e; })));
      document.querySelectorAll(`[data-calc]`).forEach((r) => { if (ex) r.innerHTML = calcRes(rmTarget(ex)); });
    }
    if (el.id === 'noteInput' && S.focus) {
      meta(S.focus.sid).note = el.value.trim();
      saveProg();
    }
  });

  $('#menuBtn').addEventListener('click', () => openMenu(false));
  $('#progBtn').addEventListener('click', () => openProgress());
  $('#dockOpen').addEventListener('click', () => { const ctx = S.timer && S.timer.ctx; if (ctx) openFocus(ctx.sid); });
  $('#dockMinus').addEventListener('click', () => adjustRest(-15));
  $('#dockPlus').addEventListener('click', () => adjustRest(15));
  $('#dockSkip').addEventListener('click', () => clearRest());

  // Botón "atrás" de Android: cierra la capa de arriba antes de salir
  if (NATIVE && Plug.App && Plug.App.addListener) {
    Plug.App.addListener('backButton', () => {
      if (!$('#menu').hidden) closeMenu();
      else if (!$('#detail').hidden) { closeDetail(); renderAll(); }
      else if (!$('#tools').hidden) closeTools();
      else if (!$('#prog').hidden) $('#prog').hidden = true;
      else if (S.focus) closeFocus();
      else if (Plug.App.minimizeApp) Plug.App.minimizeApp();
    });
    Plug.App.addListener('resume', () => { tick(); syncRemote(false); backupIfDirty('al volver a la app'); });
    Plug.App.addListener('pause', () => backupIfDirty('app en segundo plano'));
  }

  // =====================================================================
  // Inicio
  // =====================================================================
  (async function boot() {
    applyTheme();
    await loadIndex();
    await selectDate(pickDefaultDate());
    if (S.timer) { renderDock(); tick(); }
    if (NATIVE) ensureNotif();
    syncRemote(false);
    backupIfDirty('al abrir la app');
  })();
})();
