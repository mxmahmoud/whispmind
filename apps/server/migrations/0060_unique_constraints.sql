CREATE TABLE `database_unique_constraints` (
	`id` text PRIMARY KEY NOT NULL,
	`database_id` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`property_ids` text NOT NULL,
	`case_insensitive` integer DEFAULT true NOT NULL,
	`trim` integer DEFAULT true NOT NULL,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`database_id`) REFERENCES `pages`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `database_unique_constraints_db_idx` ON `database_unique_constraints` (`database_id`);