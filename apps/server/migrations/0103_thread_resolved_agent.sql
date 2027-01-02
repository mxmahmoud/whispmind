-- The app or agent that resolved a thread of comments, by the name of its token. Empty for those resolved in the app, and for all there are.
ALTER TABLE `comment_threads` ADD `resolved_agent` text;
