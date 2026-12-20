// MIMIC WARD — hikâye metinleri.
// Ana fikir: Oyuncu, 13 Mart 1998 gecesi hastaları koğuşa kilitleyip kaçan nöbet ekibinden biri.
// Geride bırakılanlar "Nöbetçi"ye dönüştü; onların sesleriyle konuşuyor, göğsünde onların yüzleri var.
// Notları oyuncu kendisi yazmış — her "gece" yeniden uyanıyor. Tek çıkış ana kapı; ölenler geceyi baştan yaşar.

export const NOTES: { title: string; body: string }[] = [
  { title: 'Buruşuk kâğıt — kendi el yazın', body: '{NAME}.\nBu senin el yazın. Panik yapma.\nFenerler masanın üstünde. Her seferinde orada.\nKoşma. O koşanı duyar.' },
  { title: 'Gece 3', body: 'Dolaplar işe yarıyor.\nİçeri gir, nefesini tut. Göğsün yanana kadar.\nKapının aralığından baktığında\nsakın gözlerine bakma.\nO zaman bilir.' },
  { title: 'Gece 11', body: 'Sesini duydum. Ayşe\'nin sesini.\n"Buraya gel" dedi.\nAyşe 1998\'de öldü.\nBen onu koğuşta bıraktım.' },
  { title: 'Gece 27 — titrek yazı', body: 'Odalarda fazla kalma.\nDuvarlar dinliyor. Saat dolunca\nışıklar kızarır ve O gelir.\nNe aradığını bil, gir, çık.' },
  { title: 'Gece 40', body: 'Güvenlik odasında Tahsin\'in kurusıkısı var.\nÖldürmüyor. Hiçbir şey öldürmüyor.\nAma onu yere serer. Yirmi saniye kadar.\nYirmi saniye bir ömürdür burada.' },
  { title: 'Gece 63', body: 'Jeneratör iki bidon yiyor.\nBiri hep kazan dairesinde.\nDiğerini her gece başka yere koyuyorum.\nNeden böyle yaptığımı hatırlamıyorum.' },
  { title: 'Gece 112', body: 'Göğsündeki yüzleri saydım. Yedi.\nBirini tanıdım.\nKoğuşta yan yatağımdaki çocuk.\nAğzı hâlâ "abla" diyordu.' },
  { title: 'Gece 188 — kan lekeli', body: 'Burada ölürsen bitmiyor {NAME}.\nGece baştan başlıyor.\nUyandığın yatak, bıraktığın yatak.' },
  { title: 'Gece ???', body: 'Döngüyü kırmanın tek yolu:\nana kapıdan avluya çıkmak.\nDüşeni kaldır. Kimseyi bırakma.\nBunu bir daha yazmak istemiyorum.' },
  { title: 'Gece 201 — müdüriyet kâğıdı', body: 'Jeneratör doğu kanadının kapılarını açıyor.\nAna kapı zincirli. Zincir makası\ndoğu odalarından birinde.\nZinciri kestiğin an bütün bina uyanır.' },
  { title: 'Gece 240 — şapel', body: 'Duvarlardaki havalandırma ızgaraları\nodaları birbirine bağlıyor.\nDar ve karanlık. O sığmıyor.\n...şimdilik.' },
  { title: 'Dr. S. — reçete arkası', body: 'Hasta #0 sesleri kaydediyor gibi.\nGece nöbetçilerinin konuşmalarını\nkelimesi kelimesine tekrar ediyor.\nPersonele söyleyin: onunla KONUŞMAYIN.' },
];

export const FILE_TEXT = (name: string, role: string, no: number) => [
  'ÇAMLICA SANATORYUMU — HASTA KAYIT FORMU',
  '',
  `Ad Soyad ......... ${name}`,
  `Kayıt No ......... 98-${no}`,
  'Yatış ............ 14.03.1998    Koğuş: B-101 (KARANTİNA)',
  `Önceki görevi .... ${role} (gece nöbeti)`,
  'Teşhis ........... ████████ — tekrarlayan uyanış;',
  '                   "aynı geceyi yaşadığını söylüyor"',
  '',
  'Not: 13.03.1998 gecesi koğuş kapısını DIŞARIDAN kilitleyen',
  'personel arasında. Ertesi sabah kendi yatağında bulundu.',
  'Yatış sayısı: ██',
  '                                         — Dr. S.',
  '',
  '[E] / dokun — kapat',
].join('\n');

export const WALL_WRITINGS = [
  '{NAME} GERİ DÖN', 'SEN ONLARI BIRAKTIN', 'KAÇINCI GECE?', 'ARKANA BAKMA', 'O SENİN SESİNİ BİLİYOR',
  'YATAĞIN HÂLÂ SICAK', 'KAPIYI SEN KİLİTLEDİN', 'UYAN {NAME}', 'BİZ HÂLÂ BURADAYIZ',
];

export const WHISPERS = ['{name}...', 'neden bıraktın bizi', 'geri dön {name}', 'buradayım', 'kapıyı aç', 'abla...', 'sıra sende'];

export const FAKE_OBJECTIVES = ['UYAN', 'KAPIYI AÇ', 'ONLARI BIRAKMA', 'SAY: BİR... İKİ...', 'ARKANA BAK'];

export const INTRO_CAPTIONS = {
  date: '13 MART 1998 · 03:14',
  c1: 'O gece koğuşun kapısını dışarıdan kilitlediler.',
  c2: 'İçeride kalanların sesleri sabaha kadar sürdü.',
  c3: 'Sonra sesler... başka bir şeye dönüştü.',
  wake: '...yine mi bu yatak?',
};
