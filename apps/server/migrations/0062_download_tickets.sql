CREATE TABLE `download_tickets` (
	`id` text PRIMARY KEY NOT NULL,
	`secret_hash` text NOT NULL,
	`user_id` text NOT NULL,
	`database_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	`consumed_at` integer,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`database_id`) REFERENCES `pages`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `download_tickets_secret_hash_unique` ON `download_tickets` (`secret_hash`);--> statement-breakpoint
CREATE INDEX `download_tickets_user_idx` ON `download_tickets` (`user_id`);--> statement-breakpoint
CREATE INDEX `download_tickets_db_idx` ON `download_tickets` (`database_id`);