# NestJS Platform Upgrade — SEMAKIN 6502

Tanggal verifikasi: 1 September 2026

## Executive Summary

Platform backend berhasil dinaikkan secara terukur dari NestJS 10 ke NestJS 11. NestJS 12 tidak dipaksakan karena checkpoint dry-run menemukan stop condition yang masih nyata: `@nestjs/throttler@6.5.0` belum mendeklarasikan peer support untuk Nest 12, sedangkan tidak ada release/tag pengganti yang kompatibel. Tooling resmi `nest upgrade --dry-run` juga gagal pada kombinasi schematics 12 dan TypeScript terbaru dengan error export `ScriptTarget`.

Status akhir batch adalah **NESTJS 11 VERIFIED; NESTJS 12 DEFERRED/BLOCKED**. Tidak ada migrasi Prisma major, perubahan schema/migration database, perpindahan CommonJS ke native ESM, pergantian Jest, atau pergantian build tool. Target tertinggi yang aman saat ini adalah NestJS 11.

## Pre-upgrade Baseline

Baseline dijalankan ulang sebelum upgrade, bukan disalin dari audit lama.

| Gate                |                         NestJS 10 baseline |
| ------------------- | -----------------------------------------: |
| Backend tests       |                 28 suite / 140 test passed |
| Backend lint        |                        0 error / 0 warning |
| Nest build          |                                     passed |
| Prisma validate     |                                     passed |
| Development Compose |                                      valid |
| Production Compose  |                                      valid |
| Production audit    | 21 total: 11 high, 10 moderate, 0 critical |
| Local toolchain     |                  Node 22.20.0 / npm 10.9.3 |
| Backend Docker base |                      Node 20 Bookworm slim |

Redis disposable juga diuji sebelum major upgrade: connect, set/get/delete, TTL, clear, fallback error, dan operasi cache-manager berhasil. Tidak ada Redis atau credential production yang digunakan.

## Node Compatibility

Nest 12 runtime membutuhkan Node 20.19+ atau 22.12+, sedangkan CLI/schematics 12 membutuhkan Node 22.22.3+, 24.15+, atau 26+. Project memilih **Node 24 LTS**, bukan batas minimum runtime, agar runtime, CLI, schematics, Jest existing, dan Docker berada pada satu jalur yang sama.

Perubahan alignment:

- `.nvmrc`: `24`;
- root dan API `engines`: Node `>=24.15.0`, npm `>=11.0.0`;
- builder dan runtime `api/Dockerfile`: `node:24-bookworm-slim`;
- README: Node 24 LTS dan npm 11;
- image runtime terverifikasi menggunakan Node 24.20.0 dan user non-root `node`.

CommonJS existing tetap dipertahankan. Nest 12 mengizinkan aplikasi CommonJS mengonsumsi package framework ESM melalui dukungan Node `require(esm)`; hal itu tidak menjadi alasan untuk melakukan ESM rewrite pada batch ini.

## Nest Package Matrix

Versi target Nest 12 dan peer range diperiksa kembali pada 1 September 2026.

| Package                    | Baseline Nest 10 | Nest 11 actual | Nest 12 candidate  | Peer/risk utama                                              |
| -------------------------- | ---------------- | -------------- | ------------------ | ------------------------------------------------------------ |
| `@nestjs/common`           | `^10.0.0`        | `11.2.3`       | `12.0.1`           | core package; harus satu major dengan core/platform          |
| `@nestjs/core`             | `^10.0.0`        | `11.2.3`       | `12.0.1`           | meminta common/platform `^12` pada v12                       |
| `@nestjs/platform-express` | `^10.4.20`       | `11.2.3`       | `12.0.1`           | Express 5 behavior wajib diregresi                           |
| `@nestjs/config`           | `^3.3.0`         | `4.0.4`        | `12.0.0`           | v12 mendukung common 11/12; Joi 18+ diperlukan               |
| `@nestjs/cache-manager`    | `^3.0.1`         | `3.1.3`        | `12.0.0`           | candidate mendukung Nest 9–12, Keyv 5+, cache-manager 6+     |
| `@nestjs/jwt`              | `^10.0.0`        | `11.0.2`       | `12.0.1`           | signature `expiresIn` menjadi compile checkpoint             |
| `@nestjs/passport`         | `^10.0.0`        | `11.0.5`       | `12.0.0`           | candidate mendukung common 11/12                             |
| `@nestjs/swagger`          | `^7.4.2`         | `11.4.7`       | `12.0.1`           | candidate meminta common/core `^12`                          |
| `@nestjs/schedule`         | `^6.0.0`         | `6.1.3`        | `12.0.1`           | candidate mendukung common/core 11/12                        |
| `@nestjs/throttler`        | `^6.4.0`         | `6.5.0`        | **belum tersedia** | latest hanya mendukung common/core sampai `^11`; blocker v12 |
| `@nestjs/testing`          | `^10.0.0`        | `11.2.3`       | `12.0.1`           | harus satu major dengan common/core/platform                 |
| `@nestjs/cli`              | `^10.0.0`        | `11.0.24`      | `12.0.0`           | Node tooling floor lebih tinggi                              |
| `@nestjs/schematics`       | `^10.0.0`        | `11.1.0`       | `12.0.0`           | peer TypeScript `>=6`; dry-run saat ini gagal                |

`npm ls` memverifikasi seluruh package Nest runtime/testing berada pada major 11 tanpa kombinasi Nest 10/11/12 yang invalid. Express yang ter-resolve adalah 5.2.1. Peer mismatch React lama di workspace juga diselesaikan dengan `react-helmet-async@3.0.0`, sehingga `npm ls --all` seluruh workspace bersih.

## Nest 10 → 11

Upgrade dilakukan sebagai checkpoint independen. Package Nest runtime, integration, testing, CLI, dan schematics dipindahkan ke set kompatibel Nest 11. Prisma tetap pada 5.22.0.

Compile regression yang ditemukan dan diperbaiki:

- `JwtModule.registerAsync` sekarang mengembalikan `JwtModuleOptions` yang eksplisit;
- `JWT_EXPIRES_IN` memakai tipe `JwtSignOptions['expiresIn']`;
- `JWT_SECRET` dinarrow dan fail-fast sebelum diberikan ke JwtModule/Passport strategy.

Perubahan tersebut memperketat tipe dan startup configuration, bukan mengubah authorization atau business flow.

## Nest 11 Verification

| Gate                           |                                 Hasil akhir |
| ------------------------------ | ------------------------------------------: |
| Backend tests                  |                  29 suite / 142 test passed |
| Backend lint                   |                         0 error / 0 warning |
| Nest build                     |                                      passed |
| Prisma validate                |                       passed, Prisma 5.22.0 |
| Development/production Compose |                                       valid |
| `git diff --check`             |                                       clean |
| Nest dependency tree           | clean, seluruh package terkait pada Nest 11 |
| Full workspace `npm ls --all`  |                                       clean |
| Production API audit           |              2 moderate, 0 high, 0 critical |

Dua test baru mengunci kontrak cache-manager/Keyv yang berubah: miss `null` dinormalisasi menjadi `undefined`, dan TTL konfigurasi 600 detik diteruskan sebagai 600.000 milidetik.

## Nest 11 → 12

Official migration guide dan versi/peer dependency package diperiksa. Dry-run resmi dicoba pada Node 24 di workspace disposable, tanpa menulis perubahan v12 ke repository.

Hasil klasifikasi dry-run:

- **Required:** satu set common/core/platform/testing 12, package integration v12, Node/tooling alignment, dan regresi config/validation/Express/cache;
- **Optional:** native ESM, builder Rspack, atau test runner baru — semuanya ditolak dari scope ini;
- **Undesired:** mixed Nest major, `npm audit fix --force`, Prisma major, migration database, dan CommonJS-to-ESM rewrite.

Dry-run berhenti dengan error `The requested module 'typescript' does not provide an export named 'ScriptTarget'`. Lebih penting lagi, `@nestjs/throttler@6.5.0` latest belum memiliki peer Nest 12 dan tidak tersedia tag kandidat kompatibel. Berdasarkan stop condition batch, v12 tidak diinstal secara paksa.

Kriteria untuk membuka kembali checkpoint v12:

1. release throttler resmi mendeklarasikan peer common/core 12;
2. dry-run CLI/schematics 12 lulus pada versi TypeScript yang didukung dan dipin;
3. semua package matrix dapat di-resolve tanpa `--force`/`--legacy-peer-deps`;
4. checkpoint Nest 11 tetap hijau sebelum migrasi diulang.

## Breaking Changes Encountered

- Nest 11/`@nestjs/jwt` memperketat tipe `expiresIn`; diselesaikan dengan tipe library, bukan cast longgar.
- Platform Express berpindah ke Express 5. Route statis/dinamis, request parsing, cookies, filter exception, query, pagination, CORS, Helmet, dan health endpoint diregresi lewat test serta runtime smoke.
- cache-manager v6 memakai TTL milidetik dan miss dapat berupa `null`; dua perbedaan ini dikunci dengan test.
- Keyv Redis adapter mentah tidak memberi `clear()` semantics yang benar saat dibungkus ulang. Integrasi diganti ke `createKeyv`, lalu diverifikasi terhadap Redis aktual.
- Offline queue Redis sempat menahan request ketika Redis mati. Client kini memakai `disableOfflineQueue`, connect timeout 500 ms, dan error throttling; reconnect otomatis tetap aktif.

## Code Changes

- Sinkronisasi seluruh manifest dan root/API lockfile untuk Nest 11.
- Typing dan fail-fast JWT configuration.
- Node 24/npm 11 alignment di engines, `.nvmrc`, README, dan Docker.
- OpenSSL tersedia di builder sebelum Prisma install/generate.
- Redis menggunakan `createKeyv` dengan fail-fast disconnected commands dan reconnect.
- Monitoring cache mengonversi detik konfigurasi menjadi milidetik.
- Joi dinaikkan ke 18.2.5 dan transitive production fixes dipin melalui overrides aman.
- `react-helmet-async` dinaikkan ke 3.0.0 hanya untuk menutup peer React 19 yang membuat full workspace tree invalid; API komponennya tetap sama dan frontend gate lulus.

Tidak ada perubahan Prisma schema semantics atau migration yang dibuat oleh batch platform ini.

## Security Regression

Regression suite tetap mencakup tokenVersion/stale token rejection, legacy token rejection, role guard, fail-closed monitoring scope, team leadership, admin session revocation, remember-me, logout, CSRF, dan public-user projection.

Runtime disposable membuktikan:

- login `201`, `/auth/me` dan protected/list/monitoring endpoints `200`;
- mutation tanpa CSRF header ditolak `403`;
- logout `201`, kemudian `/auth/me` ditolak `401`;
- allow-listed CORS origin dikembalikan dan credentials tetap aktif;
- production cookie memiliki `HttpOnly`, `Secure`, dan `SameSite=Lax`;
- Swagger production default `404`, explicit `SWAGGER_ENABLED=true` mengembalikan `200`.

Tidak ditemukan authorization expansion atau session regression pada checkpoint Nest 11.

## Cache/Redis Regression

Integration smoke memakai Redis 7 disposable dan image backend final:

| Behavior                | Evidence                                           |
| ----------------------- | -------------------------------------------------- |
| connect/set/get         | monitoring response membuat key Redis              |
| TTL                     | sekitar 599.789 ms untuk konfigurasi 600 detik     |
| assignment invalidation | key `1 → 0` setelah assignment fixture             |
| report invalidation     | key `1 → 0` setelah report fixture                 |
| unavailable fallback    | endpoint tetap `200`, sekitar 43 ms pada run smoke |
| reconnect               | key baru kembali tersimpan setelah Redis hidup     |
| logging                 | warning berulang ditekan dalam window 30 detik     |

Redis tidak dinonaktifkan. Semua fixture berada pada MySQL/Redis container disposable dan dibuang setelah verifikasi.

## Runtime Verification

Backend image Node 24 berhasil boot dengan MySQL 8.4 dan Redis 7 disposable. `/health` dan `/health/ready` mengembalikan `200`; readiness benar-benar melewati koneksi MySQL. Flow login, me, protected endpoint, pagination, monitoring, assignment, report, invalidation, logout, serta frontend nginx startup diuji.

Semantics validation tetap `whitelist: true` dan `forbidNonWhitelisted: true`. Unknown login field ditolak, query/DTO existing tetap melewati regression suite, dan route statis tidak kembali tertangkap `:id`.

**PERFORMANCE NOT BENCHMARKED.** Angka 43 ms hanya bukti fail-fast pada satu smoke run lokal, bukan klaim latency atau throughput produksi.

## Dependency Audit Before/After

| Stage                        | Total | High | Moderate | Critical |
| ---------------------------- | ----: | ---: | -------: | -------: |
| Nest 10 baseline             |    21 |   11 |       10 |        0 |
| Nest 11 initial checkpoint   |     7 |    4 |        3 |        0 |
| Nest 11 final standalone API |     2 |    0 |        2 |        0 |

High advisory pada jalur Nest/Express dan transitive glob/validator/tmp telah hilang dari production tree final. Joi direct diperbarui ke versi patched. Dua advisory moderate tersisa berasal dari `exceljs → uuid`; rekomendasi otomatis npm meminta downgrade breaking ke ExcelJS 3.4.0, sehingga tidak dijalankan. Tidak ada `npm audit fix --force`.

## Docker Verification

- clean multi-stage backend build dari base Node 24 berhasil;
- production dependency install dan `prisma generate` berhasil;
- Nest build di builder berhasil;
- runtime menjalankan Node 24.20.0 sebagai user `node`;
- image healthcheck melewati `/health/ready`;
- backend, frontend nginx, MySQL, dan Redis dapat startup pada runtime disposable;
- development dan production Compose config valid.

## Deferred Prisma Upgrade

**PRISMA MAJOR DEFERRED.** `prisma` dan `@prisma/client` tetap 5.22.0. Tidak ada schema change, migration baru, reset database, atau rekomendasi Prisma 6/7/8 yang dijalankan. Upgrade Prisma harus menjadi batch terpisah dengan checkpoint 5→6, gate, lalu major berikutnya.

## Remaining Risks

1. Nest 12 masih diblokir `@nestjs/throttler` dan kegagalan schematics/TypeScript dry-run.
2. Dua advisory moderate `exceljs/uuid` belum mempunyai remediation non-breaking yang tervalidasi.
3. Performance, query plan, dan load production tidak di-benchmark.
4. Migration/index production dan credential rotation tetap mengikuti runbook operasi terpisah.
5. Redis yang diuji adalah container disposable, bukan instance staging/production; behavior protokol, TTL, invalidation, outage, dan reconnect sudah E2E verified secara lokal.
