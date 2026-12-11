CREATE TABLE `image_imports` (
	`id` text PRIMARY KEY NOT NULL,
	`page_id` text NOT NULL,
	`user_id` text NOT NULL,
	`url_digest` text NOT NULL,
	`claimed_at` integer NOT NULL,
	`completed_at` integer,
	FOREIGN KEY (`page_id`) REFERENCES `pages`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `image_imports_page_idx` ON `image_imports` (`page_id`);--> statement-breakpoint
CREATE INDEX `image_imports_user_idx` ON `image_imports` (`user_id`);
