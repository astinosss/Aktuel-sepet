// Geçici test: hangi haber arama kaynakları bulut makinesinden çalışıyor?
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const q = encodeURIComponent('BİM aktüel kataloğu');
const urls = {
  bingSearchRss: `https://www.bing.com/search?q=${q}&format=rss&setlang=tr`,
  bingNewsRss2: `https://www.bing.com/news/search?q=${q}&format=RSS&mkt=tr-TR`,
  googleNews: `https://news.google.com/rss/search?q=${q}+when:7d&hl=tr&gl=TR&ceid=TR:tr`,
  ddg: `https://html.duckduckgo.com/html/?q=${q}&df=w`,
  habergazetesiTag: 'https://www.habergazetesi.com.tr/arama?q=bim+aktuel',
  yeniasirSitemap: 'https://www.yeniasir.com.tr/sitemap/news.xml',
  sabahNewsSitemap: 'https://www.sabah.com.tr/sitemap/news.xml',
  milliyetNews: 'https://www.milliyet.com.tr/sitemaps/news.xml',
  haberturkNews: 'https://www.haberturk.com/sitemap_google_news.xml',
  aktuelUrunlerCom: 'https://aktuel-urunler.com/',
  cnnturkNews: 'https://www.cnnturk.com/sitemaps/news.xml',
};
for (const [k, u] of Object.entries(urls)) {
  try {
    const r = await fetch(u, { headers: { 'user-agent': UA, 'accept-language': 'tr-TR' }, signal: AbortSignal.timeout(20000) });
    const t = await r.text();
    const items = (t.match(/<item>|<url>|result__a/g) || []).length;
    const bim = (t.match(/bim|BİM/gi) || []).length;
    console.log(k, r.status, 'boy', t.length, 'öğe', items, 'bim', bim, '|', t.slice(0, 150).replace(/\s+/g, ' '));
    const links = [...t.matchAll(/<link>([^<]+)<\/link>|<loc>([^<]+)<\/loc>|class="result__a" href="([^"]+)"/g)].map((m) => m[1] || m[2] || m[3]).filter((x) => /bim|aktuel/i.test(x)).slice(0, 3);
    if (links.length) console.log('   örnek:', links.join(' , '));
  } catch (e) { console.log(k, 'HATA', e.message); }
}
