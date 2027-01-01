-- The app or agent that wrote a comment, by the name of its token. Empty for those written in the app, and for all there are.
ALTER TABLE `comments` ADD `agent` text;
