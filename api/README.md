# SEMAKIN 6502 API

Backend resmi aplikasi SEMAKIN 6502 dibangun dengan NestJS, Prisma ORM, dan MySQL. Layanan ini menyediakan otentikasi berbasis JWT, manajemen kegiatan, pelaporan harian, serta berbagai endpoint monitoring kinerja pegawai.

## Fitur & Teknologi

- Otentikasi JWT dengan role-based access control: admin, pimpinan, ketua, anggota.
- Penjadwalan notifikasi otomatis (scheduler NestJS).
- Rate limiting global menggunakan `@nestjs/throttler`.
- Dokumentasi API dengan Swagger UI.
- Ekspor laporan dan monitoring harian/mingguan/bulanan.

### Notifikasi WhatsApp via Fonnte

- Penugasan baru memicu pengiriman pesan WhatsApp ke anggota terkait.
- Pesan disusun berdasarkan template yang dikonfigurasi di dashboard Fonnte.
- Variabel lingkungan wajib:
  - `FONNTE_TOKEN` untuk otentikasi permintaan ke API Fonnte.
  - `WEB_URL` sebagai basis tautan yang disisipkan ke dalam template pesan.
- Konfigurasi di dashboard Fonnte:
  - Sesuaikan template yang dipakai (mis. nama kegiatan, tenggat, `{{link}}`).
  - Pastikan nomor pengirim (sender) telah diverifikasi dan aktif.
- Perilaku fallback: jika nomor WA kosong/tidak valid, token tidak diatur, atau Fonnte error, pengiriman pesan dilewati dan penugasan tetap dilanjutkan.

## Struktur Direktori

```
api/
├─ src/
│  ├─ auth/            # login & manajemen token
│  ├─ users/           # manajemen pengguna
│  ├─ teams/           # data tim dan anggotanya
│  ├─ kegiatan/        # master kegiatan & penugasan
│  ├─ laporan/         # laporan harian & tugas tambahan
│  ├─ monitoring/      # rekap harian/mingguan/bulanan
│  ├─ notifications/   # notifikasi in-app
│  ├─ common/          # utilitas & guard bersama
│  └─ main.ts          # entrypoint aplikasi
├─ prisma/
│  ├─ schema.prisma    # skema database
│  └─ seed.ts          # data dummy
└─ test/               # unit & integration test
```

## Endpoint Penting (contoh)

| Method | Endpoint                        | Deskripsi                                     |
| ------ | ------------------------------- | --------------------------------------------- |
| GET    | `/health`                       | Cek status server                             |
| POST   | `/auth/login`                   | Login pengguna (`identifier`, `password`)     |
| GET    | `/users`                        | Daftar semua pengguna                         |
| GET    | `/teams`                        | Daftar tim                                    |
| GET    | `/master-kegiatan`              | Daftar master kegiatan                        |
| POST   | `/penugasan`                    | Memberi penugasan ke anggota                  |
| POST   | `/laporan-harian`               | Mengirim laporan harian                       |
| POST   | `/tugas-tambahan`               | Mengirim laporan tugas tambahan               |
| GET    | `/laporan-harian/tambahan/:id`  | Daftar laporan berdasarkan tugas tambahan     |
| PUT    | `/tugas-tambahan/:id`           | Memperbarui tugas tambahan (parsial)          |
| GET    | `/monitoring/harian`            | Monitoring harian                             |
| GET    | `/monitoring/mingguan/all`      | Monitoring mingguan semua pegawai             |
| GET    | `/monitoring/bulanan/all`       | Monitoring bulanan semua pegawai              |
| GET    | `/monitoring/laporan/terlambat` | Daftar pegawai yang terlambat membuat laporan |

## Persyaratan Sistem

| Komponen      | Rekomendasi                                  |
| ------------- | -------------------------------------------- |
| Node.js & npm | Node.js 24 LTS (minimum 24.15) dan npm 11+   |
| Database      | MySQL 8.0+                                   |
| Alat          | Prisma CLI (`npx prisma`), Docker (opsional) |

## Instalasi

1. Clone repo dan masuk ke direktori API

```
git clone https://github.com/<organisasi>/semakin6502.git
cd semakin6502/api
```

2. Pasang dependensi

```
npm install
```

3. Konfigurasi variabel lingkungan (`.env`)

```
cp .env.example .env
# lalu isi nilai sesuai lingkungan Anda
```

Variabel umum:
| Nama | Contoh | Keterangan |
| -------------------------- | ---------------------------------------------- | ------------------------------------------- |
| `DATABASE_URL` | `mysql://user:pass@mysql:3306/semakin_6502` | URL koneksi MySQL (wajib). |
| `JWT_SECRET` | `super-secret-key` | Rahasia penandatanganan JWT (wajib). |
| `PORT` | `3000` | Port HTTP (default `3000`). |
| `CORS_ORIGIN` | `https://app.example.com,http://localhost:5173`| Daftar origin yang diizinkan (koma-separated). |
| `WEB_URL` | `https://app.example.com` | Basis URL frontend untuk tautan notifikasi. |
| `THROTTLE_TTL` | `900` | TTL rate limiting (detik). |
| `THROTTLE_LIMIT` | `100` | Jumlah request per TTL. |
| `FONNTE_TOKEN` | `ft_1234567890` | Token API Fonnte (opsional). |
| `WHATSAPP_TOKEN` | `wa_1234567890` | Token API WhatsApp generik (opsional). |
| `WHATSAPP_API_URL` | `https://api.whatsapp.local/send` | URL endpoint API WhatsApp. |
| `PHONE_VALIDATION_ENABLED` | `true` | Aktifkan validasi nomor telepon. |
| `COOKIE_DOMAIN` | `.example.com` | Domain cookie (opsional). |
| `COOKIE_SAMESITE` | `Lax` | Nilai SameSite cookie (opsional). |

## Inisialisasi Database & Data Awal

```
npx prisma generate
npx prisma db push
npm run seed
```

## Menjalankan Aplikasi

Development

```
npm run start:dev
```

Produksi

```
npm run build
npm run start
```

## Testing

- Unit test & coverage: `npm test`
- Linting kode: `npm run lint`

## Deployment

- Docker Compose: gunakan `docker-compose.prod.yml` di akar repo untuk orkestrasi.
- Docker image mandiri: `docker build -t semakin6502-api .` lalu jalankan sesuai `env`.
- PM2: jalankan `pm2 start dist/src/main.js --name semakin6502-api`.

## Lisensi

MIT License.
