CREATE TABLE `events` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`pet_id` integer NOT NULL,
	`at_ms` real NOT NULL,
	`type` text NOT NULL,
	`data` text NOT NULL,
	CONSTRAINT `fk_events_pet_id_pets_id_fk` FOREIGN KEY (`pet_id`) REFERENCES `pets`(`id`)
);
--> statement-breakpoint
CREATE TABLE `pets` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`name` text NOT NULL,
	`seed` integer NOT NULL,
	`rng_state` integer NOT NULL,
	`clock_origin_ms` integer NOT NULL,
	`sim_now_ms` real NOT NULL,
	`state` text NOT NULL,
	`world` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `events_pet_id_id_idx` ON `events` (`pet_id`,`id`);