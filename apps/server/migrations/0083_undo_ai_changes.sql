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
-- Who could write in a space, or in a page shared with them, and no longer can: what they wrote is still there, and doesn't become the
-- words of who is left (ai-words.ts). `guest`: as a guest. No reference to the account: it may be the account that went.
CREATE TABLE `past_space_writers` (
	`workspace_id` text NOT NULL,
	`user_id` text NOT NULL,
	`guest` integer NOT NULL,
	PRIMARY KEY(`workspace_id`, `user_id`, `guest`),
	FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `past_page_writers` (
	`page_id` text NOT NULL,
	`user_id` text NOT NULL,
	`guest` integer NOT NULL,
	PRIMARY KEY(`page_id`, `user_id`, `guest`),
	FOREIGN KEY (`page_id`) REFERENCES `pages`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
-- "OR IGNORE" would not hold here: the way conflicts are met of the statement that sets a trigger off goes before it.
CREATE TRIGGER `past_writers_member_gone` AFTER DELETE ON `workspace_members` WHEN old.role IN ('owner', 'editor') BEGIN
  INSERT INTO `past_space_writers` SELECT w.id, old.user_id, coalesce((SELECT u.role = 'guest' FROM `users` u WHERE u.id = old.user_id), 0)
    FROM `workspaces` w WHERE w.id = old.workspace_id ON CONFLICT DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER `past_writers_member_lowered` AFTER UPDATE OF role ON `workspace_members` WHEN old.role IN ('owner', 'editor') AND new.role NOT IN ('owner', 'editor') BEGIN
  INSERT INTO `past_space_writers` SELECT old.workspace_id, u.id, u.role = 'guest' FROM `users` u WHERE u.id = old.user_id ON CONFLICT DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER `past_writers_share_gone` AFTER DELETE ON `page_permissions` WHEN old.role IN ('full', 'editor') BEGIN
  INSERT INTO `past_page_writers` SELECT p.id, old.user_id, coalesce((SELECT u.role = 'guest' FROM `users` u WHERE u.id = old.user_id), 0)
    FROM `pages` p WHERE p.id = old.page_id ON CONFLICT DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER `past_writers_share_lowered` AFTER UPDATE OF role ON `page_permissions` WHEN old.role IN ('full', 'editor') AND new.role NOT IN ('full', 'editor') BEGIN
  INSERT INTO `past_page_writers` SELECT old.page_id, u.id, u.role = 'guest' FROM `users` u WHERE u.id = old.user_id ON CONFLICT DO NOTHING;
END;
--> statement-breakpoint
-- With a group that is deleted, whichever of its tables is emptied first still finds the others.
CREATE TRIGGER `past_writers_group_member_gone` AFTER DELETE ON `group_members` BEGIN
  INSERT INTO `past_space_writers` SELECT g.workspace_id, old.user_id, coalesce((SELECT u.role = 'guest' FROM `users` u WHERE u.id = old.user_id), 0)
    FROM `workspace_group_members` g WHERE g.group_id = old.group_id AND g.role IN ('owner', 'editor') ON CONFLICT DO NOTHING;
  INSERT INTO `past_page_writers` SELECT g.page_id, old.user_id, coalesce((SELECT u.role = 'guest' FROM `users` u WHERE u.id = old.user_id), 0)
    FROM `page_group_permissions` g WHERE g.group_id = old.group_id AND g.role IN ('full', 'editor') ON CONFLICT DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER `past_writers_group_gone` AFTER DELETE ON `workspace_group_members` WHEN old.role IN ('owner', 'editor') BEGIN
  INSERT INTO `past_space_writers` SELECT w.id, u.id, u.role = 'guest' FROM `group_members` m JOIN `users` u ON u.id = m.user_id JOIN `workspaces` w ON w.id = old.workspace_id
    WHERE m.group_id = old.group_id ON CONFLICT DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER `past_writers_group_lowered` AFTER UPDATE OF role ON `workspace_group_members` WHEN old.role IN ('owner', 'editor') AND new.role NOT IN ('owner', 'editor') BEGIN
  INSERT INTO `past_space_writers` SELECT old.workspace_id, u.id, u.role = 'guest' FROM `group_members` m JOIN `users` u ON u.id = m.user_id WHERE m.group_id = old.group_id ON CONFLICT DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER `past_writers_group_share_gone` AFTER DELETE ON `page_group_permissions` WHEN old.role IN ('full', 'editor') BEGIN
  INSERT INTO `past_page_writers` SELECT p.id, u.id, u.role = 'guest' FROM `group_members` m JOIN `users` u ON u.id = m.user_id JOIN `pages` p ON p.id = old.page_id
    WHERE m.group_id = old.group_id ON CONFLICT DO NOTHING;
END;
--> statement-breakpoint
CREATE TRIGGER `past_writers_group_share_lowered` AFTER UPDATE OF role ON `page_group_permissions` WHEN old.role IN ('full', 'editor') AND new.role NOT IN ('full', 'editor') BEGIN
  INSERT INTO `past_page_writers` SELECT old.page_id, u.id, u.role = 'guest' FROM `group_members` m JOIN `users` u ON u.id = m.user_id WHERE m.group_id = old.group_id ON CONFLICT DO NOTHING;
END;
--> statement-breakpoint
-- Once the account is gone, nothing says any more that it was a guest's.
CREATE TRIGGER `past_writers_guest_gone` BEFORE DELETE ON `users` WHEN old.role = 'guest' BEGIN
  INSERT INTO `past_space_writers` SELECT workspace_id, user_id, 1 FROM `effective_workspace_members` WHERE user_id = old.id AND role IN ('owner', 'editor') ON CONFLICT DO NOTHING;
  INSERT INTO `past_page_writers` SELECT page_id, user_id, 1 FROM `effective_page_permissions` WHERE user_id = old.id AND role IN ('full', 'editor') ON CONFLICT DO NOTHING;
END;
--> statement-breakpoint
-- Pages and rows that hold words of others from another place, brought there without anybody looking: by a routine, or in a copy. The
-- space they come from may be gone since: that makes nobody's words one's own.
CREATE TABLE `carried_words` (
	`page_id` text NOT NULL,
	`workspace_id` text NOT NULL,
	PRIMARY KEY(`page_id`, `workspace_id`),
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
