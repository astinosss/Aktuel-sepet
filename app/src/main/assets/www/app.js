{
'use strict';
// Market adları ve renkleri fiyat listesinden (data.marketInfo) gelir; yeni market eklemek için uygulama güncellemesi gerekmez.
const BASE_MK = {
  BIM: { name: 'BİM', color: '#D3202F' },
  A101: { name: 'A101', color: '#0090D4' },
  SOK: { name: 'ŞOK', color: '#E8B600' },
  TK: { name: 'Tarım Kredi', color: '#2E8B3E' },
};
const OTHER = { name: 'Diğer / Pazar', color: '#7a7a7a' };
let MK = {};
const safeColor = (c) => (/^#[0-9a-f]{3,8}$/i.test(String(c)) ? c : '#7a7a7a');
function buildMarkets() {
  MK = {};
  const info = (data && data.marketInfo) || {};
  for (const [k, v] of Object.entries({ ...BASE_MK, ...info })) MK[k] = { name: String(v.name || k), color: safeColor(v.color), type: ['market', 'kozmetik', 'ev'].includes(v.type) ? v.type : 'market' };
  for (const i of data.items) if (!MK[i.market]) MK[i.market] = { name: i.market, color: '#7a7a7a' };
  for (const b of Object.values(basket)) if (!MK[b.market] && b.market !== 'OTHER') MK[b.market] = { name: b.market, color: '#7a7a7a' };
  MK.OTHER = OTHER;
}
const mk = (k) => MK[k] || OTHER;
const CATS = ['Gıda', 'Temizlik', 'Kişisel Bakım', 'Ev & Mutfak', 'Giyim & Tekstil', 'Elektronik', 'Oyuncak & Kırtasiye', 'Evcil Hayvan', 'Diğer'];
const PAGE = 80;
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 2 });
const money = (n) => fmt.format(Math.round((+n || 0) * 100) / 100);
const lower = (s) => String(s).toLocaleLowerCase('tr');
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

// ---- durum ----
let data = store.get('data', null) || window.SEED || { items: [], markets: {} };
let basket = store.get('basket', {});      // id -> {id,name,market,price,unit?,qty,done,custom,changed}
let budget = store.get('budget', 0);
let hidden = new Set(store.get('hiddenMarkets', []));   // kullanıcının görmek istemediği marketler
const ui = { tab: 'products', market: 'ALL', cat: 'ALL', q: '', sort: 'rel', shown: PAGE };
const native = window.Android || null;

const save = () => { store.set('basket', basket); store.set('budget', budget); };
const basketList = () => Object.values(basket);
const totalOf = (list) => list.reduce((a, b) => a + b.price * b.qty, 0);

// ---- veri ----
function setData(d, fromNet) {
  if (!d || !Array.isArray(d.items) || !d.items.length) return false;
  data = d;
  store.set('data', d);
  buildMarkets();
  // sepetteki ürünlerin fiyatı değiştiyse güncelle ve işaretle
  const byId = new Map(d.items.map((i) => [i.id, i]));
  let changed = 0;
  for (const b of basketList()) {
    const n = byId.get(b.id);
    if (n && !b.custom && !b.manual && n.price !== b.price) { b.changed = b.price; b.price = n.price; changed++; }
  }
  if (changed) { save(); toast(changed + ' üründe fiyat değişti'); }
  else if (fromNet) toast('Fiyatlar güncellendi');
  renderAll();
  return true;
}
function refresh() {
  const url = window.APP_CONFIG && window.APP_CONFIG.DATA_URL;
  if (!url || url.includes('__OWNER__')) { renderUpdated(); return; }
  $('#refresh').classList.add('spin');
  const u = url + (url.includes('?') ? '&' : '?') + 't=' + Date.now();
  if (native && native.fetchData) native.fetchData(u);
  else fetch(u).then((r) => r.text()).then((t) => window.onNativeData(t, true)).catch(() => window.onNativeData('', false));
}
window.onNativeData = (text, ok) => {
  $('#refresh').classList.remove('spin');
  let d = null;
  if (ok) { try { d = JSON.parse(text); } catch {} }
  if (!d || !setData(d, true)) toast('İnternet yok — son kayıtlı fiyatlar gösteriliyor');
};

function renderUpdated() {
  const t = data.updatedAt ? new Date(data.updatedAt) : null;
  $('#updated').textContent = t ? 'Güncelleme: ' + t.toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) + ' · ' + data.items.length + ' ürün' : 'Fiyat listesi yok';
}

// ---- ürün listesi ----
function filtered() {
  const words = lower(ui.q).split(/\s+/).filter(Boolean);
  let list = data.items.filter((i) =>
    (ui.market === 'ALL' ? !hidden.has(i.market) : i.market === ui.market) &&
    (ui.cat === 'ALL' || i.category === ui.cat) &&
    words.every((w) => lower(i.name).includes(w)));
  if (ui.sort === 'asc') list = list.slice().sort((a, b) => a.price - b.price);
  else if (ui.sort === 'desc') list = list.slice().sort((a, b) => b.price - a.price);
  else if (ui.sort === 'name') list = list.slice().sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  else list = list.slice().sort((a, b) => (a.category === 'Gıda' ? 0 : 1) - (b.category === 'Gıda' ? 0 : 1));
  return list;
}
function renderChips() {
  const counts = {};
  for (const i of data.items) counts[i.market] = (counts[i.market] || 0) + 1;
  const shown = Object.keys(MK).filter((k) => counts[k] && !hidden.has(k));
  if (ui.market !== 'ALL' && !shown.includes(ui.market)) ui.market = 'ALL';
  const hiddenN = Object.keys(counts).filter((k) => hidden.has(k)).length;
  $('#marketChips').innerHTML = [['ALL', 'Tümü', ''], ...shown.map((k) => [k, MK[k].name, MK[k].color])]
    .map(([k, n, c]) => `<button class="chip${ui.market === k ? ' on' : ''}" data-market="${esc(k)}">${c ? `<i style="background:${c}"></i>` : ''}${esc(n)}</button>`).join('')
    + `<button class="chip edit" id="pickMarkets">Marketlerim${hiddenN ? ' (' + (Object.keys(counts).length - hiddenN) + ')' : ''}</button>`;
  const cats = CATS.filter((c) => data.items.some((i) => i.category === c && (ui.market === 'ALL' ? !hidden.has(i.market) : i.market === ui.market)));
  if (ui.cat !== 'ALL' && !cats.includes(ui.cat)) ui.cat = 'ALL';
  $('#catChips').innerHTML = [['ALL', 'Tüm kategoriler'], ...cats.map((c) => [c, c])]
    .map(([k, n]) => `<button class="chip${ui.cat === k ? ' on' : ''}" data-cat="${esc(k)}">${esc(n)}</button>`).join('');
}
function marketsSheet() {
  const counts = {};
  for (const i of data.items) counts[i.market] = (counts[i.market] || 0) + 1;
  const all = Object.keys(MK).filter((k) => k !== 'OTHER' && (counts[k] || (data.markets && data.markets[k])));
  const GROUPS = [['market', 'Marketler'], ['kozmetik', 'Kozmetik ve kişisel bakım'], ['ev', 'Ev, yapı, bebek ve diğer']];
  const row = (k) => `<label class="mrow"><input type="checkbox" name="m" value="${esc(k)}"${hidden.has(k) ? '' : ' checked'}>
    <i style="background:${MK[k].color}"></i><span>${esc(MK[k].name)}</span><small class="muted">${counts[k] ? counts[k] + ' ürün' : 'henüz ürün yok'}</small></label>`;
  // Ürünü olanlar üstte
  const sorted = (list) => list.sort((x, y) => (counts[y] || 0) - (counts[x] || 0));
  openSheet(`<h2>Marketlerim</h2><p class="muted small">Yakınında olan mağazaları seç; listede yalnızca onlar görünür.</p>
  <form id="marketsForm">${GROUPS.map(([t, title]) => {
    const list = sorted(all.filter((k) => (MK[k].type || 'market') === t));
    return list.length ? `<h3 class="mgroup"><span>${esc(title)}</span><button type="button" class="linkbtn" data-group="${t}">Tümü</button></h3><div class="mlist">${list.map(row).join('')}</div>` : '';
  }).join('')}
  <div class="btns sticky"><button type="button" class="ghost" id="allMarkets">Hepsini seç</button><button class="primary">Kaydet</button></div></form>`);
  document.querySelectorAll('[data-group]').forEach((btn) => (btn.onclick = () => {
    const boxes = [...btn.parentElement.nextElementSibling.querySelectorAll('input')];
    const val = !boxes.every((x) => x.checked);
    boxes.forEach((x) => (x.checked = val));
  }));
  $('#allMarkets').onclick = () => document.querySelectorAll('#marketsForm input').forEach((x) => (x.checked = true));
}
function stepHtml(id, qty) {
  return qty
    ? `<span class="step"><button data-dec="${esc(id)}" aria-label="Azalt">−</button><span>${qty}</span><button data-inc="${esc(id)}" aria-label="Artır">+</button></span>`
    : `<button class="add" data-inc="${esc(id)}">Ekle</button>`;
}
function renderList() {
  const list = filtered();
  $('#count').textContent = list.length ? list.length + ' aktüel ürün' : '';
  if (!list.length) { $('#list').innerHTML = `<li class="empty">Aradığın ürün bu haftanın aktüellerinde yok.<br><br><button class="ghost" id="emptyAdd">Kendi listeme elle ekle</button></li>`; $('#more').hidden = true; return; }
  $('#list').innerHTML = list.slice(0, ui.shown).map((i) => {
    const m = mk(i.market);
    const q = basket[i.id]?.qty || 0;
    return `<li class="item"><span class="stripe" style="background:${m.color}"></span>
      <div><h3>${esc(i.name)}</h3><p class="meta"><span class="mk" style="color:${m.color}">${esc(m.name)}</span>${i.label ? `<span>${esc(i.label)}</span>` : ''}<span>${esc(i.category || '')}</span></p></div>
      <div class="right"><span class="price">${i.oldPrice ? `<s>${money(i.oldPrice)}</s>` : ''}${money(i.price)}</span>${stepHtml(i.id, q)}</div></li>`;
  }).join('');
  $('#more').hidden = list.length <= ui.shown;
}

// ---- sepet ----
function addItem(id, delta) {
  let b = basket[id];
  if (!b) {
    const i = data.items.find((x) => x.id === id);
    if (!i) return;
    b = basket[id] = { id, name: i.name, market: MK[i.market] ? i.market : 'OTHER', price: i.price, label: i.label || '', qty: 0, done: false };
  }
  b.qty += delta;
  if (b.qty <= 0) delete basket[id];
  save(); renderAll();
}
function renderBasket() {
  const list = basketList();
  const total = totalOf(list);
  const n = list.reduce((a, b) => a + b.qty, 0);
  $('#badge').hidden = !n; $('#badge').textContent = n;
  $('#total').textContent = money(total);
  if (document.activeElement !== $('#budget')) $('#budget').value = budget || '';
  const over = budget && total > budget;
  const pct = budget ? Math.min(100, (total / budget) * 100) : 0;
  $('#meterFill').style.width = pct + '%';
  $('.meter').classList.toggle('over', !!over);
  $('#remain').textContent = !budget ? 'Bütçeni yaz, ne kadar kaldığını göstereyim.'
    : over ? 'Bütçeyi ' + money(total - budget) + ' aştın' : 'Kalan: ' + money(budget - total);
  const groups = {};
  for (const b of list) { const k = MK[b.market] ? b.market : 'OTHER'; (groups[k] = groups[k] || []).push(b); }
  const order = Object.keys(MK).filter((k) => groups[k]);
  $('#perMarket').innerHTML = order.map((k) => `<span><i style="background:${MK[k].color}"></i>${esc(MK[k].name)} ${money(totalOf(groups[k]))}</span>`).join('');
  $('#clear').hidden = !list.length;
  $('#share').disabled = !list.length;
  if (!list.length) { $('#basket').innerHTML = `<div class="empty">Sepetin boş.<br>“Aktüeller” sekmesinden ürün ekle; toplam ve bütçe burada hesaplanır.</div>`; }
  else $('#basket').innerHTML = order.map((k) => {
    const g = groups[k].sort((a, b) => a.done - b.done);
    const left = g.filter((b) => !b.done).length;
    return `<section class="group"><h2><span><i style="background:${MK[k].color}"></i>${esc(MK[k].name)}</span><span class="muted small">${left ? left + ' ürün alınacak' : 'Hepsi alındı'} · ${money(totalOf(g))}</span></h2>
      ${g.map((b) => `<div class="bitem${b.done ? ' done' : ''}">
        <button class="check" data-done="${esc(b.id)}" aria-label="Alındı olarak işaretle"><b></b></button>
        <div><h3>${esc(b.name)}</h3>
          <button class="unit" data-edit="${esc(b.id)}">Birim ${money(b.price)} · düzenle</button>
          ${b.changed != null ? `<div class="changed">Fiyat değişti: ${money(b.changed)} → ${money(b.price)}</div>` : ''}</div>
        <div class="right"><span class="price">${money(b.price * b.qty)}</span>
          <span class="step"><button data-bdec="${esc(b.id)}" aria-label="Azalt">−</button><span>${b.qty}</span><button data-binc="${esc(b.id)}" aria-label="Artır">+</button></span></div>
      </div>`).join('')}</section>`;
  }).join('');
}
function renderMini() {
  const list = basketList();
  const show = ui.tab === 'products' && list.length;
  $('#mini').hidden = !show;
  if (!show) return;
  const total = totalOf(list);
  const over = budget && total > budget;
  $('#mini').classList.toggle('over', !!over);
  $('#miniText').textContent = list.reduce((a, b) => a + b.qty, 0) + ' ürün · ' + money(total) +
    (budget ? (over ? ' · ' + money(total - budget) + ' fazla' : ' · kalan ' + money(budget - total)) : '');
}
function renderAll() { renderUpdated(); renderChips(); renderList(); renderBasket(); renderMini(); }

function shareText() {
  const list = basketList();
  const lines = ['Alışveriş listem – ' + new Date().toLocaleDateString('tr-TR'), ''];
  for (const k of Object.keys(MK)) {
    const g = list.filter((b) => (MK[b.market] ? b.market : 'OTHER') === k);
    if (!g.length) continue;
    lines.push(MK[k].name + ' (' + money(totalOf(g)) + ')');
    for (const b of g) lines.push('- ' + b.qty + ' x ' + b.name + ' — ' + money(b.price * b.qty));
    lines.push('');
  }
  lines.push('Toplam: ' + money(totalOf(list)) + (budget ? ' / Bütçe: ' + money(budget) : ''));
  lines.push('Aktüel Sepet ile hazırlandı');
  return lines.join('\n');
}
function doShare() {
  const text = shareText();
  if (native && native.share) return native.share(text);
  if (navigator.share) return navigator.share({ text }).catch(() => {});
  navigator.clipboard?.writeText(text).then(() => toast('Liste kopyalandı'), () => toast('Kopyalanamadı'));
}

// ---- pencereler ----
function openSheet(html) { $('#sheetCard').innerHTML = html; $('#sheet').hidden = false; }
function closeSheet() { $('#sheet').hidden = true; $('#sheetCard').innerHTML = ''; }
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 2600); }

function customSheet(prefill = '') {
  openSheet(`<h2>Kendi ürününü ekle</h2>
  <p class="muted small">Aktüelde olmayan ürünleri (ekmek, sebze, pazar alışverişi) de bütçene kat.</p>
  <form id="customForm">
    <label class="field">Ürün adı<input name="name" required maxlength="80" value="${esc(prefill)}" placeholder="Örn. Ekmek"></label>
    <label class="field">Nereden?<select name="market">${Object.keys(MK).filter((k) => k === 'OTHER' || !hidden.has(k)).map((k) => `<option value="${esc(k)}">${esc(MK[k].name)}</option>`).join('')}</select></label>
    <div class="two"><label class="field">Birim fiyat (₺)<input name="price" type="number" inputmode="decimal" min="0" step="0.01" required></label>
    <label class="field">Adet<input name="qty" type="number" inputmode="numeric" min="1" value="1" required></label></div>
    <div class="btns"><button type="button" class="ghost" data-close>Vazgeç</button><button class="primary">Sepete ekle</button></div>
  </form>`);
}
function editSheet(id) {
  const b = basket[id]; if (!b) return;
  openSheet(`<h2>${esc(b.name)}</h2><p class="muted small">Markette fiyat farklıysa buradan düzelt; toplam ona göre hesaplanır.</p>
  <form id="editForm" data-id="${esc(id)}">
    <div class="two"><label class="field">Birim fiyat (₺)<input name="price" type="number" inputmode="decimal" min="0" step="0.01" value="${b.price}" required></label>
    <label class="field">Adet<input name="qty" type="number" inputmode="numeric" min="1" value="${b.qty}" required></label></div>
    <div class="btns"><button type="button" class="ghost danger" data-remove="${esc(id)}">Sepetten çıkar</button><button class="primary">Kaydet</button></div>
  </form>`);
}
function confirmSheet(text, onYes) {
  openSheet(`<h2>Emin misin?</h2><p>${esc(text)}</p><div class="btns"><button class="ghost" data-close>Vazgeç</button><button class="primary danger" id="yes">Evet</button></div>`);
  $('#yes').onclick = () => { closeSheet(); onYes(); };
}
function aboutSheet() {
  const ms = data.markets || {};
  const rows = Object.keys(MK).filter((k) => ms[k] && !hidden.has(k)).map((k) => {
    const m = ms[k];
    const t = m.updatedAt ? new Date(m.updatedAt).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
    return `<li><b>${esc(MK[k].name)}</b>: ${esc(m.count ?? 0)} ürün · ${esc(t)}${m.stale ? (m.count ? ' (son başarılı güncelleme)' : ' (henüz bulunamadı)') : ''}</li>`;
  }).join('');
  openSheet(`<div class="about"><h2>Aktüel Sepet</h2>
  <p>Marketlerin haftalık aktüel ürünlerini ve fiyatlarını tek listede toplar; evden çıkmadan sepetini ve bütçeni planlarsın.</p>
  <h3>Fiyatlar nereden geliyor?</h3>
  <p class="src">Liste her birkaç saatte bir marketlerin web sitelerinden ve yayımlanan katalog haberlerinden otomatik derlenir. Stoklar sınırlıdır; kasadaki fiyat esastır.</p>
  <ul class="src">${rows}</ul>
  <h3>Önemli</h3>
  <p class="src">Bu uygulama bağımsızdır; listelenen marketlerin hiçbiriyle resmi bir bağlantısı yoktur. Sepetin ve bütçen yalnızca bu telefonda saklanır.</p>
  <p class="src">Sürüm ${esc(window.APP_CONFIG?.VERSION || '')}</p>
  <div class="btns"><button class="ghost" data-close>Kapat</button><button class="primary" id="aboutRefresh">Fiyatları yenile</button></div></div>`);
  $('#aboutRefresh').onclick = () => { closeSheet(); refresh(); };
}

function setTab(t) {
  if (t === 'about') { aboutSheet(); return; }
  ui.tab = t;
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  $('#view-products').hidden = t !== 'products';
  $('#view-basket').hidden = t !== 'basket';
  renderMini();
  window.scrollTo(0, 0);
}
// Android geri tuşu: true dönerse uygulama kapanmaz
window.appBack = () => {
  if (!$('#sheet').hidden) { closeSheet(); return true; }
  if (ui.tab !== 'products') { setTab('products'); return true; }
  if (ui.q || ui.market !== 'ALL' || ui.cat !== 'ALL') { ui.q = ''; $('#q').value = ''; ui.market = ui.cat = 'ALL'; ui.shown = PAGE; renderChips(); renderList(); return true; }
  return false;
};

// ---- olaylar ----
document.addEventListener('click', (e) => {
  const t = e.target.closest('button, [data-close]');
  if (!t) return;
  const d = t.dataset;
  if (d.close !== undefined) return closeSheet();
  if (d.market) { ui.market = d.market; ui.cat = 'ALL'; ui.shown = PAGE; renderChips(); renderList(); return; }
  if (d.cat) { ui.cat = d.cat; ui.shown = PAGE; renderChips(); renderList(); return; }
  if (d.inc) return addItem(d.inc, 1);
  if (d.dec) return addItem(d.dec, -1);
  if (d.binc) { basket[d.binc].qty++; save(); return renderAll(); }
  if (d.bdec) { const b = basket[d.bdec]; if (--b.qty <= 0) delete basket[d.bdec]; save(); return renderAll(); }
  if (d.done) { const b = basket[d.done]; b.done = !b.done; save(); return renderBasket(); }
  if (d.edit) return editSheet(d.edit);
  if (d.remove) { delete basket[d.remove]; save(); closeSheet(); return renderAll(); }
  if (d.tab) return setTab(d.tab);
  if (t.id === 'pickMarkets') return marketsSheet();
  if (t.id === 'more') { ui.shown += PAGE; return renderList(); }
  if (t.id === 'refresh') return refresh();
  if (t.id === 'miniGo') return setTab('basket');
  if (t.id === 'addCustom') return customSheet();
  if (t.id === 'emptyAdd') return customSheet(ui.q);
  if (t.id === 'share') return doShare();
  if (t.id === 'clear') return confirmSheet('Sepetteki bütün ürünler silinecek.', () => { basket = {}; save(); renderAll(); });
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target, v = Object.fromEntries(new FormData(f));
  if (f.id === 'marketsForm') {
    const on = new Set(new FormData(f).getAll('m'));
    const all = [...f.querySelectorAll('input[name=m]')].map((x) => x.value);
    if (!on.size) { toast('En az bir market seç'); return; }
    hidden = new Set(all.filter((k) => !on.has(k)));
    store.set('hiddenMarkets', [...hidden]);
    ui.market = 'ALL'; ui.shown = PAGE;
    closeSheet(); renderAll(); return;
  }
  const price = Math.max(0, parseFloat(String(v.price).replace(',', '.')) || 0);
  const qty = Math.max(1, parseInt(v.qty, 10) || 1);
  if (f.id === 'customForm') {
    const id = 'c-' + Date.now().toString(36);
    basket[id] = { id, name: String(v.name).trim().slice(0, 80) || 'Ürün', market: MK[v.market] ? v.market : 'OTHER', price, qty, done: false, custom: true };
    toast('Sepete eklendi');
  } else if (f.id === 'editForm') {
    const b = basket[f.dataset.id];
    if (b) { if (b.price !== price) { b.manual = true; delete b.changed; } b.price = price; b.qty = qty; }
  }
  save(); closeSheet(); renderAll();
});
let qT;
$('#q').addEventListener('input', (e) => { clearTimeout(qT); qT = setTimeout(() => { ui.q = e.target.value; ui.shown = PAGE; renderList(); }, 150); });
$('#sort').addEventListener('change', (e) => { ui.sort = e.target.value; renderList(); });
$('#budget').addEventListener('input', (e) => { budget = Math.max(0, parseFloat(e.target.value) || 0); save(); renderBasket(); });

buildMarkets();
renderAll();
refresh();
}
