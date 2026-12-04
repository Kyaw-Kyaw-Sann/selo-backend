import * as repository from "./dashboard.repository.js";

function minor(value: string) {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}
function money(value: bigint) {
  const absolute = value < 0n ? -value : value;
  return `${value < 0n ? "-" : ""}${absolute / 100n}.${(absolute % 100n).toString().padStart(2, "0")}`;
}

export async function getOverview(user: { id: string; role: "OWNER" | "CASHIER" }) {
  const date = new Date().toISOString().slice(0, 10);
  const from = date + " 00:00:00.000", to = date + " 23:59:59.999";
  // Scope is derived from the authenticated user, never from query parameters.
  const cashierId = user.role === "CASHIER" ? user.id : null;
  const summary = await repository.getSummary(from, to, cashierId);
  const recent = await repository.getRecentSales(from, to, cashierId);
  const common = {
    date, timezone: "UTC", currency: "MMK",
    scope: user.role === "OWNER" ? "STORE" : "MY_SALES",
    summary: {
      saleCount: Number(summary.sale_count), returnCount: Number(summary.return_count),
      salesValue: summary.sales_value, loyaltyRedeemedValue: summary.loyalty_redeemed_value,
      amountPayable: summary.amount_payable, returnedGoodsValue: summary.returned_goods_value,
      refundedAmount: summary.refunded_amount,
      netMoney: money(minor(summary.amount_payable) - minor(summary.refunded_amount)),
    },
    recentSales: recent.map(row => ({
      id: row.id, saleNo: row.sale_no, cashierId: row.cashier_id, cashierName: row.cashier_name,
      totalPayable: row.total_payable, paymentMethod: row.payment_method, completedAt: row.completed_at,
    })),
  };
  if (user.role === "CASHIER") return common;
  const { totals, alerts } = await repository.getOwnerOverview();
  return {
    ...common,
    totalCustomers: Number(totals.customer_count),
    stock: {
      totalProducts: Number(totals.total_products), inStock: Number(totals.in_stock),
      lowStock: Number(totals.low_stock), outOfStock: Number(totals.out_of_stock),
    },
    stockAlerts: alerts.map(row => ({
      productId: row.id, sku: row.sku, productName: row.name,
      baseUnitId: row.base_unit_id, baseUnitName: row.base_unit_name,
      stockQuantity: row.stock_quantity, minStockLevel: row.min_stock_level,
      stockStatus: row.stock_quantity === 0 ? "OUT_OF_STOCK" : "LOW_STOCK",
    })),
  };
}
