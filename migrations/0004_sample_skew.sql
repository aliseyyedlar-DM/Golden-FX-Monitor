-- Milliseconds between the local and global trade timestamps behind each sample.
-- NULL for samples collected before this migration.
ALTER TABLE samples ADD COLUMN skew_ms INTEGER;
