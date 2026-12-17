# Prisma ORM 6 Compatibility Upgrade — SEMAKIN 6502

Tanggal verifikasi: 1 September 2026

## Executive Summary

Backend berhasil dinaikkan dari Prisma ORM 5.22.0 ke 6.19.3. `prisma` dan `@prisma/client` berada pada release yang sama, generated client dibangun ulang dari clean install, dan tidak ada perubahan pada model bisnis, relasi, tipe kolom, index, constraint, migration SQL, CommonJS, Jest, NestJS, atau kontrak API.

Seluruh backend gate lulus 29 suite/142 test; frontend lulus 23 suite/66 test. Image backend dibangun tanpa cache pada Node 24, berjalan sebagai user non-root, lalu digunakan untuk menerapkan 31 migration dan seed pada MySQL 8.4 disposable. Runtime smoke mencakup connect/disconnect, CRUD, batch `$transaction`, login/me/logout, pagination, monitoring, assignment/report mutation, dan invalidasi Redis `1 → 0`. Database production tidak diakses dan performance tetap **NOT BENCHMARKED**.

## Baseline

Baseline Prisma 5 dijalankan ulang dari salinan source read-only di container Node 24, bukan disalin dari dokumentasi lama.

| Gate              | Prisma 5 baseline                                 |
| ----------------- | ------------------------------------------------- |
| Runtime           | Node 24.20.0; npm 11.19.0; TypeScript 5.8.3       |
| Prisma            | CLI 5.22.0; Client 5.22.0                         |
| Backend test      | 29/29 suite; 142/142 test                         |
| Lint/build        | passed; 0 warning/error                           |
| Generate/validate | passed                                            |
| Production audit  | 2 moderate; 0 high; 0 critical (`exceljs → uuid`) |
| Dependency tree   | valid                                             |
| Compose           | development/production config valid               |

## Prisma Package Matrix

| Package             |                                     Before |                                      After |
| ------------------- | -----------------------------------------: | -----------------------------------------: |
| `prisma`            |                                     5.22.0 |                                     6.19.3 |
| `@prisma/client`    |                                     5.22.0 |                                     6.19.3 |
| Query engine hash   | `605197351a3c8bdd595af2d2a9bc3025bca48ea2` | `c2990dca591cba766e3b7ef5d9e8a84796e47ab7` |
| Linux binary target |                     `debian-openssl-3.0.x` |                     `debian-openssl-3.0.x` |

Prisma CLI tetap merupakan production dependency karena final image menyediakan one-shot `prisma migrate deploy` dan seed. Tidak ada mixed Prisma major pada standalone API atau workspace lockfile.

## Breaking Change Applicability

Review mengikuti [panduan upgrade resmi Prisma 6](https://www.prisma.io/docs/guides/upgrade-prisma-orm/v6).

| Prisma 6 change                        | Applicability  | Result                                                                                      |
| -------------------------------------- | -------------- | ------------------------------------------------------------------------------------------- |
| Minimum Node/TypeScript                | applicable     | Node 24.20.0 dan TypeScript 5.8.3 berada di atas minimum                                    |
| `Bytes` menjadi `Uint8Array`           | not applicable | schema dan source tidak memiliki field/contract `Bytes`                                     |
| `NotFoundError` dihapus; gunakan P2025 | not applicable | tidak ada import `NotFoundError` atau mapper P2025 khusus                                   |
| Raw query behavior/types               | low            | hanya tagged `$queryRaw\`SELECT 1\`` pada readiness; tidak ada unsafe raw query/execute raw |
| Preview features                       | not applicable | generator tidak mengaktifkan `previewFeatures`                                              |
| PostgreSQL implicit many-to-many rule  | not applicable | datasource adalah MySQL dan relasi role memakai model eksplisit `UserRole`                  |

Tidak ada compile fix atau source compatibility shim yang diperlukan. Query-shape dan generated payload types yang sudah ada tetap compile tanpa `any`.

## Schema Review

State generator/datasource tetap:

- generator `prisma-client-js`;
- datasource `mysql` dari `DATABASE_URL`;
- binary targets `native`, `debian-openssl-1.1.x`, dan `debian-openssl-3.0.x`;
- tanpa custom output, preview feature, atau relation mode.

Hash schema sebelum dan sesudah identik: `FB099CCD75961E89420D5BD2CC4DC014034C1177DE17C2B52243C5FD3B157121`.

Seluruh 31 `migration.sql` tidak dimodifikasi. Dua migration hardening penting juga identik:

- query indexes: `D108E14B28FB1810D104F0ACF5B686DE28D61475199CFCA99FADDAE55441D871`;
- user `tokenVersion`: `D5B773CBFB694C632A9AF43FD694C3EC7E4635A01F99074FE01588DE915F5FA5`.

Index `Member(teamId,isLeader,userId)`, `LaporanHarian(pegawaiId,tanggal)`, `UserRole(roleId)`, dan `Notification(userId,isRead,createdAt)` tetap ada. Tidak dibuat migration baru dan tidak ada reset/introspection database production.

## MySQL Applicability

MySQL 8.4 disposable menerima seluruh 31 migration melalui `prisma migrate deploy`, termasuk migration index dan token version, kemudian menjalankan `npm run seed` dengan sukses. Karena provider bukan PostgreSQL, perubahan implicit many-to-many PostgreSQL tidak memengaruhi schema ini.

## Generated Client Changes dan Compile Fixes

Clean `npm ci` menjalankan `postinstall prisma generate` dengan client 6.19.3. Generate eksplisit, schema validate, Nest build, ESLint, dan seluruh generated `WhereInput`, `Select`, `Include`, `GetPayload`, serta `TransactionClient` consumer lulus tanpa perubahan source.

Prisma 6 memberi warning bahwa `package.json#prisma` seed config akan dihapus di Prisma 7. Konfigurasi ini sengaja dipertahankan karena berfungsi di Prisma 6 dan migrasi config/ESM adalah scope batch Prisma 7 terpisah.

## Transaction Regression

Coverage statis dan runtime mencakup interactive transaction pada user service, array transaction pada pagination, batch create report, dan fixture disposable. Fixture membuat role, meng-update, membaca `count` + `findUnique` dalam `$transaction`, menghapus, memastikan count nol, lalu memanggil `$disconnect`; seluruh assertion lulus.

Bulk assignment, report batching, pagination users/master/assignment, nullability creator/report, dan WITA/date rules juga tetap dilindungi oleh full backend suite.

## Auth Regression

Login dengan fixture seed menghasilkan cookie JWT httpOnly dan CSRF cookie; `/auth/me` mengembalikan projection publik tanpa password; mutation memakai header CSRF; logout lulus. `tokenVersion`, multi-role, membership/team scope, JWT strategy, dan revoke-session tests tetap lulus.

## Monitoring dan Cache Regression

Monitoring harian dipanggil dua kali pada Redis 7 disposable dan membentuk satu cache entry. Assignment serta report mutation berhasil, lalu invalidasi menurunkan database size Redis dari `1` menjadi `0`. Response pagination users/master/assignment tetap berbentuk data + metadata yang dipakai frontend.

## Runtime Verification

| Check                                     | Result                         |
| ----------------------------------------- | ------------------------------ |
| Backend boot, `/health`, `/health/ready`  | passed                         |
| MySQL connect/readiness                   | passed                         |
| 31 migrations + seed                      | passed                         |
| Direct CRUD/transaction/delete/disconnect | passed                         |
| Login/me/pagination/monitoring            | passed                         |
| Assignment/report/delete/logout           | passed                         |
| Redis cache + invalidation                | passed (`1 → 0`)               |
| Container health/non-root                 | healthy; uid/gid 1000 (`node`) |

Semua data dan credential merupakan fixture lokal disposable. Tidak ada provider WhatsApp eksternal atau database production yang dipakai.

## Dependency Audit

Upgrade 6.19.3 awal membawa advisory high melalui `prisma → @prisma/config → deepmerge-ts@7.1.5`. Prisma 6.19.3 mengunci versi tersebut, sedangkan patched release tersedia pada `deepmerge-ts@8.0.0`. Override terisolasi diterapkan pada root dan API, kemudian dibuktikan dengan clean install, generate/validate, migration deploy, seed, Docker build, dan runtime smoke.

Hasil standalone production API kembali sama dengan baseline: 2 moderate, 0 high, 0 critical, seluruhnya jalur historis `exceljs → uuid`. Tidak digunakan `npm audit fix --force`. Root workspace audit lebih luas tetap mencakup advisory frontend/tooling dan bukan ukuran deploy backend standalone.

## Docker Verification

`docker build --no-cache` lulus dari source tanpa generated client host. Builder/runtime memakai Node 24 + OpenSSL; `npm ci`, postinstall generate, explicit generate, Nest build, dan production prune lulus. Final image menyediakan Prisma 6 CLI/client yang selaras, binary engine Debian OpenSSL 3, berjalan non-root, dan healthcheck menjadi healthy. Kedua Compose config juga valid.

## Prisma 7 Assessment

Prisma 7 hanya dinilai secara read-only berdasarkan [panduan resmi Prisma 7](https://www.prisma.io/docs/guides/upgrade-prisma-orm/v7). Major tersebut memerlukan perubahan platform terpisah: ESM/`type: module`, generator `prisma-client` dengan output eksplisit, driver adapter, konfigurasi Prisma baru, serta review constructor/pooling dan packaging engine.

Repository saat ini sengaja tetap CommonJS, Jest, generator `prisma-client-js`, dan datasource URL di schema/package seed config. Memaksakan Prisma 7 akan melampaui compatibility upgrade ini dan berisiko mengubah build/runtime. Rekomendasi: batch Prisma 7 khusus setelah strategi ESM, adapter MySQL, Jest/ts-jest, Docker output, migration CLI, dan deployment rollback disetujui. Prisma 8 tidak dinilai sebagai target implementasi.

## Remaining Risks

- Performance dan query plan terhadap data representatif **NOT BENCHMARKED**.
- MySQL/Redis yang diuji adalah container disposable, bukan staging/production.
- Override `deepmerge-ts@8.0.0` harus ditinjau ulang saat Prisma 6/7 upstream mengadopsi patched dependency resmi.
- Warning seed config adalah debt Prisma 7, bukan error Prisma 6.
- Production migration, credential rotation, backup/restore drill, dan rollout tetap mengikuti runbook operasional terpisah.
