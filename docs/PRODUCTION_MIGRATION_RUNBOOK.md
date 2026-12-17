# Production Database Migration Runbook

Dokumen ini berlaku untuk migration additive:

- `20260831000000_add_query_indexes`
- `20260831010000_add_user_token_version`

Status per 31 Agustus 2026: **READY FOR OPERATION, NOT APPLIED, NOT BENCHMARKED**. Tidak ada MySQL representatif yang tersedia pada sesi implementasi, sehingga status migration dan efektivitas index belum diklaim sebagai terverifikasi di database.

## Credential boundary

- Backend yang berjalan memakai `MYSQL_APP_USER`/`DATABASE_URL` dengan privilege `SELECT, INSERT, UPDATE, DELETE` hanya pada database aplikasi.
- `deploy.sh` memakai `MIGRATION_DATABASE_URL` hanya pada container sekali pakai untuk `prisma migrate deploy`.
- User migrasi memiliki privilege pada database aplikasi saja, bukan `ALL ON *.*`, dan tidak diteruskan ke service backend.
- Root hanya dipakai di dalam container MySQL untuk provisioning user secara idempotent.

Isi seluruh variable wajib melalui secret store/deployment environment. Jangan menaruh nilai aktual di repository atau command history.

## Safe deployment

1. Buat dan uji backup database beserta prosedur restore.
2. Review kedua `migration.sql`. Keduanya hanya `CREATE INDEX` dan `ADD COLUMN ... DEFAULT 0`; tidak ada drop, rename, reset, atau perubahan data bisnis.
3. Pastikan URL-encoding password pada `DATABASE_URL` dan `MIGRATION_DATABASE_URL` benar.
4. Validasi Compose tanpa menampilkan hasil interpolasi:

   ```bash
   docker compose -f docker-compose.prod.yml config --quiet
   ```

5. Jalankan deployment dari root repository:

   ```bash
   ./deploy.sh
   ```

   Script menunggu MySQL sehat, memprovision ulang privilege, menjalankan `prisma migrate deploy` dengan credential migrasi, kemudian memulai backend dan frontend.

6. Verifikasi migration status memakai credential migrasi yang hanya tersedia pada shell deployment:

   ```bash
   docker compose -f docker-compose.prod.yml run --rm --no-deps \
     -e DATABASE_URL="$MIGRATION_DATABASE_URL" \
     backend npx prisma migrate status
   ```

7. Verifikasi container dan readiness:

   ```bash
   docker compose -f docker-compose.prod.yml ps
   docker compose -f docker-compose.prod.yml exec -T backend \
     node -e "fetch('http://127.0.0.1:3000/health/ready').then(r=>{console.log(r.status);process.exit(r.ok?0:1)}).catch(()=>process.exit(1))"
   docker compose -f docker-compose.prod.yml exec -T frontend \
     wget -q --spider http://127.0.0.1:8080/healthz
   ```

## Schema verification

Masuk ke MySQL melalui mekanisme admin yang disetujui operator dan jalankan read-only verification berikut:

```sql
SHOW COLUMNS FROM `User` LIKE 'tokenVersion';
SHOW INDEX FROM `Member` WHERE Key_name = 'Member_teamId_isLeader_userId_idx';
SHOW INDEX FROM `LaporanHarian` WHERE Key_name = 'LaporanHarian_pegawaiId_tanggal_idx';
SHOW INDEX FROM `UserRole` WHERE Key_name = 'UserRole_roleId_idx';
SHOW INDEX FROM `Notification` WHERE Key_name = 'Notification_userId_isRead_createdAt_idx';

SHOW GRANTS FOR 'semakin_app'@'%';
SHOW GRANTS FOR 'semakin_migration'@'%';
```

Nama user pada dua perintah terakhir harus disesuaikan dengan environment. Runtime user tidak boleh memiliki `CREATE`, `ALTER`, `DROP`, `INDEX`, atau `GRANT OPTION`.

## Representative benchmark

Jalankan hanya pada staging/dev dengan ukuran dan distribusi data yang representatif. Ambil `EXPLAIN ANALYZE` untuk query aktual dari query log/APM, minimal:

- monitoring bulanan;
- laporan berdasarkan `pegawaiId` dan half-open date range;
- laporan terlambat;
- lookup `Member(teamId, isLeader, userId)`;
- inbox `Notification(userId, isRead)` dengan urutan `createdAt DESC` dan limit.

Untuk setiap query, catat sebelum/sesudah: durasi aktual, rows examined, chosen key, access type, actual rows, payload size, request count, dan query count. Jangan memakai dataset kosong sebagai bukti performa.

## Failure and recovery

- Jangan menjalankan `prisma migrate reset` dan jangan menghapus volume.
- Jika migration gagal, hentikan rollout backend baru, simpan output migration yang sudah disanitasi, dan periksa `_prisma_migrations` sebelum retry.
- Karena perubahan additive, jangan membuat rollback ad-hoc pada production. Tentukan apakah index/column aman dibiarkan saat aplikasi lama dipulihkan. Jika DDL harus dikembalikan, lakukan pada maintenance window berdasarkan backup dan persetujuan operator database.
