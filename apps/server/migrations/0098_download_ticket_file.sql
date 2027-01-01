-- What a download address gives: the whole database as a zip, or one view of it as a table. And the token it was asked for with, which it
-- is held to. Empty for those there are: they last minutes.
ALTER TABLE `download_tickets` ADD `token_id` text REFERENCES `api_tokens`(`id`) ON DELETE cascade;
--> statement-breakpoint
ALTER TABLE `download_tickets` ADD `format` text DEFAULT 'whispmind' NOT NULL;
--> statement-breakpoint
ALTER TABLE `download_tickets` ADD `view_id` text;
--> statement-breakpoint
CREATE INDEX `download_tickets_token_idx` ON `download_tickets` (`token_id`);
