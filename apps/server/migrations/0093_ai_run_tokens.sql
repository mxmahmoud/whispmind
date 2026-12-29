-- The tokens that the AI service said it read and wrote for a run, added up over its calls. Empty: it gave no count (as for the
-- runs there are); nothing is estimated in its place.
ALTER TABLE `ai_runs` ADD `tokens_in` integer;
--> statement-breakpoint
ALTER TABLE `ai_runs` ADD `tokens_out` integer;
