import { Router } from 'express';
import { pool } from '../db/pool';
import { AuthedRequest, requireAuth } from '../middleware/auth';
import { mapDbInvoice } from '../services/invoiceService';

export const reportsRouter = Router();
reportsRouter.use(requireAuth);

reportsRouter.get('/dashboard', async (req: AuthedRequest, res) => {
  const businessId = req.auth!.businessId;

  const [todayAgg, totalAgg, orderCounts, recentInv, dailySeries, monthlySeries] = await Promise.all([
    pool.query(
      `SELECT COALESCE(SUM(grand_total), 0)::float AS sales, COUNT(*)::int AS bills
       FROM invoices
       WHERE business_id = $1 AND status = 'paid' AND created_at >= CURRENT_DATE`,
      [businessId]
    ),
    pool.query(
      `SELECT COALESCE(SUM(grand_total), 0)::float AS revenue
       FROM invoices
       WHERE business_id = $1 AND status = 'paid'`,
      [businessId]
    ),
    pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE status IN ('pending', 'preparing', 'ready'))::int AS pending,
         COUNT(*) FILTER (WHERE status = 'completed')::int AS completed
       FROM orders
       WHERE business_id = $1`,
      [businessId]
    ),
    pool.query(
      `SELECT * FROM invoices WHERE business_id = $1 ORDER BY created_at DESC LIMIT 8`,
      [businessId]
    ),
    pool.query(
      `SELECT TO_CHAR(created_at, 'DD Mon') AS label,
              COALESCE(SUM(grand_total), 0)::float AS sales,
              COUNT(*)::int AS bills
       FROM invoices
       WHERE business_id = $1 AND status = 'paid' AND created_at >= NOW() - INTERVAL '14 days'
       GROUP BY DATE(created_at), TO_CHAR(created_at, 'DD Mon')
       ORDER BY DATE(created_at) ASC`,
      [businessId]
    ),
    pool.query(
      `SELECT TO_CHAR(created_at, 'Mon YY') AS label,
              COALESCE(SUM(grand_total), 0)::float AS sales,
              COUNT(*)::int AS bills
       FROM invoices
       WHERE business_id = $1 AND status = 'paid' AND created_at >= NOW() - INTERVAL '12 months'
       GROUP BY DATE_TRUNC('month', created_at), TO_CHAR(created_at, 'Mon YY')
       ORDER BY DATE_TRUNC('month', created_at) ASC`,
      [businessId]
    ),
  ]);

  res.json({
    todaysTotalSales: todayAgg.rows[0].sales,
    todaysTotalBills: todayAgg.rows[0].bills,
    totalRevenue: totalAgg.rows[0].revenue,
    pendingOrders: orderCounts.rows[0].pending,
    completedOrders: orderCounts.rows[0].completed,
    recentTransactions: recentInv.rows.map((r) => mapDbInvoice(r, [])),
    dailyChart: dailySeries.rows,
    monthlyChart: monthlySeries.rows,
  });
});

reportsRouter.get('/sales', async (req: AuthedRequest, res) => {
  const businessId = req.auth!.businessId;
  const { fromDate, toDate } = req.query;

  const params: unknown[] = [businessId];
  let dateClause = '';
  if (fromDate && typeof fromDate === 'string') {
    params.push(fromDate);
    dateClause += ` AND i.created_at >= $${params.length}::date`;
  }
  if (toDate && typeof toDate === 'string') {
    params.push(toDate);
    dateClause += ` AND i.created_at < ($${params.length}::date + INTERVAL '1 day')`;
  }

  const [summaryRes, paymentRes, gstRes, productRes] = await Promise.all([
    pool.query(
      `SELECT COUNT(*)::int AS total_bills,
              COALESCE(SUM(i.subtotal), 0)::float AS subtotal,
              COALESCE(SUM(i.discount_amount), 0)::float AS discounts,
              COALESCE(SUM(i.gst_amount), 0)::float AS gst_total,
              COALESCE(SUM(i.grand_total), 0)::float AS grand_total
       FROM invoices i
       WHERE i.business_id = $1 AND i.status = 'paid' ${dateClause}`,
      params
    ),
    pool.query(
      `SELECT i.payment_method AS method,
              COUNT(*)::int AS bills,
              COALESCE(SUM(i.grand_total), 0)::float AS total
       FROM invoices i
       WHERE i.business_id = $1 AND i.status = 'paid' ${dateClause}
       GROUP BY i.payment_method`,
      params
    ),
    pool.query(
      `SELECT ii.gst_percent::float AS rate,
              COALESCE(SUM(ii.taxable_amount), 0)::float AS taxable,
              COALESCE(SUM(ii.cgst_amount), 0)::float AS cgst,
              COALESCE(SUM(ii.sgst_amount), 0)::float AS sgst
       FROM invoice_items ii
       JOIN invoices i ON i.id = ii.invoice_id
       WHERE i.business_id = $1 AND i.status = 'paid' ${dateClause}
       GROUP BY ii.gst_percent
       ORDER BY ii.gst_percent ASC`,
      params
    ),
    pool.query(
      `SELECT ii.product_name AS "productName",
              SUM(ii.quantity)::int AS quantity,
              COALESCE(SUM(ii.line_total), 0)::float AS revenue
       FROM invoice_items ii
       JOIN invoices i ON i.id = ii.invoice_id
       WHERE i.business_id = $1 AND i.status = 'paid' ${dateClause}
       GROUP BY ii.product_name
       ORDER BY revenue DESC
       LIMIT 25`,
      params
    ),
  ]);

  res.json({
    summary: summaryRes.rows[0],
    byPaymentMethod: paymentRes.rows,
    gstBreakdown: gstRes.rows,
    topProducts: productRes.rows,
  });
});
