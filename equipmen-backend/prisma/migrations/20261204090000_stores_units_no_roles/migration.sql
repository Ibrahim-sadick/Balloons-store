-- The six fixed stores replace free-form locations, every item gains a unit,
-- and the single account no longer carries a role.

ALTER TABLE `users` DROP COLUMN `role`;

RENAME TABLE `locations` TO `stores`;

ALTER TABLE `stores` DROP COLUMN `zone`;
ALTER TABLE `stores` ADD COLUMN `slug` VARCHAR(191) NOT NULL DEFAULT '';
ALTER TABLE `stores` ALTER COLUMN `slug` DROP DEFAULT;

ALTER TABLE `equipment` CHANGE COLUMN `location_id` `store_id` VARCHAR(191) NOT NULL;
ALTER TABLE `equipment` ADD COLUMN `unit` VARCHAR(191) NOT NULL DEFAULT 'pcs';
-- MariaDB 10.4 cannot rename an index in place, and the foreign key will not
-- let its only index be dropped, so the replacement goes in first.
CREATE INDEX `equipment_store_id_idx` ON `equipment`(`store_id`);
ALTER TABLE `equipment` DROP INDEX `equipment_location_id_idx`;

-- The six stores. Fixed ids so seeds, scripts and the app agree on them.
INSERT INTO `stores` (`id`, `name`, `code`, `slug`) VALUES
  ('store-balloon',   'Balloon Store',     'BLS', 'balloon'),
  ('store-mechanics', 'Mechanics Store',   'MCS', 'mechanics'),
  ('store-pilot',     'Pilot Store',       'PLS', 'pilot'),
  ('store-staff',     'Staff Equipment',   'STE', 'staff'),
  ('store-laundry',   'Laundry Equipment', 'LAU', 'laundry'),
  ('store-foods',     'Foods',             'FDS', 'foods');

-- Refiling the items that already exist, by what they are.
UPDATE `equipment` SET `store_id` = 'store-staff'     WHERE LOWER(`name`) IN ('helment', 'helmet');
UPDATE `equipment` SET `store_id` = 'store-mechanics' WHERE LOWER(`name`) IN ('hoe', 'jembe', 'spade', 'slasher');
UPDATE `equipment` SET `store_id` = 'store-balloon'   WHERE LOWER(`name`) IN ('loops', 'loop', 'balloon', 'balloons');
UPDATE `equipment` SET `store_id` = 'store-foods'     WHERE LOWER(`name`) LIKE '%gas%' OR LOWER(`name`) LIKE '%food%';
UPDATE `equipment` SET `store_id` = 'store-balloon'   WHERE `store_id` NOT IN ('store-balloon', 'store-mechanics', 'store-pilot', 'store-staff', 'store-laundry', 'store-foods');

-- The two old free-form places are now unreferenced.
DELETE FROM `stores` WHERE `id` NOT IN ('store-balloon', 'store-mechanics', 'store-pilot', 'store-staff', 'store-laundry', 'store-foods');

CREATE UNIQUE INDEX `stores_slug_key` ON `stores`(`slug`);
