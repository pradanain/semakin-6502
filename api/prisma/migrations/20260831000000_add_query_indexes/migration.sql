-- Member authorization checks commonly filter by team, leadership, and user.
CREATE INDEX `Member_teamId_isLeader_userId_idx`
  ON `Member`(`teamId`, `isLeader`, `userId`);

-- Personal report history filters by employee and a date/range.
CREATE INDEX `LaporanHarian_pegawaiId_tanggal_idx`
  ON `LaporanHarian`(`pegawaiId`, `tanggal`);

-- Reverse role membership lookups are not covered by the user-leading primary key.
CREATE INDEX `UserRole_roleId_idx` ON `UserRole`(`roleId`);

-- Notification reads combine user, unread state, and newest-first ordering.
CREATE INDEX `Notification_userId_isRead_createdAt_idx`
  ON `Notification`(`userId`, `isRead`, `createdAt`);
