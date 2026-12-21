-- Data for reminders you add yourself and can postpone, notices in the feed from automations, automation conditions,
-- time zones and pausing, and a start page of your choice. The new columns all have defaults, so existing rows stay as they were.
ALTER TABLE `automations` ADD `conditions` text;--> statement-breakpoint
ALTER TABLE `automations` ADD `paused_reason` text;--> statement-breakpoint
ALTER TABLE `automations` ADD `time_zone` text;--> statement-breakpoint
ALTER TABLE `automations` ADD `updated_at` integer;--> statement-breakpoint
ALTER TABLE `page_mentions` ADD `kind` text DEFAULT 'mention' NOT NULL;--> statement-breakpoint
ALTER TABLE `page_mentions` ADD `title` text;--> statement-breakpoint
ALTER TABLE `reminders` ADD `source` text DEFAULT 'mention' NOT NULL;--> statement-breakpoint
ALTER TABLE `reminders` ADD `snoozed_until` integer;--> statement-breakpoint
CREATE INDEX `reminders_pending_idx` ON `reminders` (`remind_at`) WHERE "reminders"."notified_at" IS NULL AND "reminders"."dismissed_at" IS NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `start_page_id` text REFERENCES pages(id) ON DELETE set null;--> statement-breakpoint
CREATE INDEX `users_start_page_idx` ON `users` (`start_page_id`);
