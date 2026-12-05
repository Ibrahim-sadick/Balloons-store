-- Ends every session an account holds, so a lost or shared device can be cut
-- off without changing the password. Tokens carry the value they were signed
-- with; a mismatch is refused.
ALTER TABLE `users` ADD COLUMN `token_version` INTEGER NOT NULL DEFAULT 1;
