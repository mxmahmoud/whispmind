-- The names a column had before. A button in a page names a column by the name it had when the button was written, and no rename
-- changes that text: its steps find the column by these names when it runs (property-conversion.ts, currentNames).
CREATE TABLE `former_column_names` (
	`property_id` text NOT NULL,
	`name` text NOT NULL,
	`renamed_at` integer NOT NULL,
	PRIMARY KEY(`property_id`, `name`),
	FOREIGN KEY (`property_id`) REFERENCES `database_properties`(`id`) ON UPDATE no action ON DELETE cascade
);
