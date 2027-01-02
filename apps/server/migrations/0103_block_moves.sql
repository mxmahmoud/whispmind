CREATE TABLE `block_moves` (
	`from_page_id` text NOT NULL,
	`block_id` text NOT NULL,
	`to_page_id` text NOT NULL,
	PRIMARY KEY(`from_page_id`, `block_id`),
	FOREIGN KEY (`from_page_id`) REFERENCES `pages`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`to_page_id`) REFERENCES `pages`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `block_moves_to_idx` ON `block_moves` (`to_page_id`);
