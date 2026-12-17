# SEMAKIN 6502 Web

Frontend resmi SEMAKIN 6502 dibangun menggunakan React 19, Vite, dan Tailwind CSS. Aplikasi ini menyediakan antarmuka bagi pegawai untuk mengisi laporan serta menampilkan monitoring kinerja bagi pimpinan.

## Teknologi Utama

- React 19 + Vite
- Tailwind CSS dan [shadcn/ui](https://ui.shadcn.com/)
- React Router v7
- Axios untuk komunikasi API
- Jest + Testing Library untuk pengujian

## Persyaratan Sistem

- Node.js 20 LTS atau lebih baru (aplikasi diuji pada Node.js 20.x)
- npm 10 atau lebih baru
- Opsional: Docker & Docker Compose bila hendak menjalankan seluruh stack dari root repositori

## Struktur Direktori

```
web/
├─ src/
│  ├─ pages/        # halaman aplikasi
│  ├─ components/   # komponen UI dan DataTable
│  ├─ routes/       # konfigurasi routing
│  ├─ hooks/        # custom hooks
│  ├─ lib/, utils/  # helper umum
│  └─ __tests__/    # unit test
├─ public/          # aset statis
└─ tailwind.config.js
```

## Instalasi

1. Klon repositori dan masuk ke direktori frontend

```
git clone https://github.com/<organisasi>/semakin6502.git
cd semakin6502/web
```

2. Pasang dependensi aplikasi

```
npm install
```

3. Konfigurasi variabel lingkungan

- Salin salah satu templat `.env` sesuai kebutuhan:

```
cp .env.development .env         # pengembangan lokal (proxy /api -> http://localhost:3000)
# cp .env.docker .env            # saat dibangun & dijalankan via Docker (nginx mem-proxy /api)
```

- Nilai default `.env.development` dan `.env.docker` menggunakan basis relatif `/api`.
- Vite sudah mem-proxy `/api` ke backend lokal pada `http://localhost:3000` (lihat `vite.config.js`).
- Untuk skenario khusus, Anda dapat mengubah `VITE_API_URL` ke URL absolut (mis. `http://localhost:3000`).

Variabel lingkungan utama:
| Nama | Contoh nilai | Deskripsi |
| -------------- | ------------ | ------------------------------------------------ |
| `VITE_API_URL` | `/api` | Basis API (relatif `/api` atau absolut `http`). |

4. Jalankan server pengembangan

```
npm run dev                   # membaca konfigurasi .env (mode development)
npm run dev -- --mode docker  # menggunakan variabel dari .env.docker
```

Aplikasi tersedia di `http://localhost:5173`.

## Testing

```
npm test        # unit test (Jest + Testing Library)
npm run lint    # ESLint
```

## Fitur Penting

### Monitoring

Halaman `/monitoring` menampilkan progres harian, mingguan, dan bulanan bagi pengguna dengan role admin, ketua tim, atau pimpinan. Tab harian menyediakan matriks bulanan yang menggambarkan aktivitas setiap pegawai.

### DataTable

Komponen `DataTable` (`src/components/ui/DataTable`) menyediakan:

- pencarian global dan filter per kolom
- paginasi dan sorting
- pemilihan baris opsional

### Notifikasi

Ikon lonceng di header menampilkan notifikasi terbaru. Pengguna dapat menandai seluruh notifikasi sebagai sudah dibaca atau membuka item tertentu untuk menuju halaman terkait.

## Deployment

1. Bangun aset statis untuk produksi:

```
npm run build
```

2. Tinjau hasil build secara lokal (opsional):

```
npm run preview
```

3. Unggah isi folder `dist/` ke layanan hosting statis pilihan Anda (mis. Nginx, Netlify, Vercel) atau jalankan via Docker menggunakan templat Nginx di repo ini.

## Kontribusi

- Ikuti panduan kontribusi pada README utama (`../README.md`).
- Gunakan cabang fitur (`feature/<deskripsi>`) lalu buka Pull Request ke cabang utama.
- Sertakan hasil `npm test` dan `npm run lint` pada deskripsi PR.

## Lisensi

Dirilis di bawah lisensi MIT (`../LICENSE`).
