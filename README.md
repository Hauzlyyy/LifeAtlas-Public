<div align="center">

<img src="app/icon.svg" alt="" width="56" />

# LifeAtlas

**Satu tempat untuk merencanakan perjalanan, menata tujuan, dan menyimpan kenangan.**

[Mulai demo](#mulai-demo) · [Jelajahi fitur](#jelajahi-fitur) · [Privasi](#menjaga-privasi) · [Cadangan](#cadangan-lokal-dan-pemulihan) · [Pengujian](#memeriksa-perubahan)

</div>

![Ikhtisar LifeAtlas dengan profil demo Explorer, pemandangan Gunung Bromo, bab aktif, dan koleksi](preview/overview.png)

## Mulai demo

Gunakan Node.js 24 dan npm. Dari folder proyek, jalankan dua perintah ini.

```sh
npm ci
npm run demo
```

Pilih mode sesuai data yang ingin dibuka. Hentikan server dengan **Ctrl + C** sebelum berpindah mode.

| Mode | Perintah | Alamat | Folder data |
| --- | --- | --- | --- |
| Demo dengan profil fiktif Explorer | `npm run demo` | [Buka demo](http://127.0.0.1:3002/atlas) | `.lifeatlas/demo/` |
| Atlas pribadi | `npm run dev:local` | [Buka atlas](http://127.0.0.1:3001/atlas) | `.lifeatlas/` |

Pastikan label **Demo · Lokal** muncul saat mencoba contoh. Atlas pribadi kosong saat pertama kali dibuat dan membuka kembali data yang sudah ada pada kunjungan berikutnya.

Jika port bawaan sedang dipakai, jalankan `npm run demo -- 3100` lalu buka [demo di port 3100](http://127.0.0.1:3100/atlas). Mengganti port tidak mengubah folder data. Di PowerShell yang membatasi eksekusi skrip, gunakan `npm.cmd` sebagai pengganti `npm`.

## Jelajahi fitur

| Ruang | Coba di aplikasi |
| --- | --- |
| World Explorer | Cari Nepal, buka peta, lalu susun persinggahan untuk perjalanan berikutnya. |
| Perencana Hidup | Pecah impian menjadi tugas, tandai kebiasaan, dan catat tabungan. |
| Linimasa | Kaitkan tujuan dengan bab kehidupan atau target usia. |
| Jurnal dan surat | Tulis kenangan hari ini atau pilih tanggal untuk membuka surat masa depan. |
| Pengaturan | Pilih bahasa Indonesia, Inggris, atau Mandarin. Sesuaikan tema, animasi, dan kualitas globe. |

### Pencarian cepat

Tekan **Ctrl + K** atau **⌘ + K**. Di ponsel, ketuk kaca pembesar. Ketik judul, kata dari jurnal, atau nama halaman. Gunakan **↑** dan **↓** untuk memilih, **Enter** untuk membuka, dan **Esc** untuk menutup. Pilih **Tampilkan lebih banyak** untuk melihat hasil berikutnya.

<details>
<summary>Lihat pencarian dan tampilan ponsel</summary>

<p align="center">
  <img src="preview/search.png" width="63%" alt="Panel pencarian dengan pintasan halaman" />
  <img src="preview/mobile.png" width="28%" alt="Ikhtisar LifeAtlas pada ponsel" />
</p>

</details>

## Menjaga privasi

Kedua server lokal hanya mendengarkan di komputer ini. Siapa pun yang dapat mengakses server lokal bisa membaca data di dalamnya. Jangan teruskan port ke jaringan publik.

Sebelum tanggal pembukaan, pencarian hanya mencocokkan judul surat. Isi dan catatan disembunyikan di antarmuka. Pembatasan ini berlaku pada tampilan aplikasi. Pemilik masih dapat membaca data melalui ekspor JSON atau API privat. Simpan ekspor secara aman dan cadangkan foto secara terpisah.

Kode ini tidak membutuhkan kredensial untuk demo. File `.env.example` hanya berisi nama variabel. Jagalah kerahasiaan konfigurasi, identitas akun, media, isi atlas, ekspor, dan arsip pemulihan. Periksa perubahan yang akan dikomit sebelum membagikan sebuah salinan. Gunakan data fiktif untuk laporan masalah dan tangkapan layar.

## Cadangan lokal dan pemulihan

Ekspor JSON hanya memuat data dan referensi foto. Untuk menyertakan berkas foto dan kedua katalog, hentikan aplikasi lalu jalankan skrip berikut dari folder proyek dengan PowerShell 7. Contoh ini menggunakan **data demo**. Untuk atlas pribadi, ganti `.lifeatlas/demo` dengan `.lifeatlas` pada parameter `-DataDirectory`.

```powershell
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$archive = "./lifeatlas-backup-$stamp.zip"
$target = "./.lifeatlas-restore-$stamp"
./scripts/backup-local.ps1 -DataDirectory ./.lifeatlas/demo -Destination $archive
./scripts/restore-local.ps1 -Archive $archive -DestinationDirectory $target -DryRun
./scripts/restore-local.ps1 -Archive $archive -DestinationDirectory $target
```

Pembuatan ZIP memeriksa isi arsip, hubungan antarentri dan keterbacaan foto sebelum melaporkan sukses. `-DryRun` menguji pemulihan tanpa menyimpan folder hasil. Perintah terakhir memulihkan ke folder baru dan menolak menimpa folder yang sudah ada. Atlas aktif tetap terpisah. Periksa hasilnya sebelum mengganti data aktif dan simpan salinan lama.

Saat memulihkan arsip lama, letakkan berkas `.zip.sha256` di samping ZIP dengan nama dasar yang sama. [Skrip pemulihan](scripts/restore-local.ps1) membandingkan checksum jika berkas pendamping tersedia. Jika nilainya berbeda, proses berhenti sebelum ekstraksi.

Simpan ZIP beserta berkas `.sha256` di tempat pribadi yang terenkripsi. ZIP ini tidak terenkripsi. Gunakan hanya cadangan dari sumber tepercaya. Sediakan ruang untuk ZIP dan salinan sementara hasil ekstraksi.

## Memeriksa perubahan

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:browser
npm run test:backup
npm run test:stress
```

`test:backup` memerlukan PowerShell 7 (`pwsh`) dan hasil `npm run build`. Tes membuat, memulihkan, membuka dan mengekspor ulang atlas fiktif di `.lifeatlas/qa/`.

Aplikasi memakai Next.js, React, TypeScript, Radix UI, Motion, MapLibre GL JS, Recharts, Sharp, dan Supabase. Pengujian browser lokal memakai data simulasi.

## Atribusi aset

Manifest katalog lokal menyimpan kredit, halaman file asli, dan lisensi tiap foto. Gambar diperkecil dan dikonversi ke WebP. Kartu dan hero dapat memotong pratinjau sesuai rasio bidang. Versi di penampil foto menggunakan rasio gambar asli. Ikuti lisensi setiap berkas saat memakai ulang media. [Panduan penggunaan ulang Wikimedia Commons](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia)

- Bromo oleh Thomas Fuhrmann, diperkecil dan dikonversi ke WebP. [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Gunung_Bromo_sunrise_-_Indonesia.jpg) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- Pegunungan Annapurna dari Pokhara oleh Jmhullot, diperkecil dan dikonversi ke WebP. [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:The_Annapurna_range_from_Pokhara.jpg) · [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)
- Durbar Square di Kathmandu oleh Nabin K. Sapkota, diperkecil dan dikonversi ke WebP. [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Kathmandu_Durbar_Square_2026_4.jpg) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- Pin Nepal memakai koordinat Kathmandu yang dicatat oleh NGIIP, Survey Department. [UNGEGN](https://ungegn.un.org/dashboard/cities/details?crM49=524&id=101)
- Basemap dan klasifikasi benua memakai Natural Earth Admin 0 v5.1.2. [Natural Earth](https://www.naturalearthdata.com/downloads/110m-cultural-vectors/110m-admin-0-countries/) · [GeoJSON sumber](https://github.com/nvkelso/natural-earth-vector/blob/v5.1.2/geojson/ne_110m_admin_0_countries.geojson)
