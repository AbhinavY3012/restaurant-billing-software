-- Optional demo seed for testing multi-business isolation & billing flows
-- Password for demo@hotelroyal.com is: Admin@123 (hashed via bcrypt in server/src/db/seed.ts)

INSERT INTO businesses (id, name, address, phone, gstin, currency_symbol, invoice_prefix)
VALUES (
  '00000000-0000-0000-0000-000000000001',
  'Hotel Royal POS',
  '123 Gourmet Street, Mumbai',
  '+91 98765 43210',
  '27AAAAA1111A1Z1',
  '₹',
  'HR'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO business_settings (business_id, default_gst_percent, enable_round_off, receipt_footer, default_paper_width)
VALUES (
  '00000000-0000-0000-0000-000000000001',
  5.00,
  TRUE,
  'Thank you for dining with Hotel Royal!',
  80
)
ON CONFLICT (business_id) DO NOTHING;
