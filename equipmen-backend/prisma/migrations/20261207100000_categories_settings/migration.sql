-- Categories come back as an optional shelf label the storekeeper manages in
-- Settings, and stores are no longer limited to the seeded seven: the settings
-- page can add more locations without splitting an item across two shelves.

CREATE TABLE `categories` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,

    UNIQUE INDEX `categories_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `equipment` ADD COLUMN `category_id` VARCHAR(191) NULL;

CREATE INDEX `equipment_category_id_idx` ON `equipment`(`category_id`);

ALTER TABLE `equipment` ADD CONSTRAINT `equipment_category_id_fkey` FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
