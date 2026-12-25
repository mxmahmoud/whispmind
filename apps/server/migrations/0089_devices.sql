-- "Where you are signed in" (My account): on what kind of device a sign-in was made, in a few words of the server's own
-- (auth/devices.ts), and when it last opened the app. Both stay empty for the sign-ins there are until they open it again.
ALTER TABLE `sessions` ADD `device` text;
--> statement-breakpoint
ALTER TABLE `sessions` ADD `last_opened_at` integer;
--> statement-breakpoint
-- The sign-in with which a device turned notifications on: they end with it (auth/sessions.ts). Empty where nobody knows it: the
-- device turned them on before this, or its sign-in ran out.
ALTER TABLE `push_subscriptions` ADD `session_hash` text REFERENCES sessions(token_hash) ON DELETE set null;
--> statement-breakpoint
CREATE INDEX `push_subscriptions_session_idx` ON `push_subscriptions` (`session_hash`);
--> statement-breakpoint
-- Disabling an account ended its sign-ins, but its devices kept their place in the list and got notifications again.
DELETE FROM `push_subscriptions` WHERE user_id IN (SELECT id FROM `users` WHERE disabled = 1);
