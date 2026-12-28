-- Add per-manager hotel name and hotel logo fields on users table
ALTER TABLE users ADD COLUMN IF NOT EXISTS hotel_name VARCHAR(120);
ALTER TABLE users ADD COLUMN IF NOT EXISTS hotel_logo TEXT;
