ALTER TABLE `attachments` ADD `sync_clock` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Sync (sync.ts): a renamed file is sent again, its name kept from the side that renamed it last.
CREATE TRIGGER sync_attachment_rename AFTER UPDATE OF filename ON attachments WHEN NEW.filename IS NOT OLD.filename BEGIN
  UPDATE attachments SET sync_clock = CAST(unixepoch('subsec') * 1000 AS INTEGER) WHERE id = NEW.id AND NOT EXISTS (SELECT 1 FROM sync_state WHERE key = 'applying' AND value IS NOT NULL);
  INSERT INTO sync_changes (entity, entity_id, workspace_id, deleted, origin, at)
    VALUES ('attachment', NEW.id, (SELECT workspace_id FROM pages WHERE id = NEW.page_id), 0, (SELECT value FROM sync_state WHERE key = 'applying'), CAST(unixepoch('subsec') * 1000 AS INTEGER));
END;
