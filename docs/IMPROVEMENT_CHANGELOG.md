# Improvement Changelog — SEMAKIN 6502

Tanggal: 31 Agustus 2026

## IMP-001 — Public user projection

Problem:
Relasi Prisma mengambil objek user/pegawai lengkap, sehingga hash password dapat ikut terserialisasi.

Root Cause:
Pemakaian `include: { user: true }` dan `pegawai: true` pada response-facing query.

Change:
Menambahkan `PUBLIC_USER_SELECT` dan `PUBLIC_USER_WITH_ROLES_SELECT`, lalu mengganti include pada teams, penugasan, laporan, tugas tambahan, dan monitoring.

Files:
`api/src/shared/prisma/public-user-select.ts` dan service terkait.

Before:
Seluruh kolom model User dapat masuk response.

After:
Hanya field publik yang dipilih.

Risk:
Rendah; field UI yang sudah dipakai dipertahankan.

Verification:
Backend build dan 93 test lulus; query-shape tests diperbarui.

## IMP-002 — Fail-closed authorization

Problem:
Scope monitoring/tugas tambahan dapat menjadi terlalu luas dan endpoint role tidak dijaga admin.

Root Cause:
Scope `undefined` dipakai sebagai “tanpa filter” walaupun juga dihasilkan saat membership gagal; role/team filter terlalu bergantung pada parameter request.

Change:
`MonitoringAccessService` sekarang melempar forbidden untuk non-member, memverifikasi leadership, dan memerlukan team eksplisit bagi ketua multi-team. Aggregate endpoints, weekly grouped assignment, tugas tambahan, serta roles controller mendapatkan guard/scope yang sesuai. Route/menu frontend diselaraskan.

Files:
`api/src/modules/monitoring/services/monitoring-access.service.ts`, `monitoring.controller.ts`, `penugasan.controller.ts`, `tugas-tambahan.controller.ts`, `roles.controller.ts`, `web/src/routes/AppRoutes.jsx`, `web/src/pages/layout/Sidebar.jsx`.

Before:
Beberapa request horizontal dapat berakhir tanpa filter.

After:
Scope tidak sah selalu gagal tertutup.

Risk:
Sedang; user yang sebelumnya mengandalkan akses terlalu luas akan mendapat 403/400.

Verification:
Empat regression test scope baru dan seluruh suite lulus.

## IMP-003 — Static route ordering

Problem:
`/users/profile` dan `/penugasan/minggu/all` berpotensi ditangkap handler `:id`.

Root Cause:
Dynamic route dideklarasikan sebelum route statis.

Change:
Memindahkan route statis sebelum `:id`.

Files:
`api/src/modules/users/users.controller.ts`, `api/src/modules/kegiatan/penugasan.controller.ts`.

Before:
Resolusi route bergantung pada urutan yang salah.

After:
Route statis deterministik.

Risk:
Rendah.

Verification:
Backend build/test lulus.

## IMP-004 — Cookie and remember-me consistency

Problem:
Cookie remember-me 30 hari berisi JWT default 1 hari; cookie logout tidak selalu memakai option domain/path/SameSite yang sama.

Root Cause:
Cookie lifetime dan signing lifetime dikonfigurasi terpisah.

Change:
Menambahkan shared cookie options, meneruskan `remember` ke AuthService, menandatangani JWT 30 hari hanya untuk remember-me, dan membersihkan token/CSRF cookie dengan option yang sama.

Files:
`api/src/modules/auth/auth.controller.ts`, `auth.service.ts`, tests.

Before:
Remember-me berhenti bekerja setelah JWT 1 hari walau cookie masih ada.

After:
Umur cookie dan JWT selaras.

Risk:
Sedang; role claim dapat stale lebih lama sampai revocation/token-version diterapkan.

Verification:
Auth tests mencakup default dan remember lifetime; seluruh suite lulus.

## IMP-005 — Query indexes

Problem:
Pola filter leadership, laporan pegawai, role lookup, dan notification inbox belum seluruhnya ditopang index yang urutannya sesuai.

Root Cause:
Schema memiliki sebagian foreign-key/date index, tetapi tidak semua composite query aktual.

Change:
Menambahkan empat index dan migration SQL non-destructive.

Files:
`api/prisma/schema.prisma`, `api/prisma/migrations/20260831000000_add_query_indexes/migration.sql`.

Before:
Risiko scan lebih besar saat data tumbuh.

After:
Candidate index tersedia untuk query aktual.

Risk:
Write/storage sedikit meningkat; efektivitas harus diverifikasi dengan staging `EXPLAIN ANALYZE`.

Verification:
Prisma format/validate lulus; migration tidak menghapus data.

## IMP-006 — Notification bounding

Problem:
Inbox notification mengambil seluruh histori.

Root Cause:
`findMany` tidak memiliki `take`.

Change:
Membatasi 50 record terbaru.

Files:
`api/src/modules/notifications/notifications.service.ts`, test terkait.

Before:
Payload dan latency tumbuh tanpa batas.

After:
Payload maksimum 50 item.

Risk:
Rendah; histori lebih lama tidak tampil sampai cursor pagination ditambahkan.

Verification:
Query-shape test dan seluruh backend test lulus.

## IMP-007 — WhatsApp log privacy

Problem:
Target, message, payload, dan provider response dapat terekam dalam log.

Root Cause:
Structured error context memakai payload request lengkap.

Change:
Nomor dimask ke empat digit terakhir; payload/message/response body tidak dicatat.

Files:
`api/src/modules/notifications/whatsapp.service.ts`.

Before:
PII dan isi pesan berpotensi masuk log aggregation.

After:
Log hanya menyimpan status, URL yang disanitasi, dan target masked.

Risk:
Rendah; detail debugging provider berkurang tetapi status tetap ada.

Verification:
WhatsApp retry/error tests lulus dan output test menunjukkan target masked.

## IMP-008 — Frontend HTTP cache correctness

Problem:
Cache GET lima detik bertahan setelah mutasi dan logout/login pada tab yang sama.

Root Cause:
Cache berada dalam closure tanpa public invalidation.

Change:
Menambahkan `clearHttpCache`, membersihkan cache pada response non-GET dan logout.

Files:
`web/src/utils/http.js`, `web/src/pages/layout/Layout.jsx`.

Before:
UI dapat menampilkan data stale atau data sesi sebelumnya sampai TTL habis.

After:
Mutation/session boundary menghapus cache segera.

Risk:
Rendah; request GET sesudah mutasi bertambah satu kali secara benar.

Verification:
Frontend 62 test dan production build lulus.

## IMP-009 — Dependency remediation

Problem:
Baseline audit memiliki 35 production vulnerability termasuk critical jsPDF.

Root Cause:
Versi Axios, router, PostCSS, dan jsPDF tertinggal.

Change:
Upgrade terfokus Axios 1.20, React Router 7.18.3, PostCSS 8.5.26, jsPDF 4.2.1, dan jsPDF AutoTable 5.0.8; lockfile workspace disinkronkan.

Files:
`web/package.json`, `web/package-lock.json`, root `package-lock.json`, `web/jest.setup.js`.

Before:
35 total: 1 critical, 20 high, 14 moderate.

After:
25 total: 0 critical, 14 high, 11 moderate.

Risk:
Sedang untuk jsPDF major; API export yang dipakai tetap berhasil dibundel.

Verification:
`npm audit --omit=dev`, 62 frontend tests, dan Vite production build lulus.

## IMP-010 — Docker production hardening

Problem:
Redis diekspos ke host, backend runtime root, dan Redis belum memiliki healthcheck.

Root Cause:
Compose/Dockerfile masih memakai default development-friendly settings.

Change:
Menghapus Redis host port, menambah healthcheck/conditional dependency, menge-copy runtime files sebagai `node`, menjalankan `USER node`, dan memperluas Docker ignore untuk secret/generated files.

Files:
`docker-compose.prod.yml`, `api/Dockerfile`, `api/.dockerignore`, `web/.dockerignore`.

Before:
Attack surface dan privilege container lebih besar.

After:
Redis internal-only dan backend non-root.

Risk:
Rendah; akses Redis langsung dari host production tidak lagi tersedia.

Verification:
Compose config validation dan backend build lulus.

## IMP-011 — Reproducible install and repository hygiene

Problem:
Fresh install gagal build sebelum Prisma client generated; secrets, backup, dump, dist, dan coverage ada di Git index.

Root Cause:
Tidak ada Prisma postinstall dan ignore tidak berlaku retroaktif pada file tracked.

Change:
Menambahkan `postinstall: prisma generate`; menghapus artefak/sensitive files dari index tanpa menghapus salinan lokal; menambahkan ignore RDB.

Files:
`api/package.json`, `.gitignore`, Git index entries.

Before:
Build awal gagal dan repository memuat material yang tidak seharusnya versioned.

After:
Prisma client dibuat saat install dan generated/sensitive files tidak lagi versioned.

Risk:
Sedang secara operasional: credential lama tetap perlu rotasi/history purge.

Verification:
Prisma generate/validate, backend build, dan tracked/ignored checks lulus.

## IMP-012 — Dev proxy and test harness

Problem:
Vite dev proxy mempertahankan `/api`, dua test frontend stale, dan JSDOM tidak menyediakan `TextDecoder` yang dibutuhkan jsPDF baru.

Root Cause:
Proxy tidak memiliki rewrite dan test fixture tidak mengikuti response/request aktual.

Change:
Menambahkan rewrite `/api`, memperbarui fixture last-update/request params, serta polyfill `TextDecoder` dari Node util.

Files:
`web/vite.config.js`, `web/jest.setup.js`, test monitoring terkait.

Before:
Local relative API path dan dua suite test gagal.

After:
Proxy mengarah ke route backend yang benar dan seluruh 21 suite frontend lulus.

Risk:
Rendah.

Verification:
62/62 frontend tests dan production build lulus.

## IMP-013 — Least-privilege database credentials

Problem:
Backend production memakai akun root dan bootstrap SQL menyimpan password aplikasi hardcoded.

Root Cause:
Runtime, provisioning, dan migration memakai boundary credential yang sama.

Change:
Mengganti init SQL dengan provisioning shell idempotent berbasis environment. Runtime user hanya mendapat `SELECT, INSERT, UPDATE, DELETE` pada database aplikasi; migration user terpisah mendapat privilege pada database aplikasi saja. `deploy.sh` memakai migration URL hanya pada container sekali pakai.

Files:
`docker/mysql/10-create-app-user.sh`, kedua Compose, `.env.example`, `api/.env.example`, `deploy.sh`, `api/package.json` dan lockfiles.

Before:
Backend production tersambung sebagai root dan password bootstrap ada di repository.

After:
Tidak ada password database baru yang hardcoded; runtime tidak dirancang memiliki DDL/global privilege.

Risk:
Sedang secara operasional; environment production harus diberi secret baru dan migration user sebelum rollout.

Verification:
Compose development/production config valid dengan placeholder. Source siap operasi; grants production belum diverifikasi dan mengikuti `docs/PRODUCTION_MIGRATION_RUNBOOK.md`.

## IMP-014 — JWT revocation and current authorization

Problem:
JWT yang signature-nya valid tetap berlaku setelah password/role berubah dan role remember-me dapat stale 30 hari.

Root Cause:
Token tidak memiliki server-side version dan strategy mempercayai role claim lama.

Change:
Menambah `User.tokenVersion`, memasukkannya ke JWT, memverifikasi user/version pada setiap request, mengambil role dan leadership terkini dari database, menaikkan version saat password/role berubah, dan menambah endpoint admin revoke seluruh sesi.

Files:
Schema dan migration `20260831010000_add_user_token_version`, `auth.service.ts`, `jwt.strategy.ts`, `users.service.ts`, `users.controller.ts`, serta tests.

Before:
Revocation hanya menghapus cookie browser saat logout.

After:
Token stale, user yang dihapus, dan token legacy tanpa version ditolak; perubahan role langsung tercermin server-side.

Risk:
Sedang; semua token lama meminta login ulang setelah rollout. Schema tidak memiliki active/disabled flag, sehingga pemeriksaan tersebut tidak ditambahkan.

Verification:
Test mencakup token current, stale, user tidak ditemukan, legacy token, remember-me, logout, dan admin revoke; full backend suite lulus.

## IMP-015 — Swagger production closed by default

Problem:
Swagger selalu dibuat dan tersedia di production.

Root Cause:
Bootstrap tidak memeriksa environment.

Change:
Menambah config helper: development aktif secara default, production nonaktif secara default, dan override eksplisit `SWAGGER_ENABLED` didukung serta diteruskan oleh Compose.

Files:
`api/src/core/config/swagger.config.ts`, `api/src/main.ts`, config schema, Compose, dan tests.

Before:
Route dokumentasi otomatis terbuka.

After:
Production default closed.

Risk:
Rendah; operator yang benar-benar membutuhkan docs production harus mengaktifkannya secara eksplisit.

Verification:
Tiga config tests untuk development, production default, dan explicit override lulus.

## IMP-016 — Backward-compatible list pagination

Problem:
List penugasan, tugas tambahan, dan laporan dapat tumbuh tanpa batas.

Root Cause:
Consumer frontend lama mengharapkan array langsung dan service tidak memiliki limit bersama.

Change:
Menambah mode opt-in `page`/`limit` dengan response `{ data, meta }`, default 50, maksimum 100, count query, dan metadata total. Jalur array legacy dipertahankan agar tidak memutus UI.

Files:
`api/src/shared/pagination/pagination.ts` serta controller/service penugasan, tugas tambahan, laporan, dan tests.

Before:
Tidak ada strategi pagination seragam atau hard maximum.

After:
Consumer baru dapat mengambil page bounded; contract lama tetap tersedia selama migration path.

Risk:
Sedang; endpoint legacy masih bisa unbounded sampai seluruh consumer berpindah, sehingga finding tetap `PARTIAL`.

Verification:
Tests memverifikasi cap 100, skip, count, metadata, dan controller opt-in.

## IMP-017 — Bulk assignment batching and delivery boundary

Problem:
Bulk assignment melakukan lookup user dan insert assignment/notifikasi per penerima, sementara delivery external berada dekat dengan kerja database utama.

Root Cause:
Implementasi item-by-item tidak memanfaatkan batch query.

Change:
Prefetch semua user satu kali, membangun Map, memakai `Penugasan.createMany` dan `Notification.createMany`, lalu menjalankan WhatsApp setelah insert database selesai. Failure notification/WhatsApp tidak membatalkan assignment yang sudah dibuat.

Files:
`api/src/modules/kegiatan/penugasan.service.ts`, `api/src/modules/notifications/notifications.service.ts`, dan tests.

Before:
Pola database 2N+ untuk N penerima.

After:
Satu user read + satu assignment insert + satu notification insert; N network call WhatsApp tetap ada di luar transaksi DB.

Risk:
Sedang; retry lintas request belum memiliki idempotency key/outbox sehingga tetap menjadi improvement berikutnya.

Verification:
Query-shape test menegaskan setiap operasi database batch dipanggil satu kali. Latency external: NOT BENCHMARKED.

## IMP-018 — WITA week range pushed to database

Problem:
Filter minggu mengambil record satu bulan lalu menyaringnya di JavaScript.

Root Cause:
Definisi week-of-month dan timezone tersebar, belum dapat diterjemahkan aman menjadi range query.

Change:
Memusatkan formula kalender, menghasilkan half-open WITA range, dan memasang `tanggal >= start AND tanggal < end` pada Prisma untuk filter bulan+minggu. Mode week tanpa month mempertahankan fallback legacy.

Files:
`api/src/shared/calendar/week-of-month.ts`, laporan/penugasan/monitoring service, serta characterization tests.

Before:
Seluruh record bulan dibaca untuk memilih satu minggu.

After:
Database hanya mengambil date range minggu yang ekuivalen saat month tersedia.

Risk:
Rendah-sedang karena boundary tanggal sensitif; implementasi menggunakan WITA eksplisit dan half-open end.

Verification:
Tests mencakup awal/akhir bulan, pergantian minggu, date-only WITA, range first/final week, dan query shape Prisma.

## IMP-019 — Production health and readiness

Problem:
Backend/frontend belum memiliki application-level healthcheck yang dapat dipakai orchestrator.

Root Cause:
Compose hanya memeriksa dependency infrastructure.

Change:
Menambah `/health` untuk liveness, `/health/ready` dengan DB `SELECT 1`, Docker/Compose backend healthcheck, serta nginx internal port 8080 `/healthz` untuk frontend. Frontend tidak dibuat bergantung pada backend karena static nginx dapat sehat mandiri.

Files:
`api/src/health.controller.ts`, Dockerfiles, Compose, nginx configs, dan health controller test.

Before:
Status container tidak membuktikan app/nginx merespons.

After:
Backend hanya ready bila MySQL merespons; frontend memastikan nginx/static runtime hidup.

Risk:
Rendah; gangguan database membuat backend unhealthy sebagaimana diharapkan, tetapi Redis tidak ditambahkan ke request health yang ringan.

Verification:
Health tests dan Compose config validation lulus; runtime container belum dijalankan terhadap MySQL representatif.

## IMP-020 — Migration and benchmark operational safety

Problem:
Index migration tersedia tetapi tidak ada bukti apply/status/EXPLAIN pada database representatif.

Root Cause:
Sesi implementasi tidak memiliki environment/data staging yang aman.

Change:
Review migration sebagai additive/non-destructive dan menambahkan runbook backup, credential boundary, migrate deploy, status, SHOW INDEX/grants, readiness, EXPLAIN ANALYZE, serta recovery tanpa reset/volume deletion.

Files:
`docs/PRODUCTION_MIGRATION_RUNBOOK.md`, migrations index dan tokenVersion, `deploy.sh`.

Before:
Langkah operasional dan batas klaim benchmark belum eksplisit.

After:
Prerequisite source siap dan prosedur exact terdokumentasi.

Risk:
Operasional; `CREATE INDEX` pada tabel besar tetap harus dijadwalkan dan diukur pada staging/maintenance window.

Verification:
Prisma schema valid dan SQL hanya `CREATE INDEX`/`ADD COLUMN`. Database status: READY FOR OPERATION, NOT APPLIED, NOT BENCHMARKED.

## IMP-021 — Paginated frontend consumers

Problem:
Penugasan, tugas tambahan, dan laporan management mengambil array lalu melakukan filter/pagination di browser.

Root Cause:
Backend mempertahankan contract array legacy dan consumer belum membaca metadata page.

Change:
Memigrasikan tiga daftar utama ke `{ data, meta }`, menambahkan page/limit/search/filter server-side, external pagination controls, dan reset page saat filter berubah. Compatibility backend tetap tersedia untuk jalur agregasi/legacy.

Files:
Page Penugasan, Tugas Tambahan, Laporan Harian; controller/service terkait; tests.

Before:
Payload list dapat tumbuh unbounded dan pencarian hanya berlaku pada data yang sudah dimuat.

After:
Request UI bounded 5/10/25/50 dan filter/search memengaruhi count serta page dari database.

Risk:
Sedang; role/team scope dan WITA dipertahankan serta diuji. Legacy belum dihapus.

Verification:
Regression test page reset, query-shape backend, full frontend/backend suite, build, dan Prisma validate lulus.

## IMP-022 — Single HTTP ownership and stale request protection

Problem:
Konfigurasi Axios, interceptor, CSRF, error handling, dan cache tersebar di `main`, `apiClient`, dan `http`; response lambat dapat menimpa filter baru.

Root Cause:
Transport berkembang melalui beberapa entrypoint tanpa lifecycle cancellation bersama.

Change:
Menjadikan `apiClient` source of truth, menghapus `utils/http`, memigrasikan direct Axios source imports, menambah AbortController/latest-request guard, serta cache key session/role/team/page/filter.

Files:
`web/src/lib/apiClient.js`, hooks request/debounce, auth, dashboard, monitoring, dan seluruh source consumer HTTP.

Before:
Ownership ambigu, cache context kurang lengkap, dan cancellation diperlakukan seperti error biasa.

After:
Satu transport mengelola credentials/CSRF/cache/retry/error; cancellation silent dan stale response tidak menulis state utama.

Risk:
Sedang; `apiClient` tetap alias instance Axios yang sama agar mock dan contract existing kompatibel.

Verification:
Cache isolation tests, full 23 suite/66 test frontend, lint, dan build lulus.

## IMP-023 — Maintained Excel export dependency

Problem:
`xlsx@0.18.5` memiliki advisory high dan menghasilkan chunk 429.46 kB raw.

Root Cause:
Fitur satu-sheet sederhana memakai library general-purpose besar tanpa fix upstream npm.

Change:
Mengganti dengan `write-excel-file@4.1.1`, tetap lazy-loaded, mempertahankan judul/section/row/width/download, dan memisahkan pure workbook transform.

Files:
`web/package.json`, lockfiles, `MissedReportsPage.jsx`, `missedReportsWorkbook.js` dan test.

Before:
Excel chunk 429.46 kB raw/143.08 kB gzip; audit frontend 6 production vulnerability (5 high, 1 moderate).

After:
Excel chunk 71.69/19.94 kB; audit 5 vulnerability (4 high, 1 moderate), critical tetap 0.

Risk:
Rendah-sedang; output styling dibuat eksplisit dan transform diuji, tetapi download browser belum diuji visual pada sesi ini.

Verification:
Workbook characterization test, production build, dan `npm audit --omit=dev`.

## IMP-024 — Role-boundary Dashboard split

Problem:
Dashboard route 445.70 kB raw memuat management chart/data code untuk seluruh role.

Root Cause:
`ManagementDashboard` di-import statis meskipun hanya admin/pimpinan yang merendernya.

Change:
Memindahkan management dashboard ke dynamic import dengan `lazy`/`Suspense` pada boundary role yang sudah ada.

Files:
`web/src/pages/dashboard/Dashboard.jsx`.

Before:
Satu chunk Dashboard 445.70 kB raw/122.67 kB gzip.

After:
Dashboard shell 28.38/8.41 kB; ManagementDashboard 418.98/115.63 kB hanya dimuat role management.

Risk:
Rendah; business branching tidak berubah dan fallback loading eksplisit.

Verification:
Test member/admin/pimpinan serta production build lulus.

## IMP-025 — UI primitive and accessibility hardening

Problem:
Modal belum mengembalikan focus, timer animasi dapat hidup setelah unmount, dan picker tidak memiliki nama aksesibel eksplisit.

Root Cause:
Primitive fokus pada tampilan/transition, belum menutup lifecycle keyboard sepenuhnya.

Change:
Menambah focus restoration, timer cleanup, accessible names untuk bulan/tahun/minggu, icon dekoratif, serta cache 30 hari untuk asset PDF statis.

Files:
Modal, SearchInput, MonthYearPicker, WeekPicker, `web/nginx.conf`.

Before:
Focus dapat hilang setelah dialog dan screen reader menerima kontrol filter yang kurang deskriptif.

After:
Focus kembali ke pemicu; dialog tetap trap focus/Escape; filter memiliki accessible name; PDF 6 MB tetap lazy/static dengan cache.

Risk:
Rendah; perilaku bisnis modal tidak diubah.

Verification:
Frontend lint 0 warning, full test/build lulus. Visual viewport tetap NOT VISUALLY VERIFIED.

## IMP-026 — Frontend warning and regression cleanup

Problem:
Baseline frontend memiliki 3 lint warning dan test React `act(...)` warning.

Root Cause:
Dependency effect tidak lengkap, async transitions tidak seluruhnya ditunggu, dan mock expectation belum mengikuti request signal.

Change:
Memperbaiki dependency stabil, await state transition dengan `findBy`/`waitFor`, menambah animation API test shim, dan memperbarui expectation AbortSignal.

Files:
Frontend hooks/components/tests dan Jest setup.

Before:
21 suite/62 test lulus dengan warning; lint 3 warning.

After:
23 suite/66 test lulus tanpa React act warning; lint 0 error/0 warning.

Risk:
Rendah; perubahan test menunggu perilaku user-visible, bukan menyembunyikan warning.

Verification:
Full Jest dan ESLint run bersih.

## IMP-027 — Backend warning and type-safety cleanup

Problem:
Backend memiliki 171 warning, terdiri dari 163 explicit `any` dan 8 unused variable/import; beberapa berada pada auth, Prisma, monitoring, laporan, assignment, dan test doubles.

Root Cause:
Query/result shape berkembang tanpa generated Prisma type dan external/error payload langsung dipercayai.

Change:
Mengganti `any` dengan Prisma input/payload types, `unknown` narrowing, explicit request/session shapes, dan typed mocks; menghapus dead import/variable tanpa mengubah runtime branch.

Files:
Backend auth, monitoring, laporan, kegiatan, users, teams, shared filter/interceptor, dan tests.

Before:
171 warning; 163 explicit `any` lint occurrences.

After:
0 error/0 warning; pencarian explicit `any` pada `api/src` dan `api/test` tidak menemukan hasil.

Risk:
Rendah-sedang; perubahan menyentuh surface luas tetapi terutama compile-time, dan runtime branch dilindungi regression suite.

Verification:
ESLint bersih, TypeScript/Nest build lulus, dan full Jest lulus.

## IMP-028 — Prisma query/result contract hardening

Problem:
Dynamic where/include dan transform relasi tidak selalu mendapat feedback compiler saat schema/query shape berubah.

Root Cause:
Sebagian query memakai object bebas atau cast luas.

Change:
Menggunakan `Prisma.*WhereInput`, `Prisma.*Select`, `Prisma.*Include`, `GetPayload`, serta `satisfies`; mempertahankan central public-user selector.

Files:
Monitoring, laporan, penugasan, tugas tambahan, users, teams, master kegiatan, auth.

Before:
Query kritis dapat kehilangan type checking dan export mengasumsikan relasi penugasan non-null.

After:
Query shape divalidasi generated Prisma types; export menangani relasi penugasan atau tugas tambahan secara null-safe.

Risk:
Rendah; selector dan returned business field tidak diubah.

Verification:
Build dan Prisma validate lulus; projection/access tests tetap lulus.

## IMP-029 — Pure backend rule extraction

Problem:
Perhitungan period, evidence/progress, week comparison, dan date boundary tersebar di service besar.

Root Cause:
Pure logic tumbuh bersama orchestration query/export/synchronization.

Change:
Mengekstrak `monitoring-period`, `report-rules`, dan `wita` helper ke shared modules serta menambah characterization tests sebelum mengurangi logic service.

Files:
`api/src/shared/calendar/monitoring-period.ts`, `wita.ts`, `shared/domain/report-rules.ts`, tests, MonitoringService, LaporanService, TambahanService.

Before:
MonitoringService 1.183 baris; LaporanService 1.217 baris.

After:
MonitoringService 1.055 baris; LaporanService 1.177 baris; pure logic deterministic dapat diuji tanpa Prisma.

Risk:
Rendah-sedang; orchestration DB tidak dipecah karena boundary service belum cukup stabil.

Verification:
Period, report rule, dan full regression tests lulus.

## IMP-030 — WITA boundary reliability

Problem:
Missed-report business-day calculation memakai operasi tanggal yang dapat mengikuti timezone host.

Root Cause:
Day start, date key, weekday, dan holiday comparison belum melalui satu WITA helper.

Change:
Memusatkan WITA day range/date key/business-day dan menggunakannya pada holiday serta missed-report calculation.

Files:
`api/src/shared/calendar/wita.ts`, `holidays.ts`, MonitoringService, WITA tests.

Before:
Hasil berpotensi berbeda ketika host tidak berada di WITA, terutama boundary hari/bulan/tahun.

After:
UTC+08:00 dinyatakan eksplisit dan diuji pada 00:00, 23:59, akhir bulan, serta Desember ke Januari.

Risk:
Rendah; perubahan terbatas pada koreksi timezone yang dapat dibuktikan dan tidak mengubah definisi weekday/holiday.

Verification:
WITA boundary dan monitoring regression tests lulus.

## IMP-031 — Monitoring cache correctness and maintained Redis adapter

Problem:
Mutasi team, user, dan master kegiatan dapat meninggalkan agregat monitoring stale; store `cache-manager-redis-yet` deprecated.

Root Cause:
Invalidasi diimplementasikan per-service dan Redis adapter berasal dari integrasi lama.

Change:
Menambah helper invalidasi fail-safe untuk assignment/report/tambahan/team/user/master serta mengganti adapter dengan `@keyv/redis@5.1.6`. Root/API lockfile disinkronkan; fallback in-memory dipertahankan.

Files:
Shared cache helper/test, cache module, enam service mutasi, package manifests/lockfiles.

Before:
Coverage invalidasi tidak lengkap dan dependency Redis deprecated masih terpasang.

After:
Seluruh mutation domain yang memengaruhi monitoring memicu invalidasi; deprecated package tidak ada dalam manifest/lockfile.

Risk:
Sedang; store tanpa key enumeration memakai coarse `clear()` untuk correctness. Runtime Redis staging/production belum diuji.

Verification:
Unit cache tests, dependency tree, lint/build/test, dan Compose config.

## IMP-032 — Sanitized backend error logging

Problem:
`console.error` runtime dan logging raw error/provider dapat membawa stack atau detail internal; Redis initialization pernah memasukkan connection URL pada warning.

Root Cause:
Error path tidak memakai satu policy sanitasi.

Change:
Memakai Nest Logger pada runtime, mencatat operation/error class/status code yang aman, memask target WhatsApp, dan tidak mencatat message body atau Redis URL.

Files:
Shared logging helper, laporan/tugas tambahan, WhatsApp, cache module, HTTP filter/interceptor.

Before:
Sebagian error object diteruskan langsung ke logger atau console.

After:
Request runtime tidak memakai `console.*`; log penting tidak memuat secret/provider payload/pesan/nomor lengkap.

Risk:
Rendah; detail stack dikurangi sehingga correlation ID/central observability tetap follow-up terpisah.

Verification:
Static sensitive-log scan, WhatsApp regression tests, lint/build.

## IMP-033 — Backend characterization coverage

Problem:
Refactor pure logic, cache, dan service besar memerlukan perlindungan behavior yang lebih eksplisit.

Root Cause:
Suite sebelumnya fokus pada controller/service flows dan belum mengisolasi boundary kalender/cache/domain rule.

Change:
Menambah test WITA, monitoring period, report rules, cache invalidation/failure, dan cache mutation team; mempertahankan seluruh regression auth/RBAC/pagination/batching/health/projection.

Files:
Shared `__tests__`, team/notification tests, dan typed test fixtures backend.

Before:
24 suite / 124 test.

After:
28 suite / 140 test.

Risk:
Rendah; assertion diarahkan pada business value, query shape penting, side effect, dan failure behavior.

Verification:
Full Jest `--runInBand --coverage=false` lulus.

## IMP-034 — NestJS 11 platform migration

Problem:
Backend masih memakai NestJS 10 dan dependency platform/Express lama menyumbang advisory high.

Root Cause:
Framework major sengaja belum disentuh pada batch security dan maintainability agar risiko migrasi dipisahkan.

Change:
Menaikkan seluruh package Nest runtime, integration, testing, CLI, dan schematics ke set Nest 11 yang kompatibel; menyinkronkan root/API lockfile tanpa `--force` atau mixed major.

Files:
`api/package.json`, `api/package-lock.json`, root `package-lock.json`.

Before:
NestJS 10; 28 suite/140 test; audit production 21 (11 high, 10 moderate).

After:
NestJS 11.2.3 core set; 29 suite/142 test; Nest dependency tree valid.

Risk:
Sedang-tinggi karena Express adapter, DI/testing, validation, JWT, cache, dan Swagger berada pada framework boundary.

Verification:
Full test/lint/build/Prisma/Compose, dependency tree, clean Docker build, dan runtime smoke lulus.

## IMP-035 — Node 24 runtime and tooling alignment

Problem:
Local baseline Node 22.20 dan Docker Node 20 tidak memenuhi satu target yang konsisten untuk runtime serta CLI/schematics Nest 12.

Root Cause:
Minimum Node sebelumnya tidak dikunci melalui `.nvmrc` dan engines, sementara Docker masih memakai base major lama.

Change:
Menetapkan Node 24 LTS (minimum 24.15) dan npm 11 di `.nvmrc`, engines, README, serta builder/runtime Docker; menambah OpenSSL pada builder sebelum Prisma lifecycle.

Files:
`.nvmrc`, root/API `package.json`, `README.md`, `api/Dockerfile`.

Before:
README Node 18+, Docker Node 20, tanpa engines konsisten.

After:
Image memakai Node 24.20.0, healthcheck lulus, dan process berjalan sebagai user `node`.

Risk:
Sedang; native dependency dan Prisma generate harus divalidasi ulang pada image baru.

Verification:
Clean multi-stage build, production dependency install, Prisma generate, startup, readiness, dan non-root check lulus.

## IMP-036 — Nest 11 authentication and platform regression fixes

Problem:
Upgrade Nest 11 memperlihatkan compile regression pada typing JWT dan berisiko mengubah contract auth/Express/validation.

Root Cause:
Tipe `expiresIn` serta factory option lebih ketat pada package JWT baru; framework/Express major juga mengubah dependency surface.

Change:
Mengetik JwtModule factory dengan `JwtModuleOptions`, memakai `JwtSignOptions['expiresIn']`, dan fail-fast bila secret tidak ada. Business authorization, CommonJS, Jest, builder, dan validation policy dipertahankan.

Files:
`api/src/modules/auth/auth.module.ts`, `jwt.strategy.ts`, regression suites existing.

Before:
Compile gagal setelah dependency upgrade.

After:
Compile bersih; login/me/logout, tokenVersion, role/team scope, CSRF, Helmet, CORS, cookies, pagination, monitoring, dan static routes lulus.

Risk:
Sedang; session/authorization regression dapat memperluas akses bila hanya divalidasi melalui compile.

Verification:
29 suite/142 test dan runtime auth/security smoke disposable lulus.

## IMP-037 — Redis cache runtime correctness and outage behavior

Problem:
Runtime smoke menemukan TTL 600 diperlakukan sebagai milidetik, invalidasi Redis tidak menghapus key, dan offline queue dapat menahan request ketika Redis mati.

Root Cause:
cache-manager v6 menggunakan TTL milidetik; adapter Redis mentah dibungkus dengan semantics clear yang tidak tepat; command disconnected masuk reconnect queue.

Change:
Mengonversi detik menjadi milidetik, memakai `createKeyv`, menonaktifkan offline command queue, menerapkan connect timeout 500 ms, mempertahankan reconnect, dan menekan warning berulang 30 detik.

Files:
`api/src/core/cache/cache.module.ts`, `api/src/modules/monitoring/services/monitoring-cache.service.ts`, cache tests.

Before:
TTL efektif sekitar 600 ms; assignment/report runtime meninggalkan key; outage request timeout >20 detik.

After:
TTL sekitar 599.789 ms, assignment/report key `1→0`, outage endpoint `200` sekitar 43 ms pada smoke lokal, dan caching kembali setelah Redis restart.

Risk:
Sedang; Redis tetap optional acceleration layer dan angka latency lokal bukan benchmark produksi.

Verification:
Redis 7 disposable set/get/TTL/clear/invalidation/outage/reconnect dan unit regression lulus.

## IMP-038 — Production dependency remediation and workspace peer cleanup

Problem:
Setelah checkpoint Nest 11 masih ada 7 advisory production dan full workspace `npm ls` menemukan peer React 19 yang belum didukung deklarasi package lama.

Root Cause:
Joi dan transitive validator/tmp/glob packages terkunci pada patch rentan; `react-helmet-async@2` belum mendeklarasikan React 19.

Change:
Menaikkan Joi ke 18.2.5, memin transitive patched versions melalui overrides spesifik major, dan menaikkan `react-helmet-async` ke 3.0.0 yang mendukung React 19. Tidak menjalankan `npm audit fix --force`.

Files:
Root/API/Web manifests dan lockfiles.

Before:
Nest 11 initial audit: 7 (4 high, 3 moderate); full workspace tree invalid pada React peer.

After:
Standalone API audit: 2 moderate, 0 high/critical; `npm ls --all` seluruh workspace clean.

Risk:
Rendah-sedang; overrides dibatasi ke patched line dan frontend library major diuji terhadap API provider/component existing.

Verification:
Backend full gate serta frontend 23 suite/66 test, lint, dan production build lulus.

## IMP-039 — NestJS 12 checkpoint deferred by upstream compatibility

Problem:
Target batch menginginkan checkpoint Nest 11→12, tetapi migrasi tidak boleh meninggalkan unresolved peer atau tooling regression.

Root Cause:
`@nestjs/throttler@6.5.0` latest hanya mendeklarasikan peer Nest sampai major 11. Dry-run CLI/schematics 12 juga gagal karena export TypeScript `ScriptTarget` pada kombinasi tooling terbaru.

Change:
Menjalankan dry-run disposable, mengklasifikasikan perubahan required/optional/undesired, lalu menghentikan checkpoint sebelum menulis dependency v12 ke repository.

Files:
`docs/NESTJS_PLATFORM_UPGRADE.md`, `docs/TECHNICAL_AUDIT.md`.

Before:
Nest 12 belum dievaluasi dengan peer matrix dan dry-run aktual.

After:
Nest 11 ditetapkan sebagai target tertinggi yang aman; kriteria retry v12 didokumentasikan.

Risk:
Rendah pada runtime saat ini; supportability v12 tetap deferred sampai upstream kompatibel.

Verification:
Tidak ada Nest 12/mixed major pada final tree; CommonJS, Jest, Prisma 5.22, dan schema database tidak berubah.

## IMP-040 — Prisma 6 dependency migration

Problem:
Prisma CLI/client 5.22 membutuhkan compatibility upgrade terpisah tanpa ikut membawa Prisma 7, ESM, atau perubahan framework.

Root Cause:
Data layer sengaja ditahan selama batch NestJS agar risiko major framework dan ORM tidak bercampur.

Change:
Menaikkan `prisma` dan `@prisma/client` bersama-sama ke 6.19.3; menyinkronkan standalone API dan workspace lockfile; mempertahankan CLI sebagai production dependency untuk migration container.

Files:
Root/API `package.json` dan lockfiles.

Before:
Prisma CLI/client 5.22.0.

After:
Prisma CLI/client 6.19.3; tidak ada mixed major atau invalid dependency tree.

Risk:
Sedang; generated client, engine, config loader, dan dependency graph berubah pada ORM major.

Verification:
Clean `npm ci`, postinstall generate, explicit generate/validate, Nest build, dan `npm ls --all` lulus.

## IMP-041 — Prisma 6 generated type and schema compatibility

Problem:
Perubahan generated types atau schema interpretation dapat merusak query shape, transaction type, nullability, index, dan auth projection tanpa migration yang disengaja.

Root Cause:
Prisma major memperbarui generator/query engine serta mengubah beberapa behavior `Bytes`, error, raw query, dan provider tertentu.

Change:
Menginventaris seluruh Prisma usage dan applicability breaking change; mempertahankan generator MySQL, relation/nullability, 31 migration, composite index, `tokenVersion`, dan seluruh generated typed query tanpa shim/`any`.

Files:
`api/prisma/schema.prisma`, migration history, typed services/tests, `docs/PRISMA_6_UPGRADE.md`.

Before:
Schema SHA-256 `FB099CCD...B157121`; 31 migration SQL.

After:
Hash schema dan seluruh migration identik; generated types Prisma 6 compile tanpa source fix.

Risk:
Rendah pada schema karena tidak ada file database yang berubah; kompatibilitas runtime tetap harus dibuktikan.

Verification:
Schema validate, migration hash comparison, 29 suite/142 test, lint, build, WITA/date, pagination, auth projection, dan transaction regression lulus.

## IMP-042 — Prisma 6 runtime and dependency regression verification

Problem:
Compile-only validation tidak membuktikan engine OpenSSL, migration deploy, seed, disconnect, transaksi, atau cache invalidation pada runtime final.

Root Cause:
Prisma Client memuat native query engine dan Prisma 6.19.3 membawa advisory high baru melalui config loader `deepmerge-ts@7.1.5`.

Change:
Menerapkan override terisolasi `deepmerge-ts@8.0.0`, membangun image Node 24 tanpa cache, lalu menjalankan MySQL 8.4/Redis 7 disposable untuk 31 migration, seed, CRUD/transaction/delete/disconnect, auth, monitoring, assignment/report, dan invalidation.

Files:
Root/API manifests dan lockfiles; `docs/PRISMA_6_UPGRADE.md`.

Before:
Prisma 6 initial audit 5 vulnerability (3 high, 2 moderate) karena config dependency; runtime belum diverifikasi.

After:
Standalone API kembali 2 moderate, 0 high/critical; image non-root healthy; Redis key `1→0`; seluruh runtime flow lulus.

Risk:
Sedang; override major transitive harus dipantau sampai Prisma upstream mengadopsi patched release.

Verification:
Clean Docker build, Prisma CLI/client 6.19.3, Debian OpenSSL 3 engine, migration/seed, API smoke, container health, dan production audit lulus.

## IMP-043 — Prisma documentation reconciliation and v7 boundary

Problem:
Technical audit masih menampilkan status aktif Redis/lint yang sudah obsolete dan belum memiliki jalur upgrade Prisma berikutnya.

Root Cause:
Angka/status historis dari batch lama belum seluruhnya dibedakan dari state final setelah batch platform.

Change:
Menandai adapter Redis dan lint gate sebagai DONE tanpa menghapus baseline historis; menambahkan laporan Prisma 6 lengkap dan assessment read-only Prisma 7.

Files:
`docs/TECHNICAL_AUDIT.md`, `docs/PRISMA_6_UPGRADE.md`, `docs/IMPROVEMENT_CHANGELOG.md`.

Before:
Technology inventory masih Prisma 5.22; Redis adapter TODO dan 171 warning PARTIAL pada tabel aktif.

After:
Inventory Prisma 6.19.3 dan status terkini sinkron; Prisma 7 secara eksplisit deferred sebagai batch ESM/generator/adapter terpisah.

Risk:
Rendah; perubahan dokumentasi tidak mengubah runtime.

Verification:
Status ditautkan ke evidence lint, Redis disposable, schema hash, full tests, Docker/runtime, dan panduan resmi Prisma 6/7.
