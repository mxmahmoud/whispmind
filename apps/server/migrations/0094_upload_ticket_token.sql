-- The token an upload address was asked for with. Empty for one asked for in the app, and for those there are: they last minutes.
ALTER TABLE `upload_tickets` ADD `token_id` text REFERENCES `api_tokens`(`id`) ON DELETE cascade;
--> statement-breakpoint
CREATE INDEX `upload_tickets_token_idx` ON `upload_tickets` (`token_id`);
