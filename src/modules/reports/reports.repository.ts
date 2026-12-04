import type { RowDataPacket } from "mysql2";
import pool from "../../config/db.js";

interface CashierReportRow extends RowDataPacket {
  cashier_id: string; name: string; role: "OWNER" | "CASHIER"; is_active: number;
  sale_count: string | number; return_count: string | number;
  sales_value: string; loyalty_redeemed_value: string; amount_payable: string;
  returned_goods_value: string; refunded_amount: string; net_money: string;
}
export async function getCashierReport(query: SalesReportQuery) {
  const from = query.from + " 00:00:00.000", to = query.to + " 23:59:59.999";
  // Attribute refunds to the original selling cashier, regardless of return processor.
  const [rows] = await pool.execute<CashierReportRow[]>(
    `SELECT u.id AS cashier_id, u.name, u.role, u.is_active,
       SUM(a.sale_count) AS sale_count, SUM(a.return_count) AS return_count,
       SUM(a.sales_value) AS sales_value,
       SUM(a.loyalty_redeemed_value) AS loyalty_redeemed_value,
       SUM(a.amount_payable) AS amount_payable,
       SUM(a.returned_goods_value) AS returned_goods_value,
       SUM(a.refunded_amount) AS refunded_amount,
       SUM(a.amount_payable) - SUM(a.refunded_amount) AS net_money
     FROM (
       SELECT cashier_id, COUNT(*) AS sale_count, 0 AS return_count,
         SUM(subtotal) AS sales_value, SUM(loyalty_redeemed_value) AS loyalty_redeemed_value,
         SUM(total_payable) AS amount_payable, 0 AS returned_goods_value, 0 AS refunded_amount
       FROM sales WHERE completed_at >= ? AND completed_at <= ? GROUP BY cashier_id
       UNION ALL
       SELECT s.cashier_id, 0 AS sale_count, COUNT(*) AS return_count,
         0 AS sales_value, 0 AS loyalty_redeemed_value, 0 AS amount_payable,
         SUM(r.total_return_value) AS returned_goods_value, SUM(r.refund_amount) AS refunded_amount
       FROM sale_returns r JOIN sales s ON s.id = r.sale_id
       WHERE r.completed_at >= ? AND r.completed_at <= ? GROUP BY s.cashier_id
     ) a JOIN users u ON u.id = a.cashier_id
     GROUP BY u.id, u.name, u.role, u.is_active
     ORDER BY net_money DESC, u.id ASC`, [from, to, from, to],
  );
  return rows;
}
import type { InventoryReportQuery } from "./reports.schema.js";

interface InventoryReportRow extends RowDataPacket {
  id: string; sku: string; name: string; base_unit_id: string;
  base_unit_name: string; stock_quantity: number; min_stock_level: number; is_active: number;
}
export async function getInventoryReport(query: InventoryReportQuery) {
  const conditions: string[] = [];
  const values: (string | number)[] = [];
  if (query.search) {
    conditions.push("(p.name LIKE ? OR p.sku LIKE ?)");
    values.push("%" + query.search + "%", "%" + query.search + "%");
  }
  if (query.productStatus !== "ALL") {
    conditions.push("p.is_active = ?");
    values.push(query.productStatus === "ACTIVE" ? 1 : 0);
  }
  const scope = conditions.length ? "WHERE " + conditions.join(" AND ") : "";
  // Summary covers the search/product-status scope, before the stock-status filter.
  const [summary] = await pool.execute<(RowDataPacket & {
    total: string | number; in_stock: string | number; low_stock: string | number; out_of_stock: string | number;
  })[]>(
    `SELECT COUNT(*) AS total,
       COALESCE(SUM(p.stock_quantity > p.min_stock_level), 0) AS in_stock,
       COALESCE(SUM(p.stock_quantity > 0 AND p.stock_quantity <= p.min_stock_level), 0) AS low_stock,
       COALESCE(SUM(p.stock_quantity = 0), 0) AS out_of_stock
     FROM products p ${scope}`, values,
  );
  if (query.stockStatus === "IN_STOCK") conditions.push("p.stock_quantity > p.min_stock_level");
  if (query.stockStatus === "LOW_STOCK") conditions.push("p.stock_quantity > 0 AND p.stock_quantity <= p.min_stock_level");
  if (query.stockStatus === "OUT_OF_STOCK") conditions.push("p.stock_quantity = 0");
  const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";
  const [rows] = await pool.query<InventoryReportRow[]>(
    `SELECT p.id, p.sku, p.name, p.base_unit_id, u.name AS base_unit_name,
       p.stock_quantity, p.min_stock_level, p.is_active
     FROM products p JOIN units u ON u.id = p.base_unit_id ${where}
     ORDER BY CASE WHEN p.stock_quantity = 0 THEN 0
       WHEN p.stock_quantity <= p.min_stock_level THEN 1 ELSE 2 END, p.id
     LIMIT ? OFFSET ?`,
    [...values, query.limit, (query.page - 1) * query.limit],
  );
  const [counts] = await pool.execute<(RowDataPacket & { total: string | number })[]>(
    `SELECT COUNT(*) AS total FROM products p ${where}`, values,
  );
  const totals = summary[0]!;
  return {
    rows, total: Number(counts[0]!.total),
    summary: { totalProducts: Number(totals.total), inStock: Number(totals.in_stock), lowStock: Number(totals.low_stock), outOfStock: Number(totals.out_of_stock) },
  };
}

interface PaymentReportRow extends RowDataPacket {
  method: "CASH" | "QR";
  payment_count: string | number;
  refund_count: string | number;
  collected_amount: string;
  refunded_amount: string;
}

export async function getPaymentReport(query: SalesReportQuery) {
  const from = query.from + " 00:00:00.000";
  const to = query.to + " 23:59:59.999";
  // Aggregate independently: repeated partial returns must not multiply payments.
  const [rows] = await pool.execute<PaymentReportRow[]>(
    `SELECT method, SUM(payment_count) AS payment_count,
       SUM(refund_count) AS refund_count,
       SUM(collected_amount) AS collected_amount,
       SUM(refunded_amount) AS refunded_amount
     FROM (
       SELECT p.method, COUNT(*) AS payment_count, 0 AS refund_count,
         SUM(p.amount) AS collected_amount, 0 AS refunded_amount
       FROM sale_payments p JOIN sales s ON s.id = p.sale_id
       WHERE s.completed_at >= ? AND s.completed_at <= ?
       GROUP BY p.method
       UNION ALL
       SELECT refund_method AS method, 0 AS payment_count, COUNT(*) AS refund_count,
         0 AS collected_amount, SUM(refund_amount) AS refunded_amount
       FROM sale_returns
       WHERE completed_at >= ? AND completed_at <= ?
         AND refund_method IN ('CASH', 'QR')
       GROUP BY refund_method
     ) activity GROUP BY method`,
    [from, to, from, to],
  );
  return rows;
}
import type { ProductReportQuery, SalesReportQuery } from "./reports.schema.js";

interface SalesReportRow extends RowDataPacket {
  report_date: string;
  sale_count: string | number;
  return_count: string | number;
  sales_value: string;
  loyalty_redeemed_value: string;
  amount_payable: string;
  returned_goods_value: string;
  refunded_amount: string;
  net_money: string;
}

export async function getDailySalesReport(query: SalesReportQuery) {
  const from = `${query.from} 00:00:00.000`;
  const to = `${query.to} 23:59:59.999`;

  const [rows] = await pool.execute<SalesReportRow[]>(
    `
    SELECT
      activity.report_date,
      SUM(activity.sale_count) AS sale_count,
      SUM(activity.return_count) AS return_count,
      SUM(activity.sales_value) AS sales_value,
      SUM(activity.loyalty_redeemed_value) AS loyalty_redeemed_value,
      SUM(activity.amount_payable) AS amount_payable,
      SUM(activity.returned_goods_value) AS returned_goods_value,
      SUM(activity.refunded_amount) AS refunded_amount,
      SUM(activity.amount_payable)
        - SUM(activity.refunded_amount) AS net_money
    FROM (
      SELECT
        DATE_FORMAT(completed_at, '%Y-%m-%d') AS report_date,
        COUNT(*) AS sale_count,
        0 AS return_count,
        SUM(subtotal) AS sales_value,
        SUM(loyalty_redeemed_value) AS loyalty_redeemed_value,
        SUM(total_payable) AS amount_payable,
        0 AS returned_goods_value,
        0 AS refunded_amount
      FROM sales
      WHERE completed_at >= ? AND completed_at <= ?
      GROUP BY report_date

      UNION ALL

      SELECT
        DATE_FORMAT(completed_at, '%Y-%m-%d') AS report_date,
        0 AS sale_count,
        COUNT(*) AS return_count,
        0 AS sales_value,
        0 AS loyalty_redeemed_value,
        0 AS amount_payable,
        SUM(total_return_value) AS returned_goods_value,
        SUM(refund_amount) AS refunded_amount
      FROM sale_returns
      WHERE completed_at >= ? AND completed_at <= ?
      GROUP BY report_date
    ) activity
    GROUP BY activity.report_date
    ORDER BY activity.report_date
    `,
    [from, to, from, to],
  );

  return rows;
}

interface ProductReportRow extends RowDataPacket {
  product_id: string;
  sku: string;
  product_name: string;
  base_unit_id: string;
  base_unit_name: string;
  base_unit_code: string;
  is_active: number;
  sold_base_quantity: string;
  returned_base_quantity: string;
  net_base_quantity: string;
  sales_value: string;
  returned_goods_value: string;
  net_goods_value: string;
}

export async function getProductReport(query: ProductReportQuery) {
  const from = query.from + " 00:00:00.000";
  const to = query.to + " 23:59:59.999";
  // Aggregate each activity independently to avoid multiplying sale lines by returns.
  // Stored base quantities and prices preserve the original transaction conversions.
  const totals = `
    SELECT activity.product_id,
      SUM(activity.sold_base_quantity) AS sold_base_quantity,
      SUM(activity.returned_base_quantity) AS returned_base_quantity,
      SUM(activity.sold_base_quantity) - SUM(activity.returned_base_quantity) AS net_base_quantity,
      SUM(activity.sales_value) AS sales_value,
      SUM(activity.returned_goods_value) AS returned_goods_value,
      SUM(activity.sales_value) - SUM(activity.returned_goods_value) AS net_goods_value
    FROM (
      SELECT si.product_id, SUM(si.base_quantity) AS sold_base_quantity,
        0 AS returned_base_quantity, SUM(si.line_total) AS sales_value,
        0 AS returned_goods_value
      FROM sale_items si JOIN sales s ON s.id = si.sale_id
      WHERE s.completed_at >= ? AND s.completed_at <= ?
      GROUP BY si.product_id
      UNION ALL
      SELECT si.product_id, 0 AS sold_base_quantity,
        SUM(ri.base_quantity) AS returned_base_quantity, 0 AS sales_value,
        SUM(ri.return_value) AS returned_goods_value
      FROM sale_return_items ri
      JOIN sale_returns r ON r.id = ri.sale_return_id
      JOIN sale_items si ON si.id = ri.sale_item_id
      WHERE r.completed_at >= ? AND r.completed_at <= ?
      GROUP BY si.product_id
    ) activity GROUP BY activity.product_id
  `;
  const where = query.search ? "WHERE (p.name LIKE ? OR p.sku LIKE ?)" : "";
  const values = [from, to, from, to];
  if (query.search) values.push("%" + query.search + "%", "%" + query.search + "%");
  const source = `
    FROM (${totals}) totals
    JOIN products p ON p.id = totals.product_id
    JOIN units u ON u.id = p.base_unit_id
    ${where}
  `;

  const [rows] = await pool.query<ProductReportRow[]>(
    `SELECT p.id AS product_id, p.sku, p.name AS product_name,
       p.base_unit_id, u.name AS base_unit_name, u.code AS base_unit_code, p.is_active,
       CAST(totals.sold_base_quantity AS CHAR) AS sold_base_quantity,
       CAST(totals.returned_base_quantity AS CHAR) AS returned_base_quantity,
       CAST(totals.net_base_quantity AS CHAR) AS net_base_quantity,
       totals.sales_value, totals.returned_goods_value, totals.net_goods_value
     ${source}
     ORDER BY totals.net_base_quantity DESC, p.id ASC
     LIMIT ? OFFSET ?`,
    [...values, query.limit, (query.page - 1) * query.limit],
  );
  const [counts] = await pool.execute<(RowDataPacket & { total: string | number })[]>(
    `SELECT COUNT(*) AS total ${source}`,
    values,
  );
  return { rows, total: Number(counts[0]!.total) };
}
