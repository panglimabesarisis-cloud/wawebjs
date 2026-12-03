# KoneksiWA: login admin di versi live

Panduan supaya pemilik bisa masuk sebagai Master Admin di aplikasi live (https://wa-gateway-ops.emergent.host).
Tidak ada password admin bawaan. Pemilik membuat sendiri password-nya saat pertama kali mendaftar di versi live.

## Untuk siapa
Pemilik aplikasi dengan email panglimabesarisis@gmail.com.

## Penyebab "reset password tidak bisa"
- Versi preview dan versi live punya sistem login terpisah. Akun yang dibuat di preview tidak ikut pindah ke live.
- Di versi live belum ada akun dengan email tersebut, jadi reset password tidak menemukan akun apa pun. Ini perilaku normal dan bukan kerusakan.

## Langkah dan pengalaman
1. Buka https://wa-gateway-ops.emergent.host/sign-up. Jangan lewat halaman masuk.
2. Isi email panglimabesarisis@gmail.com dan buat password baru.
3. Masukkan kode verifikasi yang dikirim ke email tersebut (periksa juga folder Spam/Promosi).
4. Setelah email terverifikasi, akun otomatis menjadi Master Admin dan langsung masuk ke Dashboard.
5. Selanjutnya cukup masuk lewat /sign-in. Fitur "Lupa password" baru bisa dipakai setelah akun ini ada.

## Alur pengguna
Daftar → verifikasi kode email → Dashboard admin. Anggota tim lain yang mendaftar masuk sebagai "pending" sampai admin menyetujuinya di menu Pengguna.

## Kesan UI/UX
Tampilan halaman daftar dan masuk tetap memakai tema navy-emas yang sudah ada, tanpa perubahan.

## Tahapan
- **Fase 1 (sekarang):** pemilik mendaftar di live dengan langkah di atas. Tidak ada perubahan kode. Jika daftar gagal (kode tidak datang, muncul error, atau setelah masuk tidak menjadi admin), penyebabnya diperiksa langsung di versi live, lalu diperbaiki dan diterbitkan ulang.
- **Fase 2:** tambah admin lain lewat daftar email admin (pengaturan ADMIN_EMAIL di Secrets), tanpa membagikan password.
- **Fase 3:** opsi masuk tambahan (misalnya Google, atau kode email tanpa password) jika diinginkan.

## Asumsi
- Email admin yang berlaku di live sama dengan di preview: panglimabesarisis@gmail.com. Nilai ini ikut terbawa saat terbit pertama.
- Akun admin hanya dibuat oleh pemilik sendiri. Tidak ada password yang dibuatkan atau dibagikan oleh pembuat aplikasi, demi keamanan.
- Status admin hanya diberikan setelah email terverifikasi.
- Data akun uji dari preview yang ikut tersalin ke live tidak bisa dipakai untuk masuk dan tidak tampil di halaman Pengguna versi live.
