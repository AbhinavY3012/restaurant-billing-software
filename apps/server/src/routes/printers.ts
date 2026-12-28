import { Router } from 'express';
import { printerConfigSchema } from '@billing/validation';
import { pool, withTransaction } from '../db/pool';
import { AuthedRequest, requireAuth, requireRole } from '../middleware/auth';

export const printersRouter = Router();
printersRouter.use(requireAuth);

printersRouter.get('/', async (req: AuthedRequest, res) => {
  const result = await pool.query(
    `SELECT id, business_id AS "businessId", name, type, address, port,
            paper_width AS "paperWidth", is_default AS "isDefault",
            auto_print AS "autoPrint", platform, created_at AS "createdAt"
     FROM printers
     WHERE business_id = $1
     ORDER BY is_default DESC, created_at DESC`,
    [req.auth!.businessId]
  );
  res.json({ printers: result.rows });
});

printersRouter.post('/', async (req: AuthedRequest, res) => {
  const parsed = printerConfigSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.flatten() });
    return;
  }

  const d = parsed.data;
  const printer = await withTransaction(async (client) => {
    if (d.isDefault) {
      await client.query(`UPDATE printers SET is_default = FALSE WHERE business_id = $1`, [req.auth!.businessId]);
    }
    const inserted = await client.query(
      `INSERT INTO printers (business_id, name, type, address, port, paper_width, is_default, auto_print, platform)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id, business_id AS "businessId", name, type, address, port,
                 paper_width AS "paperWidth", is_default AS "isDefault",
                 auto_print AS "autoPrint", platform, created_at AS "createdAt"`,
      [req.auth!.businessId, d.name, d.type, d.address, d.port || null, d.paperWidth, d.isDefault, d.autoPrint, d.platform]
    );
    return inserted.rows[0];
  });
  res.status(201).json({ printer });
});

printersRouter.delete('/:id', async (req: AuthedRequest, res) => {
  const deleted = await pool.query(
    `DELETE FROM printers WHERE id = $1 AND business_id = $2 RETURNING id`,
    [req.params.id, req.auth!.businessId]
  );
  if (deleted.rows.length === 0) {
    res.status(404).json({ error: 'Printer not found' });
    return;
  }
  res.json({ ok: true });
});

printersRouter.get('/settings', async (req: AuthedRequest, res) => {
  const result = await pool.query(
    `SELECT business_id AS "businessId", default_gst_percent::float AS "defaultGstPercent",
            enable_round_off AS "enableRoundOff", receipt_footer AS "receiptFooter",
            auto_print_on_invoice AS "autoPrintOnInvoice", default_paper_width AS "defaultPaperWidth"
     FROM business_settings
     WHERE business_id = $1`,
    [req.auth!.businessId]
  );
  res.json({ settings: result.rows[0] || null });
});

printersRouter.put('/settings', requireRole('owner', 'admin', 'manager'), async (req: AuthedRequest, res) => {
  const { defaultGstPercent, enableRoundOff, receiptFooter, autoPrintOnInvoice, defaultPaperWidth } = req.body || {};
  const result = await pool.query(
    `UPDATE business_settings
     SET default_gst_percent = COALESCE($1, default_gst_percent),
         enable_round_off = COALESCE($2, enable_round_off),
         receipt_footer = COALESCE($3, receipt_footer),
         auto_print_on_invoice = COALESCE($4, auto_print_on_invoice),
         default_paper_width = COALESCE($5, default_paper_width),
         updated_at = NOW()
     WHERE business_id = $6
     RETURNING business_id AS "businessId", default_gst_percent::float AS "defaultGstPercent",
               enable_round_off AS "enableRoundOff", receipt_footer AS "receiptFooter",
               auto_print_on_invoice AS "autoPrintOnInvoice", default_paper_width AS "defaultPaperWidth"`,
    [defaultGstPercent ?? null, enableRoundOff ?? null, receiptFooter ?? null, autoPrintOnInvoice ?? null, defaultPaperWidth ?? null, req.auth!.businessId]
  );
  res.json({ settings: result.rows[0] });
});
