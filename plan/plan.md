# KoneksiWA — Rencana Tambahan: Kalender, AI Agent, AI Knowledge, Usage Token & API Baca Data

Tambahan untuk konsol WhatsApp internal yang sudah berjalan: memperbaiki tampilan kalender, mendukung banyak AI agent dengan model dan API key sendiri, blok AI Knowledge di AI Flow, pencatatan pemakaian token, dan API baca data untuk sistem pihak ketiga.
Semua fitur yang sudah ada (devices, inbox, AI Flow kanvas, ratecard, webhook, logs) tetap berjalan seperti sekarang.

## Untuk siapa
- **Master admin**: mengelola AI agent, API key, knowledge, kunci API pihak ketiga, dan memantau biaya AI.
- **Agen internal**: tidak ada perubahan, tetap hanya membuka Inbox.
- **Sistem pihak ketiga** (ERP, CRM, dashboard internal): membaca data lewat API dengan kunci khusus yang hanya bisa membaca.

## Fitur inti dan pengalaman

### 1. Perbaikan Kalender ("My Calendar" tidak muncul)
- Saat ini aplikasi hanya membaca kalender utama (primary). Semua kalender di akun Google (termasuk "My Calendar" dan kalender lain yang terlihat di Google Calendar) akan dimuat.
- Ada daftar kalender di halaman Calendar dengan centang tampil/sembunyi. Setiap kalender punya warna sendiri di grid bulanan.
- Saat menambah acara, admin memilih kalender tujuan. Edit dan hapus berlaku pada kalender asal acara tersebut.
- Blok **Check calendar** dan **Booking ready** di AI Flow punya pilihan kalender. Defaultnya kalender utama.

### 2. AI Agent (di halaman AI Settings)
- Tabel daftar AI agent dengan aksi **lihat, tambah, edit, hapus**.
- Setiap agent berisi:
  - nama
  - penyedia dan model
  - sumber kunci
  - prompt/instruksi dasar
  - batas konteks dan batas panjang balasan
  - pesan cadangan jika AI gagal
  - harga per 1 juta token (input dan output), untuk perkiraan biaya
  - status aktif
- **Sumber kunci:**
  - **Emergent (Universal Key)**: tanpa API key. Model yang tersedia: Claude Sonnet 5.5, Claude Opus 5.5, GPT 6 Luna, serta model Claude, GPT, dan Gemini lain dari daftar Emergent.
  - **API key sendiri**:
    - OpenAI, Anthropic (Claude), Google Gemini, dan DeepSeek.
    - Penyedia lain yang memakai format kompatibel OpenAI (mis. Groq, OpenRouter, Mistral, Together). Admin cukup mengisi alamat API dan nama model.
- API key disimpan terenkripsi dan tidak pernah ditampilkan ulang, hanya 4 karakter terakhir. Kunci bisa diganti kapan saja.
- Tombol **Tes agent**: mengirim satu pesan uji, lalu menampilkan balasan, jumlah token, dan perkiraan biaya.
- Satu agent ditandai sebagai **agent default**. Agent ini dipakai untuk balasan AI otomatis jika tidak ada workflow yang cocok.
- Pengaturan AI yang ada sekarang (aktif/nonaktif, mode keyword, jeda saat handoff) tetap berlaku sebagai pengaturan global.

### 3. Blok AI Knowledge di AI Flow
- Blok baru **AI Knowledge** di palet kanvas. Isinya pengetahuan dan instruksi tempat AI bekerja, mis. info bisnis, FAQ, aturan menjawab, dan larangan.
- Isi knowledge bisa:
  - **diketik langsung** di panel edit blok, dan/atau
  - **diambil dari file PDF/DOCX yang diunggah**. Teks file dibaca otomatis, bisa dicek dan diedit sebelum disimpan.
- Pengaturan blok: pilih **AI agent** yang dipakai (default: agent default) dan mode:
  - **Hanya dari knowledge**: AI hanya menjawab berdasarkan knowledge. Jika tidak tahu, AI mengirim pesan cadangan atau handoff.
  - **Knowledge + pengetahuan umum**.
- Setelah blok ini dipasang, blok **AI reply** berikutnya di alur yang sama memakai knowledge dan agent tersebut.
- Satu flow bisa punya beberapa blok AI Knowledge di cabang berbeda, mis. cabang jam kerja dan di luar jam kerja.

### 4. Halaman Usage Token
- Setiap panggilan AI dicatat:
  - waktu
  - tugas (AI reply otomatis, AI reply dari workflow, tes agent)
  - nama workflow (jika ada), agent, model, sumber kunci, device, percakapan
  - token input, token output, dan perkiraan biaya
- Ringkasan di atas: total token dan biaya **hari ini, 7 hari, 30 hari**. Ada juga rincian per tugas, per agent, dan per model.
- Filter berdasarkan rentang tanggal, agent, tugas, dan device. Tabel detail bisa diekspor ke CSV.
- Biaya dihitung dari harga per 1 juta token yang diisi di tiap agent, dalam USD. Untuk Emergent Universal Key, harga diisi manual sebagai perkiraan.

### 5. API baca seluruh data untuk pihak ketiga
- Jenis kunci baru di halaman Tokens & API: **Kunci baca data**. Bisa dibuat, di-rotate, dan dicabut. Kunci hanya ditampilkan sekali, dan tercatat kapan terakhir dipakai.
- Kunci ini **hanya bisa membaca**, tidak bisa mengirim pesan atau mengubah data.
- Data yang bisa dibaca (semua device), dengan paginasi dan filter tanggal:
  - devices dan statusnya
  - kontak dan percakapan
  - pesan
  - workflow dan riwayat run-nya
  - webhook (tanpa secret) dan log pengirimannya
  - log event
  - daftar AI agent (tanpa API key)
  - pengaturan AI
  - usage token
  - daftar pengguna dan role (tanpa data login)
  - daftar ratecard
  - acara kalender
- **Tidak pernah dikembalikan:**
  - API key AI
  - token device, baik yang asli maupun hash-nya
  - secret webhook
  - session WhatsApp
  - kunci Google
  - kunci Clerk
- Setiap akses tercatat di log API. Referensi endpoint dan contoh curl ditampilkan di halaman Tokens & API.

## Alur pengguna
1. Admin membuka **AI Settings → AI Agent → Tambah**, memilih penyedia dan model (Emergent atau API key sendiri), mengisi harga token, menekan **Tes agent**, lalu menyimpan.
2. Admin membuka **AI Flow** dan menaruh blok **AI Knowledge** (mengetik teks atau mengunggah PDF/DOCX, lalu memilih agent). Blok disambung ke **AI reply**, lalu flow disimpan.
3. Pelanggan mengirim WhatsApp. Flow berjalan, dan AI menjawab berdasarkan knowledge memakai agent yang dipilih. Pemakaian token tercatat.
4. Admin membuka **Usage Token** untuk melihat token dan biaya per tugas atau agent.
5. Admin membuka **Calendar**, melihat "My Calendar" dan kalender lain, serta menambah acara ke kalender pilihan.
6. Admin membuat **Kunci baca data** di Tokens & API dan memberikannya ke tim pihak ketiga. Sistem mereka lalu membaca data lewat API.

## UI/UX
- Mengikuti tema yang sudah ada: navy gelap dengan aksen emas, judul huruf kapital (gaya "AI FLOW"), kartu bersudut membulat, dan pill bergradasi emas.
- AI Agent tampil sebagai tabel dengan badge penyedia dan sumber kunci (Emergent / Key sendiri). Panel samping dipakai untuk lihat dan edit.
- Blok AI Knowledge di kanvas berwarna biru dengan huruf "K". Panel editnya punya area teks besar dan tombol unggah file.
- Usage Token: kartu ringkasan angka di atas, tabel rinci di bawah, tanpa grafik analitik yang berlebihan.
- Menu sidebar baru: **Usage Token** di bagian Otomasi.

## Fase implementasi
**Fase 1 (MVP, dibangun sekarang)**
- Perbaikan kalender: semua kalender termuat, termasuk "My Calendar". Ada pilihan kalender di halaman Calendar dan di blok kalender AI Flow.
- AI Agent:
  - lihat, tambah, edit, hapus
  - Emergent Universal Key, serta API key sendiri untuk OpenAI, Claude, Gemini, DeepSeek, dan penyedia kompatibel OpenAI
  - tombol Tes agent dan agent default
- Blok AI Knowledge: teks diketik dan unggah PDF/DOCX, pilihan agent dan mode.
- Pencatatan token dan halaman Usage Token dengan perkiraan biaya dan ekspor CSV.
- Kunci baca data dan API baca seluruh data (tanpa data rahasia), dengan log akses.

**Fase 2**
- Batas anggaran per agent atau per bulan, dengan peringatan saat biaya mendekati batas.
- Knowledge dari Google Sheets atau Docs yang tersinkron otomatis.
- Kunci baca data dengan cakupan terbatas (mis. hanya device tertentu).

**Fase 3**
- Pencarian knowledge cerdas untuk dokumen besar, sehingga hanya bagian relevan yang dikirim ke AI.
- Laporan biaya AI mingguan otomatis.

## Asumsi
- "My Calendar" adalah kalender di akun Google yang sudah terhubung. Semua kalender yang terlihat di akun tersebut akan dimuat.
- Google Drive belum terhubung (yang terhubung baru Google Calendar dan Google Sheets). Karena itu:
  - Dropdown ratecard berisi file yang ditambahkan lewat link atau dibuat dari aplikasi.
  - Membuang file ke trash Google Drive hanya tersedia setelah Drive dihubungkan.
- API key penyedia AI disimpan terenkripsi di database aplikasi, bukan di halaman Secrets. Setelah disimpan, key tidak bisa dilihat ulang.
- DeepSeek dan penyedia lain dipanggil lewat format kompatibel OpenAI. Gemini dengan key sendiri dipanggil langsung ke Google.
- Model Emergent (Universal Key) memakai saldo Universal Key akun Emergent. Biaya pastinya tidak diketahui aplikasi, sehingga biaya yang tampil hanyalah perkiraan dari harga yang diisi admin.
- Mata uang biaya: USD.
- Mode default blok AI Knowledge: **Hanya dari knowledge**.
- File knowledge maksimal 10 MB per file. Hanya teksnya yang disimpan; file aslinya tidak disimpan.
- Pengaturan AI yang lama (prompt, batas konteks, batas output, fallback) dipindahkan menjadi agent default pertama memakai GPT 6 Luna (Emergent), agar balasan AI yang sedang berjalan tidak berubah.
- API baca data hanya untuk membaca, memakai paginasi (maks 200 item per halaman), dan berlaku untuk semua device.
- Data pengguna di API pihak ketiga hanya berisi nama, email, dan role.
