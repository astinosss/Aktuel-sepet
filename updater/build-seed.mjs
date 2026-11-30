// seed.txt -> docs/aktuel.json + uygulamanın içine gömülü seed.js
// Uygulama ilk açılışta (internet yoksa) bu veriyle başlar.
import fs from 'node:fs';
import { categorize, idFor, parsePrice, MARKET_LIST, marketInfo } from './lib.mjs';

const now = new Date().toISOString();
const items = fs.readFileSync(new URL('./seed.txt', import.meta.url), 'utf8')
  .split('\n').filter((l) => l.trim() && !l.startsWith('#'))
  .map((l) => {
    const [market, label, name, price] = l.split('|').map((s) => s.trim());
    return { id: idFor(market, name), market, name, price: parsePrice(price), label, category: categorize(name), source: 'seed' };
  });
const markets = {};
for (const { id } of MARKET_LIST) {
  const count = items.filter((i) => i.market === id).length;
  // Başlangıç verisi olmayan marketler ilk otomatik güncellemede dolar
  markets[id] = count ? { updatedAt: now, count, stale: false, sources: [{ kind: 'başlangıç', url: 'seed' }] } : { updatedAt: null, count: 0, stale: true, sources: [] };
}
const data = { updatedAt: now, marketInfo: marketInfo(), markets, items };
fs.mkdirSync('docs', { recursive: true });
fs.writeFileSync('docs/aktuel.json', JSON.stringify(data));
fs.writeFileSync('app/src/main/assets/www/seed.js', 'window.SEED=' + JSON.stringify(data) + ';\n');
console.log(items.length, 'ürün; kategoriler:', Object.entries(items.reduce((a, i) => ((a[i.category] = (a[i.category] || 0) + 1), a), {})));
