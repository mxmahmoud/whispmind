CREATE TABLE `plugin_records` (
	`plugin_id` text NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`id` text NOT NULL,
	`parent` text,
	`title` text DEFAULT '' NOT NULL,
	`data` text NOT NULL,
	`size` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	PRIMARY KEY(`plugin_id`, `user_id`, `kind`, `id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `plugin_records_list_idx` ON `plugin_records` (`plugin_id`,`user_id`,`kind`,`parent`,`created_at`);--> statement-breakpoint
CREATE INDEX `plugin_records_user_idx` ON `plugin_records` (`user_id`);