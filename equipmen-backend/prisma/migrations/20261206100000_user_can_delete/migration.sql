-- Deleting is the director's alone. Every account keeps the register, but only
-- the one with this flag set may remove a record.
ALTER TABLE `users` ADD COLUMN `can_delete` BOOLEAN NOT NULL DEFAULT false;
