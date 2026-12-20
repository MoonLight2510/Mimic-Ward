# MIMIC WARD — v0.8

Tarayıcıda çalışan, 1–4 kişilik co-op psikolojik korku oyunu.
**Vite + React + TypeScript + Three.js + PeerJS (WebRTC) + Web Audio API.**
Ortam dokuları canvas ile, sesler Web Audio ile üretiliyor. Oyuncu karakterleri gerçek, iskeletli 3D insan modelleri (aşağıda kaynak).

## 1. Kurulum ve localhost

Gereken: Node.js 18+ (projede 22 ile test edildi).

```bash
cd NefesineKadar   # proje klasörü
npm install
npm run dev
```

- Tarayıcıda **http://localhost:5173** adresini aç.
- `npm run dev` komutu `--host` ile çalışıyor, yani aynı Wi-Fi'daki başka bir bilgisayar da terminalde görünen `http://192.168.x.x:5173` adresinden girebilir.
  (Not: Mikrofon/telsiz özelliği güvenlik kuralı yüzünden yalnızca `localhost` ya da `https` üzerinde çalışır.)
- Hızlı test: `http://localhost:5173/?solo=1&bot=1` bot arkadaşla direkt başlatır (`&nointro=1` sinematiği atlar). `?trailer=1` fragmanı oynatır.

Diğer komutlar:

| Komut | Ne yapar |
|---|---|
| `npm run build` | `dist/` klasörüne production derlemesi |
| `npm run preview` | Derlenmiş sürümü yerelde sunar |
| `npm run typecheck` | TypeScript tip kontrolü |

## 2. Co-op nasıl çalışıyor?

- **ODA OLUŞTUR** 5 haneli bir kod üretir. Bu kodu arkadaşlarına gönderirsin, onlar **KODLA KATIL** ile girer.
- Oda sahibi (host) oyunun **otoritesidir**: canavar yapay zekası, görevler, eşyalar ve yere düşme durumları onun tarayıcısında hesaplanır, 15 Hz ile diğerlerine gönderilir.
- Bağlantı **PeerJS / WebRTC** ile doğrudan tarayıcıdan tarayıcıya kurulur. Eşleşme için varsayılan olarak ücretsiz PeerJS cloud sinyal sunucusu kullanılır. Bu yüzden Vercel'de **kendi sunucun olmadan** çalışır.
- Oda sahibi oyundan çıkarsa oturum biter (host-client mimarisi).
- **SOLO / BOT TEST:** Tek başına oynamak için. Bot seni takip eder ve bayılırsan seni kaldırır. Lobide **BOT EKLE** ile online odaya da bot eklenebilir.

### Opsiyonel ortam değişkenleri (`.env.example` dosyasına bak)

| Değişken | Açıklama |
|---|---|
| `VITE_SIGNAL_SERVER` | Kendi PeerJS sunucun, örn. `wss://peer.domainin.com:443/myapp` (`npx peer --port 9000` ile kurulabilir) |
| `VITE_ICE_SERVERS` | TURN sunucuları (JSON dizisi). Farklı ağlarda ya da mobil hatta bağlantı kurulamıyorsa gerekir. |

> Vite'ta env değişkenleri `NEXT_PUBLIC_` ile değil **`VITE_`** önekiyle başlar.

## 3. Vercel'e yükleme ve domain bağlama

**A) GitHub üzerinden (önerilen)**

1. Projeyi bir GitHub reposuna gönder:
   ```bash
   git init && git add . && git commit -m "v0.1"
   git remote add origin https://github.com/<kullanici>/nefesine-kadar.git
   git push -u origin main
   ```
2. vercel.com → **Add New → Project** → repoyu seç. Framework olarak **Vite** otomatik algılanır. `vercel.json` hazır: build komutu `npm run build`, çıktı klasörü `dist`.
3. (Opsiyonel) **Settings → Environment Variables** kısmına `VITE_SIGNAL_SERVER` / `VITE_ICE_SERVERS` ekle. Ekledikten sonra yeniden deploy et.
4. **Deploy**. Birkaç saniye içinde `https://nefesine-kadar.vercel.app` benzeri bir adres alırsın.

**B) CLI ile**

```bash
npm i -g vercel
vercel          # ilk kurulum (önizleme)
vercel --prod   # canlıya al
```

**Özel domain bağlama**

1. Vercel → Proje → **Settings → Domains** → domainini yaz (örn. `nefesinekadar.com`) → **Add**.
2. Domaini Vercel'den aldıysan ayar otomatik yapılır. Başka bir firmadan aldıysan, Vercel'in gösterdiği DNS kayıtlarını o firmanın panelinde ekle:
   - Kök domain için: `A` kaydı → `76.76.21.21`
   - `www` için: `CNAME` kaydı → `cname.vercel-dns.com`
3. SSL sertifikası otomatik gelir. Site HTTPS üzerinden açıldığı için mikrofon/telsiz de çalışır.

## Oynanış (v0.8)

**Hikâye.** 13 Mart 1998 gecesi Çamlıca Sanatoryumu'nda nöbet ekibi, koğuş kapısını içeride hastalar varken dışarıdan kilitleyip kaçtı. Geride kalanlar **Nöbetçi**'ye dönüştü:
- Yüzü dikey olarak yarılıyor.
- Göğsünde kurbanlarının yüzleri var.
- Onların sesleriyle konuşuyor.

Sen o ekiptensin. Her "gece" aynı yatakta uyanıyorsun. Bulduğun notlar kendi el yazınla ve adınla yazılmış. Tek çıkış ana kapı.

**Görev zinciri** (eşyalar her oyunda rastgele kaplara dağıtılır, gizli eşyalar için işaretçi yoktur):
1. **Uyanış:** Koğuşun ortasındaki masadan el fenerini al (herkese bir tane), acil şalteri indir.
2. **Sigortalar:** Batı kanadındaki odalarda 3 sigorta ara. Sigorta kutusuna takınca kazan dairesi açılır.
3. **Jeneratör:** İki bidon benzin bul (biri kazan dairesinde), jeneratöre dök ve çalıştır. Doğu kanadının kapıları açılır.
4. **Kaçış:**
   - Doğu kanadında (Röntgen, Çamaşırhane, Şapel, Müdüriyet) zincir makasını bul.
   - Giriş holündeki ana kapının zincirini kes. Bütün bina duyar.
   - Kapı motoru 25 saniyede açılır. Dayan ve avluya çık.

**Ölüm ve yeniden başlama:**
- Yakalanınca yere düşer, sürünürsün. 30 saniye içinde bir arkadaşın seni kaldırmazsa ölürsün ve arkadaşlarını izlersin.
- Ayakta kimse kalmazsa Nöbetçi hepinizi bitirir (sinematik) ve gece baştan başlar.
- Kaçmak için herkesin hayatta olması gerekmez. İçeride ayakta kimse kalmayınca kaçış sinematiği ve bitiş ekranı gelir. Oda sahibi "YENİ GECE" ile herkesi baştan başlatabilir.

**Mekanikler:**
- **Süreli odalar:** Odada 35 saniyelik bir sayaç işler. Süre dolarsa alarm çalar, ışıklar kızarır ve Nöbetçi gelir. Dışarı çıkınca sayaç yavaşça dolar.
- **Saklanma:** Metal dolaplara girebilirsin. O yaklaşınca nefesini tut (BOŞLUK / 🫁). Nefesin biterse seni duyar. Dolaba girerken görülürsen seni çıkarır.
- **Kurusıkı** (güvenlik odasında): Nöbetçi'yi 15 saniye yere serer. Iskalarsan patlama sesi onu sana getirir.
- **Havalandırmalar:** Duvardaki ızgaralardan sürünerek bağlı olduğu başka odaya geçebilirsin. Nöbetçi sığmaz.
- **Akıl sağlığı:** Karanlıkta ve Nöbetçi'yi gördükçe azalır. Azaldıkça şunlar başlar:
  - Adını fısıldayan sesler ve sahte ayak sesleri
  - Duvarlarda adının yazılı olduğu kanlı yazılar
  - Hayalet Nöbetçi görüntüleri
  - Sahte görev metinleri ve sahte telsiz mesajları
  - Sahte jumpscare'ler

  Sakinleştirici aklını toparlar.
- **Nöbetçi:** Sürekli devriye gezer ve odaları kolaçan eder. Seni görürse kovalar. Arama seslerini, koşmayı, silahı ve jeneratörü duyar.

**Karakterler** (adını oyuncu kendisi girer):

| Karakter | Yetenek |
|---|---|
| Gece Hemşiresi | Arkadaşlarını 2 kat hızlı kaldırır |
| Elektrik Teknisyeni | 2 kat hızlı arar, pili uzun dayanır |
| Hasta #98 | Daha hızlı koşar, daha az yorulur |
| Psikiyatrist | Akıl kaybı yarıya iner, sahte sesleri `[TAKLİT]` diye işaretler |

**PC ve mobil:** Telefonda dokunmatik kontroller otomatik açılır. Sol tarafta sanal joystick var; ileri itince koşarsın. Sağ tarafı kaydırarak bakarsın. Butonlar: ✋ etkileşim, 🔦 fener, ⤓ çömel, ⚡ şarj, 💥 ateş, 💊 hap, 📓 defter. Oyun yatay tutulmalı.

**PC kontrolleri:**
- **Hareket:** WASD yürü, Shift koş, C çömel
- **Etkileşim:** E basılı ara / kaldır, E dolaba gir / çık, BOŞLUK nefes tut
- **Eşyalar:** F fener, R şarj, G veya sağ tık ateş, H sakinleştirici
- **Diğer:** TAB defter ve notlar, V telsiz

## 5. Klasör yapısı

```
src/
  audio/   AudioEngine.ts      — sentez ambiyans, ayak sesi, kalp atışı, çığlık, konumsal ses
  engine/  textures.ts         — prosedürel canvas PBR dokuları
           level.ts            — ızgara haritadan 3D hastane, eşyalar, tabelalar, oklar
           models.ts           — Nöbetçi, oyuncu modelleri, 1. şahıs el feneri
           postfx.ts           — grain / vignette / chromatic aberration / strobe
  game/    map.ts              — harita, bölgeler, lambalar
           HostSim.ts          — sunucu-otoriter simülasyon (görevler, bot, yeniden doğma)
           monster.ts          — Nöbetçi yapay zekası (devriye/araştır/kovala/av/taklit)
           Game.ts             — istemci: render, girdi, fizik, HUD durumu
           interactables.ts, pathfinding.ts, types.ts
  net/     Net.ts              — PeerJS host/client + telsiz (sesli sohbet)
  ui/      App, Menu, Lobby, GameView, HUD, styles.css
```

## Kaynaklar

- Oyuncu karakterleri: [Microsoft Rocketbox Avatar Library](https://github.com/microsoft/Microsoft-Rocketbox) (MIT lisansı). Modeller web için küçültülüp GLB'ye çevrildi; bekleme ve çömelme animasyonları kütüphanenin kendi animasyonları, yürüme ve koşma animasyonları three.js örneklerindeki Mixamo "Soldier" animasyonlarından aktarıldı.

## Bilinen sınırlar

- Sinyal sunucusu olarak ücretsiz PeerJS cloud kullanılıyor. Yoğun anlarda ya da katı NAT arkasında bağlantı kurulamayabilir. Kalıcı çözüm kendi PeerJS sunucun ve bir TURN sunucusu.
- Taklit sesleri ve fısıltılar tarayıcının konuşma sentezini (`speechSynthesis`) kullanır. Türkçe ses paketi yoksa sadece altyazı ve parazit sesi duyulur.
- Oyun ortasında katılma yok. Odaya oyun başlamadan girilmeli.
