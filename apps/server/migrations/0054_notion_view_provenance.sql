CREATE TABLE `notion_view_links` (
  `workspace_id` text NOT NULL,
  `source_id` text NOT NULL,
  `scope_id` text NOT NULL,
  `kind` text NOT NULL,
  `view_id` text NOT NULL,
  `database_id` text NOT NULL,
  `owner_page_id` text,
  `owner_block_id` text,
  `provenance` text NOT NULL,
  `diagnostics` text NOT NULL,
  PRIMARY KEY(`workspace_id`, `kind`, `scope_id`, `source_id`),
  FOREIGN KEY (`workspace_id`) REFERENCES `workspaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `notion_view_links_view_idx` ON `notion_view_links` (`view_id`);
