-- Add progress tracking fields to Penugasan to match Prisma schema
ALTER TABLE `Penugasan`
  ADD COLUMN `progressPercent` INT NOT NULL DEFAULT 0,
  ADD COLUMN `progressNote` TEXT NULL;

