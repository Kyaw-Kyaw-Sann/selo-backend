import * as reportsRepository from "./reports.repository.js";
import type { InventoryReportQuery } from "./reports.schema.js";

export async function getInventoryReport(query: InventoryReportQuery) {
  const result = await reportsRepository.getInventoryReport(query);
  return {
    summary: result.summary,
    products: result.rows.map(row => ({
      productId: row.id, sku: row.sku, productName: row.name,
      baseUnitId: row.base_unit_id, baseUnitName: row.base_unit_name,
      stockQuantity: row.stock_quantity, minStockLevel: row.min_stock_level,
      isActive: Boolean(row.is_active),
      stockStatus: row.stock_quantity === 0 ? "OUT_OF_STOCK" :
        row.stock_quantity <= row.min_stock_level ? "LOW_STOCK" : "IN_STOCK",
    })),
    pagination: { page: query.page, limit: query.limit, total: result.total, totalPages: Math.ceil(result.total / query.limit) },
  };
}
import type { ProductReportQuery, SalesReportQuery } from "./reports.schema.js";

// Decimal strings ကို integer minor units ပြောင်းပြီး တိကျစွာပေါင်းသည်။
function toMinorUnits(value: string) {
  const negative = value.startsWith("-");
  const unsigned = negative ? value.slice(1) : value;
  const [whole, fraction = ""] = unsigned.split(".");

  const amount =
    BigInt(whole) * 100n +
    BigInt(fraction.padEnd(2, "0"));

  return negative ? -amount : amount;
}

function formatMoney(value: bigint) {
  const negative = value < 0n;
  const absolute = negative ? -value : value;

  return (
    `${negative ? "-" : ""}${absolute / 100n}.` +
    (absolute % 100n).toString().padStart(2, "0")
  );
}

type MoneyField =
  | "salesValue"
  | "loyaltyRedeemedValue"
  | "amountPayable"
  | "returnedGoodsValue"
  | "refundedAmount"
  | "netMoney";

export async function getSalesReport(query: SalesReportQuery) {
  const rows = await reportsRepository.getDailySalesReport(query);

  const daily = rows.map((row) => ({
    date: row.report_date,
    saleCount: Number(row.sale_count),
    returnCount: Number(row.return_count),
    salesValue: row.sales_value,
    loyaltyRedeemedValue: row.loyalty_redeemed_value,
    amountPayable: row.amount_payable,
    returnedGoodsValue: row.returned_goods_value,
    refundedAmount: row.refunded_amount,
    netMoney: row.net_money,
  }));

  // Daily rows တွေကနေ summary ပြန်ပေါင်းလို့ နှစ်ခုကိုက်ညီနေမည်။
  const sumMoney = (field: MoneyField) =>
    formatMoney(
      daily.reduce(
        (total, day) => total + toMinorUnits(day[field]),
        0n,
      ),
    );

  return {
    from: query.from,
    to: query.to,
    currency: "MMK",
    summary: {
      saleCount: daily.reduce((total, day) => total + day.saleCount, 0),
      returnCount: daily.reduce((total, day) => total + day.returnCount, 0),
      salesValue: sumMoney("salesValue"),
      loyaltyRedeemedValue: sumMoney("loyaltyRedeemedValue"),
      amountPayable: sumMoney("amountPayable"),
      returnedGoodsValue: sumMoney("returnedGoodsValue"),
      refundedAmount: sumMoney("refundedAmount"),
      netMoney: sumMoney("netMoney"),
    },
    daily,
  };
}

export async function getCashierReport(query: SalesReportQuery) {
  const rows = await reportsRepository.getCashierReport(query);
  const cashiers = rows.map(row => ({
    cashierId: row.cashier_id, name: row.name, role: row.role, isActive: Boolean(row.is_active),
    saleCount: Number(row.sale_count), returnCount: Number(row.return_count),
    salesValue: row.sales_value, loyaltyRedeemedValue: row.loyalty_redeemed_value,
    amountPayable: row.amount_payable, returnedGoodsValue: row.returned_goods_value,
    refundedAmount: row.refunded_amount, netMoney: row.net_money,
  }));
  const sum = (field: MoneyField) =>
    formatMoney(cashiers.reduce((total, row) => total + toMinorUnits(row[field]), 0n));
  return {
    from: query.from, to: query.to, currency: "MMK",
    summary: {
      saleCount: cashiers.reduce((n, row) => n + row.saleCount, 0),
      returnCount: cashiers.reduce((n, row) => n + row.returnCount, 0),
      salesValue: sum("salesValue"), loyaltyRedeemedValue: sum("loyaltyRedeemedValue"),
      amountPayable: sum("amountPayable"), returnedGoodsValue: sum("returnedGoodsValue"),
      refundedAmount: sum("refundedAmount"), netMoney: sum("netMoney"),
    },
    cashiers,
  };
}

export async function getPaymentReport(query: SalesReportQuery) {
  const rows = await reportsRepository.getPaymentReport(query);
  const methods = (["CASH", "QR"] as const).map((method) => {
    const row = rows.find((entry) => entry.method === method);
    const collectedAmount = row?.collected_amount ?? "0.00";
    const refundedAmount = row?.refunded_amount ?? "0.00";
    return {
      method,
      paymentCount: Number(row?.payment_count ?? 0),
      refundCount: Number(row?.refund_count ?? 0),
      collectedAmount,
      refundedAmount,
      netMoney: formatMoney(toMinorUnits(collectedAmount) - toMinorUnits(refundedAmount)),
    };
  });
  const sum = (field: "collectedAmount" | "refundedAmount" | "netMoney") =>
    formatMoney(methods.reduce((total, row) => total + toMinorUnits(row[field]), 0n));
  return {
    from: query.from, to: query.to, currency: "MMK",
    summary: {
      paymentCount: methods.reduce((total, row) => total + row.paymentCount, 0),
      refundCount: methods.reduce((total, row) => total + row.refundCount, 0),
      collectedAmount: sum("collectedAmount"),
      refundedAmount: sum("refundedAmount"),
      netMoney: sum("netMoney"),
    },
    methods,
  };
}

export async function getProductReport(query: ProductReportQuery) {
  const result = await reportsRepository.getProductReport(query);
  return {
    products: result.rows.map((row) => ({
      productId: row.product_id,
      sku: row.sku,
      productName: row.product_name,
      baseUnitId: row.base_unit_id,
      baseUnitName: row.base_unit_name,
      baseUnitCode: row.base_unit_code,
      isActive: Boolean(row.is_active),
      // Aggregated quantities can exceed INT; keep exact integer strings.
      soldBaseQuantity: row.sold_base_quantity,
      returnedBaseQuantity: row.returned_base_quantity,
      netBaseQuantity: row.net_base_quantity,
      salesValue: row.sales_value,
      returnedGoodsValue: row.returned_goods_value,
      netGoodsValue: row.net_goods_value,
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total: result.total,
      totalPages: Math.ceil(result.total / query.limit),
    },
  };
}
