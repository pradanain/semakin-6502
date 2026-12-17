-- Make penugasan.creatorId nullable and allow null on delete

-- Drop existing FK that restricts deletion
ALTER TABLE `Penugasan` DROP FOREIGN KEY `Penugasan_creatorId_fkey`;

-- Allow creatorId to be null
ALTER TABLE `Penugasan`
  MODIFY `creatorId` VARCHAR(191) NULL;

-- Recreate FK with ON DELETE SET NULL to align with Prisma schema
ALTER TABLE `Penugasan`
  ADD CONSTRAINT `Penugasan_creatorId_fkey` FOREIGN KEY (`creatorId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
