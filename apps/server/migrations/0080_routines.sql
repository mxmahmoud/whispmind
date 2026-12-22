CREATE TABLE `automation_notices` (
	`id` text PRIMARY KEY NOT NULL,
	`automation_id` text NOT NULL,
	`user_id` text NOT NULL,
	`key` text NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`excerpt` text DEFAULT '' NOT NULL,
	`read_at` integer,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`automation_id`) REFERENCES `automations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `automation_notices_key_unique` ON `automation_notices` (`automation_id`,`key`,`user_id`);--> statement-breakpoint
CREATE INDEX `automation_notices_user_idx` ON `automation_notices` (`user_id`,`created_at`);--> statement-breakpoint
ALTER TABLE `automation_runs` ADD `outcome` text;--> statement-breakpoint
ALTER TABLE `automation_runs` ADD `held` text;--> statement-breakpoint
ALTER TABLE `automations` ADD `access` text;--> statement-breakpoint
ALTER TABLE `automations` ADD `run_counts` text;