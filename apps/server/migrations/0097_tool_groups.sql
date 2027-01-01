-- The groups of tools that an agent is offered with a token (TOOL_GROUPS), as JSON. Empty for all of them: every token there is.
ALTER TABLE `api_tokens` ADD `tool_groups` text;
--> statement-breakpoint
ALTER TABLE `oauth_codes` ADD `tool_groups` text;
