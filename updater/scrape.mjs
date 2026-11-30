// Aktüel ürün fiyatlarını toplar ve docs/aktuel.json dosyasını günceller.
// Kullanım: node updater/scrape.mjs [--out docs/aktuel.json]
// Kaynak sırası: 1) marketin kendi web sayfası  2) son 8 günün haber/katalog yazıları
// Bir market için yeterli ürün bulunamazsa önceki verisi korunur (uygulama boş kalmaz).

import fs from 'node:fs';
import path from 'node:path';
import { MARKETS, MARKET_LIST, marketInfo, htmlToLines, extractPriceList, extractFromSegments, categorize, idFor, norm, decode } from './lib.mjs';

const OUT = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : 'docs/aktuel.json';
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36 AktuelSepetBot/1.0';
const MIN_ITEMS = 8;          // bir market için kabul edilecek en az ürün
const MAX_AGE_DAYS = 8;       // haber yazısı en fazla kaç günlük olabilir
const KEEP_OLD_DAYS = 10;     // yenisi bulunamazsa eski veri kaç gün tutulur

const OFFICIAL = Object.fromEntries(MARKET_LIST.map((m) => [m.id, m.official || []]));
const NEWS_QUERIES = Object.fromEntries(MARKET_LIST.map((m) => [m.id, m.queries || [m.name + ' aktüel katalog fiyat listesi']]));
// Başlık başka bir marketi de anıyorsa (ör. "BİM, A101, ŞOK karşılaştırma") o yazı atlanır; ürünler yanlış markete yazılmasın.
const otherMarketMentioned = (t, id) => MARKET_LIST.some((m) => m.id !== id && m.words.some((w) => t.includes(w)));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url) {
  const res = await fetch(url, {
    headers: { 'user-agent': UA, 'accept-language': 'tr-TR,tr;q=0.9', accept: 'text/html,application/xhtml+xml,application/rss+xml,*/*' },
    redirect: 'follow',
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
}

// Haber sitelerinin "son haberler" haritaları (sitemap). Bir kez indirilir, her market için süzülür.
const SITEMAPS = ['https://www.sabah.com.tr/sitemap/news.xml', 'https://www.yeniasir.com.tr/sitemap/news.xml', 'https://www.haberturk.com/sitemap_google_news.xml'];
let sitemapCache = null;
async function sitemapEntries() {
  if (sitemapCache) return sitemapCache;
  sitemapCache = [];
  for (const sm of SITEMAPS) {
    try {
      const xml = await get(sm);
      for (const u of xml.split('<url>').slice(1)) {
        const loc = decode((u.match(/<loc>([\s\S]*?)<\/loc>/) || [])[1] || '').trim();
        const title = decode(((u.match(/<news:title>([\s\S]*?)<\/news:title>/) || [])[1] || '').replace(/<!\[CDATA\[|\]\]>/g, '')).trim();
        const date = new Date((u.match(/<news:publication_date>([\s\S]*?)<\/news:publication_date>/) || u.match(/<lastmod>([\s\S]*?)<\/lastmod>/) || [])[1] || 0);
        if (loc) sitemapCache.push({ link: loc, title, date });
      }
      if (process.env.DEBUG) console.log('  sitemap', sm, sitemapCache.length);
    } catch (e) { console.warn('  sitemap hata', sm, e.message); }
  }
  return sitemapCache;
}
const ascii = (w) => w.toLocaleLowerCase('tr').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ç/g, 'c').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const slugHit = (url, words) => words.some((w) => { const s = ascii(w); return s && new RegExp('[/-]' + s + '[-/.]').test(url.toLowerCase()); });

async function newsArticles(market) {
  const found = new Map();
  // Haber haritalarından adayları ekle
  for (const e of await sitemapEntries()) {
    if (Date.now() - e.date > MAX_AGE_DAYS * 864e5) continue;
    const t = (e.title || '').toLocaleLowerCase('tr');
    const hit = slugHit(e.link, MARKETS[market].words) || MARKETS[market].words.some((w) => t.includes(w));
    if (!hit) continue;
    if (otherMarketMentioned(t, market) || MARKET_LIST.some((m) => m.id !== market && slugHit(e.link, m.words))) continue;
    if (!/aktuel|katalog|indirim|brosur|afis|firsat/.test(e.link.toLowerCase())) continue;
    found.set(e.link, e);
  }
  for (const q of NEWS_QUERIES[market]) {
    const rss = `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=RSS&mkt=tr-TR`;
    try {
      const xml = await get(rss);
      const parts = xml.split('<item>').slice(1);
      if (process.env.DEBUG) console.log('  rss', q, 'uzunluk', xml.length, 'haber', parts.length, parts.slice(0, 3).map((p) => ((p.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '').slice(0, 70) + ' @ ' + ((p.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || '')).join(' || '), xml.slice(0, 120).replace(/\s+/g, ' '));
      for (const item of parts) {
        const title = decode((item.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '').replace(/<!\[CDATA\[|\]\]>/g, '');
        let link = decode((item.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '');
        const u = link.match(/[?&]url=([^&]+)/);
        if (u) link = decodeURIComponent(u[1]);
        const date = new Date((item.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || 0);
        const t = title.toLocaleLowerCase('tr');
        if (!MARKETS[market].words.some((w) => t.includes(w))) continue;
        if (otherMarketMentioned(t, market)) continue;
        if (Date.now() - date > MAX_AGE_DAYS * 864e5) continue;
        if (!found.has(link)) found.set(link, { link, title, date });
      }
    } catch (e) { console.warn('  rss hata', market, e.message); }
    await sleep(800);
  }
  return [...found.values()].sort((a, b) => b.date - a.date).slice(0, 5);
}

function labelFromTitle(title) {
  const m = title.match(/(\d{1,2}(?:\s*[-–]\s*\d{1,2})?\s+(?:Ocak|Şubat|Mart|Nisan|Mayıs|Haziran|Temmuz|Ağustos|Eylül|Ekim|Kasım|Aralık)(?:\s*[-–]\s*\d{1,2}\s+(?:Ocak|Şubat|Mart|Nisan|Mayıs|Haziran|Temmuz|Ağustos|Eylül|Ekim|Kasım|Aralık))?)/i);
  return m ? m[1].replace(/\s+/g, ' ') : '';
}

async function scrapeMarket(market) {
  const items = new Map();
  const sources = [];
  const add = (list, src, label) => {
    for (const it of list) {
      const k = norm(it.name);
      if (items.has(k)) continue;
      items.set(k, {
        id: idFor(market, it.name), market, name: it.name, price: it.price,
        ...(it.oldPrice ? { oldPrice: it.oldPrice } : {}),
        label: it.label || label || '', category: categorize(it.name), source: src,
      });
    }
  };
  for (const url of OFFICIAL[market]) {
    try {
      const list = extractFromSegments(htmlToLines(await get(url)), { pick: market === 'BIM' ? 'first' : 'last' });
      sources.push({ url, count: list.length, kind: 'resmi' });
      if (list.length >= 3) add(list, url, 'Bu hafta');
    } catch (e) { sources.push({ url, count: 0, error: e.message, kind: 'resmi' }); }
    await sleep(1000);
  }
  if (items.size < 40) {
    for (const a of await newsArticles(market)) {
      try {
        const list = extractPriceList(htmlToLines(await get(a.link)));
        sources.push({ url: a.link, title: a.title, count: list.length, kind: 'haber' });
        if (list.length >= 5) add(list, a.link, labelFromTitle(a.title));
      } catch (e) { sources.push({ url: a.link, count: 0, error: e.message, kind: 'haber' }); }
      await sleep(1000);
      if (items.size >= 250) break;
    }
  }
  return { items: [...items.values()], sources };
}

async function main() {
  let prev = { items: [], markets: {} };
  try { prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch {}
  const now = new Date().toISOString();
  const result = { updatedAt: now, marketInfo: marketInfo(), markets: {}, items: [] };
  for (const m of Object.keys(MARKETS)) {
    console.log('→', MARKETS[m].name);
    let r = { items: [], sources: [] };
    try { r = await scrapeMarket(m); } catch (e) { console.warn('  hata', e.message); }
    const old = prev.items.filter((i) => i.market === m);
    const oldAt = prev.markets?.[m]?.updatedAt;
    if (r.items.length >= MIN_ITEMS) {
      result.items.push(...r.items);
      result.markets[m] = { updatedAt: now, count: r.items.length, stale: false, sources: r.sources };
    } else if (old.length && oldAt && Date.now() - new Date(oldAt) < KEEP_OLD_DAYS * 864e5) {
      result.items.push(...old);
      result.markets[m] = { ...prev.markets[m], stale: true, lastTry: now, sources: r.sources };
    } else {
      result.markets[m] = { updatedAt: oldAt || null, count: 0, stale: true, lastTry: now, sources: r.sources };
    }
    console.log(`  ${result.markets[m].count ?? 0} ürün${result.markets[m].stale ? ' (eski veri)' : ''}`);
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(result, null, 0));
  console.log('Yazıldı:', OUT, result.items.length, 'ürün');
}

main().catch((e) => { console.error(e); process.exit(1); });
