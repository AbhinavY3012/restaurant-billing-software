-- DineFlow Billing & POS Software — Independent PostgreSQL Schema
-- All 16 required tables with business_id isolation, foreign keys, indexes, and constraints.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. businesses
CREATE TABLE IF NOT EXISTS businesses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(120) NOT NULL,
  address TEXT NOT NULL,
  phone VARCHAR(20) NOT NULL,
  email VARCHAR(160),
  gstin VARCHAR(20),
  logo_url TEXT,
  currency_symbol VARCHAR(8) NOT NULL DEFAULT '₹',
  invoice_prefix VARCHAR(16) NOT NULL DEFAULT 'INV',
  last_invoice_seq INTEGER NOT NULL DEFAULT 0,
  last_order_seq INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. roles
CREATE TABLE IF NOT EXISTS roles (
  id SERIAL PRIMARY KEY,
  name VARCHAR(32) NOT NULL UNIQUE CHECK (name IN ('owner', 'admin', 'manager', 'cashier', 'staff')),
  description TEXT NOT NULL
);

INSERT INTO roles (name, description) VALUES
  ('owner', 'Full business owner access across settings, reports, staff, and billing'),
  ('admin', 'Store administrator access for catalog, billing, customers, and reports'),
  ('manager', 'Billing software manager created by admin with full POS billing access'),
  ('cashier', 'POS billing, orders, customer lookup, and receipt printing'),
  ('staff', 'Order taking and table management')
ON CONFLICT (name) DO NOTHING;

-- 3. users
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  role_id INTEGER NOT NULL REFERENCES roles(id),
  name VARCHAR(100) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  phone VARCHAR(20),
  hotel_name VARCHAR(120),
  hotel_logo TEXT,
  password_hash TEXT NOT NULL,
  refresh_token_hash TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_users_business ON users(business_id);

-- 4. business_settings
CREATE TABLE IF NOT EXISTS business_settings (
  business_id UUID PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
  default_gst_percent NUMERIC(5,2) NOT NULL DEFAULT 5.00,
  enable_round_off BOOLEAN NOT NULL DEFAULT TRUE,
  receipt_footer TEXT NOT NULL DEFAULT 'Thank You! Visit Again',
  auto_print_on_invoice BOOLEAN NOT NULL DEFAULT FALSE,
  default_paper_width SMALLINT NOT NULL DEFAULT 80 CHECK (default_paper_width IN (58, 80)),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. categories
CREATE TABLE IF NOT EXISTS categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name VARCHAR(80) NOT NULL,
  description VARCHAR(240),
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, name)
);
CREATE INDEX IF NOT EXISTS idx_categories_business ON categories(business_id);

-- 6. products
CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  name VARCHAR(120) NOT NULL,
  image_url TEXT,
  price NUMERIC(12,2) NOT NULL CHECK (price >= 0),
  gst_percent NUMERIC(5,2) NOT NULL DEFAULT 5.00 CHECK (gst_percent >= 0 AND gst_percent <= 28),
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_products_business ON products(business_id);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(business_id, category_id);

-- 7. customers
CREATE TABLE IF NOT EXISTS customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  mobile VARCHAR(20) NOT NULL,
  email VARCHAR(160),
  address TEXT,
  total_spent NUMERIC(12,2) NOT NULL DEFAULT 0,
  visit_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, mobile)
);
CREATE INDEX IF NOT EXISTS idx_customers_business ON customers(business_id);

-- 8. restaurant_tables
CREATE TABLE IF NOT EXISTS restaurant_tables (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  table_number VARCHAR(20) NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 4,
  status VARCHAR(20) NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'occupied', 'reserved')),
  current_order_id UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, table_number)
);
CREATE INDEX IF NOT EXISTS idx_tables_business ON restaurant_tables(business_id);

-- 9. orders
CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  order_number VARCHAR(40) NOT NULL,
  order_type VARCHAR(16) NOT NULL CHECK (order_type IN ('dine_in', 'takeaway')),
  table_number VARCHAR(20),
  customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
  items_json JSONB NOT NULL,
  grand_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'preparing', 'ready', 'completed', 'cancelled')),
  invoice_id UUID,
  device_id VARCHAR(100) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, order_number)
);
CREATE INDEX IF NOT EXISTS idx_orders_business_status ON orders(business_id, status);

-- 10. invoices
CREATE TABLE IF NOT EXISTS invoices (
  id UUID PRIMARY KEY, -- Client-generated UUID prevents duplicate offline sync invoices
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  invoice_number VARCHAR(40) NOT NULL,
  order_type VARCHAR(16) NOT NULL CHECK (order_type IN ('dine_in', 'takeaway')),
  table_number VARCHAR(20),
  customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
  customer_name VARCHAR(120),
  customer_mobile VARCHAR(20),
  subtotal NUMERIC(12,2) NOT NULL,
  discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  bill_discount_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
  cgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  sgst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  gst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  round_off NUMERIC(8,2) NOT NULL DEFAULT 0,
  grand_total NUMERIC(12,2) NOT NULL,
  payment_method VARCHAR(16) NOT NULL CHECK (payment_method IN ('cash', 'upi', 'card', 'split')),
  status VARCHAR(16) NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'pending', 'cancelled')),
  cashier_id UUID NOT NULL REFERENCES users(id),
  device_id VARCHAR(100) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, invoice_number)
);
CREATE INDEX IF NOT EXISTS idx_invoices_business_date ON invoices(business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_customer ON invoices(business_id, customer_id);

-- 11. invoice_items
CREATE TABLE IF NOT EXISTS invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  product_id VARCHAR(64) NOT NULL,
  product_name VARCHAR(120) NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(12,2) NOT NULL,
  gst_percent NUMERIC(5,2) NOT NULL,
  discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  taxable_amount NUMERIC(12,2) NOT NULL,
  cgst_amount NUMERIC(12,2) NOT NULL,
  sgst_amount NUMERIC(12,2) NOT NULL,
  line_total NUMERIC(12,2) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice ON invoice_items(invoice_id);
CREATE INDEX IF NOT EXISTS idx_invoice_items_business ON invoice_items(business_id);

-- 12. payments
CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  payment_method VARCHAR(16) NOT NULL CHECK (payment_method IN ('cash', 'upi', 'card', 'split')),
  amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  reference_no VARCHAR(80),
  status VARCHAR(20) NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'refunded')),
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payments_business ON payments(business_id, paid_at DESC);

-- 13. printers
CREATE TABLE IF NOT EXISTS printers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name VARCHAR(80) NOT NULL,
  type VARCHAR(16) NOT NULL CHECK (type IN ('bluetooth', 'usb', 'wifi')),
  address VARCHAR(120) NOT NULL,
  port INTEGER,
  paper_width SMALLINT NOT NULL DEFAULT 80 CHECK (paper_width IN (58, 80)),
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  auto_print BOOLEAN NOT NULL DEFAULT FALSE,
  platform VARCHAR(16) NOT NULL CHECK (platform IN ('web', 'android', 'ios')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_printers_business ON printers(business_id);

-- 14. stock_movements
CREATE TABLE IF NOT EXISTS stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  change_qty INTEGER NOT NULL,
  reason VARCHAR(40) NOT NULL CHECK (reason IN ('sale', 'cancel_restore', 'manual_adjustment', 'restock')),
  reference_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_stock_movements_business ON stock_movements(business_id, created_at DESC);

-- 15. audit_logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(80) NOT NULL,
  entity_type VARCHAR(40) NOT NULL,
  entity_id VARCHAR(80),
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_business ON audit_logs(business_id, created_at DESC);

-- 16. sync_operations
CREATE TABLE IF NOT EXISTS sync_operations (
  operation_id UUID PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  device_id VARCHAR(100) NOT NULL,
  entity_type VARCHAR(32) NOT NULL,
  action VARCHAR(20) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'applied' CHECK (status IN ('applied', 'duplicate_ignored', 'failed')),
  error_message TEXT,
  client_timestamp TIMESTAMPTZ NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sync_ops_business ON sync_operations(business_id, processed_at DESC);
