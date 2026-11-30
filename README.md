# Aktüel Sepet

63 market ve mağaza zincirinin (BİM, A101, ŞOK, Tarım Kredi, Migros, CarrefourSA, Metro, Hakmar, File, Macrocenter, Gratis, Rossmann, IKEA, Koçtaş ve daha fazlası) haftalık aktüel ürünlerini ve fiyatlarını otomatik toplayan, kullanıcının sepet kurup bütçe planladığı Android uygulaması.

## Nasıl çalışıyor?

```
 [GitHub Actions, her 6 saatte bir]          [GitHub Pages]              [Telefon]
 updater/scrape.mjs  ──►  docs/aktuel.json  ──►  https://KULLANICI.github.io/REPO/aktuel.json  ──►  Aktüel Sepet uygulaması
  1) marketlerin kendi sayfaları                                                    - ürün listesi, arama, filtre
  2) son 8 günün katalog haberleri (yedek)                                          - sepet, bütçe, "aldım" işaretleri
                                                                                    - WhatsApp'a liste paylaşma
```

- **Sunucu gerekmez, ücretsizdir.** Toplama işini GitHub'ın bulut makineleri yapar, listeyi GitHub Pages yayınlar.
- Bir marketin sitesi değişir de ürün bulunamazsa o marketin **önceki listesi 10 güne kadar korunur**, uygulama boş kalmaz.
- Uygulamanın içinde bir başlangıç listesi gömülüdür, ilk açılışta internet olmasa da dolu gelir.
- Sepetteki bir ürünün fiyatı değişirse uygulama bunu “Fiyat değişti: eski → yeni” diye gösterir.

## Market ekleme / çıkarma

Marketler `updater/markets.json` dosyasında. Yeni bir market için oraya bir satır ekleyin:

```json
{ "id": "YENI", "name": "Yeni Market", "type": "market", "color": "#C0392B", "words": ["yeni market"],
  "queries": ["Yeni Market aktüel katalog fiyat"], "official": [] }
```

- `type`: `market`, `kozmetik` veya `ev` (Marketlerim ekranındaki grup).
- `words`: haber başlığında geçmesi gereken kelimeler (küçük harfle). Başlık başka bir marketi de anıyorsa yazı atlanır.
- `queries`: haber aramasında kullanılacak cümleler.
- `official`: marketin kendi aktüel sayfası varsa adresi (yoksa boş bırakın).

Uygulama market adını ve rengini fiyat listesinden okur; **yeni market için uygulamayı güncellemek gerekmez**. Kullanıcılar “Marketlerim” düğmesinden yalnızca yakınlarındaki marketleri seçebilir.

BİM, A101, ŞOK ve Tarım Kredi için uygulamanın içinde başlangıç fiyatları var. Kipa ayrıca yok: 2017'den beri Migros'a ait, aktüelleri Migros altında görünür. 63 mağazanın taranması her çalıştırmada 10-15 dakika sürer. Diğer marketlerin ürünleri ilk “Fiyatları güncelle” çalışmasından sonra gelir. Bu marketler için ürün ürün fiyat yazan haber daha az olduğundan liste daha kısa olabilir.

## Klasörler

| Yol | Ne işe yarar |
|---|---|
| `app/` | Android projesi (Java, WebView kabuğu, minSdk 26, **targetSdk 36**: Google Play'in 2026 şartı) |
| `app/src/main/assets/www/` | Uygulama arayüzü (HTML/CSS/JS): ürünler, sepet, bütçe |
| `updater/` | Fiyat toplayıcı (Node.js, bağımlılık yok) |
| `docs/` | GitHub Pages: `aktuel.json`, tanıtım sayfası, **gizlilik politikası** |
| `store/` | Play Store görselleri: 512 ikon, 1024×500 öne çıkan görsel, 3 ekran görüntüsü |
| `.github/workflows/` | Otomatik fiyat güncelleme, anahtar oluşturma, AAB/APK derleme |

## Kurulum: bilgisayara Android Studio kurmadan (tavsiye edilen)

1. **GitHub'da yeni bir depo açın** (ör. `aktuel-sepet`). GitHub Pages ücretsiz hesapta yalnızca **Public** depoda çalışır. Bu klasörün içindekilerin tamamını yükleyin (“uploading an existing file” ile sürükle-bırak olur).
2. **Settings → Actions → General → Workflow permissions** bölümünde **Read and write permissions** seçip kaydedin.
3. **Settings → Pages** bölümünde Source: *Deploy from a branch*, Branch: `main`, klasör: `/docs` seçip kaydedin.
4. **Actions → “Fiyatları güncelle” → Run workflow.** Birkaç dakika sonra `https://KULLANICI.github.io/aktuel-sepet/aktuel.json` adresinde liste görünür. Sonra her 6 saatte bir kendiliğinden çalışır.
5. **Actions → “İmza anahtarı oluştur (bir kez)” → Run workflow.** Bir şifre ve adınızı girin. Bitince “imza-anahtari-INDIR-VE-SAKLA” dosyasını indirin.
   - `upload.jks` dosyasını ve şifreyi **güvenli bir yerde saklayın** (kaybederseniz Google'dan sıfırlama istemek gerekir).
   - **Settings → Secrets and variables → Actions → New repository secret** ile şunları ekleyin: `KEYSTORE_BASE64` (KEYSTORE_BASE64.txt içeriği), `KEYSTORE_PASSWORD`, `KEY_ALIAS` (= `upload`), `KEY_PASSWORD`.
6. **Actions → “Uygulamayı derle” → Run workflow.** Bitince çıkan dosyada:
   - `app-release.aab` → **Google Play'e yüklenecek dosya**
   - `app-release.apk` → telefona doğrudan kurup denemek için

Anahtar eklemeden 6. adımı çalıştırırsanız yalnızca deneme amaçlı `app-debug.apk` çıkar.

## Android Studio ile (isteğe bağlı)

Klasörü Android Studio'da açın → *Build → Generate Signed App Bundle / APK*. `app/src/main/assets/www/config.js` içindeki `__OWNER__` ve `__REPO__` yerlerine GitHub kullanıcı adınızı ve depo adını yazmayı unutmayın (Actions bunu kendisi yapıyor).

## Google Play'e yükleme kontrol listesi

- [ ] `app/build.gradle` içindeki `applicationId 'com.aktuelsepet.app'` değerini kendinize göre değiştirin (ör. `com.adiniz.aktuelsepet`). **Play'e ilk yüklemeden sonra değişmez.**
- [ ] `docs/gizlilik.html` içindeki `ORNEK@EPOSTA.COM` yerine e-postanızı yazın. Gizlilik politikası adresi: `https://KULLANICI.github.io/aktuel-sepet/gizlilik.html`
- [ ] Play Console geliştirici hesabı (tek seferlik 25 $).
- [ ] **Yeni kişisel hesaplarda** üretime çıkmadan önce **en az 12 test kullanıcısıyla 14 gün kapalı test** şartı var. Aileden ve arkadaşlardan test kullanıcısı toplayın.
- [ ] Mağaza girişi: `store/` klasöründeki ikon, öne çıkan görsel ve ekran görüntüleri.
- [ ] **Veri güvenliği** formu: “Kullanıcı verisi toplanmıyor ve paylaşılmıyor”.
- [ ] İçerik derecelendirme anketi, hedef kitle (18+ veya genel), reklam yok.
- [ ] Her yeni sürümde `versionCode` otomatik artar (Actions çalıştırma numarası).

### Önerilen mağaza metni

**Kısa açıklama (80 karakter):** Haftanın aktüel ürünleri tek listede. Sepetini kur, bütçeni evden planla.

**Uzun açıklama:**
Aktüel Sepet; BİM, A101, ŞOK, Tarım Kredi, Migros, CarrefourSA, Hakmar, File ve daha birçok marketin haftalık aktüel ve indirimli ürünlerini güncel fiyatlarıyla tek bir listede toplar.
• Yakınınızdaki marketleri seçin; ürünleri markete ve kategoriye göre süzün, adına göre arayın, ucuzdan pahalıya sıralayın.
• Almak istediklerinizi sepete ekleyin; toplam tutar anında hesaplansın.
• Bütçenizi yazın; ne kadar kaldığını ya da ne kadar aştığınızı görün.
• Sepetiniz market market ayrılır, alışverişte aldıklarınızı tek dokunuşla işaretleyin.
• Ekmek, sebze gibi aktüelde olmayan ürünleri elle ekleyin.
• Listenizi WhatsApp ile ailenize gönderin.
Hesap açmanız gerekmez, reklam yoktur, verileriniz yalnızca telefonunuzda kalır.
Aktüel Sepet bağımsız bir uygulamadır; adı geçen marketlerin hiçbiriyle resmi bir bağlantısı yoktur. Stoklar sınırlıdır, kasadaki fiyat esastır.

## Dikkat edilmesi gerekenler

- **Marka ve logo:** Uygulamada market logoları kullanılmıyor, yalnızca adları ve renkli bir nokta var. Play'in “taklit/yanıltma” kuralı nedeniyle mağaza görsellerine market logosu koymayın, uygulama adında market adı kullanmayın.
- **Site kuralları:** Toplayıcı her market sitesine 6 saatte bir, birkaç istek gönderir ve kendini `AktuelSepetBot` olarak tanıtır. Bir market itiraz ederse `updater/scrape.mjs` içindeki `OFFICIAL` listesinden o adresi çıkarmanız yeterli, haber kaynakları çalışmaya devam eder.
- **Doğruluk:** Otomatik toplanan veride hatalı satır çıkabilir. Actions sekmesindeki her çalıştırmada market başına kaç ürün bulunduğu yazar. `updater/lib.mjs` içindeki ayrıştırıcı ve kategori kuralları kolayca düzenlenebilir.
- **Elle düzeltme:** `docs/aktuel.json` dosyasını GitHub üzerinden düzenleyip kaydederseniz uygulamalar bir sonraki yenilemede yeni fiyatı görür.

## Geliştirme

```bash
node updater/scrape.mjs --out docs/aktuel.json   # fiyatları topla (internet gerekir)
node updater/build-seed.mjs                       # updater/seed.txt -> başlangıç verisi
# Arayüzü denemek için app/src/main/assets/www/index.html dosyasını tarayıcıda açın
```
