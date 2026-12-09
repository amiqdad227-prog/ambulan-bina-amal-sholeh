# Layanan Peminjaman Ambulans

Aplikasi web PHP dan SQLite untuk pencatatan peminjaman ambulans, jadwal per unit, akun sopir, dan laporan perjalanan. Aplikasi dapat dijalankan secara lokal dengan XAMPP.

## GitHub dan deployment online

GitHub dapat menyimpan source code aplikasi ini, tetapi GitHub Pages tidak dapat menjalankan PHP atau SQLite. Untuk menjalankan aplikasi, gunakan hosting yang mendukung PHP 8.2+, ekstensi `pdo_sqlite`, dan penyimpanan persisten yang dapat ditulis oleh PHP.

Database lokal `data\ambulans.sqlite`, file backup, dan `.env` dikecualikan dari Git. Jangan unggah database operasional ke repository. Folder `data` dilindungi dari akses web langsung pada Apache; untuk Nginx atau konfigurasi lain, simpan database di luar document root atau tambahkan aturan deny yang setara. Atur `AMBULANS_DB_FILE` ke lokasi database yang persisten pada hosting.

Untuk mengunggah source code:

1. Buat repository baru di GitHub.
2. Dari PowerShell, jalankan perintah berikut di folder proyek. Ganti `USERNAME` dan `NAMA-REPOSITORY` dengan akun dan nama repository GitHub Anda.

```powershell
git init -b main
git add .
git commit -m "Initial ambulance application"
git remote add origin https://github.com/USERNAME/NAMA-REPOSITORY.git
git push -u origin main
```

Setelah itu, hubungkan repository ke hosting PHP atau unggah source code ke hosting. GitHub menyimpan versi kode; hosting PHP yang menjalankan aplikasi dan menyimpan database.

## Menjalankan aplikasi

1. Pastikan PHP XAMPP memiliki ekstensi `pdo_sqlite` aktif.
2. Letakkan folder ini di `C:\xampp\htdocs\ambulan bina amal sholeh`.
3. Jalankan Apache dari XAMPP, lalu buka `http://localhost/ambulan%20bina%20amal%20sholeh/`.
4. Ganti kata sandi akun demo sebelum memasukkan data operasional.

Database default berada di `data\ambulans.sqlite`. Untuk menggunakan lokasi lain, atur variabel lingkungan `AMBULANS_DB_FILE` pada proses Apache/PHP lalu restart Apache. `.env.example` hanya contoh pengaturan; PHP bawaan tidak memuat file `.env` secara otomatis.

### Akun demo lokal

| Peran | Nama pengguna | Kata sandi |
| --- | --- | --- |
| Admin | `admin` | `admin123` |
| Sopir | `ruslan` | `ruslan123` |
| Sopir | `budi` | `budi123` |

Akun contoh dibuat hanya jika nama pengguna tersebut belum ada. Data peminjaman contoh (12 catatan), termasuk lima status, laporan, dan satu entri susulan, hanya ditambahkan ketika database belum berisi peminjaman. Seed tidak menghapus atau menimpa catatan peminjaman yang sudah ada. Akun Budi lama dengan nama dan peran demo dipetakan dari `sopir` ke `budi`; kata sandi standar lama diperbarui ke `budi123`, sedangkan kata sandi yang sebelumnya telah diganti tetap dipertahankan.

## Fitur

- Admin: jadwal peminjaman, pencatatan dan perubahan data, pengelolaan ambulans/sopir, serta riwayat dengan filter tanggal, peminjam, ambulans, sopir, dan laporan.
- Sopir: seluruh peminjaman yang ditugaskan kepadanya dan pengiriman satu laporan per peminjaman.
- Status peminjaman: Diajukan, Terjadwal, Sedang berlangsung, Selesai, atau Dibatalkan. Perubahan status hanya tersedia untuk Admin dan meminta konfirmasi.
- Konflik jadwal diperiksa per ambulans. Catatan berstatus Dibatalkan tidak menghalangi jadwal; konflik sopir tidak diperiksa.
- Laporan sopir mencatat jam keluar/masuk aktual, tujuan, keperluan, dan waktu pencatatan tanpa mengubah status peminjaman.
- Entri susulan menyimpan waktu kejadian aktual terpisah dari waktu pencatatan.
- Pencarian menggunakan input filter riwayat dan indeks SQLite pada tanggal, peminjam, ambulans, dan sopir.
- Tema gelap disimpan pada browser. Navigasi berubah menjadi menu horizontal pada layar kecil.

## Backup dan restore

Hentikan Apache sebelum menyalin database agar tidak ada penulisan SQLite yang sedang berlangsung. PowerShell tersedia di Windows.

```powershell
.\scripts\backup.ps1
```

Backup default dibuat di folder `backups`. Untuk lokasi database khusus:

```powershell
.\scripts\backup.ps1 -DatabasePath 'D:\data\ambulans.sqlite'
```

Pulihkan dari file backup dengan Apache tetap berhenti:

```powershell
.\scripts\restore.ps1 -BackupFile '.\backups\ambulans-20260101-120000.sqlite'
```

Script restore membuat salinan database saat ini terlebih dahulu, menyalin backup melalui file sementara, dan membersihkan file jurnal SQLite lama sebelum mengganti database. Untuk database khusus, berikan `-DatabasePath` yang sama seperti saat aplikasi dijalankan.

## Pemeriksaan manual setelah restore

1. Jalankan Apache dan masuk memakai akun yang tersimpan di database yang dipulihkan.
2. Buka Jadwal dan Riwayat Peminjaman; pastikan catatan lama dan laporan terkait terlihat.
3. Catat satu peminjaman uji dengan tanggal mendatang, lalu hentikan dan jalankan ulang Apache.
4. Buka kembali Riwayat Peminjaman dan pastikan peminjaman uji masih tersimpan. Hapus hanya catatan uji tersebut jika tidak diperlukan.
