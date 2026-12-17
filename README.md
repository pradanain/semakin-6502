# SEMAKIN 6502

SEMAKIN (Sistem Monitoring Kinerja) adalah platform internal untuk mencatat aktivitas harian pegawai, mengelola penugasan mingguan, dan menyajikan ringkasan kinerja lintas tim bagi pimpinan. Solusi ini terdiri atas layanan backend (NestJS + Prisma) dan frontend (React + Vite) yang berkomunikasi melalui API dengan sesi berbasis cookie JWT.

## Fitur Utama

- Autentikasi berbasis cookie JWT dengan peran: admin, pimpinan, ketua, anggota.
- Manajemen tim, master kegiatan, penugasan mingguan, dan tugas tambahan.
- Pencatatan laporan harian beserta sinkronisasi status penugasan.
- Monitoring harian/mingguan/bulanan dan notifikasi in-app.
- Skrip seeding Prisma (`npm run seed`) untuk menyiapkan data awal.
- Integrasi notifikasi WhatsApp (melalui Fonnte) saat penugasan dibuat.

## Struktur Folder

```
.
├─ api/                # Layanan backend NestJS (lihat api/README.md)
├─ web/                # Layanan frontend React/Vite (lihat web/README.md)
├─ docker/             # Konfigurasi Docker tambahan (MySQL, nginx, dsb.)
├─ docs/               # Dokumentasi & skrip tambahan
├─ docker-compose.yml  # Orkestrasi untuk pengembangan
├─ docker-compose.prod.yml
├─ deploy.sh           # Skrip deployment berbasis Docker Compose
├─ semakin_6502.sql    # Dump database awal (opsional untuk impor manual)
└─ README.md           # Berkas ini
```

Dokumentasi tambahan tersedia di folder `docs/` (misalnya: `docs/cleanup-duplicate-teams.sql`).

## Persyaratan Sistem

- Sistem operasi: Linux, macOS, atau Windows (WSL2 disarankan).
- Node.js: v24 LTS (minimum v24.15 untuk tooling upgrade platform).
- npm: v11 atau lebih baru.
- Docker Engine v24+ dan Docker Compose v2+ (opsional namun disarankan).
- MySQL 8.0+ (bila menjalankan backend tanpa Docker).

## Instalasi Cepat

1. Clone repository

```
git clone https://github.com/<organisasi>/semakin6502.git
cd semakin6502
```

2. Salin variabel lingkungan

```
cp .env.example .env
```

Lengkapi nilai minimal seperti `MYSQL_ROOT_PASSWORD`, `MYSQL_DATABASE`, dan sesuaikan `MYSQL_ROOT_HOST`.

3. Konfigurasi layanan per workspace (opsional jika tanpa Docker)

- Backend: salin `api/.env.example` menjadi `api/.env` lalu sesuaikan koneksi database (bisa menunjuk MySQL dari Docker di `127.0.0.1:3307`).
- Frontend: `web/.env.development` disiapkan untuk basis path relatif `/api`.

## Menjalankan Layanan

### Opsi A - Docker Compose (disarankan)

```
docker compose up --build
```

- Backend: `http://localhost:3002` (atau sesuai `BACKEND_PORT`).
- Frontend: `http://localhost:5173`.
- MySQL host: `127.0.0.1:3307` (hanya diekspos ke host).

Catatan pengembangan: nginx dev (`web/nginx.dev.conf`) menggunakan HTTP sehingga tidak perlu sertifikat TLS lokal.

### Opsi B - Menjalankan Manual

Backend

```
cd api
npm install
npx prisma generate
npx prisma db push
npm run seed
npm run start:dev
```

Frontend

```
cd web
npm install
npm run dev
```

Seeding saat seluruh stack berjalan via Docker:

```
docker compose exec backend npm run seed
```

## Troubleshooting Singkat

- MySQL downgrade error (InnoDB DD) saat berpindah 8.4.x → 8.0.x: gunakan image MySQL 8.4 LTS atau reset volume data dev.
- Port 3307 bentrok: ubah `MYSQL_HOST_PORT` pada `.env` (mis. 3308) atau hentikan proses yang memakai port tersebut.
- Error backend `Plugin 'mysql_native_password' is not loaded`: gunakan plugin default `caching_sha2_password` (lihat skrip init di `docker/mysql/init.sql`).

## Pengujian & Kualitas Kode

- Jalankan lint seluruh workspace:

```
npm run lint
```

- Format kode (Prettier):

```
npm run format
```

- Pengujian per layanan:

```
cd api && npm test && npm run lint
cd web && npm test && npm run lint
```

## Panduan Deployment

1. Pastikan host sudah login ke registry container.
2. Jalankan skrip deployment:

```
./deploy.sh
```

Skrip ini menarik image terbaru dan menjalankan `docker-compose -f docker-compose.prod.yml up -d`.

## Kontribusi

- Gunakan konvensi [Conventional Commits](https://www.conventionalcommits.org/).
- Buka PR dari branch fitur; sertakan hasil `npm test` dan `npm run lint`.

## Lisensi

Proyek ini dirilis di bawah lisensi MIT (lihat berkas `LICENSE`).
