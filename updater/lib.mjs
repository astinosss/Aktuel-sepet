// Ortak yardımcılar: HTML -> metin, fiyat ayrıştırma, kategori tahmini.
// Bağımlılık yok (Node 20+).

import fs from 'node:fs';

// Market listesi updater/markets.json dosyasında. Yeni market eklemek için oraya bir satır eklemek yeterli;
// uygulama market adını ve rengini fiyat listesinden okur, güncelleme gerekmez.
export const MARKET_LIST = JSON.parse(fs.readFileSync(new URL('./markets.json', import.meta.url), 'utf8'));
export const MARKETS = Object.fromEntries(MARKET_LIST.map((m) => [m.id, m]));
export const marketInfo = () => Object.fromEntries(MARKET_LIST.map((m) => [m.id, { name: m.name, color: m.color, type: m.type || 'market' }]));

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', times: '×', deg: '°', frac12: '½', reg: '®', trade: '™', copy: '©' };
export function decode(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&([a-z0-9#]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);
}

// HTML'i satırlara böler. Tablo hücreleri " | " ile birleşir.
export function htmlToLines(html) {
  let s = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(td|th)>/gi, ' | ')
    .replace(/<(br|\/p|\/li|\/tr|\/h[1-6]|\/div|\/section|\/article|\/span|\/strong|\/b|\/a)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return decode(s)
    .split('\n')
    .map((l) => l.replace(/[\t  ]+/g, ' ').replace(/(\s*\|\s*)+$/, '').trim())
    .filter(Boolean);
}

export function parsePrice(str) {
  let s = String(str).replace(/\s/g, '').replace(/[₺TL]/gi, '');
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) s = s.replace(/,/g, '');
  else s = s.replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}

const PRICE = String.raw`(\d{1,3}(?:[.,]\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)`;
// "Ürün: 59,50 TL", "Ürün – 59 TL", "Ürün | 59,00 TL", "Ürün 59,90 ₺"
const ITEM_RE = new RegExp(String.raw`([^\n|:–—]{3,110}?)\s*(?:[:–—|]|\s-\s|\.{2,})?\s*(?:₺\s*)?` + PRICE + String.raw`\s*(?:TL|₺|tl)(?![a-zçğıöşü])`, 'g');

const JUNK = /(^paylaş|^anasayfa|kapat$|^ev ve yaşam$|kısaca|bugün|daha (fazla|pahalı|ucuz)|göster|sepete ekle|incele|yaklaşık olarak|fiyat(ı|lar)?$|kampanya|katalo[gğ]|indirim(de|ler)?\b.*\?|^ürün$|^ürünler$|toplam|taksit|kargo|sepete|abone|haber|tıkla|reklam|copyright|tüm hakları|http|www\.|\?$|^ve$|^ile$|^en |başlayan|^\d+$|^[^a-zçğıöşü]*$)/i;

export function cleanName(n) {
  return decode(n)
    .replace(/^(aktüel ürün|ürün|ürün adı)\s*:\s*/i, '')
    .replace(/^[\s\-–—•*·|,.;:]+|[\s\-–—•*·|,.;:]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\*\*/g, '')
    .trim();
}

export function validItem(name, price) {
  if (!name || name.length < 3 || name.length > 110) return false;
  if (!/[a-zçğıöşü]{3}/i.test(name)) return false;
  if (JUNK.test(name)) return false;
  if (!(price >= 1 && price <= 400000)) return false;
  return true;
}

// Haber/katalog metninden "isim - fiyat" çiftleri çıkarır.
export function extractPriceList(lines) {
  const out = [];
  for (let raw of lines) {
    const line = raw.replace(/\s*Fiyat[ıi]\s*:\s*/gi, ': ').replace(/Aktüel ürün\s*:\s*/gi, '\n');
    for (const part of line.split('\n')) {
      ITEM_RE.lastIndex = 0;
      let m;
      while ((m = ITEM_RE.exec(part))) {
        const name = cleanName(m[1]);
        const price = parsePrice(m[2]);
        if (validItem(name, price)) out.push({ name, price });
      }
    }
  }
  return dedupe(out);
}

// Resmi market sayfaları için: metin parçaları arasında fiyat bloklarını bulur.
// "9.990," "00" "₺" gibi bölünmüş fiyatları da tanır. Arka arkaya iki fiyat = eski/yeni fiyat.
export function extractFromSegments(lines, { dateLabel = true, pick = 'last' } = {}) {
  const joined = lines.join(' ¦ ');
  const re = /(\d{1,3}(?:\.\d{3})*|\d+)\s*,\s*(?:¦\s*)?(\d{2})\s*(?:¦\s*)?(?:₺|TL)/g;
  const out = [];
  let last = 0, m, label = '';
  const DATE = /^\d{1,2}(\s*-\s*\d{1,2})?\s+(Ocak|Şubat|Mart|Nisan|Mayıs|Haziran|Temmuz|Ağustos|Eylül|Ekim|Kasım|Aralık)\b.{0,20}$/i;
  while ((m = re.exec(joined))) {
    const before = joined.slice(last, m.index);
    last = re.lastIndex;
    const price = parsePrice(m[1] + ',' + m[2]);
    let segs = before.split('¦').map((s) => s.trim()).filter(Boolean);
    // Sayfa başındaki menü yazıları ilk ürüne karışmasın: son tarih etiketi / "Paylaş" işaretinden sonrasını al
    let cut = -1;
    segs.forEach((x, i) => { if (DATE.test(x) || /^paylaş$/i.test(x)) cut = i; });
    if (dateLabel) for (const x of segs.slice(0, cut + 1)) if (DATE.test(x)) label = x;
    if (cut >= 0) segs = segs.slice(cut + 1);
    const firstItem = out.length === 0;
    const NAV = /^[^\s]+(-[^\s]+)+ ve |\sve (yaşam|aksesuar|kozmetik|bakım|ev)$/i;
    const textSegs = segs.filter((s) => !DATE.test(s) && !NAV.test(s) && /[a-zçğıöşü]{3}/i.test(s) && !JUNK.test(s) && s.length < 120);
    if (!textSegs.length) {
      // İkinci fiyat (indirimli): bir öncekini güncelle
      const prev = out[out.length - 1];
      if (prev && segs.length <= 2 && price < prev.price) { prev.oldPrice = prev.price; prev.price = price; }
      continue;
    }
    // BİM: marka + ürün adı önce, açıklama sonra gelir. Diğerleri: ürün adı fiyata en yakın.
    const chosen = pick === 'first' ? (textSegs[0].length <= 25 && textSegs[1] ? textSegs.slice(0, 2) : textSegs.slice(0, 1)) : textSegs.slice(firstItem ? -1 : -2);
    const name = cleanName(chosen.join(' '));
    if (validItem(name, price)) out.push({ name, price, label });
  }
  return dedupe(out);
}

export function norm(s) {
  return s.toLocaleLowerCase('tr').replace(/[^a-z0-9çğıöşü]+/g, ' ').trim();
}
function dedupe(list) {
  const seen = new Map();
  for (const it of list) {
    const k = norm(it.name);
    if (!seen.has(k)) seen.set(k, it);
  }
  return [...seen.values()];
}

const CATS = [
  ['Temizlik', /(familia|mop\b|deterjan|yumuşatıcı|çamaşır suyu|kapsül|tablet bulaşık|temizleyici|temizlik|kireç|yağ çözücü|cif|domestos|ace\b|tuvalet kağıdı|kağıt havlu|havlu kağıt|peçete|çöp torba|(^|\s)bez\b|sünger|streç|alüminyum folyo|mendil|sıvı sabun|bulaşık deterjan|bulaşık sıvı)/i],
  ['Elektronik', /(masaj|makinesi\b|motosiklet|moped|bisiklet|scooter|sebil|cihaz|tv\b|televizyon|qled|led tv|telefon|tablet|kulaklık|hoparlör|speaker|soundbar|yazıcı|şarj|bluetooth|kamera|mouse|klavye|powerbank|matkap|vidalama|epilasyon|tıraş makinesi|saç kurutma|süpürge|(^|\s)ütü\b|airfry|fritöz|blender|mikser|tost makinesi|kettle|su ısıtıcı|çay makinesi|kahve makinesi|espresso|buzdolabı|çamaşır makinesi|bulaşık makinesi|derin dondurucu|fırın|ısıtıcı|nemlendirici|ampul|ankastre|elektrikli)/i],
  ['Kişisel Bakım', /(şampuan|saç kremi|duş jeli|sabun|deodorant|roll-on|parfüm|krem\b|nemlendirici krem|vaseline|diş macunu|diş fırçası|(^|\s)ped\b|hijyenik|bebek bezi|molfix|prima|tıraş|jilet|kolonya|losyon|makyaj|oje\b|ruj|body mist|tüy dökücü|peeling|yüz temizleme|prezervatif)/i],
  ['Giyim & Tekstil', /(çorap|boxer|külot|atlet|tayt|pijama|triko|hırka|kazak|mont|eşofman|terlik|bot\b|ayakkabı|şal|atkı|bere|eldiven|nevresim|çarşaf|yorgan|battaniye|yastık|alez|havlu|halı|paspas|kilim|perde|yuma[kğ]|örtü|saat)/i],
  ['Oyuncak & Kırtasiye', /(oyuncak|puzzle|bebek\b(?! bezi)|barbie|hot wheels|lego|blok|oyun|kalem|defter|boya kalemi|çizim tableti|domino|satranç|pelüş)/i],
  ['Ev & Mutfak', /(tencere|tava\b|sahan|çaydanlık|demlik|bardak|fincan|kupa\b|tabak|kase\b|kase seti|saklama kab|bıçak|kesim panosu|tepsi|kalıb|sürahi|termos|matara|süzgeç|soyacak|rende|yemek takımı|kavanoz|baharatlık|çatal|servis seti|kek kalıbı)/i],
  ['Gıda', /(quark|börek|çipura|levrek|hamsi|palamut|cupcake|kurabiye|pasta\b|tatlı|baklava|sütlaç|kadayıf|albeni|browni|ek gıda|köfte|süt|yoğurt|ayran|kefir|peynir|kaşar|labne|tereyağı|margarin|yumurta|sucuk|salam|sosis|pastırma|kavurma|döner|tavuk|piliç|kıyma|(^|\s)et\b|dana|kuzu|hindi|balık|somon|ton|ekmek|yufka|milföy|mantı|makarna|pirinç|bulgur|mercimek|nohut|fasulye|barbunya|(^|\s)unu?\b|şeker|tuz|çay|kahve|salep|kakao|çikolata|gofret|bisküvi|kek|kraker|cips|kuruyemiş|fındık|fıstık|badem|ceviz|üzüm|kayısı|incir|hurma|(^|\s)bal\b|reçel|pekmez|tahin|helva|krem|zeytin|yağ|salça|ketçap|mayonez|sos|turşu|konserve|mısır|meyve suyu|içecek|gazoz|maden suyu|(^|\s)su\b|dondurma|puding|pizza|mama|patates|soğan|domates|limon|mandalina|portakal|elma|armut|muz|gevrek|granola|yulaf|baharat|sirke|nar ekşisi|lokum|şekerleme|noodle|çorba|vanilin|kabartma)/i],
  ['Ev & Mutfak', /(dolap|raf\b|kitaplık|ayakkabılık|koltuk|sandalye|masa\b|sepet|organizer|askı|çerçeve|vazo|(^|\s)mum\b|yatak|baza|ağac|süs|ışık\b|led\b|valiz|ütü masası|kurutmalık|duş başlığı|batarya|banyo seti)/i],
];
export function categorize(name) {
  const n = name.toLocaleLowerCase('tr');
  if (/(kedi|köpek)\s*(maması|çorbası|ödül)|mama\b.*(kedi|köpek)/i.test(n)) return 'Evcil Hayvan';
  if (/(bebek|çocuk).*(şampuan|bez|mendil)/i.test(n)) return 'Kişisel Bakım';
  for (const [c, re] of CATS) if (re.test(n)) return c;
  return 'Diğer';
}

export function idFor(market, name) {
  let h = 5381;
  const s = market + '|' + norm(name);
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return market.toLowerCase() + '-' + h.toString(36);
}
