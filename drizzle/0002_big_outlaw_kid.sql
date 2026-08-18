CREATE TABLE `anonymous_vaults` (
	`key_hash` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `creation_limits` (
	`bucket_hash` text PRIMARY KEY NOT NULL,
	`count` integer NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
DELETE FROM `mala_records`
WHERE rowid NOT IN (
	SELECT MIN(rowid) FROM `mala_records` GROUP BY `key_hash`, `sequence`
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_mala_records_key_sequence` ON `mala_records` (`key_hash`,`sequence`);
