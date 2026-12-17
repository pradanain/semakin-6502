# Technical Audit — SEMAKIN 6502

Tanggal audit: 31 Agustus 2026; pembaruan platform: 1 September 2026

## Executive Summary

SEMAKIN 6502 adalah aplikasi monitoring kinerja internal dengan React/Vite di frontend, NestJS/Prisma di backend, MySQL sebagai sumber data utama, Redis untuk cache, dan Fonnte/WhatsApp sebagai integrasi eksternal. Alur bisnis utamanya konsisten: pengguna masuk, hak akses ditentukan oleh role dan keanggotaan tim, penugasan dibuat, pegawai mengirim laporan, lalu admin/pimpinan/ketua memonitor agregasinya.

Audit menemukan risiko paling penting pada otorisasi monitoring berbasis tim, endpoint role yang terbuka, relasi Prisma yang mengembalikan seluruh objek pengguna (termasuk hash password), file environment/backup yang masih dilacak Git, dan log WhatsApp yang memuat data pribadi. Temuan tersebut sudah diperbaiki tanpa mengubah kontrak response bisnis yang dipakai UI. Dua route statis yang berpotensi tertangkap route `:id` juga sudah diperbaiki.

Perbaikan terukur lain meliputi empat composite/supporting index, batas 50 notifikasi terbaru, invalidasi cache browser setelah mutasi/logout, upgrade dependency terfokus, hardening Docker, dan sinkronisasi umur cookie/JWT untuk opsi “ingat saya”. Baseline `npm audit --omit=dev` berubah dari 35 vulnerability (1 critical, 20 high, 14 moderate) menjadi 25 (0 critical, 14 high, 11 moderate).

Batch production security dan scalability berikutnya menutup desain runtime MySQL root, credential bootstrap hardcoded, JWT tanpa revocation/version check, Swagger production yang terbuka, fan-out query bulk assignment, serta filter month/week yang sebelumnya berjalan di JavaScript. Deployment migration/index dan benchmark tetap belum diklaim selesai karena tidak ada MySQL representatif. Endpoint daftar kini memiliki pagination opt-in dengan limit maksimum, tetapi jalur array legacy sengaja masih tersedia sehingga item tersebut tetap `PARTIAL` sampai consumer lama dimigrasikan.

Batch platform berikutnya menaikkan backend dari NestJS 10 ke NestJS 11, menyelaraskan runtime ke Node 24 LTS, dan memverifikasi MySQL/Redis serta flow auth/cache pada container disposable. NestJS 12 ditahan karena peer `@nestjs/throttler` belum mendukung v12 dan dry-run schematics belum bersih. Audit production backend standalone kini 2 moderate, 0 high, 0 critical. Detail evidence ada di `docs/NESTJS_PLATFORM_UPGRADE.md`.

Batch data-layer kemudian menaikkan Prisma CLI/client dari 5.22.0 ke 6.19.3 tanpa mengubah schema atau 31 migration historis. Clean install, 29 suite/142 test backend, 23 suite/66 test frontend, Docker Node 24, migration deploy/seed MySQL 8.4, transaksi CRUD, auth/monitoring, dan invalidasi Redis lulus. Audit backend standalone tetap 2 moderate tanpa high/critical setelah override `deepmerge-ts` terverifikasi. Prisma 7 hanya dinilai dan ditahan sebagai batch ESM/adapter terpisah. Detail ada di `docs/PRISMA_6_UPGRADE.md`.

## Scope, Method, and Limitations

Scope mencakup README, package/workspace configuration, seluruh controller/service utama, Prisma schema/migration/seed, route dan data fetching frontend, Docker/Compose/nginx/deploy script, authentication/authorization, monitoring/dashboard, notification, serta Fonnte.

Validasi yang dilakukan:

- static source review dan pencarian seluruh endpoint/query utama;
- Prisma format dan schema validation;
- unit/component test backend dan frontend;
- ESLint backend dan frontend;
- production build backend dan frontend;
- `npm audit --omit=dev` sebelum/sesudah;
- `docker compose -f docker-compose.prod.yml config --quiet` dengan placeholder non-rahasia.

MySQL dan aplikasi tidak aktif selama audit, sehingga latency API, payload jaringan, `EXPLAIN`, dan `EXPLAIN ANALYZE` tidak dapat diukur terhadap data representatif. Review UI/UX dilakukan secara statis dan dari output build. Review visual runtime pada resolusi 1920/1366/tablet/mobile belum dilakukan karena browser automation yang disyaratkan tidak tersedia pada sesi ini. Semua estimasi impact di bawah ditandai sebagai estimasi, bukan benchmark produksi.

## Architecture

### Runtime topology

```text
Browser (React 19 + Vite)
  -> Axios / cookie JWT / double-submit CSRF
  -> Nginx /api reverse proxy
  -> NestJS controllers + guards + DTO validation
  -> services + Prisma Client
  -> MySQL 8.4

NestJS services
  -> Redis cache (monitoring/assignment/report reads)
  -> Fonnte/WhatsApp (assignment notification)
```

### Technology inventory

| Layer            | Technology                                              | Evidence                                                           |
| ---------------- | ------------------------------------------------------- | ------------------------------------------------------------------ |
| Frontend         | React 19, Vite 7, React Router 7, Axios, Tailwind       | `web/package.json`, `web/vite.config.js`                           |
| Backend          | NestJS 11, TypeScript, Passport JWT, class-validator    | `api/package.json`, `api/src/app.module.ts`                        |
| Data             | Prisma 6.19.3 and MySQL                                 | `api/package.json`, `api/prisma/schema.prisma`                     |
| Session/security | JWT in httpOnly cookie plus readable CSRF cookie/header | `api/src/modules/auth/auth.controller.ts:20`, `api/src/main.ts:33` |
| Cache            | Nest cache-manager and Redis                            | `api/src/core/cache/cache.module.ts:4`                             |
| External service | Fonnte-compatible WhatsApp API                          | `api/src/modules/notifications/whatsapp.service.ts:58`             |
| Deployment       | Multi-stage Docker, Compose, Nginx TLS reverse proxy    | `api/Dockerfile`, `web/Dockerfile`, `docker-compose.prod.yml`      |

### Role and workflow model

- `admin`: administrasi pengguna/tim/role, master kegiatan, penugasan, laporan, dan seluruh monitoring.
- `pimpinan`: dashboard dan monitoring lintas tim; tidak mengelola data master.
- `ketua`: mengelola kegiatan/penugasan dan melihat agregat hanya untuk tim yang dipimpin.
- `anggota`: melihat tugas dan mengirim laporan/tugas tambahan sendiri; tidak mendapat agregat monitoring tim.

Role berasal dari signed JWT yang dibuat server, bukan dari request frontend. Keanggotaan/leadership tim dicek ulang melalui tabel `Member` untuk akses agregat yang sensitif (`api/src/modules/monitoring/services/monitoring-access.service.ts:52`).

## System and Feature Inventory

| Feature                 | Frontend                                                | API                                                      | Backend service                           | Prisma model/query                               |
| ----------------------- | ------------------------------------------------------- | -------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------ |
| Login/logout/session    | `LoginPage`, `useAuth`                                  | `/auth/login`, `/auth/logout`, `/auth/me`                | `AuthService`                             | `User`, `UserRole`, `Member`                     |
| User management/profile | `UsersPage`, `ProfilePage`                              | `/users`, `/users/profile`                               | `UsersService`                            | `User`, `UserRole`, `Member`                     |
| Team management         | `TeamsPage`                                             | `/teams`, `/teams/all`, `/teams/member`                  | `TeamsService`                            | `Team`, `Member`                                 |
| Master kegiatan         | `MasterKegiatanPage`                                    | `/master-kegiatan`                                       | `MasterKegiatanService`                   | `MasterKegiatan`, `Team`                         |
| Penugasan mingguan      | `PenugasanPage`, `PenugasanDetailPage`                  | `/penugasan`, `/penugasan/bulk`, `/penugasan/minggu/all` | `PenugasanService`                        | `Penugasan`, `MasterKegiatan`, `User`            |
| Tugas tambahan          | `TugasTambahanPage/DetailPage`                          | `/tugas-tambahan`, `/tugas-tambahan/all`                 | `TugasTambahanService`                    | `KegiatanTambahan`, `LaporanHarian`              |
| Laporan harian/export   | `LaporanHarianPage`                                     | `/laporan`, `/laporan/mine`, `/laporan/mine/export`      | `LaporanService`                          | `LaporanHarian`, `Penugasan`, `KegiatanTambahan` |
| Monitoring              | `MonitoringPage`, `TabContent`, matrix/table components | `/monitoring/harian*`, `/mingguan*`, `/bulanan*`         | `MonitoringService`                       | agregasi tiga model pekerjaan/laporan            |
| Keterlambatan           | `MissedReportsPage`                                     | `/monitoring/laporan/terlambat`                          | `MonitoringService`                       | `User` + laporan terakhir                        |
| In-app notification     | `Layout`                                                | `/notifications`                                         | `NotificationsService`, `ReminderService` | `Notification`                                   |
| WhatsApp                | tidak langsung                                          | dipicu assignment                                        | `WhatsappService`                         | lookup `User.phone`                              |

## Findings Register

Severity menunjukkan dampak sebelum perbaikan. `DONE` berarti sudah diimplementasikan pada audit ini; `TODO` berarti masih diperlukan.

| ID       | Area                 | Severity | Problem                                                                                                                                           | Evidence                                                                                                                                                                                          | Recommendation                                                                                                | Status                          |
| -------- | -------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| SEC-001  | Security/API         | P0       | Relasi `user/pegawai: true` dapat mengekspose hash password pada response                                                                         | selector aman kini terpusat di `api/src/shared/prisma/public-user-select.ts:7`; seluruh pemakaian ada di service terkait                                                                          | Selalu gunakan public-field `select`                                                                          | DONE                            |
| SEC-002  | Authorization        | P0       | Scope monitoring non-management dapat jatuh ke data global/pegawai lain bila membership tidak ditemukan atau `teamId` kosong                      | `api/src/modules/monitoring/services/monitoring-access.service.ts:16` dan `:52`                                                                                                                   | Fail closed dan validasi leadership server-side                                                               | DONE                            |
| SEC-003  | Authorization        | P0       | Endpoint `/roles` tidak memiliki guard admin                                                                                                      | `api/src/modules/roles/roles.controller.ts:17`                                                                                                                                                    | JWT + RolesGuard + admin only                                                                                 | DONE                            |
| SEC-004  | Repository           | P0       | `.env`, dump Redis, backup SQL, build dan coverage dilacak Git                                                                                    | `.gitignore`; staged removals dari Git index                                                                                                                                                      | Hapus dari index, rotate credential, purge history terkoordinasi                                              | PARTIAL                         |
| SEC-005  | Authorization        | P1       | `/tugas-tambahan/all` milik ketua tanpa `teamId` dapat menjadi unscoped                                                                           | `api/src/modules/laporan/tugas-tambahan.controller.ts:50`                                                                                                                                         | Turunkan scope ke seluruh team yang benar-benar dipimpin                                                      | DONE                            |
| SEC-006  | Session              | P1       | Logout saja tidak dapat membatalkan bearer/JWT yang dicuri dan role claim dapat stale                                                             | `api/src/modules/auth/jwt.strategy.ts:28`, `:45`; `api/src/modules/users/users.service.ts:342`; migration `20260831010000_add_user_token_version`                                                 | Validasi user/tokenVersion/role terkini dan sediakan revoke seluruh sesi                                      | DONE                            |
| SEC-007  | Database             | P1       | Production backend memakai MySQL root                                                                                                             | `docker-compose.prod.yml:41`, `:44`; `docker/mysql/10-create-app-user.sh:32`; `deploy.sh:26`                                                                                                      | Deploy runtime DML user dan migration-only user terpisah sesuai runbook                                       | READY FOR OPERATION             |
| SEC-008  | Database             | P1       | Init SQL memuat password application user hardcoded                                                                                               | `.env.example:10`; `docker/mysql/10-create-app-user.sh:29`                                                                                                                                        | Supply semua password dari secret environment; rotate nilai lama                                              | READY FOR OPERATION             |
| SEC-009  | Observability        | P1       | Log WhatsApp menyimpan target/payload/message provider yang bisa berisi PII                                                                       | logging aman kini di `api/src/modules/notifications/whatsapp.service.ts:53`, `:100`                                                                                                               | Mask target dan jangan log body/payload                                                                       | DONE                            |
| API-001  | Routing              | P1       | `GET :id` mendahului route statis `profile` dan `minggu/all`                                                                                      | urutan baru `api/src/modules/users/users.controller.ts:51`, `:67`; `api/src/modules/kegiatan/penugasan.controller.ts:66`, `:80`                                                                   | Letakkan route statis sebelum dynamic param                                                                   | DONE                            |
| API-002  | API                  | P1       | Consumer daftar utama sebelumnya memakai array unbounded                                                                                          | consumer bounded di `web/src/pages/penugasan/PenugasanPage.jsx:249`, `web/src/pages/tambahan/TugasTambahanPage.jsx:235`, dan laporan management `web/src/pages/laporan/LaporanHarianPage.jsx:152` | Pertahankan compatibility untuk consumer agregasi/legacy yang belum aman dimigrasikan                         | PARTIAL                         |
| API-003  | API                  | P2       | Swagger selalu tersedia termasuk production                                                                                                       | `api/src/core/config/swagger.config.ts:3`; `api/src/main.ts:66`                                                                                                                                   | Production closed by default, hanya aktif bila eksplisit                                                      | DONE                            |
| DB-001   | Database             | P1       | Lookup membership leadership belum memiliki index yang sesuai urutan filter                                                                       | `api/prisma/schema.prisma:46`                                                                                                                                                                     | Composite `(teamId,isLeader,userId)`                                                                          | DONE                            |
| DB-002   | Database             | P1       | Query laporan per pegawai/rentang tanggal hanya memiliki urutan index kebalikan                                                                   | `api/prisma/schema.prisma:98`, `:99`                                                                                                                                                              | Tambahkan `(pegawaiId,tanggal)` dan pertahankan kebalikan untuk query date-first                              | DONE                            |
| DB-003   | Database             | P2       | Lookup user berdasarkan role membutuhkan supporting index sisi `roleId`                                                                           | `api/prisma/schema.prisma:143`                                                                                                                                                                    | Index `UserRole(roleId)`                                                                                      | DONE                            |
| DB-004   | Database             | P2       | Inbox unread/newest perlu filter dan order yang sama                                                                                              | `api/prisma/schema.prisma:155`                                                                                                                                                                    | Composite `(userId,isRead,createdAt)`                                                                         | DONE                            |
| DB-005   | Query                | P1       | Bulk assignment melakukan lookup user dan insert assignment/notifikasi per item                                                                   | `api/src/modules/kegiatan/penugasan.service.ts:349`, `:355`, `:357`; query-shape test `api/test/penugasan.service.spec.ts:177`                                                                    | Prefetch user dan batch insert; delivery WhatsApp tetap setelah DB commit                                     | DONE                            |
| DB-006   | Query                | P2       | Filter minggu laporan dilakukan setelah seluruh record bulan diambil                                                                              | `api/src/shared/calendar/week-of-month.ts:17`; `api/src/modules/laporan/laporan.service.ts:130`                                                                                                   | Half-open WITA range di query DB dengan characterization boundary tests                                       | DONE                            |
| DB-007   | Migration            | P1       | Index dan tokenVersion belum diterapkan/diverifikasi pada MySQL representatif                                                                     | `docs/PRODUCTION_MIGRATION_RUNBOOK.md:8`, `:19`, `:73`                                                                                                                                            | Backup, migrate deploy, status, SHOW INDEX, lalu EXPLAIN ANALYZE                                              | READY FOR OPERATION             |
| PERF-001 | API                  | P2       | Notifikasi pengguna sebelumnya tidak dibatasi                                                                                                     | `api/src/modules/notifications/notifications.service.ts:19`                                                                                                                                       | Ambil 50 terbaru; tambah cursor bila UI memerlukan histori                                                    | DONE                            |
| FE-001   | Correctness/Security | P1       | Cache Axios 5 detik tidak dihapus pada mutasi/logout, memungkinkan stale/cross-session response di tab yang sama                                  | `web/src/utils/http.js:6`, `:95`; `web/src/pages/layout/Layout.jsx:177`                                                                                                                           | Clear cache pada mutasi dan logout                                                                            | DONE                            |
| FE-002   | Correctness          | P1       | Proxy Vite meneruskan prefix `/api` padahal backend route tidak memakai prefix                                                                    | `web/vite.config.js:18`                                                                                                                                                                           | Rewrite `/api` ke root backend                                                                                | DONE                            |
| FE-003   | Authorization UX     | P1       | Anggota dapat membuka menu/route monitoring walau agregat ditujukan management/ketua                                                              | `web/src/routes/AppRoutes.jsx:136`, `:144`; `web/src/pages/layout/Sidebar.jsx:38`                                                                                                                 | Selaraskan route/menu dengan server-side RBAC                                                                 | DONE                            |
| FE-004   | Maintainability      | P2       | Detail penugasan ~1763 baris, detail tambahan ~1706, dan `TabContent` ~1230 masih berisiko tinggi untuk dipecah tanpa test karakterisasi tambahan | Dashboard sudah dipisah pada boundary role di `web/src/pages/dashboard/Dashboard.jsx:18`; transform workbook memiliki characterization test                                                       | Tambah test perilaku detail sebelum pemecahan semantic berikutnya                                             | PARTIAL                         |
| FE-005   | Performance          | P2       | Dashboard route dan library ekspor besar                                                                                                          | lazy management boundary `web/src/pages/dashboard/Dashboard.jsx:667`; hasil build: Dashboard shell 28.38 kB, management 418.98 kB                                                                 | Pertahankan boundary; split chart lebih lanjut hanya bila profil runtime menunjukkan manfaat                  | DONE                            |
| FE-006   | Dependency           | P1       | `xlsx@0.18.5` high-risk dan chunk 429.46 kB raw                                                                                                   | `write-excel-file` di `web/package.json:39`; lazy import `MissedReportsPage.jsx:268`; transform test terpisah                                                                                     | Pantau advisory dependency baru dan pertahankan lazy load                                                     | DONE                            |
| DEP-001  | Dependency           | P1       | Baseline memiliki vulnerability critical pada jsPDF dan high pada Axios/router/PostCSS                                                            | `web/package.json` dan audit lockfile                                                                                                                                                             | Upgrade terfokus serta regression test                                                                        | DONE                            |
| DEP-002  | Dependency           | P1       | Baseline Nest 10/Express chain memiliki high advisory dan meminta major framework                                                                 | `api/package.json`; `docs/NESTJS_PLATFORM_UPGRADE.md`                                                                                                                                             | Nest 11 sudah verified dan jalur high hilang; ulangi checkpoint v12 setelah peer throttler/tooling kompatibel | DONE FOR ADVISORY; V12 DEFERRED |
| DEP-003  | Dependency           | P2       | `cache-manager-redis-yet@5.1.5` deprecated                                                                                                        | `api/package.json`; `api/src/core/cache/cache.module.ts`; `docs/NESTJS_PLATFORM_UPGRADE.md`                                                                                                       | Adapter sudah diganti `@keyv/redis`; pertahankan outage/reconnect regression coverage                         | DONE                            |
| DEV-001  | DevOps               | P1       | Redis production dipublikasikan ke host tanpa kebutuhan                                                                                           | `docker-compose.prod.yml:22-31`                                                                                                                                                                   | Hapus host port dan gunakan internal network                                                                  | DONE                            |
| DEV-002  | DevOps               | P1       | Backend runtime berjalan sebagai root                                                                                                             | `api/Dockerfile:44`                                                                                                                                                                               | Copy dengan ownership tepat dan `USER node`                                                                   | DONE                            |
| DEV-003  | DevOps               | P2       | Redis tidak memiliki healthcheck dependency                                                                                                       | `docker-compose.prod.yml:26`, `:56`                                                                                                                                                               | Tambah healthcheck dan conditional dependency                                                                 | DONE                            |
| DEV-004  | Build                | P1       | Fresh `npm ci` tidak menghasilkan Prisma client sehingga build/test gagal                                                                         | `api/package.json:10`                                                                                                                                                                             | Jalankan `prisma generate` pada postinstall                                                                   | DONE                            |
| DEV-005  | DevOps               | P2       | Backend/frontend belum memiliki readiness/liveness container yang representatif                                                                   | `api/src/health.controller.ts:17`; `api/Dockerfile:46`; `web/Dockerfile:28`; `docker-compose.prod.yml:63`, `:87`                                                                                  | Backend cek DB, frontend cek nginx internal tanpa dependency chain non-kritis                                 | DONE                            |
| QA-001   | Testing              | P1       | Tidak ada regression test eksplisit untuk fail-closed monitoring scope                                                                            | `api/src/modules/monitoring/__tests__/monitoring-access.service.spec.ts:19`                                                                                                                       | Tambah unauthorized/non-member/multi-team cases                                                               | DONE                            |
| QA-002   | Code quality         | P2       | Baseline backend pernah memiliki 171 warning historis                                                                                             | `docs/BACKEND_MAINTAINABILITY_AUDIT.md`; backend/frontend lint final 0 error/0 warning                                                                                                            | Pertahankan lint gate tanpa menghapus angka baseline historis                                                 | DONE                            |
| QA-003   | Testing              | P2       | Frontend test sebelumnya menghasilkan React `act(...)` warnings                                                                                   | full run 23 suite/66 test tanpa act warning; async assertion diperbaiki di `TugasTambahanPage.test.jsx`                                                                                           | Pertahankan `findBy`/`waitFor` untuk transition async                                                         | DONE                            |
| UI-001   | UI/UX                | P2       | Primitive tersedia tetapi aksesibilitas/filter/modal belum konsisten                                                                              | focus restore dan timer cleanup `web/src/components/ui/Modal.jsx`; accessible names picker; tabel utama memakai pagination eksternal                                                              | Lanjutkan konsolidasi semantic per feature tanpa redesign                                                     | PARTIAL                         |
| UI-002   | Responsive           | P2       | Review runtime 1920/1366/tablet/mobile belum dapat dilakukan                                                                                      | browser/Node REPL tidak tersedia setelah tool discovery pada batch ini                                                                                                                            | Jalankan visual regression checklist dengan data fixture                                                      | NOT VISUALLY VERIFIED           |
| PERF-002 | Benchmark            | P1       | Efek index dan latency endpoint belum diukur dengan data representatif                                                                            | `docs/PRODUCTION_MIGRATION_RUNBOOK.md`                                                                                                                                                            | Jalankan baseline dan EXPLAIN ANALYZE di staging                                                              | NOT BENCHMARKED                 |

## Critical Findings

Empat risiko P0 ditemukan. Tiga sudah ditutup di source: kebocoran hash password, bypass scope monitoring, dan endpoint role terbuka. Git index juga sudah dibersihkan, tetapi dianggap `PARTIAL` sampai seluruh credential yang pernah ter-commit dirotasi dan history dibersihkan melalui prosedur terkoordinasi. Tidak ada isi secret yang disalin ke laporan ini.

## Backend

Controller umumnya tipis dan delegasi ke service sudah jelas. Boundary modul auth/users/teams/kegiatan/laporan/monitoring/notifications cukup mudah diikuti. Risiko maintainability utama ada pada `LaporanService` (~1161 baris) dan `MonitoringService` (~1184 baris), banyak shape query bertipe `any`, serta normalisasi tanggal/minggu yang tersebar. Refactor besar tidak dilakukan karena business logic minggu, timezone WITA, status, dan sinkronisasi laporan sangat sensitif.

Error handling external API sudah memiliki timeout 10 detik dan retry untuk error server. Assignment utama tidak dibatalkan hanya karena WhatsApp gagal. Langkah berikutnya adalah memisahkan delivery external dari request utama menggunakan outbox/worker dan idempotency key, bukan menambah retry tanpa batas.

## Database

Model utama adalah `User`, `Team`, `Member`, `MasterKegiatan`, `Penugasan`, `LaporanHarian`, `KegiatanTambahan`, `Role`, `UserRole`, dan `Notification` (`api/prisma/schema.prisma:11-155`). Migration `20260831000000_add_query_indexes` hanya menambahkan index dan tidak menghapus/mengubah data.

Index baru dan query yang dibantu:

| Index                                   | Query yang dibantu                              | Trade-off                                              |
| --------------------------------------- | ----------------------------------------------- | ------------------------------------------------------ |
| `Member(teamId,isLeader,userId)`        | verifikasi ketua/membership untuk scope agregat | tambahan write/storage kecil pada perubahan membership |
| `LaporanHarian(pegawaiId,tanggal)`      | laporan seorang pegawai dalam rentang tanggal   | menambah satu B-tree di tabel laporan yang write-heavy |
| `UserRole(roleId)`                      | exclusion/filter user management pada role      | write tambahan saat role user berubah                  |
| `Notification(userId,isRead,createdAt)` | inbox unread dan newest per user                | write/update `isRead` sedikit lebih mahal              |

`EXPLAIN` belum dijalankan karena tidak ada MySQL/data representatif aktif. Kedua migration sudah direview sebagai additive/non-destructive dan source sudah valid, tetapi status database adalah **READY FOR OPERATION / NOT APPLIED / NOT BENCHMARKED**. Langkah backup, migrate, `SHOW INDEX`, privilege verification, dan `EXPLAIN ANALYZE` tersedia di `docs/PRODUCTION_MIGRATION_RUNBOOK.md`.

Bulk assignment sekarang menggunakan satu prefetch user, satu `Penugasan.createMany`, dan satu `Notification.createMany`; test query-shape memverifikasi pola tersebut untuk N penerima. Sebelumnya jalur ini melakukan 2N+ operasi database. WhatsApp tetap N external call dan dijalankan setelah insert database selesai; angka latency tidak diklaim karena provider/runtime representatif tidak tersedia.

## Frontend

Routing sudah menggunakan lazy page import. Baseline build menunjukkan chunk raw Dashboard 445.70 kB, xlsx 429.46 kB, jsPDF 388.85 kB, dan main 353.17 kB. Setelah batch frontend, shell Dashboard turun menjadi 28.38 kB dan bagian management dipisahkan menjadi chunk 418.98 kB; ekspor Excel menjadi lazy chunk 71.69 kB setelah `xlsx` diganti, sedangkan main menjadi 352.51 kB. jsPDF tetap 388.85 kB karena jalur ekspor PDF belum diubah. Buku panduan PDF 6.03 MB tetap asset terbesar dan kini mendapat cache policy 30 hari dari nginx.

Data fetching masih berbasis Axios hooks/manual effects, tetapi seluruh source sekarang menggunakan satu `apiClient`. Cache GET lima detik mempunyai mutation invalidation serta session/team boundary, dan jalur list utama menggunakan cancellation/latest-request guard. Beberapa endpoint agregat atau bersemantik kompleks tetap mempertahankan response legacy, sehingga migrasi pagination belum seluruhnya selesai.

## UI/UX

Static review menunjukkan pola dashboard internal yang sudah cukup konsisten: sidebar berdasarkan role, dark mode, reusable button/input/table/status badge, loading skeleton, empty state, horizontal overflow pada tabel, dan filter monitoring terpusat. Label status tetap tampil, sehingga informasi tidak hanya bergantung pada warna.

Utang UX terbesar adalah kepadatan feature component yang membuat konsistensi spacing, modal, dan mobile behavior sulit dipertahankan. Prioritas UI berikutnya bukan redesign total, melainkan visual regression pada empat viewport, keyboard/focus audit untuk modal/filter, sticky table header, dan pemecahan komponen detail besar setelah test karakterisasi.

## Security

Positif: Helmet, CORS allow-list, global validation pipe, cookie httpOnly/secure production/SameSite, double-submit CSRF, server-side JWT verification, RolesGuard, bcrypt, dan request throttling sudah tersedia. Cookie logout kini memakai option yang sama dengan cookie login dan umur JWT “remember me” selaras 30 hari.

JWT sekarang memuat `tokenVersion`; setiap request memverifikasi user masih ada, version masih sama, serta mengambil role dan leadership terkini dari database. Perubahan password/role menaikkan version dan admin memiliki endpoint revoke seluruh sesi. Schema tidak memiliki konsep user disabled, sehingga pemeriksaan active status tidak ditambahkan secara artifisial. Token lama tanpa version sengaja meminta login ulang setelah rollout migration.

Swagger production tertutup secara default dan hanya dibuat bila `SWAGGER_ENABLED=true`. Runtime database didesain memakai user DML-only, sedangkan credential migration terpisah dan hanya dipakai container deployment sekali jalan. Rollout credential/migration masih memerlukan operasi production sesuai runbook; rotation dan Git history purge untuk secret lama tetap terbuka.

## DevOps

Backend sudah multi-stage, non-root, dan mempertahankan Prisma CLI sebagai production dependency khusus untuk one-shot migration container. Redis hanya berada di network internal dan memiliki healthcheck. Backend readiness memeriksa proses serta `SELECT 1` ke MySQL; frontend healthcheck memakai port nginx internal 8080 dan tidak dipaksa menunggu backend. Compose development/production tervalidasi dengan placeholder. Peningkatan berikutnya adalah menjalankan backup/restore drill, menerapkan migration/credential pada production, memakai immutable image digest/tag, dan menghubungkan secret store deployment.

## Code Quality

Build TypeScript dan lint tidak memiliki error. API dan frontend sekarang sama-sama memiliki 0 warning. Backend explicit `any` telah dihapus dari source/test, query dinamis kritis memakai generated Prisma types, dan pure logic WITA/period/status dipisahkan dengan characterization test. Seluruh test frontend berjalan tanpa `act` warning atau console warning. Generated `dist`, `coverage`, backup, dump, dan environment dikeluarkan dari Git index agar diff dan lint tidak tercemar.

## Recommended Improvements

Urutan yang direkomendasikan:

1. P0 operational: rotate seluruh credential yang pernah ter-commit dan lakukan history purge terkoordinasi.
2. P1 operation: deploy least-privilege users dan additive migration dengan runbook, lalu verifikasi grants/index.
3. P1 dependency: pertahankan checkpoint Nest 11; lanjutkan Nest 12 hanya setelah throttler dan schematics/TypeScript kompatibel tanpa peer override.
4. P1 performance: migrasikan endpoint/consumer agregat legacy yang tersisa dan jalankan staging `EXPLAIN ANALYZE`.
5. P2 delivery: tambahkan idempotency/outbox ringan bila retry WhatsApp lintas request diperlukan.
6. P2 frontend: pecah detail pages besar dan evaluasi lazy loading jalur ekspor PDF.
7. P2 QA/UI: lakukan runtime visual regression empat viewport dan audit keyboard pada browser yang tersedia.

## Implemented Improvements

- response Prisma pengguna menggunakan public `select`;
- monitoring, weekly grouped assignment, roles, dan tugas tambahan mendapatkan fail-closed RBAC/team scope;
- static routes ditempatkan sebelum `:id`;
- cookie/logout/remember-me diselaraskan;
- sensitive WhatsApp logging dimask dan body tidak dicatat;
- empat index non-destructive serta migration ditambahkan;
- notifikasi dibatasi 50 terbaru;
- cache frontend invalid pada mutation/logout dan proxy dev diperbaiki;
- anggota dihapus dari route/menu monitoring agregat;
- dependency safe/terfokus diperbarui, termasuk jsPDF 4.2.1;
- Prisma generation ditambahkan ke install lifecycle;
- Redis production, Docker user, healthcheck, dan Docker ignore diperkeras;
- file rahasia/generated/backup dikeluarkan dari Git index;
- regression tests authorization/session/query shape diperbarui.
- JWT tokenVersion, current-role revalidation, password/role revocation, dan admin revoke seluruh sesi;
- Swagger production closed by default;
- runtime MySQL DML-only user dan deployment-only migration credential tanpa password hardcoded;
- pagination opt-in 50 default/100 maksimum untuk penugasan, tugas tambahan, dan laporan;
- bulk assignment memakai prefetch dan batch insert, dengan WhatsApp di luar transaksi DB;
- week-of-month terpusat dan month/week menjadi half-open WITA date range di query database;
- backend DB readiness serta nginx frontend healthcheck;
- runbook migration/index/benchmark production yang non-destructive.
- satu konfigurasi Axios dengan cache ber-boundary session/team, invalidasi mutation, retry terbatas, serta stale-request cancellation;
- pagination/filter database untuk consumer utama penugasan, tugas tambahan, dan laporan management;
- `xlsx` diganti `write-excel-file` dan transform workbook dipisahkan serta dikarakterisasi dengan test;
- Dashboard management di-split dari shell route dan export Excel dimuat secara lazy;
- modal/picker/search semantics diperbaiki, fokus modal dipulihkan, dan frontend lint/act warnings diselesaikan;
- audit frontend/UI terpisah dengan bukti build, test, dependency, dan batas verifikasi visual.
- backend lint turun dari 171 warning menjadi 0 dan explicit `any` pada source/test dihapus;
- query/result Prisma kritis dikunci dengan `Prisma.*Input`, generated payload, dan `satisfies`;
- helper WITA, monitoring period, serta report rules dipusatkan dan dikarakterisasi dengan test;
- invalidasi cache monitoring mencakup assignment, report, tugas tambahan, team, user, dan master kegiatan;
- `cache-manager-redis-yet` diganti adapter maintained `@keyv/redis` tanpa upgrade major Nest;
- backend runtime error logging memakai Nest Logger dengan detail sensitif/provider disanitasi;
- audit maintainability backend terpisah dengan responsibility map, transaction/cache/dependency review, dan residual risks.
- NestJS 10→11, Node 24 alignment, Redis runtime E2E, clean Docker build, serta audit platform terpisah;
- dependency production backend turun menjadi 2 moderate tanpa high/critical; Nest 12 didokumentasikan sebagai deferred blocker.

## Before / After / Impact

### Dependency security

Before: 35 production vulnerabilities (1 critical, 20 high, 14 moderate).

After: 25 production vulnerabilities (0 critical, 14 high, 11 moderate).

Impact: seluruh critical advisory hilang; 10 total advisory berkurang. Sisa high membutuhkan major migration atau tidak memiliki fix upstream.

### Authorization

Before: non-member/anggota dapat menghasilkan scope tidak terfilter pada jalur tertentu; `/roles` terbuka bagi request tanpa admin guard.

After: akses gagal dengan `ForbiddenException`, aggregate endpoints dibatasi admin/pimpinan/ketua, dan leadership diverifikasi dari DB.

Impact: menutup bypass horizontal; diverifikasi empat unit test baru dan seluruh suite backend.

### Payload privacy

Before: beberapa relasi Prisma mengambil semua kolom user.

After: hanya `id`, `nama`, `username`, `email`, `phone` (dan nama role bila dibutuhkan).

Impact: hash password tidak lagi masuk serialization path; payload juga lebih kecil. Ukuran byte belum diukur live.

### Production security and scalability batch

Before: runtime production memakai root MySQL; token bertahan hanya berdasarkan signature/expiry; role JWT dapat stale; Swagger selalu dibuat; bulk assignment memakai query per penerima; month/week mengambil data bulan lalu memfilter di JavaScript; container app belum memiliki HTTP healthcheck.

After: runtime credential DML-only dipisahkan dari credential migration; tokenVersion dan role/leadership divalidasi ulang; Swagger production closed; list besar mempunyai opt-in page metadata dan hard maximum; bulk DB work menjadi tiga batch query utama; month/week menjadi half-open WITA range; backend/frontend memiliki readiness/healthcheck.

Impact terukur dari unit query-shape: untuk N bulk recipients, operasi database utama berubah dari 2N+ menjadi satu user read + satu assignment insert + satu notification insert. N panggilan WhatsApp masih ada dan tidak berada dalam transaksi database. Latency, rows examined, payload, p50/p95, dan efektivitas index: **NOT BENCHMARKED**.

### Frontend, UX, and maintainability batch

Before: konfigurasi Axios tersebar di tiga tempat; beberapa list mengambil array besar lalu memfilter/memotong di browser; request lama dapat menimpa state baru; xlsx menambah chunk 429.46 kB; Dashboard berada dalam satu chunk 445.70 kB; frontend lint memiliki tiga warning dan test menampilkan `act` warning.

After: satu `apiClient` menangani policy HTTP; list utama memakai pagination/filter server serta cancellation; ekspor Excel memakai lazy `write-excel-file` chunk 71.69 kB; shell Dashboard menjadi 28.38 kB dengan management chunk terpisah; frontend lint bersih dan test tidak menghasilkan warning.

Impact: production dependency audit frontend turun dari 6 advisory (5 high, 1 moderate) menjadi 5 advisory (4 high, 1 moderate), frontend test bertambah menjadi 66, dan cache PDF 30 hari ditambahkan. Runtime visual/browser: **NOT VISUALLY VERIFIED** karena browser automation tidak tersedia pada sesi audit ini.

### Backend maintainability, type safety, and reliability batch

Before: backend lint memiliki 171 warning (163 explicit `any`, 8 unused); `MonitoringService` 1.183 baris dan `LaporanService` 1.217 baris; perhitungan missed-report masih memiliki host-timezone path; invalidasi monitoring belum mencakup seluruh mutasi; Redis memakai `cache-manager-redis-yet` deprecated.

After: backend lint 0 warning dan pencarian explicit `any` source/test bersih; query utama memakai Prisma-generated types; helper WITA/period/report rules terpisah; `MonitoringService` 1.055 baris dan `LaporanService` 1.177 baris; seluruh mutation domain monitoring menginvalidasi cache; Redis memakai `@keyv/redis`.

Impact pada saat batch ini selesai: full backend suite bertambah dari 24/124 menjadi 28/140 dan tetap lulus. Audit production backend saat itu masih 21 advisory (11 high, 10 moderate, 0 critical); tidak ada major Nest/Prisma, production migration, atau perubahan business semantics. Redis belum E2E pada checkpoint tersebut; batch NestJS berikutnya kemudian memverifikasi Redis 7 disposable, sedangkan instance staging/production tetap belum diuji. Detail ada di `docs/BACKEND_MAINTAINABILITY_AUDIT.md` dan `docs/NESTJS_PLATFORM_UPGRADE.md`.

### NestJS platform major upgrade batch

Before: backend memakai NestJS 10, Docker Node 20, 28 suite/140 test, audit production 21 advisory (11 high, 10 moderate), dan Redis adapter baru belum pernah diuji terhadap instance aktual.

After: seluruh package Nest terkait berada pada major 11 yang kompatibel, Docker/runtime memakai Node 24 LTS sebagai user non-root, backend memiliki 29 suite/142 test, full workspace dependency tree bersih, dan audit production standalone API menjadi 2 moderate tanpa high/critical. Redis 7 disposable membuktikan TTL sekitar 600 detik, assignment/report invalidation `1→0`, fallback outage fail-fast, dan reconnect.

Impact: checkpoint Nest 11 lulus test/lint/build/Prisma/Compose/runtime. Nest 12 sengaja tidak dipaksakan karena peer throttler dan dry-run schematics merupakan stop condition. Prisma tetap 5.22.0, CommonJS dan Jest dipertahankan, serta performance **NOT BENCHMARKED**. Detail ada di `docs/NESTJS_PLATFORM_UPGRADE.md`.

### Verification result

- Backend: 29/29 suite, 142/142 test passed pada Node 24; build passed.
- Frontend: 23/23 suite, 66/66 test passed tanpa `act`/console warning; build passed.
- ESLint: 0 error dan 0 warning backend/frontend.
- Prisma: generate/validate/build passed; migration SQL additive direview.
- Compose: development dan production config valid dengan placeholder non-secret.
- Runtime platform: MySQL 8.4/Redis 7 disposable, auth/cache/security smoke passed; clean backend image Node 24 non-root passed.
- Database production/EXPLAIN: **NOT APPLIED / NOT BENCHMARKED**; MySQL disposable hanya dipakai untuk correctness smoke.

### Prisma ORM 5→6 compatibility batch

Before: Prisma CLI/client 5.22.0; schema MySQL memiliki 31 migration, composite index, dan `tokenVersion`; audit backend standalone 2 moderate tanpa high/critical.

After: Prisma CLI/client 6.19.3 selaras; hash schema dan seluruh migration historis identik; generated types compile tanpa shim; clean Docker image menerapkan migration + seed serta lulus direct CRUD/transaction/disconnect, auth, pagination, monitoring, assignment/report, dan invalidasi Redis. Advisory high transitive `deepmerge-ts@7.1.5` dimitigasi melalui override 8.0.0 yang diuji end-to-end; audit final kembali 2 moderate, 0 high/critical.

Impact: backend tetap 29/142 dan frontend 23/66; tidak ada schema redesign, migration baru, production access, ESM rewrite, atau perubahan NestJS. Prisma 7 ditahan karena membutuhkan ESM, generator/output/config dan driver adapter baru. Performance tetap **NOT BENCHMARKED**. Detail ada di `docs/PRISMA_6_UPGRADE.md`.

## Remaining Improvements

Item `TODO`, `PARTIAL`, `READY FOR OPERATION`, `NOT E2E VERIFIED`, `NOT VISUALLY VERIFIED`, dan `NOT BENCHMARKED` sengaja tidak dinaikkan menjadi `DONE` tanpa bukti. Operasi tersisa adalah rotasi/purge history credential lama, deployment migration dan grants, migrasi endpoint/consumer agregat legacy, benchmark staging representatif, runtime visual regression empat viewport, pemecahan service/detail pages besar, konsolidasi query DTO legacy, Redis staging E2E, Nest 12 setelah blocker peer/tooling selesai, Prisma 7 dalam batch ESM/adapter khusus, serta idempotency/outbox WhatsApp bila diperlukan. Tidak ada reset database, penghapusan volume, destructive migration, secret production, Prisma 7/8, atau ESM rewrite yang dilakukan.
