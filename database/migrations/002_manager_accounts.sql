-- Add 'manager' role and manager tracking fields on users table
ALTER TABLE roles DROP CONSTRAINT IF EXISTS roles_name_check;
ALTER TABLE roles ADD CONSTRAINT roles_name_check CHECK (name IN ('owner', 'admin', 'manager', 'cashier', 'staff'));

INSERT INTO roles (name, description) VALUES
  ('manager', 'Billing software manager created by admin with full POS billing access')
ON CONFLICT (name) DO NOTHING;

ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(20);
ALTER TABLE users ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES users(id) ON DELETE SET NULL;
