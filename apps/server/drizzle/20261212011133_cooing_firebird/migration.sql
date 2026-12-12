CREATE TABLE `wishes` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`pet_id` integer NOT NULL,
	`key` text NOT NULL,
	`shape` text NOT NULL,
	`words` text NOT NULL,
	`count` integer NOT NULL,
	`last_asked_at` integer NOT NULL,
	CONSTRAINT `fk_wishes_pet_id_pets_id_fk` FOREIGN KEY (`pet_id`) REFERENCES `pets`(`id`)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `wishes_pet_id_key_idx` ON `wishes` (`pet_id`,`key`);