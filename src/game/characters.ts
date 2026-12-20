// Oynanabilir karakterler — her birinin görünüşü ve küçük bir yeteneği var
export type Outfit = 'nurse' | 'tech' | 'patient' | 'doctor';

export interface CharacterDef {
  id: number;
  name: string;
  role: string;
  bio: string;
  perk: string;
  outfit: Outfit;
  cloth: string;      // ana kıyafet rengi
  accent: string;     // ikincil renk
  skin: string;
  hair: string;
  height: number;     // ölçek
  stats: { speed: number; stamina: number; battery: number; calm: number }; // 1-5 arası (UI)
  // oyun içi çarpanlar
  revive: number;     // kaldırma süresi çarpanı (küçük = hızlı)
  batteryDrain: number;
  staminaMul: number;
  runSpeed: number;
  compassCd: number;
  sensesMimic: boolean;
  searchMul: number;   // arama süresi çarpanı
  sanityMul: number;   // akıl kaybı çarpanı
}

export const CHARACTERS: CharacterDef[] = [
  {
    id: 0, name: 'Gece Hemşiresi', role: 'Personel · Koğuş B-101',
    bio: 'Kapatma gecesi koğuştaydı. Herkesin adını ezbere biliyordu... kendi adı hariç.',
    perk: 'Yaralı arkadaşlarını 2 kat hızlı kaldırır.',
    outfit: 'nurse', cloth: '#6fa3a8', accent: '#e9ecea', skin: '#e3c3a8', hair: '#3b2419', height: 0.96,
    stats: { speed: 3, stamina: 3, battery: 3, calm: 4 },
    revive: 0.5, batteryDrain: 1, staminaMul: 1, runSpeed: 4.6, compassCd: 12, sensesMimic: false, searchMul: 1, sanityMul: 0.9,
  },
  {
    id: 1, name: 'Elektrik Teknisyeni', role: 'Personel · Kazan Dairesi',
    bio: 'Jeneratörü son tamir eden oydu. Hangi çekmecede ne olduğunu bildiğini sanıyor.',
    perk: 'Çekmece ve sandıkları 2 kat hızlı arar. Fener pili daha uzun dayanır.',
    outfit: 'tech', cloth: '#3d5670', accent: '#d39a2c', skin: '#c9a184', hair: '#1c1612', height: 1.04,
    stats: { speed: 3, stamina: 3, battery: 5, calm: 3 },
    revive: 1, batteryDrain: 0.6, staminaMul: 1, runSpeed: 4.6, compassCd: 12, sensesMimic: false, searchMul: 0.5, sanityMul: 1,
  },
  {
    id: 2, name: 'Hasta #98', role: 'Eski atlet · Hiç taburcu edilmedi',
    bio: 'Kayıtlara göre hiç taburcu edilmedi. Bacakları hâlâ koşmayı hatırlıyor.',
    perk: '+%50 dayanıklılık ve daha hızlı koşu.',
    outfit: 'patient', cloth: '#a9bcc0', accent: '#d8d2c0', skin: '#d6b294', hair: '#2a1d15', height: 1.0,
    stats: { speed: 5, stamina: 5, battery: 2, calm: 2 },
    revive: 1, batteryDrain: 1.1, staminaMul: 1.5, runSpeed: 5.3, compassCd: 12, sensesMimic: false, searchMul: 1, sanityMul: 1.2,
  },
  {
    id: 3, name: 'Psikiyatrist', role: 'Başhekim yardımcısı',
    bio: 'Bu hastaneyi o yönetiyordu. Notlardaki bazı cümleler... onun el yazısına benziyor.',
    perk: 'Aklını korur (akıl kaybı yarıya iner). Sahte sesleri [TAKLİT] diye işaretler.',
    outfit: 'doctor', cloth: '#e6e4dc', accent: '#2f3b4a', skin: '#e0bfa3', hair: '#8a8580', height: 1.02,
    stats: { speed: 2, stamina: 3, battery: 3, calm: 5 },
    revive: 1, batteryDrain: 1, staminaMul: 1, runSpeed: 4.4, compassCd: 8, sensesMimic: true, searchMul: 1, sanityMul: 0.5,
  },
];

export const charOf = (i: number | undefined) => CHARACTERS[((i ?? 0) % CHARACTERS.length + CHARACTERS.length) % CHARACTERS.length];
