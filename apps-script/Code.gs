/**
 * =====================================================================
 *  Programa de Tela · JV International
 *  Backend en Google Apps Script (va pegado DENTRO de la hoja de Google
 *  "Programa de Tela · Base de datos", menú Extensiones › Apps Script).
 *
 *  Primera vez:
 *   1. Ejecuta la función  setup  (botón ▶ con "setup" seleccionado) y autoriza.
 *      - Crea en tu Drive la carpeta "Programa de Tela" con subcarpetas.
 *      - Mueve esta hoja a la carpeta "Base de datos".
 *      - Crea las pestañas con sus encabezados (si no existen).
 *      - Programa un respaldo diario a la carpeta "Respaldos".
 *      - Deja el PIN inicial 1234 (cámbialo en Configuración del proyecto ›
 *        Propiedades del script › PIN).
 *   2. Implementar › Nueva implementación › Aplicación web
 *      Ejecutar como: Yo · Quién tiene acceso: Cualquier usuario.
 *   3. Copia la URL que termina en /exec y pégala en config.js del programa
 *      (o en Administración › Conexión Drive).
 *  Cada vez que cambies este código: Implementar › Gestionar implementaciones ›
 *  Editar › Nueva versión.
 * =====================================================================
 */

var TABLES = {
  ordenes:     ['id', 'tipo', 'pedido', 'fecha', 'proveedor', 'partida', 'pedido_hilo', 'pedido_tejido', 'tela', 'descripcion', 'color', 'kg', 'costo', 'estatus', 'notas', 'tejido', 'composicion', 'calibre', 'calidad', 'rib_pct', 'rib_kg', 'rib_costo'],
  recibo_hilo: ['id', 'fecha', 'pedido', 'partida', 'remision', 'kg', 'costo', 'fecha_pago', 'notas'],
  rem_tejido:  ['id', 'fecha', 'remision', 'salida', 'pedido', 'partida', 'color', 'tejido', 'comp', 'kg_jr', 'rollos_jr', 'tarifa_jr', 'kg_cr', 'rollos_cr', 'tarifa_cr', 'estatus', 'tela', 'notas'],
  rem_acabado: ['id', 'remision', 'pedido', 'partida', 'tejido', 'color', 'comp', 'kg_jr', 'rollos_jr', 'kg_cr', 'rollos_cr', 'tarifa', 'estatus', 'comentarios', 'fecha_envio', 'fecha_recibo', 'odoo', 'tela'],
  embarque:    ['id', 'po', 'partida', 'color', 'kg', 'nombre', 'composicion', 'peso', 'ancho', 'fecha_tejido', 'fecha_acabado', 'fecha_embarque', 'estatus', 'tela'],
  catalogos:   ['id', 'tipo', 'valor', 'extra', 'activo'],
  historial:   ['id', 'fecha', 'usuario', 'accion', 'tabla', 'registro', 'detalle']
};
var ROOT_FOLDER = 'Programa de Tela';
var SUBFOLDERS = ['Base de datos', 'Respaldos', 'Remisiones/1 Hilo', 'Remisiones/2 Tejido', 'Remisiones/3 Acabado', 'Remisiones/4 Embarque', 'Órdenes de compra', 'Reportes'];
var KEEP_BACKUPS = 60;
var VERSION = '2026-12-24';
// Columnas numéricas; todas las demás se guardan como texto para que Sheets no convierta
// valores como 30/1 en fechas ni 01 en 1.
var NUMERIC = ['kg', 'costo', 'kg_jr', 'rollos_jr', 'tarifa_jr', 'kg_cr', 'rollos_cr', 'tarifa_cr', 'tarifa', 'peso', 'rib_kg', 'rib_costo'];
var TZ = Session.getScriptTimeZone() || 'America/Mexico_City';

/* ------------------------- Configuración inicial ------------------------- */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('PIN')) props.setProperty('PIN', '1234');

  // Carpetas en Drive
  var root = getOrCreateFolder_(DriveApp.getRootFolder(), ROOT_FOLDER);
  SUBFOLDERS.forEach(function (path) {
    var parent = root;
    path.split('/').forEach(function (name) { parent = getOrCreateFolder_(parent, name); });
  });
  var dbFolder = getOrCreateFolder_(root, 'Base de datos');
  var file = DriveApp.getFileById(ss.getId());
  file.moveTo(dbFolder);
  props.setProperty('ROOT_FOLDER_ID', root.getId());

  // Pestañas
  Object.keys(TABLES).forEach(function (t) { sheet_(t); });
  var def = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1');
  if (def && ss.getSheets().length > 1 && def.getLastRow() === 0) ss.deleteSheet(def);

  // Respaldo diario
  ScriptApp.getProjectTriggers().forEach(function (tr) { if (tr.getHandlerFunction() === 'respaldoDiario') ScriptApp.deleteTrigger(tr); });
  ScriptApp.newTrigger('respaldoDiario').timeBased().everyDays(1).atHour(23).create();

  Logger.log('Listo. Carpeta: ' + root.getUrl());
  return root.getUrl();
}

function getOrCreateFolder_(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function sheet_(t) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(t);
  var head = TABLES[t];
  if (!sh) sh = ss.insertSheet(t);
  var cur = sh.getLastRow() === 0 ? [] : sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0];
  if (cur.length < head.length || cur[0] === '') {
    // Hoja nueva o con columnas nuevas al final (versiones posteriores del programa)
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#08776b').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  textFormat_(sh, t);
  return sh;
}

/** Formato de texto en columnas no numéricas (una vez por hoja y versión). */
function textFormat_(sh, t) {
  var props = PropertiesService.getScriptProperties();
  var key = 'FMT_' + VERSION + '_' + t;
  if (props.getProperty(key)) return;
  var rows = sh.getMaxRows();
  TABLES[t].forEach(function (k, i) {
    if (NUMERIC.indexOf(k) < 0) sh.getRange(1, i + 1, rows, 1).setNumberFormat('@');
  });
  props.setProperty(key, '1');
}

/* ------------------------------ Web App ------------------------------ */
function doGet(e) { return handle_(e, false); }
function doPost(e) { return handle_(e, true); }

function handle_(e, isPost) {
  try {
    var p = (e && e.parameter) || {};
    checkPin_(p.pin);
    var action = p.action || '';
    var payload = p.payload ? JSON.parse(p.payload) : {};
    var out;
    if (action === 'ping') out = { version: VERSION, sheet: SpreadsheetApp.getActiveSpreadsheet().getName(), url: SpreadsheetApp.getActiveSpreadsheet().getUrl() };
    else if (action === 'all') out = { version: VERSION, data: readAll_() };
    else if (!isPost) throw new Error('Acción no válida: ' + action);
    else if (action === 'upsert') out = withLock_(function () { return upsert_(payload.table, payload.rows, payload.usuario); });
    else if (action === 'delete') out = withLock_(function () { return delete_(payload.table, payload.id, payload.usuario); });
    else if (action === 'restore') out = withLock_(function () { return restore_(payload.data, payload.usuario); });
    else if (action === 'backup') out = respaldoDiario();
    else throw new Error('Acción no válida: ' + action);
    out = out || {};
    out.ok = true;
    return json_(out);
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function checkPin_(pin) {
  var real = PropertiesService.getScriptProperties().getProperty('PIN');
  if (real && String(pin || '') !== String(real)) throw new Error('PIN incorrecto');
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function cell_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  return v;
}

function readTable_(t) {
  var sh = sheet_(t);
  var last = sh.getLastRow();
  if (last < 2) return [];
  var head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  return sh.getRange(2, 1, last - 1, head.length).getValues()
    .filter(function (r) { return r[0] !== ''; })
    .map(function (r) { var o = {}; head.forEach(function (h, i) { o[h] = cell_(r[i]); }); return o; });
}

function readAll_() {
  var out = {};
  Object.keys(TABLES).forEach(function (t) {
    var rows = readTable_(t);
    if (t === 'historial') rows = rows.slice(-1000).reverse();
    out[t] = rows;
  });
  return out;
}

function rowArr_(t, o) {
  return TABLES[t].map(function (k) {
    var v = o[k];
    if (v === undefined || v === null) return '';
    return NUMERIC.indexOf(k) >= 0 ? v : String(v);
  });
}

function upsert_(t, rows, usuario) {
  if (!TABLES[t] || t === 'historial') throw new Error('La tabla "' + t + '" no existe en este Code.gs (versión ' + VERSION + ').');
  var sh = sheet_(t);
  var last = sh.getLastRow();
  var ids = last > 1 ? sh.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
  var nuevos = [];
  (rows || []).forEach(function (o) {
    if (!o.id) throw new Error('Registro sin id');
    var i = ids.indexOf(String(o.id));
    if (i >= 0) {
      sh.getRange(i + 2, 1, 1, TABLES[t].length).setValues([rowArr_(t, o)]);
      log_(usuario, 'cambio', t, o.id, o);
    } else {
      nuevos.push(rowArr_(t, o));
      ids.push(String(o.id));
      log_(usuario, 'alta', t, o.id, o);
    }
  });
  if (nuevos.length) sh.getRange(sh.getLastRow() + 1, 1, nuevos.length, TABLES[t].length).setValues(nuevos);
  return { saved: (rows || []).length };
}

function delete_(t, id, usuario) {
  if (!TABLES[t] || t === 'historial') throw new Error('La tabla "' + t + '" no existe en este Code.gs (versión ' + VERSION + ').');
  var sh = sheet_(t);
  var last = sh.getLastRow();
  if (last < 2) return { deleted: 0 };
  var vals = sh.getRange(2, 1, last - 1, TABLES[t].length).getValues();
  for (var i = 0; i < vals.length; i++) {
    if (String(vals[i][0]) === String(id)) {
      var o = {}; TABLES[t].forEach(function (k, j) { o[k] = cell_(vals[i][j]); });
      sh.deleteRow(i + 2);
      log_(usuario, 'borrar', t, id, o);
      return { deleted: 1 };
    }
  }
  return { deleted: 0 };
}

function restore_(data, usuario) {
  respaldoDiario(); // copia de seguridad antes de reemplazar
  Object.keys(TABLES).forEach(function (t) {
    if (t === 'historial') return;
    var sh = sheet_(t);
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).clearContent();
    var rows = (data && data[t]) || [];
    if (rows.length) sh.getRange(2, 1, rows.length, TABLES[t].length).setValues(rows.map(function (o) { return rowArr_(t, o); }));
  });
  log_(usuario, 'restaurar', '*', '', { registros: Object.keys(TABLES).reduce(function (s, t) { return s + ((data && data[t]) || []).length; }, 0) });
  return {};
}

function log_(usuario, accion, tabla, id, obj) {
  var sh = sheet_('historial');
  sh.appendRow([Utilities.getUuid().slice(0, 8), Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss'), usuario || '', accion, tabla, id, JSON.stringify(obj).slice(0, 1000)]);
}

/* ------------------------------ Respaldos ------------------------------ */
function respaldoDiario() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var props = PropertiesService.getScriptProperties();
  var rootId = props.getProperty('ROOT_FOLDER_ID');
  var root = rootId ? DriveApp.getFolderById(rootId) : getOrCreateFolder_(DriveApp.getRootFolder(), ROOT_FOLDER);
  var folder = getOrCreateFolder_(root, 'Respaldos');
  var name = 'Respaldo Programa de Tela ' + Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HHmm');
  DriveApp.getFileById(ss.getId()).makeCopy(name, folder);
  // Conserva solo los últimos KEEP_BACKUPS
  var files = [], it = folder.getFiles();
  while (it.hasNext()) files.push(it.next());
  files.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
  files.slice(KEEP_BACKUPS).forEach(function (f) { f.setTrashed(true); });
  return { name: name };
}
