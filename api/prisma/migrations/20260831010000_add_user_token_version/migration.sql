-- Additive session-revocation counter. Existing users keep valid version 0.
ALTER TABLE `User`
  ADD COLUMN `tokenVersion` INTEGER NOT NULL DEFAULT 0;
