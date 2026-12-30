# LifeAtlas

LifeAtlas adalah ruang pribadi untuk menyusun rencana, mencatat perjalanan, dan menyimpan kenangan. Coba dengan profil fiktif, destinasi contoh, dan peta yang dapat dijelajahi tanpa akun.

## Coba di komputer sendiri

Gunakan Node.js 24 dan npm. Dari folder proyek jalankan perintah berikut.

```sh
npm ci
npm run demo
```

Buka [LifeAtlas Demo](http://127.0.0.1:3002/atlas). Di PowerShell yang membatasi eksekusi skrip, gunakan `npm.cmd`. Hentikan server dengan Ctrl+C.

Demo menggunakan data sintetis di `lib/demo-seed.ts` dan menyimpan perubahan di `.lifeatlas/demo/`. Untuk atlas kosong, hentikan demo lalu jalankan `npm run dev:local` dari salinan baru dan buka [atlas lokal](http://127.0.0.1:3001/atlas). Kedua perintah memakai loopback. Siapa pun yang bisa mengakses server lokal dapat membuka data di dalamnya. Jangan meneruskan port ini ke jaringan publik.

## Yang bisa dicoba

- Telusuri peta dunia, susun rute, dan tandai destinasi favorit.
- Rencanakan tugas, kebiasaan, tabungan, dan target berdasarkan usia.
- Buat jurnal, papan visi, surat masa depan, dan galeri.
- Ubah bahasa, tema, animasi, dan kualitas globe di Pengaturan.
- Ekspor JSON dan periksa tautan antarentri secara lokal. Berkas foto tersimpan terpisah.

## Menjaga privasi

Kode ini tidak membutuhkan kredensial untuk demo. File `.env.example` hanya berisi nama variabel. Jagalah kerahasiaan konfigurasi, identitas akun, media, isi atlas, ekspor, dan arsip pemulihan. Periksa perubahan yang akan dikomit sebelum membagikan sebuah salinan. Gunakan data fiktif untuk laporan masalah dan tangkapan layar.

## Memeriksa perubahan

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

Aplikasi memakai Next.js, React, TypeScript, Radix UI, Motion, MapLibre GL JS, Recharts, Sharp, dan Supabase. Pengujian browser lokal memakai data simulasi.

## Atribusi aset

Manifest katalog lokal menyimpan kredit, halaman file asli, dan lisensi tiap foto. Gambar diperkecil dan dikonversi ke WebP. Kartu dan hero dapat memotong pratinjau sesuai rasio bidang. Versi di penampil foto menggunakan rasio gambar asli. Ikuti lisensi setiap berkas saat memakai ulang media. [Panduan penggunaan ulang Wikimedia Commons](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia)

- Bromo oleh Thomas Fuhrmann, diperkecil dan dikonversi ke WebP. [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Gunung_Bromo_sunrise_-_Indonesia.jpg) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- Pegunungan Annapurna dari Pokhara oleh Jmhullot, diperkecil dan dikonversi ke WebP. [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:The_Annapurna_range_from_Pokhara.jpg) · [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)
- Durbar Square di Kathmandu oleh Nabin K. Sapkota, diperkecil dan dikonversi ke WebP. [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Kathmandu_Durbar_Square_2026_4.jpg) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- Pin Nepal memakai koordinat Kathmandu yang dicatat oleh NGIIP, Survey Department. [UNGEGN](https://ungegn.un.org/dashboard/cities/details?crM49=524&id=101)
- Basemap dan klasifikasi benua memakai Natural Earth Admin 0 v5.1.2. [Natural Earth](https://www.naturalearthdata.com/downloads/110m-cultural-vectors/110m-admin-0-countries/) · [GeoJSON sumber](https://github.com/nvkelso/natural-earth-vector/blob/v5.1.2/geojson/ne_110m_admin_0_countries.geojson)
