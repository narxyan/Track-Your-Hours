CREATE TABLE `chanting_states` (
	`key_hash` text PRIMARY KEY NOT NULL,
	`current_count` integer NOT NULL,
	`total_malas` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `mala_records` (
	`id` text PRIMARY KEY NOT NULL,
	`key_hash` text NOT NULL,
	`sequence` integer NOT NULL,
	`completed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_mala_records_key_completed` ON `mala_records` (`key_hash`,`completed_at`);