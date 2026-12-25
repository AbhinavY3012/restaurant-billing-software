import bcrypt from 'bcryptjs';
import { pool, withTransaction } from './pool';

async function seed() {
  const businessId = '00000000-0000-0000-0000-000000000001';
  const passwordHash = await bcrypt.hash('Admin@123', 10);

  await withTransaction(async (client) => {
    await client.query(
      `INSERT INTO businesses (id, name, address, phone, gstin, currency_symbol, invoice_prefix)
       VALUES ($1, 'Hotel Royal POS', '123 Gourmet Street, Mumbai', '+91 98765 43210', '27AAAAA1111A1Z1', '₹', 'HR')
       ON CONFLICT (id) DO NOTHING`,
      [businessId]
    );

    await client.query(
      `INSERT INTO business_settings (business_id, default_gst_percent, enable_round_off, receipt_footer, default_paper_width)
       VALUES ($1, 5.00, TRUE, 'Thank you for dining with Hotel Royal!', 80)
       ON CONFLICT (business_id) DO NOTHING`,
      [businessId]
    );

    const ownerRole = await client.query(`SELECT id FROM roles WHERE name = 'owner'`);
    const roleId = ownerRole.rows[0].id;

    await client.query(
      `INSERT INTO users (business_id, role_id, name, email, password_hash)
       VALUES ($1, $2, 'Hotel Royal Owner', 'owner@hotelroyal.com', $3)
       ON CONFLICT (email) DO NOTHING`,
      [businessId, roleId, passwordHash]
    );

    const categories = [
      { name: 'Starters', sortOrder: 1 },
      { name: 'Main Course', sortOrder: 2 },
      { name: 'Breads & Rice', sortOrder: 3 },
      { name: 'Beverages & Desserts', sortOrder: 4 },
    ];

    const categoryIds: Record<string, string> = {};
    for (const c of categories) {
      const res = await client.query(
        `INSERT INTO categories (business_id, name, sort_order)
         VALUES ($1, $2, $3)
         ON CONFLICT (business_id, name) DO UPDATE SET sort_order = EXCLUDED.sort_order
         RETURNING id`,
        [businessId, c.name, c.sortOrder]
      );
      categoryIds[c.name] = res.rows[0].id;
    }

    const existingProducts = await client.query(`SELECT COUNT(*) FROM products WHERE business_id = $1`, [businessId]);
    if (Number(existingProducts.rows[0].count) === 0) {
      const products = [
        { cat: 'Starters', name: 'Paneer Tikka', price: 280, gst: 5, stock: 40 },
        { cat: 'Starters', name: 'Chicken Tikka', price: 350, gst: 5, stock: 35 },
        { cat: 'Main Course', name: 'Butter Chicken', price: 380, gst: 5, stock: 30 },
        { cat: 'Main Course', name: 'Dal Makhani', price: 220, gst: 5, stock: 50 },
        { cat: 'Main Course', name: 'Palak Paneer', price: 240, gst: 5, stock: 45 },
        { cat: 'Breads & Rice', name: 'Butter Roti', price: 30, gst: 5, stock: 200 },
        { cat: 'Breads & Rice', name: 'Chicken Biryani', price: 350, gst: 5, stock: 40 },
        { cat: 'Beverages & Desserts', name: 'Gulab Jamun', price: 80, gst: 5, stock: 80 },
        { cat: 'Beverages & Desserts', name: 'Masala Chaas', price: 60, gst: 5, stock: 100 },
      ];
      for (const p of products) {
        await client.query(
          `INSERT INTO products (business_id, category_id, name, price, gst_percent, stock)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [businessId, categoryIds[p.cat], p.name, p.price, p.gst, p.stock]
        );
      }
    }

    for (let t = 1; t <= 12; t++) {
      await client.query(
        `INSERT INTO restaurant_tables (business_id, table_number, capacity, status)
         VALUES ($1, $2, 4, 'available')
         ON CONFLICT (business_id, table_number) DO NOTHING`,
        [businessId, String(t)]
      );
    }
  });

  console.log('[seed] Demo business, owner (owner@hotelroyal.com / Admin@123), catalog, and 12 tables ready.');
}

seed()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[seed] Failed:', err);
    process.exit(1);
  });
