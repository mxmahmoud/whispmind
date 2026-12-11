CREATE TABLE `bulk_row_receipts` (
  `user_id` text NOT NULL,
  `database_id` text NOT NULL,
  `operation_id` text NOT NULL,
  `kind` text NOT NULL,
  `row_id` text NOT NULL,
  `digest` text NOT NULL,
  `phase` text NOT NULL,
  `historical_revision` text,
  `created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
  PRIMARY KEY(`user_id`, `database_id`, `operation_id`)
);
