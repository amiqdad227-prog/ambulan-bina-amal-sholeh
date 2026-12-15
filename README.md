# Layanan Peminjaman Ambulans — Demo GitHub Pages

Demo statis menggunakan HTML, CSS, dan JavaScript. Tampilan aplikasi dipertahankan. Tidak ada PHP, API server, atau database server.

## Menerbitkan di GitHub Pages

File `index.html` dan folder `assets` harus berada langsung di root repository:

```text
repository/
├── index.html
├── README.md
└── assets/
    ├── app.css
    ├── app.js
    └── demo-store.js
```

Jika repository berisi folder `ambulan bina amal sholeh` yang membungkus file-file aplikasi, pindahkan isi folder tersebut ke root repository. Jangan hanya menerbitkan README atau folder pembungkusnya.

Setelah file masuk ke branch `main`:

1. Buka **Settings → Pages** pada repository.
2. Pada **Build and deployment**, pilih **Deploy from a branch**.
3. Pilih branch `main` dan folder `/(root)`, lalu tekan **Save**.
4. Tunggu proses Pages selesai, lalu buka URL yang ditampilkan pada halaman Pages.

GitHub Pages hanya menerbitkan file statis. Aplikasi ini menyimpan demo di `localStorage` browser, sehingga data hanya terlihat pada browser dan perangkat yang sama. Data tidak dibagikan antar pengguna/perangkat, bukan login yang aman, dan dapat hilang jika data situs browser dihapus. Gunakan hanya untuk contoh; jangan masukkan data pasien atau data operasional.

### Akun contoh

| Peran | Nama pengguna | Kata sandi |
| --- | --- | --- |
| Admin | `admin` | `admin123` |
| Sopir | `ruslan` | `ruslan123` |
| Sopir | `budi` | `budi123` |

Data contoh dibuat otomatis saat pertama dibuka dan tetap tersimpan pada browser tersebut. Untuk mengulang demo dari awal, hapus data situs/local storage untuk alamat GitHub Pages ini melalui pengaturan browser.

## Fitur tambahan demo

- Menambah dan mengubah akun Admin serta akun Sopir.
- Mengirim laporan lapangan lengkap: jam aktual, tujuan, keperluan, KM awal/akhir, bahan bakar, masalah, dan catatan.
- Meninjau laporan Sopir dari menu **Laporan Sopir**.
- Membuat dan memulihkan cadangan data dalam format JSON melalui menu **Armada & Sopir**.
- Kata sandi baru disimpan sebagai hash demo, meskipun aplikasi tetap menggunakan penyimpanan lokal browser dan bukan autentikasi server.
