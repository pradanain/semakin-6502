-- Create join table for user roles
CREATE TABLE `UserRole` (
  `userId` VARCHAR(191) NOT NULL,
  `roleId` VARCHAR(191) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`userId`, `roleId`),
  CONSTRAINT `UserRole_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `UserRole_roleId_fkey` FOREIGN KEY (`roleId`) REFERENCES `Role`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Backfill join table entries from the previous User.role column
INSERT INTO `UserRole` (`userId`, `roleId`, `createdAt`)
SELECT `User`.`id`, `Role`.`id`, NOW(3)
FROM `User`
INNER JOIN `Role` ON `Role`.`name` = `User`.`role`;

-- Remove obsolete role column from User table
ALTER TABLE `User` DROP COLUMN `role`;
