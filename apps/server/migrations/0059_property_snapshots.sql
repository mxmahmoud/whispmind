CREATE TABLE `property_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`database_id` text NOT NULL,
	`property_id` text NOT NULL,
	`from_type` text NOT NULL,
	`from_config` text NOT NULL,
	`to_type` text NOT NULL,
	`to_config` text NOT NULL,
	`cells` text NOT NULL,
	`views` text NOT NULL,
	`created_by` text,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`database_id`) REFERENCES `pages`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`property_id`) REFERENCES `database_properties`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `property_snapshots_property_idx` ON `property_snapshots` (`property_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `property_snapshots_db_idx` ON `property_snapshots` (`database_id`);