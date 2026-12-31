-- The day a repeating to-do that is checked is open again, for the lists of to-dos: its page says so only once somebody opens it.
ALTER TABLE `page_tasks` ADD `repeat_at` text;
--> statement-breakpoint
-- The pages that have one are read again.
INSERT OR IGNORE INTO `page_tasks_stale` (page_id) SELECT id FROM `pages` WHERE content_json IS NOT NULL AND instr(content_json, '"repeatAt":"') > 0;
