import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { App } from '@capacitor/app';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { BarcodeScanner } from '@capacitor-mlkit/barcode-scanning';
import { BASE_FOODS } from './foods-db.js';
import { BrowserMultiFormatReader } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';

const NATIVE = Capacitor.isNativePlatform();
const STORE_KEY = 'calorie-data-v1';
const MEALS = [
  ['colazione', 'Colazione'],
  ['pranzo', 'Pranzo'],
  ['spuntino', 'Spuntini'],
  ['cena', 'Cena'],
];
const OFF_UA = 'TracciaCalorie/1.0 (app personale)';

// ---------- Stato ----------
let data = {
  targets: { kcal: 2000, p: 130, f: 65, c: 225 },
  custom: [],       // alimenti creati dall'utente o salvati da Open Food Facts
  log: {},          // { 'YYYY-MM-DD': [voci] }
  recent: [],       // id alimenti usati di recente
  templates: [],    // pasti salvati (solita colazione…)
  weights: {},      // { 'YYYY-MM-DD': kg }
  height: null,     // cm
  checks: {},       // { 'YYYY-MM-DD': { creatina: true } }
};
const ui = {
  tab: 'diario',
  date: todayKey(),
  meal: null,          // pasto preselezionato quando si aggiunge
  query: '',
  offResults: null,    // risultati online
  recipe: null,        // bozza della ricetta in modifica
  picking: false,      // true = sto scegliendo un ingrediente per la ricetta
  offLoading: false,
  sheet: null,         // funzione di chiusura del pannello aperto
};

const baseFoods = BASE_FOODS.map((r, i) => ({
  id: 'b' + i, name: r[0], kcal: r[1], p: r[2], f: r[3], c: r[4],
  units: r[5] || {}, aliases: r[6] || '', source: 'base',
}));

// ---------- Utilità ----------
function todayKey(d = new Date()) {
  const z = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}
function parseKey(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); }
function shiftKey(k, days) { const d = parseKey(k); d.setDate(d.getDate() + days); return todayKey(d); }
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9% ]/g, ' '); }
function num(v) { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : 0; }
function r0(n) { return Math.round(n); }
function r1(n) { return Math.round(n * 10) / 10; }
function fmt1(n) { return r1(n).toLocaleString('it-IT'); }
const $ = (sel, root = document) => root.querySelector(sel);

function toast(msg, ms = 2200) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), ms);
}

function defaultMeal() {
  const h = new Date().getHours();
  if (h < 11) return 'colazione';
  if (h < 15) return 'pranzo';
  if (h < 18) return 'spuntino';
  return 'cena';
}

// ---------- Persistenza ----------
async function load() {
  try {
    const raw = NATIVE ? (await Preferences.get({ key: STORE_KEY })).value : localStorage.getItem(STORE_KEY);
    if (raw) data = { ...data, ...JSON.parse(raw) };
  } catch (e) { console.error(e); }
}
async function save() {
  const raw = JSON.stringify(data);
  try {
    if (NATIVE) await Preferences.set({ key: STORE_KEY, value: raw });
    else localStorage.setItem(STORE_KEY, raw);
  } catch (e) { console.error(e); toast('Errore nel salvataggio'); }
}

// ---------- Alimenti ----------
function allFoods() { return [...data.custom, ...baseFoods]; }
function findFood(id) { return allFoods().find((f) => f.id === id); }
function macrosFor(food, grams) {
  const k = grams / 100;
  return { kcal: food.kcal * k, p: food.p * k, f: food.f * k, c: food.c * k };
}
function searchLocal(q) {
  const tokens = norm(q).split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  const scored = [];
  for (const f of allFoods()) {
    if (ui.picking && ui.recipe && f.id === ui.recipe.id) continue;
    const name = norm(f.name + ' ' + (f.brand || ''));
    const hay = name + ' ' + norm(f.aliases);
    if (!tokens.every((t) => hay.includes(t))) continue;
    let score = 0;
    if (name.startsWith(tokens[0])) score += 3;
    if (tokens.every((t) => name.includes(t))) score += 2;
    if (f.source !== 'base') score += 1;
    if (data.recent.includes(f.id)) score += 1;
    scored.push([score, f]);
  }
  return scored.sort((a, b) => b[0] - a[0] || a[1].name.localeCompare(b[1].name)).map((x) => x[1]).slice(0, 40);
}
function touchRecent(id) {
  data.recent = [id, ...data.recent.filter((x) => x !== id)].slice(0, 25);
}

// ---------- Open Food Facts ----------
function offToFood(p, code) {
  const n = p.nutriments || {};
  let kcal = n['energy-kcal_100g'];
  if (kcal == null && n['energy_100g'] != null) kcal = n['energy_100g'] / 4.184;
  if (kcal == null) return null;
  const units = {};
  const sq = parseFloat(p.serving_quantity);
  if (sq > 0) units[`porzione${p.serving_size ? ' (' + p.serving_size + ')' : ''}`] = sq;
  const pq = parseFloat(p.product_quantity);
  if (pq > 0 && pq !== sq && pq <= 2000) units['confezione intera'] = pq;
  return {
    name: (p.product_name_it || p.product_name || 'Prodotto senza nome').trim(),
    brand: (Array.isArray(p.brands) ? p.brands.join(',') : (p.brands || '')).split(',')[0].trim(),
    kcal: r1(kcal), p: r1(n.proteins_100g || 0), f: r1(n.fat_100g || 0), c: r1(n.carbohydrates_100g || 0),
    units, barcode: code || p.code || '', source: 'off',
  };
}
const OFF_FIELDS = 'code,product_name,product_name_it,brands,nutriments,serving_quantity,serving_size,product_quantity';

async function offByBarcode(code) {
  const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=${OFF_FIELDS}`,
    (NATIVE ? { headers: { 'User-Agent': OFF_UA } } : {}));
  if (res.status === 404) return { found: false };
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const j = await res.json();
  if (j.status !== 1 || !j.product) return { found: false };
  return { found: true, food: offToFood(j.product, code), name: j.product.product_name_it || j.product.product_name };
}
async function fetchJSON(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, (NATIVE ? { headers: { 'User-Agent': OFF_UA } } : {}));
      if (res.ok) return await res.json();
    } catch (e) { /* riprova */ }
    if (i < tries - 1) await new Promise((r) => setTimeout(r, 700));
  }
  throw new Error('offline');
}
// Cerca su entrambi i motori di Open Food Facts (il vecchio a volte risponde 503,
// il nuovo ordina peggio), unisce i risultati e li ordina per pertinenza.
async function offSearch(q) {
  const clean = q.replace(/[%"'()]/g, ' ').replace(/\s+/g, ' ').trim();
  const e = encodeURIComponent(clean);
  const legacy = fetchJSON(`https://it.openfoodfacts.org/cgi/search.pl?search_terms=${e}&search_simple=1&action=process&json=1&page_size=40&fields=${OFF_FIELDS}`)
    .then((j) => j.products || []);
  const modern = fetchJSON(`https://search.openfoodfacts.org/search?q=${e}&langs=it&page_size=40&fields=${OFF_FIELDS}`)
    .then((j) => j.hits || []);
  const [a, b] = await Promise.allSettled([legacy, modern]);
  if (a.status === 'rejected' && b.status === 'rejected') throw new Error('offline');
  const seen = new Set();
  const foods = [];
  for (const p of [...(a.value || []), ...(b.value || [])]) {
    const f = offToFood(p);
    if (!f || !f.name || f.name === 'Prodotto senza nome') continue;
    const key = f.barcode || norm(f.name + f.brand);
    if (seen.has(key)) continue;
    seen.add(key);
    foods.push(f);
  }
  const tokens = norm(q).replace(/%/g, ' ').split(/\s+/).filter(Boolean);
  const score = (f) => {
    const name = norm(f.name), all = name + ' ' + norm(f.brand);
    let s = 0;
    for (const t of tokens) { if (name.includes(t)) s += 2; else if (all.includes(t)) s += 1.5; }
    if (/%/.test(q) && tokens.some((t) => /^\d+$/.test(t) && f.name.includes(t + '%'))) s += 1;
    return s;
  };
  return foods.map((f, i) => [score(f), i, f]).sort((x, y) => y[0] - x[0] || x[1] - y[1]).map((x) => x[2]).slice(0, 30);
}
// Salva (o aggiorna) un prodotto OFF tra gli alimenti locali, così resta disponibile anche offline
function adoptOffFood(food) {
  if (food.id) return food;
  const existing = food.barcode && data.custom.find((f) => f.barcode === food.barcode);
  if (existing) return existing;
  const f = { ...food, id: 'c' + uid() };
  data.custom.unshift(f);
  return f;
}

// ---------- Scanner (versione web / iPhone) ----------
function scanBarcodeWeb() {
  return new Promise((resolve) => {
    const root = document.createElement('div');
    root.className = 'scanner';
    root.innerHTML = `<video playsinline muted autoplay></video>
      <div class="scan-frame"></div>
      <div class="scan-top"><span>Inquadra il codice a barre</span><button class="iconbtn" data-x aria-label="Chiudi">✕</button></div>
      <div class="scan-bottom"><input type="text" inputmode="numeric" placeholder="…oppure scrivi il codice"><button class="btn primary" data-ok>OK</button></div>
      <div class="scan-msg"></div>`;
    document.body.appendChild(root);
    let controls = null, done = false;
    const finish = (code) => {
      if (done) return; done = true;
      try { controls && controls.stop(); } catch (e) { /* */ }
      root.remove();
      resolve(code ? String(code).trim() : null);
    };
    root.querySelector('[data-x]').onclick = () => finish(null);
    const inp = root.querySelector('input');
    root.querySelector('[data-ok]').onclick = () => finish(inp.value || null);
    inp.onkeydown = (e) => { if (e.key === 'Enter') finish(inp.value || null); };
    const hints = new Map();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E]);
    hints.set(DecodeHintType.TRY_HARDER, true);
    const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 120 });
    reader.decodeFromConstraints({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } },
      root.querySelector('video'), (result) => {
        if (result && !done) { if (navigator.vibrate) navigator.vibrate(60); finish(result.getText()); }
      })
      .then((c) => { controls = c; if (done) c.stop(); })
      .catch(() => {
        root.querySelector('.scan-msg').textContent = 'Fotocamera non disponibile: consenti l\'accesso nelle impostazioni o scrivi il codice qui sotto.';
      });
  });
}

// ---------- Scanner ----------
async function scanBarcode() {
  if (!NATIVE) return scanBarcodeWeb();
  try {
    const { available } = await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable();
    if (!available) {
      toast('Installo il modulo scanner di Google, attendi qualche secondo…', 4000);
      await new Promise(async (resolve, reject) => {
        const h = await BarcodeScanner.addListener('googleBarcodeScannerModuleInstallProgress', (ev) => {
          if (ev.state === 4) { h.remove(); resolve(); }
          if (ev.state === 3 || ev.state === 5) { h.remove(); reject(new Error('install failed')); }
        });
        await BarcodeScanner.installGoogleBarcodeScannerModule();
        setTimeout(async () => {
          const r = await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable();
          if (r.available) { h.remove(); resolve(); }
        }, 8000);
      });
    }
    const { barcodes } = await BarcodeScanner.scan({ formats: ['EAN_13', 'EAN_8', 'UPC_A', 'UPC_E'] });
    const b = barcodes && barcodes[0];
    return b ? (b.rawValue || b.displayValue) : null;
  } catch (e) {
    const msg = String(e && e.message || e);
    if (/cancel/i.test(msg)) return null;
    console.error(e);
    const code = prompt('Impossibile avviare lo scanner. Inserisci il codice a mano:');
    return code ? code.trim() : null;
  }
}

async function handleScan() {
  const code = await scanBarcode();
  if (!code) return;
  const local = data.custom.find((f) => f.barcode === code);
  if (local) { openQuantitySheet(local); return; }
  toast('Cerco il prodotto…');
  try {
    const r = await offByBarcode(code);
    if (r.found && r.food) { openQuantitySheet(r.food); return; }
    toast(r.found ? 'Prodotto trovato ma senza valori nutrizionali: inseriscili tu' : 'Prodotto non trovato: crealo tu', 3000);
    openFoodForm({ barcode: code, name: r.name || '' });
  } catch (e) {
    toast('Nessuna connessione: crea l\'alimento a mano', 3000);
    openFoodForm({ barcode: code });
  }
}

// ---------- Rendering ----------
function setTab(tab) {
  ui.tab = tab;
  const hl = tab === 'ricetta' ? 'alimenti' : tab;
  document.querySelectorAll('#tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.tab === hl));
  render();
  window.scrollTo(0, 0);
}

function render() {
  const top = $('#topbar');
  const view = $('#view');
  if (ui.tab === 'diario') { top.innerHTML = dateNavHTML(); view.innerHTML = diaryHTML(); }
  if (ui.tab === 'ricetta') { top.innerHTML = `<button class="iconbtn" data-act="recipe-back" aria-label="Indietro"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><h1>${ui.recipe && ui.recipe.id ? 'Modifica ricetta' : 'Nuova ricetta'}</h1>`; view.innerHTML = recipeHTML(); }
  if (ui.tab === 'aggiungi' && ui.picking) { top.innerHTML = `<button class="iconbtn" data-act="recipe-return" aria-label="Torna alla ricetta"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><h1>Ingrediente</h1>`; view.innerHTML = addHTML(); }
  else if (ui.tab === 'aggiungi') { top.innerHTML = `<h1>Aggiungi</h1>${ui.date !== todayKey() ? `<span class="badge">${esc(dateLabel(ui.date))}</span>` : ''}`; view.innerHTML = addHTML(); }
  if (ui.tab === 'alimenti') { top.innerHTML = '<h1>I miei alimenti</h1>'; view.innerHTML = foodsHTML(); }
  if (ui.tab === 'peso') { top.innerHTML = '<h1>Peso</h1>'; view.innerHTML = weightHTML(); }
  if (ui.tab === 'obiettivi') { top.innerHTML = '<h1>Obiettivi</h1>'; view.innerHTML = targetsHTML(); }
  bindView();
}

function dateLabel(k) {
  if (k === todayKey()) return 'Oggi';
  if (k === shiftKey(todayKey(), -1)) return 'Ieri';
  if (k === shiftKey(todayKey(), 1)) return 'Domani';
  return parseKey(k).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' });
}
function dateNavHTML() {
  const d = parseKey(ui.date);
  return `<div class="datenav">
    <div class="label" data-act="today"><small>${esc(d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }))}</small>${esc(dateLabel(ui.date))}</div>
    <button class="iconbtn" data-act="prev" aria-label="Giorno precedente"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
    <button class="iconbtn" data-act="next" aria-label="Giorno successivo"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>
  </div>`;
}

function dayTotals(key) {
  const t = { kcal: 0, p: 0, f: 0, c: 0 };
  for (const e of data.log[key] || []) { t.kcal += e.kcal; t.p += e.p; t.f += e.f; t.c += e.c; }
  return t;
}

function ringSVG(frac, over) {
  const R = 50, C = 2 * Math.PI * R, v = Math.max(0, Math.min(1, frac));
  return `<svg width="116" height="116" viewBox="0 0 116 116">
    <defs><linearGradient id="ringg" x1="1" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="var(--g1)"/><stop offset=".55" stop-color="var(--g2)"/><stop offset="1" stop-color="var(--g3)"/></linearGradient></defs>
    <circle cx="58" cy="58" r="${R}" fill="none" stroke="var(--line)" stroke-width="11"/>
    ${v > 0 ? `<circle cx="58" cy="58" r="${R}" fill="none" stroke="url(#ringg)" stroke-width="11"
      stroke-linecap="round" stroke-dasharray="${C * v} ${C}"/>` : ''}
  </svg>`;
}

function macroBar(label, val, target, color) {
  const pct = target > 0 ? Math.min(100, (val / target) * 100) : 0; // la barra si ferma al 100%
  return `<div class="macro">
    <div class="row"><b style="color:${color}">${label}</b><span>${fmt1(val)} / ${r0(target)} g</span></div>
    <div class="bar"><i style="width:${pct}%;background:${color}"></i></div>
  </div>`;
}

function diaryHTML() {
  const t = dayTotals(ui.date);
  const T = data.targets;
  const rem = T.kcal - t.kcal;
  const over = rem < 0;
  let html = `<div class="card">
    <div class="summary">
      <div class="ring">${ringSVG(T.kcal ? t.kcal / T.kcal : 0, over)}
        <div class="center"><div class="big">${over ? '+' : ''}${r0(Math.abs(rem))}</div><div class="small">${over ? 'kcal in più' : 'kcal rimanenti'}</div></div>
      </div>
      <div class="macros">
        ${macroBar('Proteine', t.p, T.p, 'var(--p)')}
        ${macroBar('Grassi', t.f, T.f, 'var(--f)')}
        ${macroBar('Carboidrati', t.c, T.c, 'var(--c)')}
      </div>
    </div>
    <div class="kpis">
      <div><b>${r0(T.kcal)}</b>Obiettivo</div>
      <div><b>${r0(t.kcal)}</b>Assunte</div>
      <div><b>${over ? '+' : ''}${r0(-rem)}</b>Differenza</div>
    </div>
  </div>`;

  html += creatineHTML();

  for (const [key, label] of MEALS) {
    const entries = (data.log[ui.date] || []).filter((e) => e.meal === key);
    const kc = entries.reduce((s, e) => s + e.kcal, 0);
    html += `<div class="group-head"><span>${label}</span><span>${r0(kc)} kcal</span></div><div class="card group">`;
    if (!entries.length) html += `<div class="empty">Nessun alimento</div>`;
    for (const e of entries) {
      html += `<div class="entry" data-entry="${e.id}">
        <div class="main"><div class="name">${esc(e.name)}</div>
        <div class="meta">${esc(qtyLabel(e))} · <span class="dot-p">P ${fmt1(e.p)}</span> · <span class="dot-f">G ${fmt1(e.f)}</span> · <span class="dot-c">C ${fmt1(e.c)}</span></div></div>
        <div class="kcal">${r0(e.kcal)}</div></div>`;
    }
    html += `<button class="addline" data-addmeal="${key}"><span class="plus">+</span> Aggiungi alimento</button>`;
    html += `</div>`;
    if (entries.length) html += `<button class="linkbtn" data-savetpl="${key}">Salva come pasto tipo</button>`;
  }

  html += weekHTML();
  return html;
}

function weekHTML() {
  const days = [];
  for (let i = 6; i >= 0; i--) days.push(shiftKey(ui.date, -i));
  const vals = days.map((k) => dayTotals(k).kcal);
  const T = data.targets.kcal || 1;
  const max = Math.max(T * 1.2, ...vals);
  const avg = vals.filter((v) => v > 0);
  const avgTxt = avg.length ? `media ${r0(avg.reduce((a, b) => a + b, 0) / avg.length)} kcal` : '';
  return `<div class="card"><h2>Ultimi 7 giorni <span class="sub">${avgTxt}</span></h2>
    <div class="week">
      <div class="target" style="bottom:${(T / max) * 72 + 18}px"></div>
      ${days.map((k, i) => `<div class="col ${k === ui.date ? 'sel' : ''}" data-day="${k}">
        <i style="height:${(vals[i] / max) * 72}px"></i>
        <span>${parseKey(k).toLocaleDateString('it-IT', { weekday: 'narrow' })}</span></div>`).join('')}
    </div></div>`;
}

function qtyLabel(e) {
  if (e.unit && e.unit !== 'g' && e.unit !== 'ml') return `${fmt1(e.qty)} × ${e.unit} (${r0(e.grams)} g)`;
  return `${r0(e.grams)} ${e.unit === 'ml' ? 'ml' : 'g'}`;
}

function foodRowHTML(f, attr = 'data-food') {
  const badge = f.source === 'off' ? '<span class="badge">OFF</span>' : f.source === 'custom' ? '<span class="badge">mio</span>' : f.source === 'recipe' ? '<span class="badge">ricetta</span>' : '';
  const key = f.id ? f.id : 'off:' + encodeURIComponent(JSON.stringify(f));
  return `<button class="item" ${attr}="${esc(key)}">
    <div class="main"><div class="name">${esc(f.name)}${badge}</div>
    <div class="meta">${f.source === 'recipe' ? esc(recipePortionText(f)) + ' · ' : ''}${f.brand ? esc(f.brand) + ' · ' : ''}P ${fmt1(f.p)} · G ${fmt1(f.f)} · C ${fmt1(f.c)} per 100 g</div></div>
    <div class="kcal">${r0(f.kcal)} kcal</div></button>`;
}

function addHTML() {
  const q = ui.query;
  let html = `<div class="actions">
      <button class="btn primary" data-act="scan"><svg class="bi" viewBox="0 0 24 24"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M8 9v6M11 9v6M14 9v6M17 9v6"/></svg>Scansiona</button>
      <button class="btn" data-act="newfood"><svg class="bi" viewBox="0 0 24 24"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z"/></svg>Crea alimento</button>
    </div>
    <div class="searchbar"><input id="q" type="search" placeholder="Cerca: olio evo, tonno, pasta…" value="${esc(q)}" autocomplete="off" /></div>`;
  if (ui.picking) html += `<div class="hint">Scegli un ingrediente per <b>${esc(ui.recipe.name || 'la ricetta')}</b>: cercalo, scansionalo o crealo.</div>`;
  else if (ui.meal) html += `<div class="hint">Verrà aggiunto a: <b>${esc(MEALS.find((m) => m[0] === ui.meal)[1])}</b></div>`;
  html += `<div id="results">${resultsHTML()}</div>`;
  return html;
}

function resultsHTML() {
  const q = ui.query.trim();
  let html = '';
  const tpls = ui.picking ? [] : data.templates.filter((t) => !q || norm(t.name).includes(norm(q)));
  const tplHTML = tpls.length ? `<div class="section-title">Pasti salvati</div><div class="list">${tpls.map(templateRowHTML).join('')}</div>` : '';
  if (!q) {
    html += tplHTML;
    const rec = data.recent.map(findFood).filter(Boolean);
    if (rec.length) html += `<div class="section-title">Recenti</div><div class="list">${rec.map((f) => foodRowHTML(f)).join('')}</div>`;
    else html += `<div class="hint">Cerca un alimento per nome, scansiona il codice a barre di un prodotto oppure crea un alimento con i tuoi valori.</div>`;
    return html;
  }
  html += tplHTML;
  const local = searchLocal(q);
  html += `<div class="section-title">Risultati</div>`;
  html += local.length ? `<div class="list">${local.map((f) => foodRowHTML(f)).join('')}</div>` : `<div class="hint">Nessun alimento trovato in locale.</div>`;
  html += `<div class="section-title">Online · Open Food Facts</div>`;
  if (ui.offLoading) html += `<div class="spinner">Ricerca in corso…</div>`;
  else if (ui.offResults && ui.offResults.q === q) {
    html += ui.offResults.error ? `<div class="hint">${esc(ui.offResults.error)}</div>`
      : ui.offResults.items.length ? `<div class="list">${ui.offResults.items.map((f) => foodRowHTML(f)).join('')}</div>`
      : `<div class="hint">Nessun prodotto trovato online.</div>`;
  } else html += `<button class="btn block" data-act="offsearch">Cerca prodotti di marca online</button>`;
  html += `<button class="addline" data-act="newfood-q">+ Non lo trovi? Crea "${esc(q)}"</button>`;
  return html;
}

function foodsHTML() {
  const recipes = data.custom.filter((f) => f.source === 'recipe');
  const mine = data.custom.filter((f) => f.source !== 'recipe');
  let html = `<div class="actions">
      <button class="btn primary" data-act="newrecipe">+ Ricetta / meal prep</button>
      <button class="btn" data-act="newfood">+ Alimento</button>
    </div>`;
  html += `<div class="section-title">Ricette e meal prep</div>`;
  html += recipes.length ? `<div class="list">${recipes.map((f) => foodRowHTML(f, 'data-editfood')).join('')}</div>`
    : `<div class="hint">Crea una ricetta con gli ingredienti che usi e il numero di porzioni (es. 500 g di lenticchie divise in 5 vaschette): poi la aggiungi al diario come "1 porzione".</div>`;
  html += `<div class="section-title">Pasti salvati</div>`;
  html += data.templates.length ? `<div class="list">${data.templates.map(templateRowHTML).join('')}</div>`
    : `<div class="hint">Nel diario, sotto un pasto, tocca "Salva come pasto tipo" (es. la tua solita colazione): poi lo riaggiungi tutto con un tocco da "Aggiungi".</div>`;
  html += `<div class="section-title">Alimenti</div>`;
  if (!mine.length) return html + `<div class="hint">Qui trovi gli alimenti che crei e i prodotti scansionati (salvati automaticamente, così li ritrovi anche senza connessione). Tocca un alimento per modificarne i valori.</div>`;
  html += `<div class="hint">Tocca un alimento per modificarlo.</div>`;
  html += `<div class="list">${mine.map((f) => foodRowHTML(f, 'data-editfood')).join('')}</div>`;
  return html;
}

function targetsHTML() {
  const T = data.targets;
  const fromMacros = T.p * 4 + T.f * 9 + T.c * 4;
  const pct = (g, k) => (T.kcal ? r0((g * k / T.kcal) * 100) : 0);
  return `<div class="card">
      <h2>Target giornalieri</h2>
      <div class="field"><label>Calorie (kcal)</label><input id="t-kcal" type="number" inputmode="decimal" value="${T.kcal}"></div>
      <div class="grid2" style="grid-template-columns:1fr 1fr 1fr">
        <div class="field"><label class="dot-p">Proteine (g)</label><input id="t-p" type="number" inputmode="decimal" value="${T.p}"></div>
        <div class="field"><label class="dot-f">Grassi (g)</label><input id="t-f" type="number" inputmode="decimal" value="${T.f}"></div>
        <div class="field"><label class="dot-c">Carboidrati (g)</label><input id="t-c" type="number" inputmode="decimal" value="${T.c}"></div>
      </div>
      <div class="hint" id="t-info">Dai macro risultano <b>${r0(fromMacros)} kcal</b> (P ${pct(T.p, 4)}% · G ${pct(T.f, 9)}% · C ${pct(T.c, 4)}%).
        ${Math.abs(fromMacros - T.kcal) > 50 ? `<br>Non coincide con il target di ${r0(T.kcal)} kcal.` : ''}</div>
      <div class="row-btns">
        <button class="btn" data-act="kcal-from-macros">Calcola kcal dai macro</button>
        <button class="btn primary" data-act="save-targets">Salva</button>
      </div>
    </div>
    <div class="card">
      <h2>Backup dei dati</h2>
      <div class="hint" style="margin:0 0 10px">I dati sono salvati solo su questo telefono. Esporta un backup ogni tanto (es. su Drive) per non perderli se disinstalli l'app.</div>
      <div class="row-btns">
        <button class="btn" data-act="export">Esporta backup</button>
        <button class="btn" data-act="import">Importa backup</button>
      </div>
      <input type="file" id="import-file" accept="application/json,.json" style="display:none">
    </div>
    <div class="hint">I valori degli alimenti generici sono medie indicative per 100 g (tabelle CREA/USDA). I prodotti scansionati provengono da Open Food Facts, database aperto compilato dagli utenti: in caso di dubbio confrontali con l'etichetta e correggili da "Alimenti".</div>`;
}

// ---------- Eventi della vista ----------
function bindView() {
  const view = $('#view');
  const top = $('#topbar');
  top.onclick = (ev) => {
    const a = ev.target.closest('[data-act]');
    if (!a) return;
    if (a.dataset.act === 'prev') { ui.date = shiftKey(ui.date, -1); render(); }
    if (a.dataset.act === 'next') { ui.date = shiftKey(ui.date, 1); render(); }
    if (a.dataset.act === 'today') { ui.date = todayKey(); render(); }
    if (a.dataset.act === 'recipe-back') leaveRecipe();
    if (a.dataset.act === 'recipe-return') { ui.picking = false; setTab('ricetta'); }
  };
  view.onclick = async (ev) => {
    const el = ev.target.closest('[data-check],[data-range],[data-act],[data-food],[data-editfood],[data-entry],[data-addmeal],[data-day],[data-ing],[data-tpl],[data-savetpl],[data-w]');
    if (!el) return;
    if (el.dataset.check) { toggleCheck(el.dataset.check); return; }
    if (el.dataset.tpl) { openTemplateSheet(el.dataset.tpl, ui.tab === 'alimenti'); return; }
    if (el.dataset.savetpl) { openSaveTemplateSheet(el.dataset.savetpl); return; }
    if (el.dataset.w) { openWeightSheet(el.dataset.w); return; }
    if (el.dataset.addmeal) { ui.meal = el.dataset.addmeal; ui.query = ''; ui.offResults = null; setTab('aggiungi'); return; }
    if (el.dataset.day) { ui.date = el.dataset.day; render(); return; }
    if (el.dataset.entry) { openEntrySheet(el.dataset.entry); return; }
    if (el.dataset.food) { openQuantitySheet(resolveFoodKey(el.dataset.food)); return; }
    if (el.dataset.editfood) { const f = findFood(el.dataset.editfood); f && f.source === 'recipe' ? openRecipe(f) : openFoodForm(f); return; }
    const act = el.dataset.act;
    if (act === 'scan') handleScan();
    if (act === 'newrecipe') openRecipe(null);
    if (act === 'save-weight') saveWeightFromForm();
    if (act === 'save-height') { const h = num($('#w-height').value); if (h < 100 || h > 250) { toast('Altezza in cm, es. 178'); return; } data.height = h; await save(); render(); }
    if (act === 'edit-height') { data.height = null; render(); }
    if (el.dataset.range) { ui.wRange = +el.dataset.range; render(); return; }
    if (act === 'add-ingredient') { ui.picking = true; ui.query = ''; ui.offResults = null; setTab('aggiungi'); }
    if (act === 'scan-ingredient') { ui.picking = true; ui.query = ''; ui.offResults = null; setTab('aggiungi'); handleScan(); }
    if (act === 'save-recipe') saveRecipe();
    if (act === 'delete-recipe') deleteRecipe();
    if (el.dataset.ing != null) { openIngredientSheet(+el.dataset.ing); return; }
    if (act === 'newfood') openFoodForm({});
    if (act === 'newfood-q') openFoodForm({ name: ui.query.trim() });
    if (act === 'offsearch') runOffSearch();
    if (act === 'kcal-from-macros') {
      const p = num($('#t-p').value), f = num($('#t-f').value), c = num($('#t-c').value);
      $('#t-kcal').value = r0(p * 4 + f * 9 + c * 4);
      updateTargetInfo();
    }
    if (act === 'save-targets') {
      data.targets = { kcal: num($('#t-kcal').value), p: num($('#t-p').value), f: num($('#t-f').value), c: num($('#t-c').value) };
      await save(); toast('Obiettivi salvati'); render();
    }
    if (act === 'export') exportBackup();
    if (act === 'import') $('#import-file').click();
  };
  const q = $('#q');
  if (q) {
    q.oninput = () => {
      ui.query = q.value;
      if (ui.offResults && ui.offResults.q !== ui.query.trim()) ui.offResults = null;
      $('#results').innerHTML = resultsHTML();
    };
    q.onkeydown = (e) => { if (e.key === 'Enter') { q.blur(); if (ui.query.trim()) runOffSearchIfFew(); } };
  }
  bindRecipeInputs();
  const wd = $('#w-date');
  if (wd) wd.onchange = () => { const v = data.weights[wd.value]; $('#w-kg').value = v != null ? v : ''; };
  ['#t-kcal', '#t-p', '#t-f', '#t-c'].forEach((s) => { const i = $(s); if (i) i.oninput = updateTargetInfo; });
  const imp = $('#import-file');
  if (imp) imp.onchange = () => importBackup(imp.files[0]);
}

function updateTargetInfo() {
  const k = num($('#t-kcal').value), p = num($('#t-p').value), f = num($('#t-f').value), c = num($('#t-c').value);
  const m = p * 4 + f * 9 + c * 4;
  const pct = (g, x) => (k ? r0((g * x / k) * 100) : 0);
  $('#t-info').innerHTML = `Dai macro risultano <b>${r0(m)} kcal</b> (P ${pct(p, 4)}% · G ${pct(f, 9)}% · C ${pct(c, 4)}%).` +
    (Math.abs(m - k) > 50 ? `<br>Non coincide con il target di ${r0(k)} kcal.` : '');
}

function resolveFoodKey(key) {
  if (key.startsWith('off:')) return JSON.parse(decodeURIComponent(key.slice(4)));
  return findFood(key);
}

function runOffSearchIfFew() { if (searchLocal(ui.query).length < 3) runOffSearch(); }
async function runOffSearch() {
  const q = ui.query.trim();
  if (!q) return;
  ui.offLoading = true; $('#results').innerHTML = resultsHTML();
  try {
    const items = await offSearch(q);
    ui.offResults = { q, items };
  } catch (e) {
    ui.offResults = { q, items: [], error: 'Ricerca online non riuscita. Controlla la connessione e riprova.' };
  }
  ui.offLoading = false;
  if (ui.tab === 'aggiungi' && $('#results')) $('#results').innerHTML = resultsHTML();
}

// ---------- Pannelli (bottom sheet) ----------
function openSheet(html, onBind) {
  closeSheet();
  const root = $('#sheet-root');
  root.innerHTML = `<div class="backdrop"></div><div class="sheet" role="dialog"><div class="grab"></div>${html}</div>`;
  root.querySelector('.backdrop').onclick = closeSheet;
  ui.sheet = closeSheet;
  onBind(root.querySelector('.sheet'));
}
function closeSheet() { $('#sheet-root').innerHTML = ''; ui.sheet = null; }

function unitOptions(food) {
  const opts = [['g', 1]];
  for (const [label, g] of Object.entries(food.units || {})) {
    if (label === 'ml') opts.push(['ml', 1]);
    else opts.push([label, g]);
  }
  return opts;
}

function quantitySheetHTML(food, { qty, unit, meal, editing, ingredient }) {
  const opts = unitOptions(food);
  return `<h2>${esc(food.name)}</h2>
    <div class="subtitle">${food.brand ? esc(food.brand) + ' · ' : ''}per 100 g: ${r0(food.kcal)} kcal · P ${fmt1(food.p)} · G ${fmt1(food.f)} · C ${fmt1(food.c)}</div>
    <div class="grid2">
      <div class="field"><label>Quantità</label><input id="qty" type="number" inputmode="decimal" step="any" value="${qty}"></div>
      <div class="field"><label>Unità</label><select id="unit">${opts.map(([l, g]) =>
        `<option value="${esc(l)}" ${l === unit ? 'selected' : ''}>${esc(l === 'g' || l === 'ml' ? l : `${l} (${fmt1(g)} g)`)}</option>`).join('')}</select></div>
    </div>
    ${ingredient ? '' : `<div class="field"><label>Pasto</label><div class="chips" id="meals">${MEALS.map(([k, l]) =>
      `<button class="chip ${k === meal ? 'on' : ''}" data-meal="${k}">${l}</button>`).join('')}</div></div>`}
    <div class="totals" id="totals"></div>
    <button class="btn primary block" id="confirm">${editing ? 'Salva modifiche' : ingredient ? 'Aggiungi alla ricetta' : 'Aggiungi al diario'}</button>
    <div class="row-btns">
      ${editing ? '<button class="btn danger" id="delete">Elimina</button>' : ''}
      ${food.id && food.source !== 'base' && !ingredient ? '<button class="btn" id="editfood">Modifica alimento</button>' : ''}
    </div>`;
}

function bindQuantitySheet(sheet, food, state, onConfirm) {
  const opts = unitOptions(food);
  const grams = () => num(sheet.querySelector('#qty').value) * (opts.find((o) => o[0] === sheet.querySelector('#unit').value) || ['g', 1])[1];
  const upd = () => {
    const m = macrosFor(food, grams());
    sheet.querySelector('#totals').innerHTML = `<div><b>${r0(m.kcal)}</b><span>kcal</span></div><div><b class="dot-p">${fmt1(m.p)}</b><span>proteine</span></div>
      <div><b class="dot-f">${fmt1(m.f)}</b><span>grassi</span></div><div><b class="dot-c">${fmt1(m.c)}</b><span>carbo</span></div>`;
  };
  sheet.querySelector('#qty').oninput = upd;
  sheet.querySelector('#unit').onchange = () => {
    const u = sheet.querySelector('#unit').value;
    const q = sheet.querySelector('#qty');
    if ((u === 'g' || u === 'ml') && num(q.value) < 5) q.value = 100;
    else if (u !== 'g' && u !== 'ml' && num(q.value) >= 5) q.value = 1;
    upd();
  };
  if (sheet.querySelector('#meals')) sheet.querySelector('#meals').onclick = (ev) => {
    const b = ev.target.closest('[data-meal]'); if (!b) return;
    state.meal = b.dataset.meal;
    sheet.querySelectorAll('#meals .chip').forEach((c) => c.classList.toggle('on', c === b));
  };
  sheet.querySelector('#confirm').onclick = () => {
    const g = grams();
    if (!(g > 0)) { toast('Inserisci una quantità'); return; }
    onConfirm({ grams: g, qty: num(sheet.querySelector('#qty').value), unit: sheet.querySelector('#unit').value, meal: state.meal });
  };
  const ef = sheet.querySelector('#editfood');
  if (ef) ef.onclick = () => (food.source === 'recipe' ? (closeSheet(), openRecipe(food)) : openFoodForm(food));
  upd();
}

function openQuantitySheet(food) {
  if (!food) return;
  const opts = unitOptions(food);
  // unità predefinita: la prima porzione "naturale" se esiste (es. cucchiaio, scatoletta, uovo)
  const prefer = opts.find(([l]) => l !== 'g' && l !== 'ml');
  const state = { meal: ui.meal || defaultMeal() };
  const init = prefer ? { qty: 1, unit: prefer[0] } : { qty: 100, unit: opts.some((o) => o[0] === 'ml') ? 'ml' : 'g' };
  if (ui.picking && ui.recipe) {
    openSheet(quantitySheetHTML(food, { ...init, ingredient: true }), (sheet) =>
      bindQuantitySheet(sheet, food, state, async ({ grams, qty, unit }) => {
        const f = food.source === 'off' ? adoptOffFood(food) : food;
        ui.recipe.ingredients.push({ foodId: f.id, name: f.name, grams, qty, unit, ...macrosFor(f, grams) });
        ui.recipe.dirty = true;
        touchRecent(f.id);
        await save();
        closeSheet();
        ui.picking = false; ui.query = ''; ui.offResults = null;
        setTab('ricetta');
      }));
    return;
  }
  openSheet(quantitySheetHTML(food, { ...init, meal: state.meal }), (sheet) =>
    bindQuantitySheet(sheet, food, state, async ({ grams, qty, unit, meal }) => {
      const f = food.source === 'off' ? adoptOffFood(food) : food;
      const m = macrosFor(f, grams);
      (data.log[ui.date] ||= []).push({ id: uid(), foodId: f.id, name: f.name, grams, qty, unit, meal, ...m });
      touchRecent(f.id);
      await save();
      closeSheet();
      toast(`Aggiunto: ${r0(m.kcal)} kcal`);
      ui.meal = null; ui.query = ''; ui.offResults = null;
      setTab('diario');
    }));
}

function openEntrySheet(entryId) {
  const list = data.log[ui.date] || [];
  const e = list.find((x) => x.id === entryId);
  if (!e) return;
  // ricostruisce i valori per 100 g dalla voce salvata (funziona anche se l'alimento è stato eliminato)
  const k = 100 / e.grams;
  const src = findFood(e.foodId);
  const food = { ...(src || {}), id: src ? src.id : null, name: e.name, kcal: e.kcal * k, p: e.p * k, f: e.f * k, c: e.c * k, units: (src && src.units) || {}, source: src ? src.source : 'base' };
  const state = { meal: e.meal };
  const unitOk = unitOptions(food).some((o) => o[0] === e.unit);
  openSheet(quantitySheetHTML(food, { qty: unitOk ? e.qty : r1(e.grams), unit: unitOk ? e.unit : 'g', meal: e.meal, editing: true }), (sheet) => {
    bindQuantitySheet(sheet, food, state, async ({ grams, qty, unit, meal }) => {
      Object.assign(e, { grams, qty, unit, meal }, macrosFor(food, grams));
      await save(); closeSheet(); render(); toast('Voce aggiornata');
    });
    sheet.querySelector('#delete').onclick = async () => {
      data.log[ui.date] = list.filter((x) => x.id !== entryId);
      await save(); closeSheet(); render(); toast('Voce eliminata');
    };
  });
}

function openFoodForm(food) {
  const editing = !!food.id && food.source !== 'base';
  const units = Object.entries(food.units || {}).filter(([l]) => l !== 'ml');
  const u = units[0] || ['', ''];
  const v = (x) => (x == null || x === '' ? '' : x);
  openSheet(`<h2>${editing ? 'Modifica alimento' : 'Nuovo alimento'}</h2>
    <div class="subtitle">Valori nutrizionali per 100 g (o 100 ml), come in etichetta.</div>
    <div class="field"><label>Nome *</label><input id="ff-name" type="text" value="${esc(food.name || '')}" placeholder="es. Yogurt greco della mia marca"></div>
    <div class="field"><label>Marca (facoltativa)</label><input id="ff-brand" type="text" value="${esc(food.brand || '')}"></div>
    <div class="grid4">
      <div class="field"><label>kcal *</label><input id="ff-kcal" type="number" inputmode="decimal" step="any" value="${v(food.kcal)}"></div>
      <div class="field"><label class="dot-p">Prot. g</label><input id="ff-p" type="number" inputmode="decimal" step="any" value="${v(food.p)}"></div>
      <div class="field"><label class="dot-f">Grassi g</label><input id="ff-f" type="number" inputmode="decimal" step="any" value="${v(food.f)}"></div>
      <div class="field"><label class="dot-c">Carbo g</label><input id="ff-c" type="number" inputmode="decimal" step="any" value="${v(food.c)}"></div>
    </div>
    <div class="hint" style="margin-top:-4px">Lascia vuote le kcal per calcolarle dai macro.</div>
    <div class="grid2">
      <div class="field"><label>Porzione (facoltativa)</label><input id="ff-ulabel" type="text" placeholder="es. vasetto" value="${esc(u[0])}"></div>
      <div class="field"><label>Grammi per porzione</label><input id="ff-ug" type="number" inputmode="decimal" step="any" value="${v(u[1])}"></div>
    </div>
    <div class="field"><label>Codice a barre (facoltativo)</label><input id="ff-barcode" type="text" inputmode="numeric" value="${esc(food.barcode || '')}"></div>
    <button class="btn primary block" id="ff-save">${editing ? 'Salva' : 'Crea e aggiungi'}</button>
    ${editing ? '<div class="row-btns"><button class="btn danger" id="ff-del">Elimina alimento</button></div>' : ''}`, (sheet) => {
    sheet.querySelector('#ff-save').onclick = async () => {
      const name = sheet.querySelector('#ff-name').value.trim();
      const p = num(sheet.querySelector('#ff-p').value), f = num(sheet.querySelector('#ff-f').value), c = num(sheet.querySelector('#ff-c').value);
      let kcal = sheet.querySelector('#ff-kcal').value.trim() === '' ? p * 4 + f * 9 + c * 4 : num(sheet.querySelector('#ff-kcal').value);
      if (!name) { toast('Inserisci il nome'); return; }
      if (!(kcal > 0) && !(p + f + c > 0)) { toast('Inserisci almeno le kcal o i macro'); return; }
      const units = { ...(food.units || {}) };
      // sostituisce la prima porzione con quella del form
      if (u[0]) delete units[u[0]];
      const ul = sheet.querySelector('#ff-ulabel').value.trim(), ug = num(sheet.querySelector('#ff-ug').value);
      const newUnits = ul && ug > 0 ? { [ul]: ug, ...units } : units;
      const rec = { name, brand: sheet.querySelector('#ff-brand').value.trim(), kcal: r1(kcal), p: r1(p), f: r1(f), c: r1(c),
        units: newUnits, barcode: sheet.querySelector('#ff-barcode').value.trim(), source: editing ? food.source : 'custom' };
      if (editing) {
        Object.assign(data.custom.find((x) => x.id === food.id), rec);
        await save(); closeSheet(); render(); toast('Alimento aggiornato');
      } else {
        const nf = { id: 'c' + uid(), ...rec };
        data.custom.unshift(nf);
        await save();
        openQuantitySheet(nf);
      }
    };
    const del = sheet.querySelector('#ff-del');
    if (del) del.onclick = async () => {
      if (!confirm(`Eliminare "${food.name}"? Le voci già nel diario restano.`)) return;
      data.custom = data.custom.filter((x) => x.id !== food.id);
      data.recent = data.recent.filter((x) => x !== food.id);
      await save(); closeSheet(); render(); toast('Alimento eliminato');
    };
  });
}

// ---------- Ricette / meal prep ----------
function computeRecipe(r) {
  const tot = { kcal: 0, p: 0, f: 0, c: 0 };
  let raw = 0;
  for (const i of r.ingredients) { tot.kcal += i.kcal; tot.p += i.p; tot.f += i.f; tot.c += i.c; raw += i.grams; }
  const weight = num(r.cookedWeight) > 0 ? num(r.cookedWeight) : raw;
  const portions = Math.max(1, num(r.portions) || 1);
  const k = weight > 0 ? 100 / weight : 0;
  return {
    tot, raw, weight, portions, portionG: weight / portions,
    per100: { kcal: tot.kcal * k, p: tot.p * k, f: tot.f * k, c: tot.c * k },
    perPortion: { kcal: tot.kcal / portions, p: tot.p / portions, f: tot.f / portions, c: tot.c / portions },
  };
}
function recipePortionText(f) {
  const r = f.recipe || {};
  const g = (f.units && f.units.porzione) || 0;
  return `${r.portions || 1} porz. da ${r0(g)} g = ${r0((f.kcal * g) / 100)} kcal`;
}
function openRecipe(food) {
  ui.recipe = food
    ? { id: food.id, name: food.name, portions: food.recipe?.portions || 1, cookedWeight: food.recipe?.cookedWeight || '',
        ingredients: (food.recipe?.ingredients || []).map((i) => ({ ...i })), dirty: false }
    : { id: null, name: '', portions: 4, cookedWeight: '', ingredients: [], dirty: false };
  ui.picking = false;
  setTab('ricetta');
}
function recipeValuesHTML() {
  const c = computeRecipe(ui.recipe);
  if (!ui.recipe.ingredients.length) return `<div class="hint" style="margin:0">Aggiungi gli ingredienti per vedere i valori.</div>`;
  return `<div class="totals" style="margin-top:0">
      <div><b>${r0(c.perPortion.kcal)}</b><span>kcal</span></div><div><b class="dot-p">${fmt1(c.perPortion.p)}</b><span>proteine</span></div>
      <div><b class="dot-f">${fmt1(c.perPortion.f)}</b><span>grassi</span></div><div><b class="dot-c">${fmt1(c.perPortion.c)}</b><span>carbo</span></div>
    </div>
    <div class="hint" style="margin:0">Per porzione (${r0(c.portionG)} g) · ricetta intera ${r0(c.weight)} g = ${r0(c.tot.kcal)} kcal · per 100 g ${r0(c.per100.kcal)} kcal${num(ui.recipe.cookedWeight) > 0 ? '' : '<br>Peso calcolato dalla somma degli ingredienti (a crudo).'}</div>`;
}
function recipeHTML() {
  const r = ui.recipe;
  if (!r) return '';
  const ing = r.ingredients.map((e, i) => `<div class="entry" data-ing="${i}">
      <div class="main"><div class="name">${esc(e.name)}</div>
      <div class="meta">${esc(qtyLabel(e))} · <span class="dot-p">P ${fmt1(e.p)}</span> · <span class="dot-f">G ${fmt1(e.f)}</span> · <span class="dot-c">C ${fmt1(e.c)}</span></div></div>
      <div class="kcal">${r0(e.kcal)}</div></div>`).join('');
  return `<div class="card">
      <div class="field"><label>Nome</label><input id="r-name" type="text" value="${esc(r.name)}" placeholder="es. Lenticchie meal prep"></div>
      <div class="grid2">
        <div class="field"><label>Porzioni</label><input id="r-portions" type="number" inputmode="numeric" min="1" value="${esc(r.portions)}"></div>
        <div class="field"><label>Peso totale cotto (g)</label><input id="r-weight" type="number" inputmode="decimal" placeholder="facoltativo" value="${esc(r.cookedWeight)}"></div>
      </div>
      <div class="hint" style="margin:0">Il peso cotto serve se vuoi registrare a grammi (es. 230 g dalla pentola). Se lo lasci vuoto, uso la somma degli ingredienti.</div>
    </div>
    <div class="card"><h2>Ingredienti <span class="sub">${r.ingredients.length ? 'tocca per modificare' : ''}</span></h2>
      ${ing || '<div class="empty">Nessun ingrediente</div>'}
      <div class="actions" style="margin:10px 0 0">
        <button class="btn" data-act="add-ingredient">+ Ingrediente</button>
        <button class="btn" data-act="scan-ingredient"><svg class="bi" viewBox="0 0 24 24"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M8 9v6M11 9v6M14 9v6M17 9v6"/></svg>Scansiona</button>
      </div>
    </div>
    <div class="card"><h2>Valori per porzione</h2><div id="r-values">${recipeValuesHTML()}</div></div>
    <button class="btn primary block" data-act="save-recipe">Salva ricetta</button>
    ${r.id ? '<div class="row-btns"><button class="btn danger" data-act="delete-recipe">Elimina ricetta</button></div>' : ''}`;
}
function bindRecipeInputs() {
  const n = $('#r-name');
  if (!n) return;
  const upd = () => {
    ui.recipe.name = n.value; ui.recipe.portions = $('#r-portions').value; ui.recipe.cookedWeight = $('#r-weight').value;
    ui.recipe.dirty = true;
    $('#r-values').innerHTML = recipeValuesHTML();
  };
  n.oninput = upd; $('#r-portions').oninput = upd; $('#r-weight').oninput = upd;
}
function openIngredientSheet(idx) {
  const e = ui.recipe.ingredients[idx];
  if (!e) return;
  const k = 100 / e.grams;
  const src = findFood(e.foodId);
  const food = { name: e.name, kcal: e.kcal * k, p: e.p * k, f: e.f * k, c: e.c * k, units: (src && src.units) || {}, source: 'base' };
  const unitOk = unitOptions(food).some((o) => o[0] === e.unit);
  openSheet(quantitySheetHTML(food, { qty: unitOk ? e.qty : r1(e.grams), unit: unitOk ? e.unit : 'g', editing: true, ingredient: true }), (sheet) => {
    bindQuantitySheet(sheet, food, {}, ({ grams, qty, unit }) => {
      Object.assign(e, { grams, qty, unit }, macrosFor(food, grams));
      ui.recipe.dirty = true; closeSheet(); render();
    });
    sheet.querySelector('#delete').onclick = () => {
      ui.recipe.ingredients.splice(idx, 1);
      ui.recipe.dirty = true; closeSheet(); render();
    };
  });
}
async function saveRecipe() {
  const r = ui.recipe;
  if (!r.name.trim()) { toast('Dai un nome alla ricetta'); return; }
  if (!r.ingredients.length) { toast('Aggiungi almeno un ingrediente'); return; }
  const c = computeRecipe(r);
  const rec = {
    name: r.name.trim(), brand: '', barcode: '', source: 'recipe',
    kcal: r1(c.per100.kcal), p: r1(c.per100.p), f: r1(c.per100.f), c: r1(c.per100.c),
    units: { porzione: r1(c.portionG), 'ricetta intera': r1(c.weight) },
    recipe: { ingredients: r.ingredients, portions: c.portions, cookedWeight: num(r.cookedWeight) || '' },
  };
  if (r.id) Object.assign(data.custom.find((x) => x.id === r.id), rec);
  else data.custom.unshift({ id: 'c' + uid(), ...rec });
  await save();
  ui.recipe = null;
  toast(`Ricetta salvata: ${r0(c.perPortion.kcal)} kcal a porzione`);
  setTab('alimenti');
}
async function deleteRecipe() {
  if (!confirm(`Eliminare la ricetta "${ui.recipe.name}"? Le voci già nel diario restano.`)) return;
  data.custom = data.custom.filter((x) => x.id !== ui.recipe.id);
  data.recent = data.recent.filter((x) => x !== ui.recipe.id);
  await save();
  ui.recipe = null;
  toast('Ricetta eliminata');
  setTab('alimenti');
}
function leaveRecipe() {
  if (ui.recipe && ui.recipe.dirty && !confirm('Uscire senza salvare la ricetta?')) return;
  ui.recipe = null; ui.picking = false;
  setTab('alimenti');
}


// ---------- Spunta giornaliera (creatina) ----------
function isChecked(day, key) { return !!(data.checks[day] && data.checks[day][key]); }
async function toggleCheck(key) {
  const d = (data.checks[ui.date] ||= {});
  if (d[key]) delete d[key]; else d[key] = true;
  if (!Object.keys(d).length) delete data.checks[ui.date];
  await save(); render();
}
function creatineHTML() {
  const on = isChecked(ui.date, 'creatina');
  const days = [];
  for (let i = 6; i >= 0; i--) days.push(shiftKey(ui.date, -i));
  return `<button class="card check-card ${on ? 'on' : ''}" data-check="creatina">
    <span class="check-box">${on ? '✓' : ''}</span>
    <span class="check-main"><b>Creatina</b><small>${on ? 'Presa' : 'Tocca quando la prendi'}</small></span>
    <span class="check-week">${days.map((k) => `<i class="${isChecked(k, 'creatina') ? 'on' : ''} ${k === ui.date ? 'today' : ''}" title="${k}"></i>`).join('')}</span>
  </button>`;
}

// ---------- Pasti salvati ----------
function templateTotals(t) {
  return t.items.reduce((a, i) => ({ kcal: a.kcal + i.kcal, p: a.p + i.p, f: a.f + i.f, c: a.c + i.c }), { kcal: 0, p: 0, f: 0, c: 0 });
}
function templateRowHTML(t) {
  const tot = templateTotals(t);
  return `<button class="item" data-tpl="${t.id}">
    <div class="main"><div class="name">${esc(t.name)}<span class="badge">pasto</span></div>
    <div class="meta">${t.items.length} alimenti · P ${fmt1(tot.p)} · G ${fmt1(tot.f)} · C ${fmt1(tot.c)}</div></div>
    <div class="kcal">${r0(tot.kcal)} kcal</div></button>`;
}
function openSaveTemplateSheet(meal) {
  const entries = (data.log[ui.date] || []).filter((e) => e.meal === meal);
  if (!entries.length) return;
  const label = MEALS.find((m) => m[0] === meal)[1];
  const tot = entries.reduce((a, e) => a + e.kcal, 0);
  openSheet(`<h2>Salva come pasto tipo</h2>
    <div class="subtitle">${entries.length} alimenti · ${r0(tot)} kcal. Lo ritrovi in "Aggiungi" e lo riaggiungi con un tocco.</div>
    <div class="field"><label>Nome</label><input id="tpl-name" type="text" value="${esc(label === 'Spuntini' ? 'Spuntino tipo' : label + ' tipo')}"></div>
    <div class="list">${entries.map((e) => `<div class="item"><div class="main"><div class="name">${esc(e.name)}</div><div class="meta">${esc(qtyLabel(e))}</div></div><div class="kcal">${r0(e.kcal)} kcal</div></div>`).join('')}</div>
    <button class="btn primary block" id="tpl-save">Salva</button>`, (sheet) => {
    sheet.querySelector('#tpl-save').onclick = async () => {
      const name = sheet.querySelector('#tpl-name').value.trim();
      if (!name) { toast('Dai un nome al pasto'); return; }
      const items = entries.map(({ foodId, name, grams, qty, unit, kcal, p, f, c }) => ({ foodId, name, grams, qty, unit, kcal, p, f, c }));
      data.templates.unshift({ id: 't' + uid(), name, meal, items });
      await save(); closeSheet(); render(); toast('Pasto salvato');
    };
  });
}
function openTemplateSheet(id, manage) {
  const t = data.templates.find((x) => x.id === id);
  if (!t) return;
  const tot = templateTotals(t);
  const state = { meal: ui.meal || (manage ? t.meal : defaultMeal()) || t.meal };
  openSheet(`<h2>${esc(t.name)}</h2>
    <div class="subtitle">${t.items.length} alimenti</div>
    ${manage ? `<div class="field"><label>Nome</label><input id="tpl-name" type="text" value="${esc(t.name)}"></div>` : ''}
    <div class="list">${t.items.map((e) => `<div class="item"><div class="main"><div class="name">${esc(e.name)}</div><div class="meta">${esc(qtyLabel(e))}</div></div><div class="kcal">${r0(e.kcal)} kcal</div></div>`).join('')}</div>
    <div class="totals"><div><b>${r0(tot.kcal)}</b><span>kcal</span></div><div><b class="dot-p">${fmt1(tot.p)}</b><span>proteine</span></div>
      <div><b class="dot-f">${fmt1(tot.f)}</b><span>grassi</span></div><div><b class="dot-c">${fmt1(tot.c)}</b><span>carbo</span></div></div>
    <div class="field"><label>Aggiungi a</label><div class="chips" id="meals">${MEALS.map(([k, l]) =>
      `<button class="chip ${k === state.meal ? 'on' : ''}" data-meal="${k}">${l}</button>`).join('')}</div></div>
    <button class="btn primary block" id="tpl-add">Aggiungi tutto al diario</button>
    ${manage ? '<div class="row-btns"><button class="btn" id="tpl-rename">Salva nome</button><button class="btn danger" id="tpl-del">Elimina</button></div>' : ''}
    <div class="hint">Per cambiare gli alimenti: aggiungilo al diario, modifica le voci e salvalo di nuovo come pasto tipo.</div>`, (sheet) => {
    sheet.querySelector('#meals').onclick = (ev) => {
      const b = ev.target.closest('[data-meal]'); if (!b) return;
      state.meal = b.dataset.meal;
      sheet.querySelectorAll('#meals .chip').forEach((c) => c.classList.toggle('on', c === b));
    };
    sheet.querySelector('#tpl-add').onclick = async () => {
      const list = (data.log[ui.date] ||= []);
      for (const i of t.items) { list.push({ ...i, id: uid(), meal: state.meal }); if (i.foodId) touchRecent(i.foodId); }
      await save(); closeSheet();
      toast(`Aggiunto: ${r0(tot.kcal)} kcal`);
      ui.meal = null; ui.query = ''; ui.offResults = null;
      setTab('diario');
    };
    const rn = sheet.querySelector('#tpl-rename');
    if (rn) rn.onclick = async () => {
      const n = sheet.querySelector('#tpl-name').value.trim(); if (!n) return;
      t.name = n; await save(); closeSheet(); render(); toast('Nome aggiornato');
    };
    const del = sheet.querySelector('#tpl-del');
    if (del) del.onclick = async () => {
      if (!confirm(`Eliminare "${t.name}"? Le voci già nel diario restano.`)) return;
      data.templates = data.templates.filter((x) => x.id !== t.id);
      await save(); closeSheet(); render(); toast('Pasto eliminato');
    };
  });
}

// ---------- Peso e BMI ----------
const BMI_MIN = 15, BMI_MAX = 40;
const bmiPos = (b) => Math.max(0, Math.min(100, ((b - BMI_MIN) / (BMI_MAX - BMI_MIN)) * 100));
function bmiCategory(b) {
  if (b < 16) return ['Sottopeso grave', '#d64541'];
  if (b < 18.5) return ['Sottopeso', '#e8902a'];
  if (b < 25) return ['Normopeso', '#3aa665'];
  if (b < 30) return ['Sovrappeso', '#e8902a'];
  return ['Obesità', '#d64541'];
}
function weightEntries() {
  return Object.entries(data.weights).map(([d, kg]) => [d, +kg]).sort((a, b) => a[0].localeCompare(b[0]));
}
function latestWeight() { const e = weightEntries(); return e.length ? e[e.length - 1] : null; }

function bmiCardHTML() {
  if (!data.height) {
    return `<div class="card"><h2>BMI</h2>
      <div class="field"><label>La tua altezza (cm)</label><input id="w-height" type="number" inputmode="numeric" placeholder="es. 178"></div>
      <button class="btn block" data-act="save-height">Salva altezza</button></div>`;
  }
  const lw = latestWeight();
  if (!lw) return `<div class="card"><h2>BMI <span class="sub">altezza ${r0(data.height)} cm</span></h2><div class="empty">Inserisci il peso per calcolarlo.</div></div>`;
  const h = data.height / 100;
  const bmi = lw[1] / (h * h);
  const [cat, col] = bmiCategory(bmi);
  const ticks = [18.5, 25, 30];
  const range = [18.5 * h * h, 24.9 * h * h];
  return `<div class="card"><h2>BMI <button class="linkbtn inline" data-act="edit-height">altezza ${r0(data.height)} cm · Modifica</button></h2>
    <div class="bmi-head"><b style="color:${col}">${fmt1(bmi)}</b><span class="bmi-cat" style="background:${col}">${cat}</span></div>
    <div class="bmi-scale"><div class="bmi-bar"></div><i class="bmi-marker" style="left:${bmiPos(bmi)}%"></i></div>
    <div class="bmi-ticks">${ticks.map((t) => `<span style="left:${bmiPos(t)}%">${String(t).replace('.', ',')}</span>`).join('')}</div>
    <div class="hint" style="margin:14px 0 0">Per la tua altezza il normopeso (BMI 18,5–24,9) va da ${fmt1(range[0])} a ${fmt1(range[1])} kg. Il BMI non distingue muscoli e grasso: se ti alleni può risultare più alto anche se sei in forma.</div>
  </div>`;
}

function weightChartHTML() {
  const days = ui.wRange || 30;
  const from = shiftKey(todayKey(), -days + 1);
  const all = weightEntries();
  const pts = all.filter(([d]) => d >= from);
  const chips = [[30, '30 g'], [90, '3 mesi'], [365, '1 anno']].map(([v, l]) => `<button class="chip ${v === days ? 'on' : ''}" data-range="${v}">${l}</button>`).join('');
  if (pts.length < 2) return `<div class="card"><h2>Andamento</h2><div class="chips" style="margin-bottom:10px">${chips}</div><div class="empty">Servono almeno due misurazioni in questo periodo.</div></div>`;
  // media mobile su 7 giorni (calendario)
  const avg = pts.map(([d]) => {
    const lo = shiftKey(d, -6);
    const win = all.filter(([x]) => x >= lo && x <= d).map((x) => x[1]);
    return win.reduce((a, b) => a + b, 0) / win.length;
  });
  const W = 340, H = 150, padL = 34, padR = 8, padT = 10, padB = 22;
  const t0 = parseKey(from).getTime(), t1 = parseKey(todayKey()).getTime();
  const vals = pts.map((p) => p[1]);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < 2) { const m = (hi + lo) / 2; lo = m - 1; hi = m + 1; }
  lo -= (hi - lo) * 0.1; hi += (hi - lo) * 0.1;
  const x = (d) => padL + ((parseKey(d).getTime() - t0) / Math.max(1, t1 - t0)) * (W - padL - padR);
  const y = (v) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
  const grid = [0, 0.5, 1].map((f) => { const v = lo + (hi - lo) * f; return `<line x1="${padL}" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${padL - 4}" y="${y(v) + 4}" text-anchor="end">${fmt1(v)}</text>`; }).join('');
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(avg[i]).toFixed(1)}`).join(' ');
  const dots = pts.map((p) => `<circle cx="${x(p[0]).toFixed(1)}" cy="${y(p[1]).toFixed(1)}" r="2.6" fill="var(--muted)" opacity=".55"/>`).join('');
  const fmtD = (k) => parseKey(k).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
  const delta = avg[avg.length - 1] - avg[0];
  return `<div class="card"><h2>Andamento <span class="sub">${delta >= 0 ? '+' : ''}${fmt1(delta)} kg (media 7 gg)</span></h2>
    <div class="chips" style="margin-bottom:10px">${chips}</div>
    <svg class="wchart" viewBox="0 0 ${W} ${H}" width="100%">
      ${grid}${dots}
      <defs><linearGradient id="wlg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="var(--g1)"/><stop offset=".55" stop-color="var(--g2)"/><stop offset="1" stop-color="var(--g3)"/></linearGradient></defs>
      <path d="${line}" fill="none" stroke="url(#wlg)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
      <text x="${padL}" y="${H - 4}">${fmtD(from)}</text><text x="${W - padR}" y="${H - 4}" text-anchor="end">oggi</text>
    </svg>
    <div class="hint" style="margin:6px 0 0">Punti: pesate · linea: media degli ultimi 7 giorni</div></div>`;
}

function weightHTML() {
  const today = todayKey();
  const cur = data.weights[today];
  const list = weightEntries().reverse().slice(0, 30);
  return `<div class="card"><h2>Pesata</h2>
      <div class="grid2">
        <div class="field"><label>Data</label><input id="w-date" type="date" value="${today}" max="${today}"></div>
        <div class="field"><label>Peso (kg)</label><input id="w-kg" type="number" inputmode="decimal" step="0.1" placeholder="es. 72,4" value="${cur != null ? cur : ''}"></div>
      </div>
      <button class="btn primary block" data-act="save-weight">Salva peso</button>
    </div>
    ${bmiCardHTML()}
    ${weightChartHTML()}
    ${list.length ? `<div class="section-title">Storico</div><div class="list">${list.map(([d, kg], i) => {
      const prev = list[i + 1];
      const diff = prev ? kg - prev[1] : null;
      return `<button class="item" data-w="${d}"><div class="main"><div class="name">${fmt1(kg)} kg</div>
        <div class="meta">${esc(parseKey(d).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))}</div></div>
        <div class="kcal">${diff == null ? '' : (diff >= 0 ? '+' : '') + fmt1(diff)}</div></button>`;
    }).join('')}</div>` : ''}`;
}
async function saveWeightFromForm() {
  const d = $('#w-date').value || todayKey();
  const kg = num($('#w-kg').value);
  if (!(kg > 20 && kg < 400)) { toast('Inserisci il peso in kg'); return; }
  data.weights[d] = r1(kg);
  await save(); render(); toast('Peso salvato');
}
function openWeightSheet(d) {
  const kg = data.weights[d];
  openSheet(`<h2>${esc(parseKey(d).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }))}</h2>
    <div class="field"><label>Peso (kg)</label><input id="ws-kg" type="number" inputmode="decimal" step="0.1" value="${kg}"></div>
    <button class="btn primary block" id="ws-save">Salva</button>
    <div class="row-btns"><button class="btn danger" id="ws-del">Elimina</button></div>`, (sheet) => {
    sheet.querySelector('#ws-save').onclick = async () => {
      const v = num(sheet.querySelector('#ws-kg').value);
      if (!(v > 20 && v < 400)) { toast('Inserisci il peso in kg'); return; }
      data.weights[d] = r1(v); await save(); closeSheet(); render();
    };
    sheet.querySelector('#ws-del').onclick = async () => { delete data.weights[d]; await save(); closeSheet(); render(); toast('Pesata eliminata'); };
  });
}

// ---------- Backup ----------
async function exportBackup() {
  const json = JSON.stringify({ app: 'calorie', version: 1, exportedAt: new Date().toISOString(), data }, null, 1);
  const name = `calorie-backup-${todayKey()}.json`;
  if (NATIVE) {
    try {
      const r = await Filesystem.writeFile({ path: name, data: json, directory: Directory.Cache, encoding: Encoding.UTF8 });
      await Share.share({ title: 'Backup Calorie', url: r.uri, dialogTitle: 'Salva o invia il backup' });
    } catch (e) { if (!/cancel/i.test(String(e?.message))) toast('Esportazione non riuscita'); }
  } else {
    const file = new File([json], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'Backup Calorie' }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    a.download = name; a.click();
  }
}
async function importBackup(file) {
  if (!file) return;
  try {
    const j = JSON.parse(await file.text());
    const d = j.data || j;
    if (!d.log || !d.targets) throw new Error('formato');
    if (!confirm('Sostituire i dati attuali con quelli del backup?')) return;
    data = { targets: d.targets, custom: d.custom || [], log: d.log || {}, recent: d.recent || [],
      templates: d.templates || [], weights: d.weights || {}, height: d.height || null, checks: d.checks || {} };
    await save(); render(); toast('Backup importato');
  } catch (e) { toast('File di backup non valido'); }
}

// ---------- Avvio ----------
async function init() {
  await load();
  document.querySelectorAll('#tabbar button').forEach((b) => {
    b.onclick = () => {
      if (ui.picking || ui.tab === 'ricetta') { ui.picking = false; ui.recipe = null; }
      if (b.dataset.tab === 'aggiungi' && ui.tab !== 'aggiungi') ui.meal = null;
      setTab(b.dataset.tab);
    };
  });
  if (NATIVE) {
    App.addListener('backButton', () => {
      if (ui.sheet) closeSheet();
      else if (ui.tab === 'aggiungi' && ui.picking) { ui.picking = false; setTab('ricetta'); }
      else if (ui.tab === 'ricetta') leaveRecipe();
      else if (ui.tab !== 'diario') setTab('diario');
      else App.exitApp();
    });
    App.addListener('resume', () => { if (ui.tab === 'diario') render(); });
  }
  setTab('diario');
  if (!NATIVE && 'serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').then((reg) => {
      reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch(() => {});
    // quando arriva una nuova versione, ricarica una volta da sola
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
  }
  // chiede al browser di non cancellare i dati salvati
  if (!NATIVE && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}
init();
