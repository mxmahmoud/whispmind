-- What it takes to take an applied change of the assistant back, and whether that was done (ai-undo.ts).
ALTER TABLE `ai_run_proposals` ADD `undo` text;--> statement-breakpoint
-- Whether a person has what they ask the assistant to change changed at once.
ALTER TABLE `users` ADD `apply_ai_changes` integer DEFAULT false NOT NULL;
