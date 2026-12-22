CREATE TABLE `ai_run_proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`seq` integer NOT NULL,
	`tool` text NOT NULL,
	`target_id` text,
	`arguments` text NOT NULL,
	`summary` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`applied_ref` text,
	`error` text,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`decided_at` integer,
	FOREIGN KEY (`run_id`) REFERENCES `ai_runs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ai_run_proposals_seq_unique` ON `ai_run_proposals` (`run_id`,`seq`);--> statement-breakpoint
CREATE TABLE `ai_run_steps` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`seq` integer NOT NULL,
	`kind` text NOT NULL,
	`label` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`output` text,
	`detail` text,
	`calls` integer DEFAULT 0 NOT NULL,
	`duration_ms` integer,
	`error` text,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`started_at` integer,
	`finished_at` integer,
	FOREIGN KEY (`run_id`) REFERENCES `ai_runs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ai_run_steps_seq_unique` ON `ai_run_steps` (`run_id`,`seq`);--> statement-breakpoint
CREATE TABLE `ai_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`origin` text NOT NULL,
	`origin_id` text NOT NULL,
	`origin_key` text,
	`recipe` text NOT NULL,
	`input` text NOT NULL,
	`status` text DEFAULT 'queued' NOT NULL,
	`step_index` integer DEFAULT 0 NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`calls` integer DEFAULT 0 NOT NULL,
	`chars_in` integer DEFAULT 0 NOT NULL,
	`chars_out` integer DEFAULT 0 NOT NULL,
	`result` text,
	`error` text,
	`cancel_requested` integer DEFAULT false NOT NULL,
	`not_before` integer,
	`seen_at` integer,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`started_at` integer,
	`finished_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ai_runs_origin_key_unique` ON `ai_runs` (`origin`,`origin_id`,`origin_key`) WHERE "ai_runs"."origin_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `ai_runs_user_idx` ON `ai_runs` (`user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `ai_runs_status_idx` ON `ai_runs` (`status`,`not_before`);--> statement-breakpoint
CREATE INDEX `ai_runs_origin_idx` ON `ai_runs` (`origin`,`origin_id`,`created_at`);