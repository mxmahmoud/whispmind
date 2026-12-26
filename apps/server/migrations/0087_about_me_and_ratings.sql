-- What a person wrote about themselves, for the assistant and their routines to go by (about-me.ts): theirs alone to read, and gone
-- with their account. And what a routine wrote last in a cell for a rating or its reason (ai-rate.ts), which tells a number that a
-- person typed from one of its own. New tables only.
CREATE TABLE `about_me` (
	`user_id` text PRIMARY KEY NOT NULL,
	`text` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `rated_cells` (
	`row_id` text NOT NULL,
	`property_id` text NOT NULL,
	`value` text NOT NULL,
	PRIMARY KEY(`row_id`, `property_id`),
	FOREIGN KEY (`row_id`) REFERENCES `pages`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`property_id`) REFERENCES `database_properties`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `rated_cells_property_idx` ON `rated_cells` (`property_id`);
