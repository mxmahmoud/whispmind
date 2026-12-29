-- Where the text of each page stands in the search index. The index finds words, not pages: to take out the text of one page, all of it was
-- read, once for each page deleted for good or written again. With 20,000 rows deleted at once, the server answered nobody for minutes
-- on a small board. The triggers of 0038 now ask this table for the place. Named like the index's own tables, as it is a part of it.
CREATE TABLE `pages_fts_rows` (
	`id` integer PRIMARY KEY NOT NULL,
	`page_id` text NOT NULL
);
--> statement-breakpoint
-- From the table in which the index keeps its texts, page_id first (c0): asked of the index itself, every text would be read along.
INSERT INTO `pages_fts_rows` (id, page_id) SELECT id, c0 FROM `pages_fts_content`;
--> statement-breakpoint
CREATE INDEX `pages_fts_rows_page_idx` ON `pages_fts_rows` (`page_id`);
--> statement-breakpoint
DROP TRIGGER `pages_fts_insert`;--> statement-breakpoint
DROP TRIGGER `pages_fts_update`;--> statement-breakpoint
DROP TRIGGER `pages_fts_delete`;--> statement-breakpoint
CREATE TRIGGER `pages_fts_insert` AFTER INSERT ON `pages` BEGIN
  INSERT INTO `pages_fts_rows` (page_id) VALUES (new.id);
  INSERT INTO `pages_fts` (rowid, page_id, title, body, cells) VALUES (last_insert_rowid(), new.id, new.title, coalesce(new.content_text, ''), coalesce(new.cells_text, ''));
END;
--> statement-breakpoint
CREATE TRIGGER `pages_fts_update` AFTER UPDATE OF title, content_text, cells_text ON `pages` BEGIN
  DELETE FROM `pages_fts` WHERE rowid IN (SELECT id FROM `pages_fts_rows` WHERE page_id = old.id);
  DELETE FROM `pages_fts_rows` WHERE page_id = old.id;
  INSERT INTO `pages_fts_rows` (page_id) VALUES (new.id);
  INSERT INTO `pages_fts` (rowid, page_id, title, body, cells) VALUES (last_insert_rowid(), new.id, new.title, coalesce(new.content_text, ''), coalesce(new.cells_text, ''));
END;
--> statement-breakpoint
CREATE TRIGGER `pages_fts_delete` AFTER DELETE ON `pages` BEGIN
  DELETE FROM `pages_fts` WHERE rowid IN (SELECT id FROM `pages_fts_rows` WHERE page_id = old.id);
  DELETE FROM `pages_fts_rows` WHERE page_id = old.id;
  DELETE FROM `search_stale` WHERE page_id = old.id;
END;
--> statement-breakpoint
-- The search texts of rows still held the names of people whose account was deleted. Rows that may name somebody are written again, in
-- the background (search-index.ts); an account that is deleted from now on marks its rows itself (routes/auth.ts).
INSERT OR IGNORE INTO `search_stale` (page_id) SELECT id FROM `pages` WHERE kind = 'row' AND parent_id IN (SELECT database_id FROM `database_properties` WHERE type = 'person');
