-- A routine may belong to a person instead of a database: `automations.database_id` takes null. SQLite can only change that
-- by rebuilding the table. Migrations run with foreign keys on, so dropping the old table deletes the rows that refer to
-- it: the run log and the notices are put aside first, and back once the new table has the old name. Those two tables stay
-- as they are, so the copies have their very columns, whichever those are (a database that ran this file with Drizzle's
-- own migrator may lack some of them until the server adds them).
CREATE TABLE `__kept_automation_runs` AS SELECT * FROM `automation_runs`;--> statement-breakpoint
CREATE TABLE `__kept_automation_notices` AS SELECT * FROM `automation_notices`;--> statement-breakpoint
DELETE FROM `automation_runs`;--> statement-breakpoint
DELETE FROM `automation_notices`;--> statement-breakpoint
CREATE TABLE `__new_automations` (
	`id` text PRIMARY KEY NOT NULL,
	`database_id` text,
	`name` text DEFAULT '' NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`trigger` text NOT NULL,
	`steps` text NOT NULL,
	`conditions` text,
	`paused_reason` text,
	`time_zone` text,
	`access` text,
	`run_counts` text,
	`created_by` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`updated_at` integer,
	FOREIGN KEY (`database_id`) REFERENCES `pages`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
INSERT INTO `__new_automations` (`id`,`database_id`,`name`,`enabled`,`trigger`,`steps`,`conditions`,`paused_reason`,`time_zone`,`access`,`run_counts`,`created_by`,`created_at`,`updated_at`)
  SELECT `id`,`database_id`,`name`,`enabled`,`trigger`,`steps`,`conditions`,`paused_reason`,`time_zone`,`access`,`run_counts`,`created_by`,`created_at`,`updated_at` FROM `automations`;--> statement-breakpoint
DROP TABLE `automations`;--> statement-breakpoint
ALTER TABLE `__new_automations` RENAME TO `automations`;--> statement-breakpoint
CREATE INDEX `automations_database_idx` ON `automations` (`database_id`);--> statement-breakpoint
CREATE INDEX `automations_owner_idx` ON `automations` (`created_by`);--> statement-breakpoint
INSERT INTO `automation_runs` SELECT * FROM `__kept_automation_runs`;--> statement-breakpoint
INSERT INTO `automation_notices` SELECT * FROM `__kept_automation_notices`;--> statement-breakpoint
DROP TABLE `__kept_automation_runs`;--> statement-breakpoint
DROP TABLE `__kept_automation_notices`;
