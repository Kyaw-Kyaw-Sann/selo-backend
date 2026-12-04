import type { RowDataPacket } from "mysql2";
import pool from "../../config/db.js";

interface SummaryRow extends RowDataPacket {
  sale_count: string | number; return_count: string | number;
  sales_value: string; loyalty_redeemed_value: string; amount_payable: string;
  returned_goods_value: string; refunded_amount: string;
}
export async function getSummary(from: string, to: string, cashierId: string | null) {
  const salesScope = cashierId ? "AND cashier_id = ?" : "";
  const returnsScope = cashierId ? "AND s.cashier_id = ?" : "";
  const values: string[] = [from, to];
  if (cashierId) values.push(cashierId);
  values.push(from, to);
  if (cashierId) values.push(cashierId);
  // Independent aggregates avoid multiplying sales by repeated partial returns.
  const [rows] = await pool.execute<SummaryRow[]>(
    `SELECT sold.*, returned.*
     FROM (
       SELECT COUNT(*) AS sale_count,
         COALESCE(SUM(subtotal), 0) AS sales_value,
         COALESCE(SUM(loyalty_redeemed_value), 0) AS loyalty_redeemed_value,
         COALESCE(SUM(total_payable), 0) AS amount_payable
       FROM sales WHERE completed_at >= ? AND completed_at <= ? ${salesScope}
     ) sold
     CROSS JOIN (
       SELECT COUNT(*) AS return_count,
         COALESCE(SUM(r.total_return_value), 0) AS returned_goods_value,
         COALESCE(SUM(r.refund_amount), 0) AS refunded_amount
       FROM sale_returns r JOIN sales s ON s.id = r.sale_id
       WHERE r.completed_at >= ? AND r.completed_at <= ? ${returnsScope}
     ) returned`, values,
  );
  return rows[0]!;
}

export async function getRecentSales(from: string, to: string, cashierId: string | null) {
  const [rows] = await pool.execute<(RowDataPacket & {
    id: string; sale_no: string; cashier_id: string; cashier_name: string;
    total_payable: string; payment_method: "CASH" | "QR" | null; completed_at: Date;
  })[]>(
    `SELECT s.id, s.sale_no, s.cashier_id, u.name AS cashier_name,
       s.total_payable, p.method AS payment_method, s.completed_at
     FROM sales s JOIN users u ON u.id = s.cashier_id
     LEFT JOIN sale_payments p ON p.sale_id = s.id
     WHERE s.completed_at >= ? AND s.completed_at <= ?
       ${cashierId ? "AND s.cashier_id = ?" : ""}
     ORDER BY s.completed_at DESC, s.id DESC LIMIT 5`,
    cashierId ? [from, to, cashierId] : [from, to],
  );
  return rows;
}

export async function getOwnerOverview() {
  const [rows] = await pool.execute<(RowDataPacket & {
    customer_count: string | number; total_products: string | number;
    in_stock: string | number; low_stock: string | number; out_of_stock: string | number;
  })[]>(
    `SELECT (SELECT COUNT(*) FROM customers) AS customer_count,
       COUNT(*) AS total_products,
       COALESCE(SUM(stock_quantity > min_stock_level), 0) AS in_stock,
       COALESCE(SUM(stock_quantity > 0 AND stock_quantity <= min_stock_level), 0) AS low_stock,
       COALESCE(SUM(stock_quantity = 0), 0) AS out_of_stock
     FROM products WHERE is_active = 1`,
  );
  const [alerts] = await pool.execute<(RowDataPacket & {
    id: string; sku: string; name: string; base_unit_id: string; base_unit_name: string;
    stock_quantity: number; min_stock_level: number;
  })[]>(
    `SELECT p.id, p.sku, p.name, p.base_unit_id, u.name AS base_unit_name,
       p.stock_quantity, p.min_stock_level
     FROM products p JOIN units u ON u.id = p.base_unit_id
     WHERE p.is_active = 1 AND p.stock_quantity <= p.min_stock_level
     ORDER BY CASE WHEN p.stock_quantity = 0 THEN 0 ELSE 1 END, p.id LIMIT 5`,
  );
  return { totals: rows[0]!, alerts };
}
