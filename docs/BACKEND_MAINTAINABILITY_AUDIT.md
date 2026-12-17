# Backend Maintainability Audit — SEMAKIN 6502

Tanggal: 1 September 2026

## Executive Summary

Batch ini menurunkan warning ESLint backend dari 171 menjadi 0 tanpa upgrade major NestJS/Prisma dan tanpa mengubah kontrak bisnis. Seluruh explicit `any` pada `api/src` dan `api/test` dihapus; query dinamis utama sekarang memakai tipe input Prisma, sedangkan projection relasi pengguna dan tim dikunci dengan `satisfies`/generated payload types.

Refactor dilakukan secara bertahap pada pure logic. Perhitungan kalender WITA, periodisasi monitoring, dan aturan status/progress laporan dipindahkan ke helper deterministik yang diuji. `MonitoringService` turun dari 1.183 menjadi 1.055 baris; `LaporanService` turun dari 1.217 menjadi 1.177 baris. Keduanya masih lebih dari 1.000 baris dan tetap menjadi kandidat pemisahan lanjutan, tetapi pemecahan service besar yang belum memiliki boundary stabil sengaja tidak dipaksakan.

Invalidasi cache monitoring kini mencakup mutasi assignment, report, tugas tambahan, team, user, dan master kegiatan. Store Redis deprecated `cache-manager-redis-yet` diganti `@keyv/redis` yang kompatibel dengan cache-manager saat ini. Pembaruan platform 1 September 2026 kemudian memverifikasi Redis 7 disposable secara E2E; Redis staging/production tetap belum diuji.

## Warning Baseline

Baseline diambil dari source aktual sebelum batch ini:

```text
Backend tests:              24 suite / 124 test passed
Backend lint warnings:      171
Backend build:              passed
Production vulnerabilities: 21 total (11 high, 10 moderate, 0 critical)
Largest backend files:      LaporanService 1,217 lines; MonitoringService 1,183 lines
```

| Rule/category                        |                   Count | Risk                                                          | Strategy                                                                                          |
| ------------------------------------ | ----------------------: | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `@typescript-eslint/no-explicit-any` |                     163 | Tinggi pada auth, Prisma, monitoring, laporan, dan assignment | Ganti dengan generated Prisma types, `unknown` narrowing, typed mocks, dan explicit domain shapes |
| `@typescript-eslint/no-unused-vars`  |                       8 | Rendah; dapat menyembunyikan dead path                        | Hapus import/variabel mati atau nyatakan intent secara eksplisit                                  |
| Unsafe assignment/member access      | 0 lint warning terpisah | Tinggi bila tersembunyi di balik `any`                        | Hilang bersama penghapusan explicit `any`; compile/build dijadikan gate                           |
| Promise handling                     |                       0 | Sedang                                                        | Pertahankan `await` dan error boundary yang ada                                                   |
| Import/style/other                   |                       0 | Rendah                                                        | Rapikan setelah correctness/type safety selesai                                                   |

Hasil akhir: **0 error / 0 warning**. Pencarian eksplisit untuk `: any`, `as any`, `Record<..., any>`, dan `<any>` pada source/test backend juga tidak menemukan hasil.

## Findings

| ID      | Area                 | Severity | Problem                                                                                  | Evidence                                                                                                                                            | Fix                                                                                                                      | Status                                |
| ------- | -------------------- | -------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------- |
| BMA-001 | Type safety          | High     | 163 explicit `any` menghilangkan feedback compiler pada jalur kritis                     | `api/src/modules/monitoring/monitoring.service.ts:84`; `api/src/modules/laporan/laporan.service.ts:101`                                             | Gunakan `Prisma.*WhereInput`, typed payload, `unknown` narrowing, dan typed test doubles                                 | DONE                                  |
| BMA-002 | Prisma projection    | High     | Query relasi kompleks mudah drift dari schema atau mengambil kolom berlebih              | `api/src/shared/prisma/public-user-select.ts:7`; `api/src/modules/teams/teams.service.ts:29`                                                        | Kunci select/include dengan `satisfies` dan generated payload types                                                      | DONE                                  |
| BMA-003 | Service architecture | Medium   | Monitoring dan laporan mencampur beberapa responsibility dalam file >1.000 baris         | `api/src/modules/monitoring/monitoring.service.ts:67`; `api/src/modules/laporan/laporan.service.ts:473`                                             | Ekstrak pure period/date/status rule; pertahankan orchestration DB agar coupling tidak meningkat                         | PARTIAL                               |
| BMA-004 | Timezone             | High     | Perhitungan hari terlambat bergantung timezone host dan rentan pada boundary WITA        | `api/src/shared/calendar/wita.ts:19`; `api/src/modules/monitoring/monitoring.service.ts:1023`                                                       | Normalisasi day range/key/business day ke WITA dan tambah boundary tests                                                 | DONE                                  |
| BMA-005 | Cache correctness    | High     | Mutasi team/user/master belum selalu menginvalidasi agregat monitoring                   | `api/src/shared/cache/cache-invalidation.ts:18`; `api/src/modules/teams/teams.service.ts:46`; `api/src/modules/users/users.service.ts:32`           | Satu helper invalidasi fail-safe dipakai seluruh mutator relevan                                                         | DONE                                  |
| BMA-006 | Redis dependency     | Medium   | `cache-manager-redis-yet` deprecated dan tidak lagi menjadi jalur yang direkomendasikan  | `api/package.json`; `api/src/core/cache/cache.module.ts`; `docs/NESTJS_PLATFORM_UPGRADE.md`                                                         | Gunakan `@keyv/redis`, fail-fast saat outage, dan pertahankan reconnect                                                  | DONE; runtime disposable E2E verified |
| BMA-007 | Logging              | High     | Error/provider object dan `console.*` pada runtime dapat membawa detail internal         | `api/src/shared/logging/error-details.ts:1`; `api/src/modules/laporan/tugas-tambahan.service.ts:208`                                                | Gunakan Nest Logger dan hanya catat operation serta error class; URL Redis tidak dicatat                                 | DONE                                  |
| BMA-008 | Controller query DTO | Medium   | Beberapa filter monitoring/laporan masih berupa scalar `@Query()` dan parsing manual     | `api/src/modules/monitoring/monitoring.controller.ts:46`; `api/src/modules/laporan/laporan.controller.ts:55`                                        | Body mutation memakai DTO; pagination dibatasi service. Konsolidasi query DTO ditunda agar contract legacy tidak berubah | PARTIAL                               |
| BMA-009 | WhatsApp reliability | Medium   | Retry lintas request dapat menduplikasi pesan; schema belum memiliki delivery key        | `api/src/modules/notifications/whatsapp.service.ts:176`; `api/src/modules/kegiatan/penugasan.service.ts:342`                                        | Pertahankan HTTP call di luar transaction; rancang `assignmentId + channel + recipient` pada batch schema terpisah       | FOLLOW-UP                             |
| BMA-010 | Dependencies         | High     | 21 advisory production tersisa pada akhir batch maintainability                          | `api/package.json`; `docs/NESTJS_PLATFORM_UPGRADE.md`                                                                                               | Nest 11 dan patch transitive sudah diterapkan tanpa force; ExcelJS/UUID dan Nest 12 tetap terpisah                       | PARTIAL: 2 moderate remain            |
| BMA-011 | Nullability          | Medium   | Export laporan mengasumsikan relasi penugasan selalu ada, padahal laporan tambahan valid | `api/src/modules/laporan/laporan.service.ts:43`                                                                                                     | Baca nested relation secara aman dan fallback ke relasi tambahan                                                         | DONE                                  |
| BMA-012 | Transaction boundary | High     | Multiple DB writes harus atomic, tetapi external HTTP tidak boleh menahan transaction    | `api/src/modules/users/users.service.ts:197`; `api/src/modules/laporan/laporan.service.ts:660`; `api/src/modules/kegiatan/penugasan.service.ts:342` | Pertahankan transaction pada DB writes yang saling bergantung dan WhatsApp setelah batch DB                              | DONE                                  |

## Type Safety

- Auth JWT payload sekarang memvalidasi `sub` dan `tokenVersion` sebelum query (`api/src/modules/auth/jwt.strategy.ts:33`).
- Filter/query Prisma pada monitoring, penugasan, laporan, dan tugas tambahan memakai `Prisma.LaporanHarianWhereInput`, `Prisma.PenugasanWhereInput`, atau `Prisma.KegiatanTambahanWhereInput` (`api/src/modules/monitoring/monitoring.service.ts:124`).
- Team include memakai `satisfies Prisma.TeamInclude`, dan result shape diturunkan dari generated payload (`api/src/modules/teams/teams.service.ts:29`).
- Public user projection tetap menjadi source of truth dan divalidasi compiler (`api/src/shared/prisma/public-user-select.ts:7`).
- Cast `unknown as ...` yang tersisa berada pada test doubles untuk dependency Nest/Prisma, bukan pada production query result.

## Service Architecture

### MonitoringService responsibility map

```text
MonitoringService
├── cache-facing last update
├── daily aggregation: harian, harianBulan, harianAll
├── weekly aggregation: mingguan, mingguanAll, mingguanBulan
├── assignment views: penugasanMinggu, penugasanBulan
├── monthly aggregation/matrix: bulanan, bulananAll, bulananMatrix
├── missed report calculation: laporanTerlambat
├── access scope: MonitoringAccessService
├── cache ownership: MonitoringCacheService
└── pure period mapping: shared/calendar/monitoring-period
```

Perubahan semantic boundary yang aman adalah memindahkan `getWeekRange`, `buildWeekRanges`, dan `resolveWeekPeriod` ke `shared/calendar/monitoring-period.ts`. Query dan response shaping tetap di service karena daily/weekly/monthly menggunakan relasi dan shape yang saling berbagi; pemecahan menjadi tiga service sekarang akan menggandakan query/access/cache plumbing.

### LaporanService responsibility map

```text
LaporanService
├── paginated/admin list query
├── access-scoped reads
├── single and range submission
├── assignment/tugas tambahan status synchronization
├── update/remove
├── month/week read model
└── XLSX export shaping
```

Aturan pure `hasBuktiLink`, progress clamping, UTC week comparison, dan end-of-day dipindahkan ke `shared/domain/report-rules.ts`. Export relation access dibuat null-safe. Orchestration submit/sync/export tetap berada di service untuk batch ini karena pemisahan sekarang memerlukan perubahan dependency graph dan test surface yang lebih luas.

## Prisma Query Types

Query dinamis tidak lagi dibangun sebagai `any`. Contoh penting:

- monitoring daily/weekly/monthly: `api/src/modules/monitoring/monitoring.service.ts:84`;
- laporan filters dan role scope: `api/src/modules/laporan/laporan.service.ts:101`, `:398`;
- assignment access/filter: `api/src/modules/kegiatan/penugasan.service.ts:62`, `:93`;
- tugas tambahan filters: `api/src/modules/laporan/tugas-tambahan.service.ts:110`;
- user/team selects: `api/src/modules/users/users.service.ts:45`, `api/src/modules/teams/teams.service.ts:29`.

## Business Rule Centralization

- Status dan role tetap memakai constants existing.
- Evidence-link, progress normalization, week equivalence, serta end-of-day dipusatkan di `api/src/shared/domain/report-rules.ts`.
- Period mapping monitoring dipusatkan di `api/src/shared/calendar/monitoring-period.ts`.
- WITA calendar day/key/business-day dipusatkan di `api/src/shared/calendar/wita.ts`.
- Pagination limit tetap melalui helper existing; TTL tidak dinaikkan.

## Timezone

Helper WITA memakai offset business `UTC+08:00` secara eksplisit dan tidak bergantung timezone host. Test mencakup 00:00 WITA, 23:59 WITA, akhir bulan, pergantian Desember–Januari, date key, weekend, dan holiday (`api/src/shared/calendar/__tests__/wita.spec.ts:3`). Week/month query helper existing tetap dipertahankan agar semantic reporting tidak berubah.

## Transactions

- User create/update/delete dan role/session mutation tetap atomic melalui interactive transaction.
- Batch laporan memakai transaction untuk multiple report writes dan synchronization DB terkait.
- Read pagination memakai transaction pasangan `count + findMany` agar metadata konsisten.
- Bulk assignment tetap satu `findMany`, satu `penugasan.createMany`, dan satu `notification.createMany`; regression assertions berada di `api/test/penugasan.service.spec.ts:221`.
- WhatsApp dikirim di luar transaction sehingga latency/provider failure tidak menahan lock atau membatalkan assignment yang sudah tercatat.

## Cache

`invalidateCache` mendukung legacy key enumeration bila tersedia dan cache-manager/Keyv `clear()` bila tidak. Error invalidasi dicatat secara sanitasi dan tidak menggagalkan mutasi DB yang sudah sukses. Coverage mutasi:

| Entity                            | Monitoring invalidation |
| --------------------------------- | ----------------------- |
| Assignment                        | Ya                      |
| Laporan harian                    | Ya                      |
| Tugas tambahan                    | Ya                      |
| Team/member                       | Ya                      |
| User/role/profile terkait agregat | Ya                      |
| Master kegiatan                   | Ya                      |

Fallback ke `clear()` dapat menghapus entry non-monitoring pada store yang tidak dapat meng-enumerasi key. Ini dipilih untuk correctness (tidak menyajikan agregat stale) dan perlu dievaluasi bila cache non-monitoring bertambah besar.

## Logging

Source runtime penting menggunakan Nest Logger. Provider payload, isi pesan WhatsApp, nomor lengkap, JWT/cookie/token, password, dan connection URL tidak dicatat. Error sync/cache dicatat sebagai operation + error class. `console.*` yang tersisa hanya pada CLI `config-check.ts`, bukan request runtime.

## Dependencies

### Implemented

- hapus `cache-manager-redis-yet`;
- tambah `@keyv/redis@5.1.6`;
- sinkronkan root dan API lockfile;
- tidak ada production dependency lain yang terbukti unused dan aman dihapus.

### Deferred

Pada akhir batch maintainability audit masih 21 production advisory: 11 high, 10 moderate, 0 critical. Batch platform berikutnya menaikkan Nest 10→11 dan menerapkan patch/override transitive terkontrol; audit standalone API turun menjadi 2 moderate, 0 high, 0 critical. Batch data-layer sesudahnya menaikkan Prisma 5→6 dan mempertahankan angka final tersebut setelah mitigasi dependency config Prisma. Dua advisory tersisa adalah jalur `exceljs → uuid`; npm hanya menawarkan downgrade breaking yang tidak dipaksakan. Nest 12 dan Prisma 7 tetap checkpoint terpisah.

## Testing

Characterization/regression coverage mencakup:

- daily/weekly/monthly monitoring, empty data, role/team scope, dan multi-team leadership dari suite existing;
- WITA boundary dan business-day/holiday;
- monitoring period mapping;
- report status/progress/date pure rules;
- cache prefix/clear/failure behavior;
- assignment/notification batching;
- JWT tokenVersion/fail-closed authorization;
- public user projection dan healthcheck.

Hasil gate akhir dicatat pada bagian Before/After setelah full run.

## Implemented Improvements

1. Menghapus seluruh explicit `any` backend dan menyelesaikan 171 warning.
2. Mengetik query/result Prisma kritis dengan generated types dan `satisfies`.
3. Mengekstrak pure monitoring period, WITA, dan report rules disertai test.
4. Membuat akses export laporan null-safe untuk laporan penugasan maupun tambahan.
5. Memusatkan invalidasi cache dan memperluas coverage ke semua mutasi monitoring.
6. Mengganti store Redis deprecated dengan adapter `@keyv/redis`.
7. Menyanitasi error logging dan menghapus `console.error` dari request runtime.
8. Mempertahankan batching, transaction boundary, RBAC, tokenVersion, pagination, dan public projection.

## Before/After

| Metric                                     |                    Before |                                                      After |
| ------------------------------------------ | ------------------------: | ---------------------------------------------------------: |
| Backend ESLint warning                     |                       171 |                                                          0 |
| Explicit `any` pada `api/src` + `api/test` |      163 lint occurrences |                                                          0 |
| Backend test                               |       24 suite / 124 test |                                        28 suite / 140 test |
| `MonitoringService`                        |               1.183 lines |                                                1.055 lines |
| `LaporanService`                           |               1.217 lines |                                                1.177 lines |
| Production audit                           | 21 (11 high, 10 moderate) | 21 pada akhir batch ini; 2 moderate setelah batch platform |
| Deprecated Redis adapter                   | `cache-manager-redis-yet` |                                              `@keyv/redis` |

Final gates batch ini hijau. Pembaruan platform sesudahnya juga memverifikasi Redis/MySQL disposable dan backend Docker Node 24; provider eksternal dan benchmark tetap tidak dilakukan.

## Remaining Risks

1. `MonitoringService` dan `LaporanService` masih >1.000 baris; decomposition selanjutnya harus didahului test query/result per boundary, bukan target ukuran arbitrer.
2. Scalar query parsing controller belum seluruhnya menjadi DTO; konsolidasi perlu menjaga query contract legacy.
3. Tidak ada outbox/idempotency key WhatsApp. Implementasi memerlukan schema additive dan keputusan retry semantics.
4. Dua production advisory moderate ExcelJS/UUID tersisa; Nest 12 dan Prisma 7 belum dimigrasikan.
5. Redis adapter sudah diuji pada container disposable, tetapi belum pada instance production/staging.
6. Invalidasi fallback `clear()` mengutamakan correctness tetapi coarse-grained.
7. Database migration, production deployment, credential, serta destructive operation berada di luar scope dan tidak dilakukan.
