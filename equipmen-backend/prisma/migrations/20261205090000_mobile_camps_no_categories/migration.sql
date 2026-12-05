-- A seventh store for camp equipment, and the category taxonomy is dropped:
-- an item is filed by the store it lives in, which is the only grouping the
-- shop reads stock by.

INSERT INTO `stores` (`id`, `name`, `code`, `slug`) VALUES
  ('store-mobile', 'Mobile Camps', 'MBC', 'mobile-camps');

ALTER TABLE `equipment` DROP FOREIGN KEY `equipment_category_id_fkey`;
ALTER TABLE `equipment` DROP INDEX `equipment_category_id_idx`;
ALTER TABLE `equipment` DROP COLUMN `category_id`;

DROP TABLE `categories`;
