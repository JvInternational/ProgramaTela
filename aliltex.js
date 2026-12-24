/* =====================================================================
   aliltex.js · Núcleo del Programa de Tela (Aliltex)
   JV International
   - Datos: Google Sheets vía Apps Script (modo Drive) o navegador (modo local).
   - Cadena: órdenes de compra (hilo, tejido, acabado) → recepción de hilo → programa de tejido
     → programa de acabado → embarque.
   - Componentes de pantalla: menú lateral, formularios y tablas.
   ===================================================================== */
(function () {
  'use strict';

  /* ---------- Esquema: cada tabla = una hoja en Google Sheets ---------- */
  const TABLES = {
    ordenes:     ['id', 'tipo', 'pedido', 'fecha', 'proveedor', 'partida', 'pedido_hilo', 'pedido_tejido', 'tela', 'descripcion', 'color', 'kg', 'costo', 'estatus', 'notas', 'tejido', 'composicion', 'calibre', 'calidad', 'rib_pct', 'rib_kg', 'rib_costo'],
    recibo_hilo: ['id', 'fecha', 'pedido', 'partida', 'remision', 'kg', 'costo', 'fecha_pago', 'notas'],
    rem_tejido:  ['id', 'fecha', 'remision', 'salida', 'pedido', 'partida', 'color', 'tejido', 'comp', 'kg_jr', 'rollos_jr', 'tarifa_jr', 'kg_cr', 'rollos_cr', 'tarifa_cr', 'estatus', 'tela', 'notas'],
    rem_acabado: ['id', 'remision', 'pedido', 'partida', 'tejido', 'color', 'comp', 'kg_jr', 'rollos_jr', 'kg_cr', 'rollos_cr', 'tarifa', 'estatus', 'comentarios', 'fecha_envio', 'fecha_recibo', 'odoo', 'tela'],
    embarque:    ['id', 'po', 'partida', 'color', 'kg', 'nombre', 'composicion', 'peso', 'ancho', 'fecha_tejido', 'fecha_acabado', 'fecha_embarque', 'estatus', 'tela'],
    catalogos:   ['id', 'tipo', 'valor', 'extra', 'activo'],
    historial:   ['id', 'fecha', 'usuario', 'accion', 'tabla', 'registro', 'detalle']
  };
  const NUM = new Set(['kg', 'costo', 'partida_n', 'kg_jr', 'rollos_jr', 'tarifa_jr', 'kg_cr', 'rollos_cr', 'tarifa_cr', 'tarifa', 'peso', 'rib_kg', 'rib_costo']);
  const PREFIX = { ordenes: 'OC', recibo_hilo: 'RHI', rem_tejido: 'RTJ', rem_acabado: 'RAC', embarque: 'EMB', catalogos: 'CAT', historial: 'HIS' };
  const LOCAL_KEY = 'programatela_db_v2', CACHE_KEY = 'programatela_cache_v2', CFG_KEY = 'aliltex_cfg_v1', PIN_KEY = 'aliltex_pin';
  const TABLE_NAMES = { ordenes: 'Órdenes de compra', recibo_hilo: 'Recepción de hilo', rem_tejido: 'Programa de tejido (remisiones)', rem_acabado: 'Programa de acabado (remisiones)', embarque: 'Embarques', catalogos: 'Catálogos', historial: 'Historial' };
  const CODE_VERSION = '2026-12-24'; // versión mínima de apps-script/Code.gs
  const EMB_STATUS = ['Pendiente por procesar', 'En proceso de tejido', 'En proceso de acabado', 'Pendiente de envio', 'Enviado'];

  /* ---------- Utilidades ---------- */
  const $ = id => document.getElementById(id);
  const nf = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 });
  const nf0 = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 });
  const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
  const num = v => { const n = parseFloat(String(v ?? '').replace(/[$,\s]/g, '')); return isFinite(n) ? n : 0; };
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const fdate = s => s ? String(s).slice(0, 10).split('-').reverse().join('/') : '';
  const kg = v => nf.format(num(v)) + ' kg';
  const pct = v => isFinite(v) ? nf.format(v * 100) + '%' : '—';
  const COLOR_ES = { negro: 'black', blanco: 'white', gris: 'gray', rosa: 'pink', azul: 'blue', morado: 'purple', amarillo: 'yellow', naranja: 'orange', cafe: 'chocolate', 'café': 'chocolate', marino: 'navy', vino: 'burgundy', rojo: 'red', verde: 'green', arena: 'sand' };
  const colorKey = c => {
    let s = String(c || '').trim();
    const byCode = DB && DB.catalogos.find(x => x.tipo === 'Color' && x.valor.toUpperCase() === s.toUpperCase());
    if (byCode) s = byCode.extra || s;
    const w = s.toLowerCase().split(/[\s\d\-]+/).filter(Boolean)[0] || '';
    return COLOR_ES[w] || w;
  };
  const uniq = a => [...new Set(a.filter(v => v !== '' && v != null))];

  /* ---------- Configuración ---------- */
  function cfg() {
    let c = {};
    try { c = JSON.parse(localStorage.getItem(CFG_KEY) || '{}'); } catch (e) {}
    const base = window.ALILTEX_CONFIG || {};
    return { API_URL: (c.API_URL || base.API_URL || '').trim(), usuario: c.usuario || '' };
  }
  function setCfg(patch) { const c = Object.assign(cfg(), patch); localStorage.setItem(CFG_KEY, JSON.stringify(c)); }
  const isRemote = () => /^https:\/\/script\.google\.com\/macros\/s\/.+\/exec/.test(cfg().API_URL);

  function pin(force) {
    let p = '';
    try { p = sessionStorage.getItem(PIN_KEY) || ''; } catch (e) {}
    if (!p || force) {
      p = String(window.prompt('PIN de acceso (Programa de Tela):') || '').trim();
      if (p) try { sessionStorage.setItem(PIN_KEY, p); } catch (e) {}
    }
    return p;
  }
  const clearPin = () => { try { sessionStorage.removeItem(PIN_KEY); } catch (e) {} };

  /* ---------- Capa de datos ---------- */
  let DB = null;
  const emptyDb = () => Object.fromEntries(Object.keys(TABLES).map(t => [t, []]));

  function normalize(db) {
    const out = emptyDb();
    Object.keys(TABLES).forEach(t => {
      (db && Array.isArray(db[t]) ? db[t] : []).forEach(r => {
        const o = {};
        TABLES[t].forEach(k => { let v = r[k]; if (v == null) v = ''; o[k] = NUM.has(k) ? (v === '' ? '' : num(v)) : String(v); });
        if (!o.id) o.id = newId(t, out[t]);
        out[t].push(o);
      });
    });
    return out;
  }
  function newId(t, rows) {
    const pre = PREFIX[t] || 'REG';
    let max = 0;
    (rows || (DB && DB[t]) || []).forEach(r => { const m = String(r.id || '').match(/-(\d+)$/); if (m) max = Math.max(max, +m[1]); });
    return pre + '-' + String(max + 1).padStart(4, '0') + (isRemote() ? '-' + Math.random().toString(36).slice(2, 5) : '');
  }

  async function api(action, payload) {
    const url = cfg().API_URL;
    const p = pin();
    let r;
    if (payload === undefined) {
      r = await fetch(url + '?' + new URLSearchParams({ action, pin: p }), { cache: 'no-store', redirect: 'follow' });
    } else {
      r = await fetch(url, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' }, body: new URLSearchParams({ action, pin: p, payload: JSON.stringify(payload) }) });
    }
    if (!r.ok) throw Error('Error HTTP ' + r.status);
    const d = await r.json();
    if (!d.ok) { if (/PIN/i.test(d.error || '')) clearPin(); throw Error(d.error || 'Error del servidor'); }
    return d;
  }

  async function load() {
    if (isRemote()) {
      try {
        const d = await api('all');
        DB = normalize(d.data);
        DB.__version = d.version || '';
        try { localStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), db: DB })); } catch (e) {}
        return DB;
      } catch (err) {
        let c = null; try { c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch (e) {}
        if (c && c.db) { DB = normalize(c.db); DB.__stale = err.message; return DB; }
        throw err;
      }
    }
    let local = null;
    try { local = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null'); } catch (e) {}
    DB = normalize(local || window.ALILTEX_SEED || emptyDb());
    if (!local) persistLocal();
    return DB;
  }
  function persistLocal() { if (!isRemote()) try { localStorage.setItem(LOCAL_KEY, JSON.stringify(DB)); } catch (e) { console.warn(e); } }

  function logLocal(accion, tabla, registro, detalle) {
    if (tabla === 'historial') return;
    DB.historial.unshift({ id: newId('historial'), fecha: new Date().toISOString().replace('T', ' ').slice(0, 19), usuario: cfg().usuario || 'local', accion, tabla, registro, detalle: String(detalle || '').slice(0, 300) });
    if (DB.historial.length > 2000) DB.historial.length = 2000;
  }

  /** Guarda (alta o cambio) uno o varios registros. */
  async function save(table, rows) {
    const pool = DB[table].slice();
    rows = (Array.isArray(rows) ? rows : [rows]).map(r => {
      const o = {}; TABLES[table].forEach(k => { const v = r[k] ?? ''; o[k] = NUM.has(k) ? (v === '' ? '' : num(v)) : String(v).trim(); });
      if (!o.id) { o.id = newId(table, pool); pool.push(o); }
      return o;
    });
    if (isRemote()) {
      try { await api('upsert', { table, rows, usuario: cfg().usuario }); }
      catch (e) { if (/hoja no v[aá]lida|no existe en este Code/i.test(e.message)) throw Error(OUTDATED_MSG); throw e; }
    }
    rows.forEach(o => {
      const i = DB[table].findIndex(x => x.id === o.id);
      if (i >= 0) DB[table][i] = o; else DB[table].push(o);
      logLocal(i >= 0 ? 'cambio' : 'alta', table, o.id, JSON.stringify(o));
    });
    persistLocal();
    return rows;
  }
  const OUTDATED_MSG = 'El Code.gs conectado en Google Drive es de una versión anterior y no conoce la tabla de órdenes. Pega el Code.gs nuevo en Apps Script, ejecuta setup y publica una nueva versión de la implementación (ver Administración › Conexión Drive).';
  const codeOutdated = () => isRemote() && DB && !DB.__stale && String(DB.__version || '') < CODE_VERSION;
  async function remove(table, id) {
    if (isRemote()) await api('delete', { table, id, usuario: cfg().usuario });
    const i = DB[table].findIndex(x => x.id === id);
    if (i >= 0) { logLocal('borrar', table, id, JSON.stringify(DB[table][i])); DB[table].splice(i, 1); }
    persistLocal();
  }
  async function restore(db) {
    const clean = normalize(db);
    if (isRemote()) await api('restore', { data: clean, usuario: cfg().usuario });
    DB = clean; persistLocal();
  }
  function resetLocal() { localStorage.removeItem(LOCAL_KEY); }

  /* ---------- Catálogos ---------- */
  const cat = tipo => (DB ? DB.catalogos : []).filter(c => c.tipo === tipo && c.activo !== 'NO');
  const catValues = tipo => cat(tipo).map(c => c.valor);
  const catExtra = (tipo, valor) => { const c = cat(tipo).find(x => x.valor === valor); return c ? c.extra : ''; };
  /** [id, nombre] de un catálogo de configuración (para listas). */
  const catPairs = tipo => cat(tipo).map(c => [c.valor, c.extra ? c.valor + ' - ' + c.extra : c.valor]);
  /** Telas configuradas: código → nombre. */
  const telaName = code => { const c = DB && DB.catalogos.find(x => x.tipo === 'Tela' && x.valor === code); return c ? c.extra : ''; };
  const telaLabel = code => { const n = telaName(code); return n ? code + ' · ' + n : String(code || ''); };
  /** Colores configurados como [nombre, código · nombre] (se guarda el nombre). */
  const colorOptions = () => cat('Color').map(c => [c.extra || c.valor, c.valor + ' · ' + (c.extra || '')]);
  /** Descompone un código de tela (p. ej. JR-01241OE) en sus partes de configuración. */
  function parseTela(code) {
    const m = String(code || '').toUpperCase().match(/^([A-Z]{2})-(\d{2})(\d{3})([A-Z]{2})$/);
    if (!m) return null;
    const n = (t, v) => catExtra(t, v) || '';
    return { tejido: m[1], composicion: m[2], calibre: m[3], calidad: m[4], tejidoN: n('Tejido', m[1]), composicionN: n('Composición', m[2]), calibreN: n('Calibre', m[3]), calidadN: n('Calidad algodón', m[4]) };
  }
  const CALIDAD_EN = { CB: 'COMBED', CR: 'CARDED', OE: 'OPEN END' };
  /** Arma código y nombre de una tela a partir de sus partes. */
  function buildTela(tej, comp, cal, qual) {
    const code = tej + '-' + comp + cal + qual;
    const compTxt = catExtra('Composición', comp);
    const parts = compTxt.split('/').map(x => x.trim()).map(x => x.match(/(\d+)\s*%\s*(.+)/)).filter(Boolean);
    const compName = parts.length === 1 ? parts[0][1] + '% ' + parts[0][2].toUpperCase() : parts.map(p => p[1]).join('/') + '% ' + parts.map(p => p[2].toUpperCase()).join('/');
    const tejName = catExtra('Tejido', tej).replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+1X1$/i, '').trim().toUpperCase();
    const name = [tejName, compName, catExtra('Calibre', cal), CALIDAD_EN[qual] || catExtra('Calidad algodón', qual).toUpperCase()].filter(Boolean).join(' ');
    return { code, name };
  }

  /* ---------- Configuración base de telas y colores ---------- */
  const OLD_TYPES = ['Tipo de tejido', 'Proveedor tejido', 'Proveedor acabado'];
  async function ensureTelaConfig() {
    const cfgT = window.ALILTEX_TELA_CONFIG;
    if (!cfgT || !DB) return 0;
    const isCode = v => /^[A-Z]{2}-\d{5}[A-Z]{2}$/.test(v);
    if (DB.catalogos.some(c => c.tipo === 'Tela' && isCode(c.valor))) return 0;
    const rows = [];
    // Catálogos anteriores: se desactivan (no se borran) y la composición de embarque cambia de nombre
    DB.catalogos.forEach(c => {
      if (OLD_TYPES.includes(c.tipo) || ((c.tipo === 'Color' || c.tipo === 'Tela') && c.activo !== 'NO')) rows.push(Object.assign({}, c, { activo: 'NO' }));
      else if (c.tipo === 'Composición') rows.push(Object.assign({}, c, { tipo: 'Composición embarque' }));
    });
    Object.keys(cfgT).forEach(tipo => cfgT[tipo].forEach(([valor, extra]) => rows.push({ tipo, valor, extra, activo: 'SI' })));
    await save('catalogos', rows);
    return rows.length;
  }

  /* ---------- Cálculos de la cadena ---------- */
  const kgTej = r => num(r.kg_jr) + num(r.kg_cr);
  const rollosTej = r => num(r.rollos_jr) + num(r.rollos_cr);
  const importeTej = r => num(r.kg_jr) * num(r.tarifa_jr) + num(r.kg_cr) * num(r.tarifa_cr);
  const kgAca = r => num(r.kg_jr) + num(r.kg_cr);
  const importeAca = r => kgAca(r) * num(r.tarifa);
  const acaRecibido = r => /recib/i.test(r.estatus);
  const danado = r => /barrado total|dañad|danad|rechaz/i.test(r.comentarios || '');
  const embEnviado = r => /enviado|embarcado/i.test(r.estatus);
  const tejRemisionado = r => !!r.remision && !/^tejido$/i.test(r.estatus);

  /** Órdenes de compra por tipo (Hilo, Tejido, Acabado). */
  const ordenes = tipo => DB.ordenes.filter(o => !tipo || o.tipo === tipo);
  const pedidos = tipo => uniq(ordenes(tipo).map(o => o.pedido)).sort().reverse();

  /** Cadena de un pedido de acabado (o tejido): sus pedidos de tejido e hilo según las OC. */
  function chainOf(ped) {
    const a = DB.ordenes.filter(o => o.tipo === 'Acabado' && o.pedido === ped);
    if (a.length) return { acabado: ped, tejido: uniq(a.map(o => o.pedido_tejido)), hilo: uniq(a.map(o => o.pedido_hilo)) };
    const t = DB.ordenes.filter(o => o.tipo === 'Tejido' && o.pedido === ped);
    if (t.length) return { acabado: '', tejido: [ped], hilo: uniq(t.map(o => o.pedido_hilo)) };
    return { acabado: ped, tejido: [], hilo: [] };
  }

  /** Conjunto de pedidos (de cualquier tipo) ligados a uno dado, en toda la cadena. */
  function relatedPOs(pedido) {
    if (!pedido) return null;
    const s = new Set([pedido]);
    let grew = true;
    while (grew) {
      grew = false;
      DB.ordenes.forEach(o => {
        const g = [o.pedido, o.pedido_tejido, o.pedido_hilo].filter(Boolean);
        if (g.some(x => s.has(x)) && g.some(x => !s.has(x))) {
          // Desde hilo/tejido se baja a todo; desde acabado solo se sube por su propia línea
          if (s.has(o.pedido) || s.has(o.pedido_tejido) || s.has(o.pedido_hilo)) { g.forEach(x => { if (!s.has(x)) { s.add(x); grew = true; } }); }
        }
      });
    }
    return s;
  }

  /** OC de hilo con recibido, saldo y estado (por pedido y partida). */
  function ocHilo() {
    return ordenes('Hilo').map(o => {
      const recs = DB.recibo_hilo.filter(r => r.pedido === o.pedido && String(r.partida || 1) === String(o.partida || 1));
      const recibido = recs.reduce((s, r) => s + num(r.kg), 0);
      const saldo = recibido - num(o.kg);
      const tol = Math.max(0.5, num(o.kg) * 0.0005);
      const estado = recibido === 0 ? 'Sin recibir' : saldo < -tol ? 'Parcial' : saldo > tol ? 'Excedido' : 'Completo';
      return Object.assign({}, o, { recibido, saldo, estado, costo_total: num(o.kg) * num(o.costo), costo_recibido: recs.reduce((s, r) => s + num(r.kg) * num(r.costo || o.costo), 0), recepciones: recs.length, avance: num(o.kg) ? recibido / num(o.kg) : 0 });
    });
  }

  /** Remisiones de tejido con su cadena resuelta. */
  function tejidoRows() {
    return DB.rem_tejido.map(r => { const c = chainOf(r.pedido); return Object.assign({}, r, { kg_total: kgTej(r), rollos: rollosTej(r), importe: importeTej(r), ped_tejido: c.tejido.join(', '), ped_hilo: c.hilo.join(', '), _tej: c.tejido, _hilo: c.hilo }); });
  }

  /** Avance de las OC de tejido: kg ordenados vs tejidos (remisionados y en piso). */
  function ocTejido() {
    const rows = tejidoRows();
    return ordenes('Tejido').map(o => {
      const sameT = ordenes('Tejido').filter(x => x.pedido === o.pedido);
      const mine = rows.filter(r => (r._tej.includes(o.pedido) || r.pedido === o.pedido) && (sameT.length === 1 || !r._hilo.length || r._hilo.includes(o.pedido_hilo)) && (!o.tela || !r.tela || r.tela === o.tela || sameT.filter(x => x.pedido_hilo === o.pedido_hilo).length === 1));
      const kgRem = mine.filter(tejRemisionado).reduce((s, r) => s + r.kg_total, 0);
      const kgPiso = mine.filter(r => !tejRemisionado(r)).reduce((s, r) => s + r.kg_total, 0);
      const hilo = ocHilo().filter(h => h.pedido === o.pedido_hilo);
      const hiloRec = hilo.reduce((s, h) => s + h.recibido, 0);
      const kg = num(o.kg) + num(o.rib_kg), hecho = kgRem + kgPiso; // incluye complemento Rib
      const estado = hecho === 0 ? 'Sin iniciar' : hecho >= kg * 0.97 && kg ? 'Completo' : 'En tejido';
      return Object.assign({}, o, { kgRem, kgPiso, kgTejido: hecho, pendiente: Math.max(0, kg - hecho), avance: kg ? hecho / kg : 0, hiloRec, partidas: mine.length, rollos: mine.reduce((s, r) => s + r.rollos, 0), importe: mine.reduce((s, r) => s + r.importe, 0), importeOC: kg * num(o.costo) + num(o.rib_kg) * num(o.rib_costo), estado });
    });
  }

  /** Avance de las OC de acabado por color: tejido, acabado, dañado, embarcado. */
  function ocAcabado() {
    return ordenes('Acabado').map(p => {
      const ck = colorKey(p.color);
      const match = r => r.pedido === p.pedido && colorKey(r.color) === ck;
      const tej = DB.rem_tejido.filter(match);
      const aca = DB.rem_acabado.filter(match);
      const emb = DB.embarque.filter(r => r.po === p.pedido && colorKey(r.color) === ck);
      const kgTejido = tej.reduce((s, r) => s + kgTej(r), 0);
      const kgEnviadoAca = aca.reduce((s, r) => s + kgAca(r), 0);
      const kgAcabado = aca.filter(acaRecibido).reduce((s, r) => s + kgAca(r), 0);
      const kgDanado = aca.filter(danado).reduce((s, r) => s + kgAca(r), 0);
      const kgEmb = emb.filter(embEnviado).reduce((s, r) => s + num(r.kg), 0);
      const kgEmbTotal = emb.reduce((s, r) => s + num(r.kg), 0);
      const prog = num(p.kg);
      const hecho = Math.max(kgAcabado, kgEmb);
      const estado = /cerrad/i.test(p.estatus) && hecho >= prog * 0.9 ? 'Completo' : kgEnviadoAca === 0 && kgTejido === 0 && kgEmb === 0 ? 'Sin iniciar' : kgEmb >= prog * 0.97 ? 'Completo' : kgEmb > 0 ? 'Entrega parcial' : kgEnviadoAca > 0 ? 'En acabado' : 'En tejido';
      return Object.assign({}, p, { kgTejido, kgEnviadoAca, kgAcabado, kgDanado, kgEmb, kgEmbTotal, pendiente: Math.max(0, prog - hecho), avance: prog ? hecho / prog : 0, importe: aca.reduce((s, r) => s + importeAca(r), 0), estado, nTej: tej.length, nAca: aca.length, nEmb: emb.length });
    });
  }

  /* ---------- Órdenes: partes de la tela, descripción automática, disponibilidad y estatus ---------- */
  const CALIDAD_ES = { CB: 'Peinado (Combed)', CR: 'Cardado (Carded)', OE: 'Open End' };
  const FIBRA_ES = { cotton: 'Algodon', polyester: 'Poliester', spandex: 'Spandex', rayon: 'Rayon', viscose: 'Viscosa' };
  const compEs = comp => catExtra('Composición', comp).split('/').map(x => x.trim()).filter(Boolean)
    .map(x => x.replace(/([A-Za-z]+)/g, w => FIBRA_ES[w.toLowerCase()] || w)).join(' / ');
  /** "Hilo 30/1 100% Algodon Peinado (Combed)" a partir de calibre, composición y calidad. */
  function hiloDesc(cal, comp, qual) {
    if (!cal && !comp && !qual) return '';
    return ['Hilo', catExtra('Calibre', cal) || cal, compEs(comp) || comp, CALIDAD_ES[qual] || catExtra('Calidad algodón', qual) || qual].filter(Boolean).join(' ');
  }
  /** Código y nombre de tela de una orden de tejido (incluye telas que aún no están en el catálogo). */
  function telaDe(o) {
    if (o.tejido && o.composicion && o.calibre && o.calidad) { const b = buildTela(o.tejido, o.composicion, o.calibre, o.calidad); const n = telaName(b.code); return { code: b.code, name: n && n !== b.code ? n : b.name }; }
    return o.tela ? { code: o.tela, name: telaName(o.tela) } : { code: '', name: '' };
  }
  /** Completa tejido/composición/calibre/calidad de órdenes anteriores a partir de la descripción o la tela. */
  function partesDeHilo(desc) {
    const d = String(desc || ''), r = {};
    const m = d.match(/(\d{1,2})\/1/); if (m) { const v = cat('Calibre').find(c => c.extra === m[1] + '/1'); r.calibre = v ? v.valor : m[1] + '1'; }
    if (/50\/50/.test(d)) r.composicion = '02'; else if (/100\s*%/.test(d)) r.composicion = '01';
    r.calidad = /\bOE\b|open/i.test(d) ? 'OE' : /pdo|peinad|comb/i.test(d) ? 'CB' : /card/i.test(d) ? 'CR' : '';
    return r;
  }
  /** Corrige valores que Google Sheets convirtió (30/1 → fecha, 01 → 1). Devuelve los registros corregidos. */
  function repairCatalogs() {
    const fixed = [];
    DB.catalogos.forEach(c => {
      const o = Object.assign({}, c);
      if (c.tipo === 'Calibre') {
        if (/^\d{3}$/.test(c.valor) && !/^\d+\/\d+$/.test(c.extra)) o.extra = c.valor.slice(0, -1) + '/' + c.valor.slice(-1);
      }
      if (c.tipo === 'Composición' && /^\d$/.test(c.valor)) o.valor = '0' + c.valor;
      if (o.extra !== c.extra || o.valor !== c.valor) { Object.assign(c, o); fixed.push(c); }
    });
    return fixed;
  }
  function normalizeOrdenes() {
    (DB.ordenes || []).forEach(o => {
      if (o.tipo === 'Hilo' && !o.calibre) Object.assign(o, partesDeHilo(o.descripcion));
      if (/^\d$/.test(o.composicion)) o.composicion = '0' + o.composicion;
      if (o.tipo !== 'Hilo' && o.tela && !o.tejido) { const t = parseTela(o.tela); if (t) Object.assign(o, { tejido: t.tejido, composicion: t.composicion, calibre: t.calibre, calidad: t.calidad }); }
      if (o.tipo === 'Tejido' && !o.descripcion && o.tela) o.descripcion = telaName(o.tela) || o.tela;
      if (o.tipo === 'Acabado' && !o.descripcion && o.tela) o.descripcion = o.tela + ' · ' + (telaName(o.tela) || '') + (o.color ? ' · ' + o.color : '');
    });
  }
  const kgOC = o => num(o.kg) + num(o.rib_kg);
  /** Órdenes de hilo con kg disponibles para tejido (ordenado − asignado a órdenes de tejido). */
  function hiloDisponible() {
    return pedidos('Hilo').map(p => {
      const ls = ordenes('Hilo').filter(o => o.pedido === p);
      const kg = ls.reduce((s, o) => s + num(o.kg), 0), asignado = ordenes('Tejido').filter(o => o.pedido_hilo === p).reduce((s, o) => s + kgOC(o), 0);
      const main = ls.slice().sort((a, b) => num(b.kg) - num(a.kg))[0];
      return { pedido: p, lineas: ls, main, kg, asignado, disponible: kg - asignado, cancelada: ls.every(o => /cancel/i.test(o.estatus)) };
    });
  }
  /** Órdenes de tejido (por pedido y orden de hilo) con kg disponibles para acabado. */
  function tejidoDisponible() {
    return ordenes('Tejido').map(o => {
      const asignado = ordenes('Acabado').filter(a => a.pedido_tejido === o.pedido && (!a.pedido_hilo || !o.pedido_hilo || a.pedido_hilo === o.pedido_hilo) && (!a.tela || !o.tela || a.tela === o.tela)).reduce((s, a) => s + num(a.kg), 0);
      return Object.assign({}, o, { asignado, disponible: num(o.kg) - asignado });
    });
  }
  /** Estatus automático de cada línea de orden según el avance del programa. */
  function estatusOrdenes() {
    const m = {};
    const tj = ocTejido(), ac = ocAcabado();
    ac.forEach(o => { m[o.id] = { av: o.avance, hecho: Math.max(o.kgAcabado, o.kgEmb), est: /cancel/i.test(o.estatus) ? 'Cancelada' : o.estado }; });
    tj.forEach(o => {
      const acs = ac.filter(a => a.pedido_tejido === o.pedido && (!a.pedido_hilo || a.pedido_hilo === o.pedido_hilo));
      let est = o.estado;
      if (o.estado === 'Completo' && acs.length) est = acs.every(a => a.estado === 'Completo') ? 'Terminada' : 'En acabado';
      if (/cancel/i.test(o.estatus)) est = 'Cancelada'; else if (/cerrad/i.test(o.estatus) && o.estado !== 'Sin iniciar') est = 'Terminada';
      m[o.id] = { av: o.avance, hecho: o.kgTejido, est };
    });
    ocHilo().forEach(o => {
      const tjs = tj.filter(t => t.pedido_hilo === o.pedido);
      let est = o.estado === 'Sin recibir' ? 'Abierta' : o.estado === 'Parcial' ? 'Recibiendo' : 'Recibida';
      if (tjs.some(t => t.kgTejido > 0)) est = tjs.every(t => t.estado === 'Completo') && o.estado !== 'Parcial' && o.estado !== 'Sin recibir' ? 'Terminada' : 'En tejido';
      if (/cancel/i.test(o.estatus)) est = 'Cancelada';
      m[o.id] = { av: o.avance, hecho: o.recibido, est };
    });
    return m;
  }

  /** Trazabilidad por partida (lote): tejido → acabado → embarque. */
  function partidas() {
    const map = new Map();
    const get = k => { if (!map.has(k)) map.set(k, { partida: k, pedido: '', color: '', tela: '', tejido: null, acabado: null, embarque: null }); return map.get(k); };
    DB.rem_tejido.forEach(r => { if (!r.partida) return; const p = get(r.partida); p.tejido = r; p.pedido = p.pedido || r.pedido; p.color = p.color || r.color; p.tela = p.tela || r.tela; });
    DB.rem_acabado.forEach(r => { if (!r.partida) return; const p = get(r.partida); p.acabado = r; p.pedido = p.pedido || r.pedido; p.color = p.color || r.color; p.tela = p.tela || r.tela; });
    DB.embarque.forEach(r => { if (!r.partida) return; const p = get(r.partida); p.embarque = r; p.pedido = p.pedido || r.po; p.color = p.color || r.color; p.tela = p.tela || r.tela; });
    return [...map.values()].map(p => {
      const kt = p.tejido ? kgTej(p.tejido) : 0, ka = p.acabado ? kgAca(p.acabado) : 0, ke = p.embarque ? num(p.embarque.kg) : 0;
      return Object.assign(p, { kgTejido: kt, kgAcabado: ka, kgEmbarque: ke, mermaAcabado: kt && ka ? 1 - ka / kt : NaN });
    });
  }

  /** Resumen de la cadena completa (opcionalmente filtrada por pedido, tela, color y fechas). */
  function cadena(f) {
    f = f || {};
    let pos = relatedPOs(f.pedido);
    if (f.tela) { const t = new Set(DB.ordenes.filter(o => o.tela === f.tela).flatMap(o => [o.pedido, o.pedido_tejido, o.pedido_hilo]).filter(Boolean)); pos = pos ? new Set([...pos].filter(x => t.has(x))) : t; }
    const inPO = p => !pos || pos.has(p);
    const ck = f.color ? colorKey(f.color) : '';
    const okC = c => !ck || colorKey(c) === ck;
    const okD = d => (!f.desde || (d && d >= f.desde)) && (!f.hasta || (d && d <= f.hasta));
    const dateless = d => !f.desde && !f.hasta ? true : okD(d);
    const oc = ocHilo().filter(o => inPO(o.pedido));
    const rec = DB.recibo_hilo.filter(r => inPO(r.pedido) && dateless(r.fecha));
    const octj = ordenes('Tejido').filter(o => inPO(o.pedido));
    const tej = DB.rem_tejido.filter(r => inPO(r.pedido) && okC(r.color) && dateless(r.fecha));
    const aca = DB.rem_acabado.filter(r => inPO(r.pedido) && okC(r.color) && dateless(r.fecha_recibo || r.fecha_envio));
    const emb = DB.embarque.filter(r => inPO(r.po) && okC(r.color) && dateless(r.fecha_embarque || r.fecha_acabado));
    const prog = ordenes('Acabado').filter(p => inPO(p.pedido) && okC(p.color));
    const s = {
      oc, rec, octj, tej, aca, emb, prog,
      kgOrdenado: oc.reduce((a, o) => a + num(o.kg), 0),
      kgRecibido: rec.reduce((a, r) => a + num(r.kg), 0),
      costoHilo: rec.reduce((a, r) => a + num(r.kg) * num(r.costo), 0),
      kgOcTejido: octj.reduce((a, o) => a + num(o.kg), 0),
      kgProgramado: prog.reduce((a, p) => a + num(p.kg), 0),
      kgTejido: tej.reduce((a, r) => a + kgTej(r), 0),
      kgTejPiso: tej.filter(r => !tejRemisionado(r)).reduce((a, r) => a + kgTej(r), 0),
      costoTejido: tej.reduce((a, r) => a + importeTej(r), 0),
      kgAcabadoEnv: aca.reduce((a, r) => a + kgAca(r), 0),
      kgAcabado: aca.filter(acaRecibido).reduce((a, r) => a + kgAca(r), 0),
      costoAcabado: aca.reduce((a, r) => a + importeAca(r), 0),
      kgDanado: aca.filter(danado).reduce((a, r) => a + kgAca(r), 0),
      kgEmbarcado: emb.filter(embEnviado).reduce((a, r) => a + num(r.kg), 0),
      kgEmbTotal: emb.reduce((a, r) => a + num(r.kg), 0)
    };
    const ps = partidas().filter(p => p.tejido && p.acabado && inPO(p.pedido) && okC(p.color));
    s.partidasComparadas = ps.length;
    s.kgTejComparado = ps.reduce((a, p) => a + p.kgTejido, 0);
    s.kgAcaComparado = ps.reduce((a, p) => a + p.kgAcabado, 0);
    s.mermaAcabado = s.kgTejComparado ? 1 - s.kgAcaComparado / s.kgTejComparado : NaN;
    s.excedenteHilo = oc.reduce((a, o) => a + Math.max(0, o.saldo), 0);
    s.pendienteHilo = oc.reduce((a, o) => a + Math.max(0, -o.saldo), 0);
    return s;
  }

  /* ---------- Pantalla: menú lateral y estado ---------- */
  const NAV = [
    ['PROGRAMA DE TELA', [['ordenes.html', 'Órdenes de compra'], ['hilo.html', 'Recepción de hilo'], ['tejido.html', 'Programa de tejido'], ['acabado.html', 'Programa de acabado'], ['embarque.html', 'Embarques']]],
    ['ANÁLISIS', [['dashboard.html', 'Dashboard'], ['trazabilidad.html', 'Trazabilidad'], ['database.html', 'Base de datos']]],
    ['SISTEMA', [['admin.html', 'Administración']]]
  ];
  function shell(active) {
    const aside = document.querySelector('aside');
    if (aside) {
      aside.innerHTML = '<div class="brand"><img alt="JV International Solutions Inc." src="Logo_JV%20International.png"/></div>' +
        NAV.map(([g, items]) => '<div class="group">' + g + '</div><nav>' + items.map(([h, t]) => '<a href="' + h + '"' + (h === active ? ' class="active"' : '') + '>' + t + '</a>').join('') + '</nav>').join('') +
        '<div class="side-foot">Proveedor: <b>Aliltex</b><br>Datos: <b id="sideMode">' + (isRemote() ? 'Google Drive' : 'Local (navegador)') + '</b></div>';
    }
  }
  function setStatus(state, text) {
    const el = $('status'); if (!el) return;
    el.innerHTML = '<span class="dot ' + (state || '') + '"></span><span>' + esc(text) + '</span>';
  }
  function msg(text, kind, id) {
    const el = $(id || 'msg'); if (!el) return;
    el.className = 'msg ' + (text ? (kind || 'success') : '');
    el.textContent = text || '';
    if (text && kind !== 'error') setTimeout(() => { if (el.textContent === text) { el.className = 'msg'; el.textContent = ''; } }, 4500);
  }
  /** Arranque común de cada página. */
  async function boot(active, render) {
    shell(active);
    setStatus('', 'Conectando…');
    try {
      await load();
      const outdated = codeOutdated();
      const fixedCat = repairCatalogs();
      if (!outdated) {
        try { const n = await ensureTelaConfig(); if (n) console.info('Configuración de telas cargada:', n); } catch (e) { console.warn('No se cargó la configuración de telas', e); }
        if (fixedCat.length) try { await save('catalogos', fixedCat); } catch (e) { console.warn('No se guardó la corrección de catálogos', e); }
      }
      normalizeOrdenes();
      if (outdated) { setStatus('bad', 'Code.gs de Drive desactualizado'); msg(OUTDATED_MSG, 'error'); }
      else if (DB.__stale) setStatus('bad', 'Sin conexión · mostrando copia guardada');
      else setStatus('ok', isRemote() ? 'Conectado a Google Drive' : 'Modo local · ' + (localStorage.getItem(LOCAL_KEY) ? 'datos en este navegador' : 'datos de ejemplo'));
      render();
    } catch (e) {
      setStatus('bad', 'Error de conexión');
      msg('No se pudo cargar la información: ' + e.message, 'error');
      console.error(e);
    }
  }

  /* ---------- Formularios y tablas genéricas ---------- */
  function options(list, sel, blank) {
    return (blank !== undefined ? '<option value="">' + esc(blank) + '</option>' : '') + list.map(v => { const [val, txt] = Array.isArray(v) ? v : [v, v]; return '<option value="' + esc(val) + '"' + (String(val) === String(sel ?? '') ? ' selected' : '') + '>' + esc(txt) + '</option>'; }).join('');
  }
  function fieldHtml(f, prefix) {
    const id = prefix + f.k;
    const lab = '<label for="' + id + '">' + esc(f.l.toUpperCase()) + (f.req ? ' *' : '') + '</label>';
    let inp;
    if (f.t === 'select') inp = '<select id="' + id + '"></select>';
    else if (f.t === 'textarea') inp = '<textarea id="' + id + '" rows="2"></textarea>';
    else inp = '<input id="' + id + '" type="' + (f.t || 'text') + '"' + (f.t === 'number' ? ' step="any" min="0"' : '') + (f.list ? ' list="' + id + '_dl"' : '') + (f.ph ? ' placeholder="' + esc(f.ph) + '"' : '') + (f.ro ? ' readonly' : '') + '/>' + (f.list ? '<datalist id="' + id + '_dl"></datalist>' : '');
    return '<div data-k="' + f.k + '" class="' + (f.span ? 'span' + f.span : '') + '">' + lab + inp + (f.hint ? '<div class="hint">' + esc(f.hint) + '</div>' : '') + '</div>';
  }
  function fmtCell(c, r) {
    let v = c.f ? c.f(r) : r[c.k];
    if (c.html) return c.html(r, v);
    switch (c.fmt) {
      case 'kg': return v === '' || v == null ? '' : nf.format(num(v));
      case 'int': return v === '' || v == null ? '' : nf0.format(num(v));
      case 'money': return v === '' || v == null ? '' : money.format(num(v));
      case 'pct': return pct(v);
      case 'date': return fdate(v);
      default: return esc(v);
    }
  }
  function statusTag(v) {
    const s = String(v || '');
    const cls = /complet|recibid|enviado|buen|activo|^si$/i.test(s) ? '' : /exced|barrado|rechaz|dañ|error/i.test(s) ? 'bad' : /parcial|pendiente|proceso|irregular|acabado|tejido/i.test(s) ? 'warn' : /sin /i.test(s) ? 'gray' : 'blue';
    return s ? '<span class="tag ' + cls + '">' + esc(s) + '</span>' : '';
  }
  function toCsv(cols, rows) {
    const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    return '\ufeff' + [cols.map(c => q(c.l)).join(','), ...rows.map(r => cols.map(c => { const v = c.f ? c.f(r) : r[c.k]; return q(typeof v === 'number' ? Math.round(v * 1000) / 1000 : v); }).join(','))].join('\r\n');
  }
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type || 'text/csv;charset=utf-8' }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /** Tabla con orden, búsqueda, totales, exportación y acciones. */
  function table(opts) {
    // opts: mount, title, sub, cols, rows(), totals:[k], onEdit(row), onDelete(row), csv:'nombre', search:true, extraHead:html, pageSize
    const root = typeof opts.mount === 'string' ? $(opts.mount) : opts.mount;
    const st = { sort: opts.sort || null, dir: opts.dir || 1, q: '', page: 0, size: opts.pageSize || 100 };
    root.innerHTML = '<div class="head"><div><h2>' + esc(opts.title) + '</h2>' + (opts.sub ? '<p>' + esc(opts.sub) + '</p>' : '') + '</div><div class="row no-print">' + (opts.extraHead || '') +
      (opts.search !== false ? '<input class="tq" placeholder="Buscar…" style="width:190px;height:34px"/>' : '') +
      (opts.csv ? '<button class="export small tcsv" type="button">Exportar CSV</button>' : '') + '</div></div><div class="wrap"><table><thead></thead><tbody></tbody><tfoot></tfoot></table><div class="empty" hidden>Sin registros.</div></div><div class="pager hint" hidden></div>';
    const thead = root.querySelector('thead'), tbody = root.querySelector('tbody'), tfoot = root.querySelector('tfoot'), empty = root.querySelector('.empty'), pager = root.querySelector('.pager');
    const acts = opts.onEdit || opts.onDelete || opts.actions;
    function current() {
      let rows = opts.rows();
      if (st.q) { const q = st.q.toLowerCase(); rows = rows.filter(r => opts.cols.some(c => String(c.f ? c.f(r) : r[c.k] ?? '').toLowerCase().includes(q))); }
      if (st.sort) { const c = opts.cols.find(x => x.k === st.sort); const g = r => c.f ? c.f(r) : r[c.k]; rows = rows.slice().sort((a, b) => { const x = g(a), y = g(b); return (typeof x === 'number' || typeof y === 'number' ? num(x) - num(y) : String(x ?? '').localeCompare(String(y ?? ''), 'es', { numeric: true })) * st.dir; }); }
      return rows;
    }
    function render() {
      const rows = current();
      thead.innerHTML = '<tr>' + opts.cols.map(c => '<th data-k="' + c.k + '" class="' + (c.num ? 'num' : '') + '">' + esc(c.l.toUpperCase()) + (st.sort === c.k ? (st.dir > 0 ? ' ▲' : ' ▼') : '') + '</th>').join('') + (acts ? '<th class="no-print"></th>' : '') + '</tr>';
      const pages = Math.max(1, Math.ceil(rows.length / st.size)); st.page = Math.min(st.page, pages - 1);
      const slice = rows.slice(st.page * st.size, st.page * st.size + st.size);
      tbody.innerHTML = slice.map(r => '<tr data-id="' + esc(r.id) + '">' + opts.cols.map(c => '<td class="' + (c.num ? 'num' : '') + '">' + fmtCell(c, r) + '</td>').join('') +
        (acts ? '<td class="no-print" style="text-align:right">' + (opts.actions ? opts.actions(r) : '') + (opts.onEdit ? '<button class="light small" data-a="edit" type="button">Editar</button> ' : '') + (opts.onDelete ? '<button class="danger small" data-a="del" type="button">Borrar</button>' : '') + '</td>' : '') + '</tr>').join('');
      if (opts.totals && rows.length) {
        tfoot.innerHTML = '<tr>' + opts.cols.map((c, i) => '<td class="' + (c.num ? 'num' : '') + '">' + (i === 0 ? 'Totales (' + nf0.format(rows.length) + ')' : opts.totals.includes(c.k) ? fmtCell(Object.assign({}, c, { f: null, html: null }), { [c.k]: rows.reduce((s, r) => s + num(c.f ? c.f(r) : r[c.k]), 0) }) : '') + '</td>').join('') + (acts ? '<td></td>' : '') + '</tr>';
      } else tfoot.innerHTML = '';
      empty.hidden = rows.length > 0;
      pager.hidden = pages <= 1;
      pager.innerHTML = 'Página ' + (st.page + 1) + ' de ' + pages + ' · ' + nf0.format(rows.length) + ' registros <span class="row"><button class="light small" data-p="-1" type="button">Anterior</button><button class="light small" data-p="1" type="button">Siguiente</button></span>';
    }
    thead.addEventListener('click', e => { const th = e.target.closest('th[data-k]'); if (!th) return; const k = th.dataset.k; st.dir = st.sort === k ? -st.dir : 1; st.sort = k; render(); });
    tbody.addEventListener('click', e => {
      const b = e.target.closest('button[data-a]'); if (!b) return;
      const id = b.closest('tr').dataset.id; const row = opts.rows().find(r => r.id === id); if (!row) return;
      if (b.dataset.a === 'edit' && opts.onEdit) opts.onEdit(row);
      else if (b.dataset.a === 'del' && opts.onDelete) opts.onDelete(row);
      else if (opts.onAction) opts.onAction(b.dataset.a, row);
    });
    pager.addEventListener('click', e => { const b = e.target.closest('button[data-p]'); if (!b) return; st.page = Math.max(0, st.page + +b.dataset.p); render(); });
    const tq = root.querySelector('.tq'); if (tq) tq.addEventListener('input', () => { st.q = tq.value.trim(); st.page = 0; render(); });
    const tc = root.querySelector('.tcsv'); if (tc) tc.addEventListener('click', () => download(opts.csv + '_' + today() + '.csv', toCsv(opts.cols, current())));
    render();
    return { render, current };
  }

  /** Formulario de alta/edición ligado a una tabla. */
  function form(opts) {
    // opts: mount, table, title, fields, defaults(), before(row)->row|throws, after(rows), cols per row
    const root = typeof opts.mount === 'string' ? $(opts.mount) : opts.mount;
    const pfx = 'f_' + opts.table + '_';
    let editing = null;
    root.classList.add('panel', 'form');
    root.innerHTML = '<h2 class="ftitle"></h2><div class="msg" id="' + pfx + 'msg"></div><div class="grid">' + opts.fields.map(f => fieldHtml(f, pfx)).join('') + '</div>' + (opts.extra || '') +
      '<div class="actions"><button class="light fcancel" type="button" hidden>Cancelar edición</button><button class="light freset" type="button">Limpiar</button><button class="primary fsave" type="button">Guardar</button></div>';
    const el = k => $(pfx + k);
    function fillOptions() {
      opts.fields.forEach(f => {
        if (f.t === 'select') { const cur = el(f.k).value; el(f.k).innerHTML = options(typeof f.opts === 'function' ? f.opts() : f.opts || [], cur, f.blank === false ? undefined : (f.blank || 'Selecciona…')); }
        if (f.list) $(pfx + f.k + '_dl').innerHTML = options(typeof f.list === 'function' ? f.list() : f.list);
      });
    }
    function setValues(row) {
      fillOptions();
      opts.fields.forEach(f => { const v = row[f.k] ?? ''; const e = el(f.k); if (f.t === 'select' && v !== '' && ![...e.options].some(o => o.value === String(v))) e.insertAdjacentHTML('beforeend', options([v])); e.value = v; });
    }
    function vis() {
      const r = {}; opts.fields.forEach(f => { r[f.k] = el(f.k).value; });
      opts.fields.forEach(f => { if (f.show) el(f.k).closest('[data-k]').style.display = f.show(r) ? '' : 'none'; });
      if (opts.onVis) opts.onVis(r);
    }
    function reset() {
      editing = null;
      setValues(opts.defaults ? opts.defaults() : {});
      vis();
      root.querySelector('.ftitle').textContent = opts.title;
      root.querySelector('.fcancel').hidden = true;
      if (opts.onReset) opts.onReset();
    }
    function read() {
      const r = editing ? Object.assign({}, editing) : {};
      opts.fields.forEach(f => { r[f.k] = el(f.k).value.trim(); if (f.show && el(f.k).closest('[data-k]').style.display === 'none') r[f.k] = ''; });
      return r;
    }
    async function doSave() {
      const btn = root.querySelector('.fsave');
      try {
        let row = read();
        const miss = opts.fields.filter(f => f.req && String(row[f.k] ?? '') === '').map(f => f.l);
        if (miss.length) throw Error('Falta: ' + miss.join(', '));
        let rows = opts.before ? opts.before(row, !!editing) : row;
        btn.disabled = true;
        const saved = await save(opts.table, rows);
        msg(editing ? 'Cambios guardados.' : (saved.length > 1 ? saved.length + ' registros guardados.' : 'Registro guardado.'), 'success', pfx + 'msg');
        reset();
        if (opts.after) opts.after(saved);
      } catch (e) { msg(e.message, 'error', pfx + 'msg'); }
      finally { btn.disabled = false; }
    }
    root.querySelector('.fsave').addEventListener('click', doSave);
    root.querySelector('.freset').addEventListener('click', reset);
    root.querySelector('.fcancel').addEventListener('click', reset);
    opts.fields.forEach(f => { if (f.onChange) el(f.k).addEventListener('change', () => { f.onChange(el(f.k).value, el); vis(); }); else el(f.k).addEventListener('change', vis); });
    reset();
    return {
      edit(row) { editing = row; setValues(row); vis(); root.querySelector('.ftitle').textContent = 'Editar · ' + (opts.label ? opts.label(row) : row.id); root.querySelector('.fcancel').hidden = false; root.scrollIntoView({ behavior: 'smooth', block: 'start' }); if (opts.onEdit) opts.onEdit(row); },
      reset, el, refresh: fillOptions, read, vis
    };
  }

  async function confirmDelete(table, row, label, after) {
    if (!window.confirm('¿Borrar ' + label + '? Esta acción queda en el historial.')) return;
    try { await remove(table, row.id); msg('Registro borrado.', 'success'); if (after) after(); }
    catch (e) { msg(e.message, 'error'); }
  }

  /* ---------- Gráficas (mismo estilo que Dashboard de Costura) ---------- */
  function vbars(el, data, unit) {
    // data: [{label, value, cls}]
    if (!data.length) { el.innerHTML = '<div class="empty">Sin datos</div>'; return; }
    const max = Math.max(...data.map(d => d.value), 1);
    el.innerHTML = '<div class="bar-chart">' + data.map(d => '<div class="bar-col" title="' + esc(d.label) + ': ' + nf.format(d.value) + ' ' + (unit || '') + '"><div class="bar-val">' + (d.txt || nf0.format(d.value)) + '</div><div class="bar ' + (d.cls || '') + '" style="height:' + Math.max(1, d.value / max * 82) + '%"></div><div class="bar-label">' + esc(d.label) + '</div></div>').join('') + '</div>';
  }
  function hbars(el, data) {
    // data: [{label, value, max?, txt, cls}]
    if (!data.length) { el.innerHTML = '<div class="empty">Sin datos</div>'; return; }
    const max = Math.max(...data.map(d => d.max || d.value), 1);
    el.innerHTML = '<div class="hbars">' + data.map(d => '<div class="hrow" title="' + esc(d.title || d.label) + '"><div class="hlabel">' + esc(d.label) + '</div><div class="htrack"><div class="hfill ' + (d.cls || '') + '" style="width:' + Math.min(100, Math.max(0, d.value / (d.max || max) * 100)) + '%"></div></div><div class="hvalue">' + esc(d.txt || nf0.format(d.value)) + '</div></div>').join('') + '</div>';
  }

  window.AX = {
    CODE_VERSION, codeOutdated, TABLES, TABLE_NAMES, EMB_STATUS, $, nf, nf0, money, num, esc, today, fdate, kg, pct, colorKey, uniq,
    cfg, setCfg, isRemote, pin, clearPin, api, load, save, remove, restore, resetLocal,
    get db() { return DB; },
    cat, catValues, catExtra, catPairs, telaName, telaLabel, colorOptions, parseTela, buildTela, ensureTelaConfig,
    kgTej, rollosTej, importeTej, kgAca, importeAca, acaRecibido, danado, embEnviado,
    ordenes, pedidos, chainOf, relatedPOs, ocHilo, tejidoRows, ocTejido, ocAcabado, partidas, cadena, tejRemisionado,
    hiloDesc, telaDe, hiloDisponible, tejidoDisponible, estatusOrdenes, kgOC, CALIDAD_ES,
    shell, setStatus, msg, boot, options, table, form, statusTag, toCsv, download, confirmDelete, vbars, hbars
  };
})();
