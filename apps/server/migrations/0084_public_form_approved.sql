-- The button as whoever published its form approved it: only this copy runs for visitors (routes/buttons.ts). Links from before
-- have none, and are decided when the server starts. The original's 6.3.0 keeps a fingerprint in a column of its own instead
-- (config_hash): that migration doesn't stand for this one, so a data folder that ran it still gets this column.
ALTER TABLE `public_forms` ADD `approved` text;
