# Frontend & UI Audit — SEMAKIN 6502

Tanggal: 1 September 2026

## Executive Summary

Batch ini memigrasikan daftar operasional utama ke pagination server-side, menyatukan konfigurasi Axios, membatalkan request stale, mengganti `xlsx`, memisahkan dashboard management dari shell anggota, dan menutup warning frontend. Perubahan mempertahankan role, scope tim, status, definisi minggu, dan WITA.

Hasil terukur utama:

- frontend lint: 3 warning menjadi 0 error/0 warning;
- frontend test: 23 suite, 66 test lulus tanpa React `act(...)` warning;
- `xlsx` 429.46 kB raw/143.08 kB gzip diganti chunk export 71.69/19.94 kB;
- dashboard route 445.70/122.67 kB menjadi shell 28.38/8.41 kB dan chunk management 418.98/115.63 kB;
- audit production frontend: 6 menjadi 5 vulnerability, critical tetap 0;
- responsive runtime: **NOT VISUALLY VERIFIED** karena backend browser/Node REPL tidak tersedia.

## Frontend Architecture

Alur utama sekarang:

```text
Page
  -> local hook/state + useLatestRequest/useDebouncedValue
  -> apiClient (single Axios ownership)
  -> paginated API/domain endpoint
  -> DataTable + external Pagination/SelectDataShow
```

Routing page tetap lazy. Dashboard menambah boundary role-level: management dimuat melalui `lazy()` dan `Suspense`, sedangkan member shell tidak lagi menarik Recharts/management pada chunk route yang sama (`web/src/pages/dashboard/Dashboard.jsx:18`, `:667`).

Komponen terbesar yang belum dipecah adalah `PenugasanDetailPage` (1763 baris), `TugasTambahanDetailPage` (1706), dan `TabContent` (1230). Pemecahan lebih lanjut sengaja ditunda sampai characterization test untuk permission, status transition, form, dan mutation lebih lengkap.

## Data Fetching

`web/src/lib/apiClient.js` adalah source of truth untuk base URL, credentials, CSRF, camelization, retry terbatas, error handling, cache GET, dan invalidasi mutasi (`:76`, `:88`, `:116`). Konfigurasi duplikat di `main.jsx` dan `utils/http.js` dihapus.

Cache key memakai method, base URL, URL, parameter yang diurutkan stabil, dan session/role/team context (`apiClient.js:47`, `:64`). Regression test membuktikan page, team, dan session tidak berbagi key.

`AbortController` dipakai pada daftar utama, dashboard, monitoring matrix, polling last-update, dan missed-report polling. Cancellation dikenali sebagai kondisi normal dan tidak menghasilkan toast/error user. `useLatestRequest` memastikan hanya response terbaru yang boleh menutup loading atau menulis state.

## Pagination

Consumer bounded:

| Area               | Contract                                       | Evidence                                           |
| ------------------ | ---------------------------------------------- | -------------------------------------------------- |
| Penugasan          | `page`, `limit`, `scope`, team, period, search | `web/src/pages/penugasan/PenugasanPage.jsx:249`    |
| Tugas tambahan     | `page`, `limit`, team, WITA period, search     | `web/src/pages/tambahan/TugasTambahanPage.jsx:235` |
| Laporan management | `page`, `limit`, team, period, search          | `web/src/pages/laporan/LaporanHarianPage.jsx:152`  |

UI membaca `data`, `meta.total`, dan `meta.totalPages`; page kembali ke 1 saat filter/search berubah. Test `TugasTambahanPage` memverifikasi perubahan dari page 2 ke search baru meminta page 1.

Compatibility array backend tetap dipertahankan. Jalur laporan personal dan consumer agregasi dashboard/monitoring belum dihapus karena semantik agregasinya berbeda; API-002 karena itu tetap `PARTIAL`.

## Bundle Analysis

| Chunk                |  Before raw/gzip |   After raw/gzip | Catatan                               |
| -------------------- | ---------------: | ---------------: | ------------------------------------- |
| main/index           | 353.17/116.37 kB | 352.51/116.06 kB | stabil                                |
| Dashboard route      | 445.70/122.67 kB |    28.38/8.41 kB | management dipisah                    |
| Management dashboard |        tergabung | 418.98/115.63 kB | hanya role management                 |
| Excel export         | 429.46/143.08 kB |   71.69/19.94 kB | lazy `write-excel-file`               |
| jsPDF                | 388.85/128.10 kB | 388.85/128.10 kB | tetap lazy, tidak diganti             |
| Monitoring           |   57.66/15.47 kB |   58.88/15.70 kB | naik kecil karena cancellation guards |

Asset buku panduan 6,027.96 kB tetap file statis, tidak masuk JS, dan diberi cache Nginx 30 hari (`web/nginx.conf`).

## Component Complexity

Dashboard split dinilai aman karena boundary mengikuti role yang sudah ada dan test admin/pimpinan/member tetap lulus. Pemecahan tiga feature component besar tidak dipaksakan: perubahan tanpa characterization test yang cukup berisiko mengubah authorization, sinkronisasi status, dan pelaporan.

Logic workbook dipisahkan menjadi pure transform `buildMissedReportsSheet` (`web/src/pages/monitoring/export/missedReportsWorkbook.js:23`) dan diuji sebelum library menulis file. Ini menjadi contoh boundary semantik yang aman.

## UI Consistency

- daftar Penugasan dan Tugas Tambahan sekarang memakai pola pagination eksternal yang sama;
- loading, empty, error, dan success state tetap eksplisit;
- status tetap memakai mapping/badge terpusat dan tidak hanya mengandalkan warna;
- PDF dan Excel tetap lazy dan tombol export mempertahankan perilaku sebelumnya;
- tabel desktop tetap memakai horizontal overflow pada viewport sempit, tanpa memaksakan konversi global ke cards.

## Responsive Review

Status: **NOT VISUALLY VERIFIED**.

Source review menunjukkan sidebar responsif, filter wrapping, horizontal table overflow, modal `max-h-[85vh]`, dan pagination wrapping. Namun viewport 1920×1080, 1366×768, 768, dan 390 tidak dijalankan secara runtime karena tool browser yang diwajibkan tidak tersedia setelah discovery. Tidak ada klaim bahwa masalah visual sudah selesai.

Checklist runtime tersisa: dashboard chart overflow, monitoring matrix, filter toolbar, detail assignment, modal create/edit, pagination 390 px, dan management tables.

## Accessibility

Modal memiliki `role=dialog`, `aria-modal`, label/description binding, Escape close, focus trap, initial focus, dan kini mengembalikan focus ke pemicu setelah unmount (`web/src/components/ui/Modal.jsx`). Timer animasi juga dibersihkan agar tidak menulis state setelah unmount.

Picker bulan/tahun/minggu diberi accessible name. Icon search ditandai dekoratif. Icon-only action yang ditinjau memakai `aria-label`, dan pagination memiliki `aria-current` serta nama previous/next.

## Findings

| ID      | Finding                                   | Status                         |
| ------- | ----------------------------------------- | ------------------------------ |
| FUI-001 | List utama unbounded/double pagination    | DONE untuk consumer utama      |
| FUI-002 | Tiga ownership Axios/cache                | DONE                           |
| FUI-003 | Response lama dapat menimpa filter baru   | DONE pada area risiko utama    |
| FUI-004 | `xlsx` advisory dan chunk besar           | DONE                           |
| FUI-005 | Dashboard management membebani semua role | DONE                           |
| FUI-006 | Komponen detail/TabContent sangat besar   | PARTIAL, refactor ditunda aman |
| FUI-007 | Frontend lint/act warning                 | DONE                           |
| FUI-008 | Review empat viewport                     | NOT VISUALLY VERIFIED          |

## Implemented Changes

- pagination server-side dan search/filter DB untuk tiga daftar utama;
- request cancellation dan stale-response guard;
- cache context session/role/team serta deterministic cache key;
- single Axios transport;
- `xlsx` diganti `write-excel-file`, tetap lazy, transform diuji;
- dashboard management dipisah lazy;
- modal focus restoration/timer cleanup dan accessible picker names;
- PDF static cache policy;
- regression tests cache, workbook, filter/page reset, dan API query shape.

## Before / After

Before: daftar utama melakukan filter/pagination setelah array besar diterima; konfigurasi Axios tersebar; `xlsx` membawa chunk 429.46 kB dan advisory; Dashboard 445.70 kB dimuat sebagai satu route; lint 3 warning dan test memunculkan `act` warning.

After: request list bounded dan filter dilakukan server-side; satu transport mengelola HTTP/cache/cancellation; export Excel 71.69 kB; member hanya mengambil Dashboard shell 28.38 kB; lint dan test warning frontend nol.

## Remaining Work

1. Jalankan visual runtime empat viewport dengan data/role fixture saat browser tersedia.
2. Tambah characterization test untuk permission/status/form detail sebelum split `PenugasanDetailPage`, `TugasTambahanDetailPage`, atau `TabContent` lebih jauh.
3. Evaluasi endpoint aggregate khusus sebelum menghapus compatibility array legacy.
4. Profil Recharts/management dashboard di perangkat target sebelum split chart tambahan.
5. Tangani 171 warning backend bertahap per modul; bukan scope cleanup massal frontend batch ini.
