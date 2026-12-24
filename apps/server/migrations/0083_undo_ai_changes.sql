-- What it takes to take an applied change of the assistant back, and whether that was done (ai-undo.ts).
ALTER TABLE `ai_run_proposals` ADD `undo` text;--> statement-breakpoint
-- Whether a person has what they ask the assistant to change changed at once.
ALTER TABLE `users` ADD `apply_ai_changes` integer DEFAULT false NOT NULL;--> statement-breakpoint
-- The spaces whose texts a person trusts for that, although others write there (ai-words.ts). One tick each, in the app.
CREATE TABLE `ai_trusted_spaces` (
	`user_id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	PRIMARY KEY(`user_id`, `workspace_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ai_trusted_spaces_workspace_idx` ON `ai_trusted_spaces` (`workspace_id`);--> statement-breakpoint
-- Who leaves a space no longer trusts it, whichever way they were in it: back in it later, they choose anew.
CREATE TRIGGER `ai_trusted_spaces_member` AFTER DELETE ON `workspace_members` BEGIN
  DELETE FROM `ai_trusted_spaces` WHERE user_id = old.user_id AND workspace_id = old.workspace_id
    AND NOT EXISTS (SELECT 1 FROM `effective_workspace_members` m WHERE m.user_id = old.user_id AND m.workspace_id = old.workspace_id);
END;
--> statement-breakpoint
CREATE TRIGGER `ai_trusted_spaces_group_member` AFTER DELETE ON `group_members` BEGIN
  DELETE FROM `ai_trusted_spaces` WHERE user_id = old.user_id
    AND NOT EXISTS (SELECT 1 FROM `effective_workspace_members` m WHERE m.user_id = old.user_id AND m.workspace_id = ai_trusted_spaces.workspace_id);
END;
--> statement-breakpoint
CREATE TRIGGER `ai_trusted_spaces_group` AFTER DELETE ON `workspace_group_members` BEGIN
  DELETE FROM `ai_trusted_spaces` WHERE workspace_id = old.workspace_id
    AND NOT EXISTS (SELECT 1 FROM `effective_workspace_members` m WHERE m.user_id = ai_trusted_spaces.user_id AND m.workspace_id = old.workspace_id);
END;
--> statement-breakpoint
-- Pages, rows and databases that hold text from outside, and how it came (ai-outside.ts). What is below them does too.
CREATE TABLE `outside_pages` (
	`page_id` text PRIMARY KEY NOT NULL,
	`way` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`page_id`) REFERENCES `pages`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
-- Pages and rows the assistant made for somebody, as long as that can be undone: as they were then (hashes of the cells and of the
-- text), and whether somebody else has written in them since (ai-made.ts).
CREATE TABLE `ai_made_pages` (
	`page_id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`cells` text NOT NULL,
	`body` text NOT NULL,
	`touched` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`page_id`) REFERENCES `pages`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `ai_made_pages_user_idx` ON `ai_made_pages` (`user_id`);--> statement-breakpoint
CREATE INDEX `ai_made_pages_created_idx` ON `ai_made_pages` (`created_at`);--> statement-breakpoint
CREATE TRIGGER `ai_made_pages_touched` AFTER UPDATE OF updated_by ON `pages` WHEN new.updated_by IS NOT NULL BEGIN
  UPDATE `ai_made_pages` SET touched = 1 WHERE page_id = new.id AND touched = 0 AND user_id <> new.updated_by;
END;
