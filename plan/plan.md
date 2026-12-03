# KoneksiWA: unduh seluruh proyek sebagai ZIP (khusus admin)

Halaman "Backup" baru di aplikasi KoneksiWA, berisi tombol untuk mengunduh seluruh file proyek sebagai satu file ZIP, termasuk file rahasia.
Hanya Master Admin yang sudah login yang bisa membuka halaman ini dan mengunduh file-nya. Cara ini juga jadi jalan keluar selama Save to GitHub masih bermasalah.

## Untuk siapa
Hanya pemilik aplikasi (Master Admin). Agen dan pengguna yang statusnya masih pending tidak melihat menu ini dan tidak bisa mengunduh.

## Fitur dan pengalaman
- Menu baru **Backup** di bagian *Sistem* pada sidebar.
- Halaman berisi satu tombol **Unduh ZIP proyek** dan keterangan singkat isi ZIP.
- Sebelum unduhan dimulai, muncul peringatan: *"ZIP ini berisi kunci dan sesi WhatsApp. Siapa pun yang memegang file ini bisa memakai nomor WhatsApp dan kunci Anda. Simpan di tempat aman."* Unduhan berjalan setelah Anda menekan **Saya mengerti, unduh**.
- ZIP dibuat baru setiap kali tombol ditekan, jadi isinya selalu versi terbaru. File ZIP tidak disimpan di server dan tidak punya link publik. Link unduh hanya berlaku untuk sesi login admin yang sedang aktif.
- Setiap unduhan tercatat di **Logs** (audit): siapa yang mengunduh dan kapan.
- Nama file: `koneksiwa-backup-TANGGAL-JAM.zip`.

## Isi ZIP
- **Termasuk:**
  - semua kode frontend dan backend
  - file pengaturan `.env`, berisi kunci
  - sesi WhatsApp perangkat (`wa_sessions`)
  - catatan proyek, skrip uji, dan pengaturan desain
- **Tidak termasuk:** folder hasil instalasi dan cache, misalnya `node_modules`, folder build, dan riwayat git. Ukurannya ratusan MB dan bisa dibuat ulang otomatis dari daftar dependensi yang ikut di dalam ZIP.
- **Tidak termasuk:** isi database (data percakapan, kontak, log). ZIP ini berisi file proyek saja, bukan backup data.

## Alur pengguna
Login sebagai Master Admin → menu **Backup** → **Unduh ZIP proyek** → setujui peringatan → file ZIP terunduh ke perangkat Anda.

## Kesan UI/UX
Mengikuti tema navy-emas yang sudah ada:
- satu kartu sederhana berisi ikon arsip, keterangan isi, dan tombol emas
- peringatan keamanan berwarna kuning
- saat ZIP sedang disiapkan, tombol menampilkan indikator proses

## Tahapan
- **Fase 1 (sekarang):** halaman Backup khusus admin, tombol unduh ZIP berisi file proyek beserta file rahasia, peringatan keamanan, dan catatan di Logs.
- **Fase 2:** opsi ZIP tanpa file rahasia, yang aman untuk dibagikan, serta opsi menyertakan ekspor database.
- **Fase 3:** backup otomatis terjadwal (misalnya mingguan) ke Google Drive setelah Drive terhubung.

## Asumsi
- Tombol unduh dipakai di **versi preview**, karena di sanalah seluruh file proyek berada. Di versi live, ZIP hanya berisi salinan yang diterbitkan. Kunci live tidak ada di file `.env` versi live, karena disimpan terpisah oleh platform.
- `node_modules`, folder build, cache, dan riwayat git tidak dimasukkan supaya ukuran ZIP wajar.
- Database tidak ikut di dalam ZIP.
- Hanya peran Master Admin yang boleh mengunduh, dan aturan ini juga dicek di server, bukan hanya disembunyikan dari menu.
- Tidak ada perubahan pada fitur lain atau data pelanggan.
