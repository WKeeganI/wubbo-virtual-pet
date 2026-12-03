CREATE TABLE `digests` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`pet_id` integer NOT NULL,
	`from_ms` real NOT NULL,
	`to_ms` real NOT NULL,
	`title` text NOT NULL,
	`text` text NOT NULL,
	`facts` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_digests_pet_id_pets_id_fk` FOREIGN KEY (`pet_id`) REFERENCES `pets`(`id`)
);
--> statement-breakpoint
CREATE INDEX `digests_pet_id_id_idx` ON `digests` (`pet_id`,`id`);