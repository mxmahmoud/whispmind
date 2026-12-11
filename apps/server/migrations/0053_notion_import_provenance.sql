CREATE TABLE `__new_notion_links` (
  `workspace_id` text NOT NULL,
  `notion_id` text NOT NULL,
  `page_id` text NOT NULL,
  `notion_edited_at` text,
  `provenance` text,
  PRIMARY KEY(`workspace_id`, `notion_id`),
  FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_notion_links` (`workspace_id`, `notion_id`, `page_id`, `notion_edited_at`)
SELECT `workspace_id`, `notion_id`, `page_id`, `notion_edited_at` FROM `notion_links`;
--> statement-breakpoint
DROP TABLE `notion_links`;
--> statement-breakpoint
ALTER TABLE `__new_notion_links` RENAME TO `notion_links`;
--> statement-breakpoint
CREATE INDEX `notion_links_page_idx` ON `notion_links` (`page_id`);
--> statement-breakpoint
CREATE TABLE `__new_notion_property_links` (
  `property_id` text PRIMARY KEY NOT NULL,
  `database_id` text NOT NULL,
  `notion_property_id` text NOT NULL,
  `provenance` text,
  FOREIGN KEY (`database_id`) REFERENCES `pages`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_notion_property_links` (`property_id`, `database_id`, `notion_property_id`)
SELECT `property_id`, `database_id`, `notion_property_id` FROM `notion_property_links`;
--> statement-breakpoint
DROP TABLE `notion_property_links`;
--> statement-breakpoint
ALTER TABLE `__new_notion_property_links` RENAME TO `notion_property_links`;
--> statement-breakpoint
CREATE UNIQUE INDEX `notion_property_links_unique` ON `notion_property_links` (`database_id`, `notion_property_id`);
