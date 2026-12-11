ALTER TABLE `bulk_row_receipts` ADD `identity_version` integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
ALTER TABLE `bulk_row_receipts` ADD `generation` text;
--> statement-breakpoint
ALTER TABLE `bulk_row_receipts` ADD `boot_id` text;
--> statement-breakpoint
ALTER TABLE `bulk_row_receipts` ADD `resolved_at` integer;
--> statement-breakpoint
ALTER TABLE `bulk_row_receipts` ADD `deadline` integer;
--> statement-breakpoint
ALTER TABLE `bulk_row_receipts` ADD `policy_version` integer;
--> statement-breakpoint
CREATE INDEX `bulk_receipts_deadline_idx` ON `bulk_row_receipts` (`deadline`);
--> statement-breakpoint
CREATE TABLE `bulk_receipt_state` (
  `id` integer PRIMARY KEY NOT NULL,
  `watermark` integer NOT NULL,
  `boot_id` text,
  `generation` text,
  `retention_days` integer,
  `policy_version` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `bulk_receipt_state` (`id`, `watermark`, `policy_version`) VALUES (1, 0, 0);
