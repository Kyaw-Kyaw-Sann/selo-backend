import bcrypt from "bcrypt";
import pool from "../../dist/config/db.js";

function utcDaysAgo(daysAgo, hour = 4, minute = 15) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  d.setUTCHours(hour, minute, 0, 0);
  // Ensure timestamp is not in the future
  if (d.getTime() > Date.now() - 60_000) {
    return new Date(Date.now() - (minute + 5) * 60_000);
  }
  return d;
}

function fmtSqlDate(d) {
  return d.toISOString().slice(0, 23).replace("T", " ");
}

function money(num) {
  return Number(num).toFixed(2);
}

function cost6(num) {
  return Number(num).toFixed(6);
}

async function seedPortfolio() {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // 1. Preserve existing 'owner' password hash if present
    const [ownerRows] = await conn.query(
      "SELECT id, password_hash FROM users WHERE username = 'owner' LIMIT 1",
    );
    const defaultHash = await bcrypt.hash("SeloDemo123!", 10);
    const ownerHash = ownerRows[0]?.password_hash ?? defaultHash;

    // 2. Clear all tables in strict FK order
    await conn.query("UPDATE loyalty_transactions SET reference_transaction_id = NULL");
    await conn.query("DELETE FROM loyalty_transactions");
    await conn.query("DELETE FROM sale_return_items");
    await conn.query("DELETE FROM sale_returns");
    await conn.query("DELETE FROM sale_payments");
    await conn.query("DELETE FROM sale_items");
    await conn.query("DELETE FROM sales");
    await conn.query("DELETE FROM purchase_items");
    await conn.query("DELETE FROM purchases");
    await conn.query("DELETE FROM inventory_movements");
    await conn.query("DELETE FROM product_units");
    await conn.query("DELETE FROM products");
    await conn.query("DELETE FROM categories WHERE parent_id IS NOT NULL");
    await conn.query("DELETE FROM categories");
    await conn.query("DELETE FROM units");
    await conn.query("DELETE FROM suppliers");
    await conn.query("DELETE FROM customers");
    await conn.query("DELETE FROM users");

    // Reset auto-increments cleanly
    for (const t of [
      "users",
      "categories",
      "units",
      "products",
      "product_units",
      "suppliers",
      "customers",
      "purchases",
      "purchase_items",
      "sales",
      "sale_items",
      "sale_payments",
      "sale_returns",
      "sale_return_items",
      "inventory_movements",
      "loyalty_transactions",
    ]) {
      await conn.query(`ALTER TABLE ${t} AUTO_INCREMENT = 1`);
    }

    const baseTime = fmtSqlDate(utcDaysAgo(14, 3, 0));

    // 3. Users (4 clean staff accounts)
    const staffDefs = [
      { name: "Store Owner", username: "owner", hash: ownerHash, role: "OWNER" },
      { name: "Aung Min", username: "aungmin", hash: defaultHash, role: "CASHIER" },
      { name: "Hnin Ei", username: "hninei", hash: defaultHash, role: "CASHIER" },
      { name: "Su Myat Noe", username: "sumyat", hash: defaultHash, role: "CASHIER" },
    ];
    const staff = {};
    for (const s of staffDefs) {
      const [res] = await conn.execute(
        `INSERT INTO users (name, username, password_hash, role, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, 1, ?, ?)`,
        [s.name, s.username, s.hash, s.role, baseTime, baseTime],
      );
      staff[s.username] = res.insertId;
    }

    // 4. Units (6 shared units)
    const unitDefs = [
      { name: "Piece", code: "pcs" },
      { name: "Pack", code: "pack" },
      { name: "Bottle", code: "btl" },
      { name: "Tray", code: "tray" },
      { name: "Box", code: "box" },
      { name: "Kilogram", code: "kg" },
    ];
    const unitId = {};
    for (const u of unitDefs) {
      const [res] = await conn.execute(
        `INSERT INTO units (name, code, is_active) VALUES (?, ?, 1)`,
        [u.name, u.code],
      );
      unitId[u.code] = res.insertId;
    }

    // 5. Categories (4 roots + 4 subcategories)
    const catId = {};
    async function addCat(key, name, parentKey = null) {
      const [res] = await conn.execute(
        `INSERT INTO categories (name, parent_id, is_active, created_at, updated_at)
         VALUES (?, ?, 1, ?, ?)`,
        [name, parentKey ? catId[parentKey] : null, baseTime, baseTime],
      );
      catId[key] = res.insertId;
    }
    await addCat("produce", "Fresh Produce");
    await addCat("fruits", "Fruits", "produce");
    await addCat("vegetables", "Vegetables", "produce");
    await addCat("meat", "Meat & Seafood");
    await addCat("pantry", "Pantry & Cooking");
    await addCat("cooking", "Cooking Essentials", "pantry");
    await addCat("dairy", "Dairy & Eggs", "pantry");
    await addCat("pet", "Pet Care");

    // 6. Products (10 clean retail grocery items with matching verified images)
    const productDefs = [
      {
        key: "apple",
        sku: "SKU-APL-001",
        name: "Fresh Red Apples",
        cat: "fruits",
        baseUnit: "pcs",
        minStock: 12,
        image: "https://cdn.dummyjson.com/product-images/groceries/apple/thumbnail.webp",
        units: [
          { code: "pcs", factor: 1, price: 1200, cost: 850, barcode: "8850100100011" },
          { code: "pack", factor: 6, price: 6800, cost: 4800, barcode: "8850100100012" },
        ],
      },
      {
        key: "oil",
        sku: "SKU-OIL-002",
        name: "Sunflower Cooking Oil 1L",
        cat: "cooking",
        baseUnit: "btl",
        minStock: 8,
        image: "https://cdn.dummyjson.com/product-images/groceries/cooking-oil/thumbnail.webp",
        units: [
          { code: "btl", factor: 1, price: 9500, cost: 7800, barcode: "8850100100021" },
          { code: "box", factor: 6, price: 54000, cost: 45000, barcode: "8850100100022" },
        ],
      },
      {
        key: "eggs",
        sku: "SKU-EGG-003",
        name: "Farm Fresh Eggs",
        cat: "dairy",
        baseUnit: "pcs",
        minStock: 30,
        image: "https://cdn.dummyjson.com/product-images/groceries/eggs/thumbnail.webp",
        units: [
          { code: "pcs", factor: 1, price: 350, cost: 250, barcode: "8850100100031" },
          { code: "tray", factor: 30, price: 9800, cost: 7200, barcode: "8850100100032" },
        ],
      },
      {
        key: "cucumber",
        sku: "SKU-CUC-004",
        name: "Fresh Green Cucumber",
        cat: "vegetables",
        baseUnit: "pcs",
        minStock: 10,
        image: "https://cdn.dummyjson.com/product-images/groceries/cucumber/thumbnail.webp",
        units: [
          { code: "pcs", factor: 1, price: 600, cost: 400, barcode: "8850100100041" },
        ],
      },
      {
        key: "pepper",
        sku: "SKU-PEP-005",
        name: "Green Bell Pepper",
        cat: "vegetables",
        baseUnit: "pcs",
        minStock: 10,
        image: "https://cdn.dummyjson.com/product-images/groceries/green-bell-pepper/thumbnail.webp",
        units: [
          { code: "pcs", factor: 1, price: 900, cost: 600, barcode: "8850100100051" },
        ],
      },
      {
        key: "chicken",
        sku: "SKU-CHK-006",
        name: "Chicken Breast 500g",
        cat: "meat",
        baseUnit: "pack",
        minStock: 6,
        image: "https://cdn.dummyjson.com/product-images/groceries/chicken-meat/thumbnail.webp",
        units: [
          { code: "pack", factor: 1, price: 7500, cost: 5800, barcode: "8850100100061" },
        ],
      },
      {
        key: "beef",
        sku: "SKU-BEF-007",
        name: "Beef Steak Cut 500g",
        cat: "meat",
        baseUnit: "pack",
        minStock: 6,
        image: "https://cdn.dummyjson.com/product-images/groceries/beef-steak/thumbnail.webp",
        units: [
          { code: "pack", factor: 1, price: 14500, cost: 11800, barcode: "8850100100071" },
        ],
      },
      {
        key: "fish",
        sku: "SKU-FSH-008",
        name: "Fresh Fish Fillet 500g",
        cat: "meat",
        baseUnit: "pack",
        minStock: 6,
        image: "https://cdn.dummyjson.com/product-images/groceries/fish-steak/thumbnail.webp",
        units: [
          { code: "pack", factor: 1, price: 11000, cost: 8900, barcode: "8850100100081" },
        ],
      },
      {
        key: "catfood",
        sku: "SKU-CAT-009",
        name: "Whiskas Cat Food 85g",
        cat: "pet",
        baseUnit: "pack",
        minStock: 10,
        image: "https://cdn.dummyjson.com/product-images/groceries/cat-food/thumbnail.webp",
        units: [
          { code: "pack", factor: 1, price: 1800, cost: 1350, barcode: "8850100100091" },
          { code: "box", factor: 12, price: 20500, cost: 15600, barcode: "8850100100092" },
        ],
      },
      {
        key: "dogfood",
        sku: "SKU-DOG-010",
        name: "Orijen Dog Food 1kg",
        cat: "pet",
        baseUnit: "pack",
        minStock: 5,
        image: "https://cdn.dummyjson.com/product-images/groceries/dog-food/thumbnail.webp",
        units: [
          { code: "pack", factor: 1, price: 18500, cost: 15000, barcode: "8850100100101" },
        ],
      },
    ];

    const products = {};
    for (const p of productDefs) {
      const [res] = await conn.execute(
        `INSERT INTO products
          (sku, name, category_id, base_unit_id, image_path, stock_quantity, latest_purchase_cost, min_stock_level, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, 0, ?, 1, ?, ?)`,
        [p.sku, p.name, catId[p.cat], unitId[p.baseUnit], p.image, p.minStock, baseTime, baseTime],
      );
      const pid = res.insertId;
      products[p.key] = {
        id: pid,
        name: p.name,
        stock: 0,
        latestCost: 0,
        units: {},
      };
      for (const u of p.units) {
        const [uRes] = await conn.execute(
          `INSERT INTO product_units
            (product_id, unit_id, conversion_factor, barcode, selling_price, can_purchase, can_sell, is_active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 1, 1, 1, ?, ?)`,
          [pid, unitId[u.code], u.factor, u.barcode, money(u.price), baseTime, baseTime],
        );
        products[p.key].units[u.code] = {
          id: uRes.insertId,
          unitName: unitDefs.find((x) => x.code === u.code).name,
          factor: u.factor,
          price: u.price,
          cost: u.cost,
        };
      }
    }

    // 7. Suppliers (5 complete Myanmar distributors)
    const supplierDefs = [
      {
        key: "golden",
        name: "Golden Harvest Distributors",
        phone: "09-791-234-101",
        contact: "U Myint Swe",
        address: "No. 42, Bayintnaung Wholesale Market, Mayangone, Yangon",
        notes: "Fresh produce & daily delivery",
      },
      {
        key: "ayeyar",
        name: "Ayeyarwady Food Trading",
        phone: "09-421-885-202",
        contact: "Daw Khin Mar",
        address: "No. 18, Lower Kyee Myin Daing Rd, Ahlone, Yangon",
        notes: "Cooking oils and dry groceries",
      },
      {
        key: "yangon_meat",
        name: "Yangon Fresh Meats Co.",
        phone: "09-250-612-303",
        contact: "Ko Ye Lin",
        address: "Block C-12, Thiri Mingalar Market, Hlaing, Yangon",
        notes: "Chilled chicken, beef, and seafood",
      },
      {
        key: "shwe_farm",
        name: "Shwe Padauk Poultry Farm",
        phone: "09-778-449-404",
        contact: "U Tin Hlaing",
        address: "Mingaladon Industrial Zone, Yangon",
        notes: "Farm eggs delivered twice weekly",
      },
      {
        key: "happy_paws",
        name: "Happy Paws Pet Supply",
        phone: "09-965-332-505",
        contact: "Ma Aye Chan",
        address: "No. 88, Kabar Aye Pagoda Rd, Bahan, Yangon",
        notes: "Imported cat & dog food distributor",
      },
    ];
    const supplierId = {};
    for (const s of supplierDefs) {
      const [res] = await conn.execute(
        `INSERT INTO suppliers (name, phone, contact_person, address, notes, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
        [s.name, s.phone, s.contact, s.address, s.notes, baseTime, baseTime],
      );
      supplierId[s.key] = res.insertId;
    }

    // 8. Customers (8 members with clean MEM-1001..1008 & Myanmar phones)
    const customerDefs = [
      { key: "kyaw", memberNo: "MEM-1001", name: "Kyaw Swar", phone: "09-791-552-101", notes: "Regular morning shopper" },
      { key: "may", memberNo: "MEM-1002", name: "May Myat Noe", phone: "09-420-883-204", notes: "Prefers QR payment" },
      { key: "zin", memberNo: "MEM-1003", name: "Zin Mar Oo", phone: "09-254-119-308", notes: "Buys pet food monthly" },
      { key: "htet", memberNo: "MEM-1004", name: "Htet Aung", phone: "09-774-660-412", notes: "Neighborhood restaurant owner" },
      { key: "nandar", memberNo: "MEM-1005", name: "Nandar Hlaing", phone: "09-961-334-519", notes: "Weekend grocery member" },
      { key: "thura", memberNo: "MEM-1006", name: "Thura Min", phone: "09-451-778-623", notes: "VIP loyalty member" },
      { key: "eimon", memberNo: "MEM-1007", name: "Ei Mon", phone: "09-782-901-735", notes: "Family bulk buyer" },
      { key: "pyae", memberNo: "MEM-1008", name: "Pyae Phyo", phone: "09-260-447-840", notes: "New member" },
    ];
    const customers = {};
    for (const c of customerDefs) {
      const [res] = await conn.execute(
        `INSERT INTO customers (member_no, name, phone, points_balance, notes, is_active, created_at, updated_at)
         VALUES (?, ?, ?, 0, ?, 1, ?, ?)`,
        [c.memberNo, c.name, c.phone, c.notes, baseTime, baseTime],
      );
      customers[c.key] = { id: res.insertId, points: 0 };
    }

    // Helper: create a purchase (updates stock, latest_purchase_cost, inventory_movements)
    let purSeq = 1;
    async function addPurchase(supplierKey, daysAgo, hour, notes, lines) {
      const ts = fmtSqlDate(utcDaysAgo(daysAgo, hour, 10));
      const purNo = `PUR-202612-${String(purSeq).padStart(3, "0")}`;
      const idempKey = `seed-pur-${purSeq}`;
      purSeq++;

      let total = 0;
      for (const l of lines) {
        const u = products[l.prod].units[l.unit];
        total += l.qty * u.cost;
      }

      const [pRes] = await conn.execute(
        `INSERT INTO purchases (purchase_no, supplier_id, total_amount, notes, received_by, received_at, idempotency_key, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [purNo, supplierId[supplierKey], money(total), notes, staff.owner, ts, idempKey, ts],
      );
      const purId = pRes.insertId;

      for (const l of lines) {
        const prod = products[l.prod];
        const u = prod.units[l.unit];
        const baseQty = l.qty * u.factor;
        const lineTotal = l.qty * u.cost;
        const [itemRes] = await conn.execute(
          `INSERT INTO purchase_items
            (purchase_id, product_id, product_unit_id, product_name_snapshot, unit_name_snapshot, quantity, conversion_factor, base_quantity, unit_cost, line_total)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [purId, prod.id, u.id, prod.name, u.unitName, l.qty, u.factor, baseQty, money(u.cost), money(lineTotal)],
        );
        const before = prod.stock;
        const after = before + baseQty;
        const baseCost = u.cost / u.factor;
        prod.stock = after;
        prod.latestCost = baseCost;

        await conn.execute(
          `UPDATE products SET stock_quantity = ?, latest_purchase_cost = ?, updated_at = ? WHERE id = ?`,
          [after, cost6(baseCost), ts, prod.id],
        );
        await conn.execute(
          `INSERT INTO inventory_movements
            (product_id, movement_type, quantity_change, quantity_before, quantity_after, reference_type, reference_id, reason, performed_by, operation_key, created_at)
           VALUES (?, 'PURCHASE', ?, ?, ?, 'PURCHASE_ITEM', ?, NULL, ?, ?, ?)`,
          [prod.id, baseQty, before, after, itemRes.insertId, staff.owner, `seed-pur-item:${itemRes.insertId}`, ts],
        );
      }
    }

    // 9. Seed 6 Purchases (stocking all 10 products cleanly)
    await addPurchase("golden", 10, 3, "Weekly fresh fruit & veg restock", [
      { prod: "apple", unit: "pack", qty: 12 },      // 72 pcs
      { prod: "cucumber", unit: "pcs", qty: 40 },    // 40 pcs
      { prod: "pepper", unit: "pcs", qty: 8 },       // 8 pcs -> will sell out to 0!
    ]);
    await addPurchase("ayeyar", 9, 4, "Sunflower cooking oil shipment", [
      { prod: "oil", unit: "box", qty: 5 },          // 30 btls
    ]);
    await addPurchase("shwe_farm", 8, 3, "Farm fresh eggs delivery", [
      { prod: "eggs", unit: "tray", qty: 6 },        // 180 pcs
    ]);
    await addPurchase("yangon_meat", 7, 3, "Chilled meat & fish supply", [
      { prod: "chicken", unit: "pack", qty: 24 },    // 24 packs
      { prod: "beef", unit: "pack", qty: 10 },       // 10 packs -> will drop to low stock (3)!
      { prod: "fish", unit: "pack", qty: 18 },       // 18 packs
    ]);
    await addPurchase("happy_paws", 6, 5, "Pet food monthly restock", [
      { prod: "catfood", unit: "box", qty: 4 },      // 48 packs
      { prod: "dogfood", unit: "pack", qty: 7 },     // 7 packs -> will drop to low stock (2)!
    ]);
    await addPurchase("golden", 2, 3, "Mid-week fresh apple top-up", [
      { prod: "apple", unit: "pack", qty: 6 },       // +36 pcs
    ]);

    // Helper: create a sale with items, payment, stock movements, and loyalty
    let saleSeq = 1;
    const createdSales = {};
    async function addSale({
      tag,
      daysAgo,
      hour,
      minute = 15,
      cashier = "aungmin",
      customerKey = null,
      method = "CASH",
      qrRef = null,
      redeemPts = 0,
      items,
    }) {
      const ts = fmtSqlDate(utcDaysAgo(daysAgo, hour, minute));
      const saleNo = `SAL-202612-${String(saleSeq).padStart(3, "0")}`;
      const idempKey = `seed-sale-${saleSeq}`;
      saleSeq++;

      let subtotal = 0;
      for (const l of items) {
        subtotal += l.qty * products[l.prod].units[l.unit].price;
      }

      const cust = customerKey ? customers[customerKey] : null;
      const actualRedeem = cust && redeemPts >= 100 && cust.points >= redeemPts ? redeemPts : 0;
      const redeemedVal = actualRedeem * 10;
      const payable = subtotal - redeemedVal;
      const earnedPts = cust ? Math.floor(payable / 1000) : 0;

      const [sRes] = await conn.execute(
        `INSERT INTO sales
          (sale_no, cashier_id, customer_id, subtotal, loyalty_redeemed_points, loyalty_redeemed_value, loyalty_earned_points, total_payable, idempotency_key, completed_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          saleNo,
          staff[cashier],
          cust ? cust.id : null,
          money(subtotal),
          actualRedeem,
          money(redeemedVal),
          earnedPts,
          money(payable),
          idempKey,
          ts,
          ts,
        ],
      );
      const saleId = sRes.insertId;
      const insertedItems = [];

      for (const l of items) {
        const prod = products[l.prod];
        const u = prod.units[l.unit];
        const baseQty = l.qty * u.factor;
        const lineTotal = l.qty * u.price;
        const [itemRes] = await conn.execute(
          `INSERT INTO sale_items
            (sale_id, product_id, product_unit_id, product_name_snapshot, unit_name_snapshot, quantity, conversion_factor, base_quantity, unit_price, line_total, unit_cost_snapshot)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [saleId, prod.id, u.id, prod.name, u.unitName, l.qty, u.factor, baseQty, money(u.price), money(lineTotal), cost6(prod.latestCost)],
        );
        insertedItems.push({
          id: itemRes.insertId,
          prodKey: l.prod,
          unitCode: l.unit,
          qty: l.qty,
          factor: u.factor,
          price: u.price,
        });

        const before = prod.stock;
        const after = before - baseQty;
        if (after < 0) {
          throw new Error(`Negative stock on ${prod.name}: ${before} - ${baseQty}`);
        }
        prod.stock = after;
        await conn.execute(
          `UPDATE products SET stock_quantity = ?, updated_at = ? WHERE id = ?`,
          [after, ts, prod.id],
        );
        await conn.execute(
          `INSERT INTO inventory_movements
            (product_id, movement_type, quantity_change, quantity_before, quantity_after, reference_type, reference_id, reason, performed_by, operation_key, created_at)
           VALUES (?, 'SALE', ?, ?, ?, 'SALE_ITEM', ?, NULL, ?, ?, ?)`,
          [prod.id, -baseQty, before, after, itemRes.insertId, staff[cashier], `seed-sale-item:${itemRes.insertId}`, ts],
        );
      }

      if (payable > 0) {
        const tendered =
          method === "CASH" ? Math.ceil(payable / 5000) * 5000 : null;
        const change = method === "CASH" ? tendered - payable : 0;
        await conn.execute(
          `INSERT INTO sale_payments
            (sale_id, method, amount, tendered_amount, change_amount, reference_no, confirmed_by, confirmed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            saleId,
            method,
            money(payable),
            tendered !== null ? money(tendered) : null,
            money(change),
            method === "QR" ? qrRef : null,
            staff[cashier],
            ts,
          ],
        );
      }

      if (cust && actualRedeem > 0) {
        cust.points -= actualRedeem;
        await conn.execute(
          `UPDATE customers SET points_balance = ?, updated_at = ? WHERE id = ?`,
          [cust.points, ts, cust.id],
        );
        await conn.execute(
          `INSERT INTO loyalty_transactions
            (customer_id, type, points_change, balance_after, sale_id, performed_by, operation_key, created_at)
           VALUES (?, 'REDEEM', ?, ?, ?, ?, ?, ?)`,
          [cust.id, -actualRedeem, cust.points, saleId, staff[cashier], `seed-sale:${saleId}:redeem`, ts],
        );
      }

      if (cust && earnedPts > 0) {
        cust.points += earnedPts;
        await conn.execute(
          `UPDATE customers SET points_balance = ?, updated_at = ? WHERE id = ?`,
          [cust.points, ts, cust.id],
        );
        await conn.execute(
          `INSERT INTO loyalty_transactions
            (customer_id, type, points_change, balance_after, sale_id, performed_by, operation_key, created_at)
           VALUES (?, 'EARN', ?, ?, ?, ?, ?, ?)`,
          [cust.id, earnedPts, cust.points, saleId, staff[cashier], `seed-sale:${saleId}:earn`, ts],
        );
      }

      if (tag) {
        createdSales[tag] = {
          id: saleId,
          subtotal,
          payable,
          method,
          customerKey,
          earnedPts,
          redeemedPts: actualRedeem,
          items: insertedItems,
        };
      }
    }

    // 10. Seed 22 Sales across last 7 days (daysAgo: 6 -> 0, including 6 sales TODAY!)
    // Day -6
    await addSale({ daysAgo: 6, hour: 3, cashier: "aungmin", customerKey: "htet", method: "CASH", items: [{ prod: "oil", unit: "box", qty: 1 }, { prod: "eggs", unit: "tray", qty: 1 }] });
    await addSale({ daysAgo: 6, hour: 6, cashier: "hninei", customerKey: "may", method: "QR", qrRef: "KBZ-882411", items: [{ prod: "chicken", unit: "pack", qty: 2 }, { prod: "apple", unit: "pack", qty: 1 }] });
    await addSale({ daysAgo: 6, hour: 9, cashier: "sumyat", method: "CASH", items: [{ prod: "pepper", unit: "pcs", qty: 4 }, { prod: "cucumber", unit: "pcs", qty: 3 }] });

    // Day -5
    await addSale({ daysAgo: 5, hour: 4, cashier: "aungmin", customerKey: "thura", method: "QR", qrRef: "KBZ-883109", items: [{ prod: "beef", unit: "pack", qty: 2 }, { prod: "oil", unit: "btl", qty: 2 }] });
    await addSale({ daysAgo: 5, hour: 7, cashier: "owner", customerKey: "zin", method: "CASH", items: [{ prod: "dogfood", unit: "pack", qty: 2 }, { prod: "catfood", unit: "box", qty: 1 }] });

    // Day -4
    await addSale({ tag: "ret1", daysAgo: 4, hour: 3, cashier: "hninei", customerKey: "kyaw", method: "CASH", items: [{ prod: "fish", unit: "pack", qty: 2 }, { prod: "apple", unit: "pack", qty: 2 }] });
    await addSale({ daysAgo: 4, hour: 6, cashier: "sumyat", customerKey: "eimon", method: "CASH", items: [{ prod: "oil", unit: "btl", qty: 3 }, { prod: "eggs", unit: "tray", qty: 1 }] });
    await addSale({ daysAgo: 4, hour: 9, cashier: "aungmin", method: "QR", qrRef: "WAVE-441022", items: [{ prod: "chicken", unit: "pack", qty: 3 }, { prod: "pepper", unit: "pcs", qty: 4 }] }); // Pepper now 0 (Out of stock!)

    // Day -3
    await addSale({ daysAgo: 3, hour: 4, cashier: "aungmin", customerKey: "nandar", method: "CASH", items: [{ prod: "beef", unit: "pack", qty: 2 }, { prod: "fish", unit: "pack", qty: 2 }] });
    await addSale({ daysAgo: 3, hour: 8, cashier: "hninei", customerKey: "htet", method: "CASH", redeemPts: 0, items: [{ prod: "oil", unit: "box", qty: 1 }, { prod: "chicken", unit: "pack", qty: 2 }] });

    // Day -2
    await addSale({ tag: "ret2", daysAgo: 2, hour: 3, cashier: "sumyat", customerKey: "thura", method: "QR", qrRef: "KBZ-901288", items: [{ prod: "dogfood", unit: "pack", qty: 2 }, { prod: "catfood", unit: "pack", qty: 4 }] });
    await addSale({ daysAgo: 2, hour: 6, cashier: "aungmin", customerKey: "may", method: "CASH", items: [{ prod: "apple", unit: "pack", qty: 3 }, { prod: "eggs", unit: "pcs", qty: 12 }] });
    await addSale({ daysAgo: 2, hour: 9, cashier: "owner", method: "CASH", items: [{ prod: "beef", unit: "pack", qty: 2 }, { prod: "cucumber", unit: "pcs", qty: 5 }] });

    // Day -1 (Yesterday)
    await addSale({ daysAgo: 1, hour: 3, cashier: "hninei", customerKey: "htet", method: "CASH", redeemPts: 100, items: [{ prod: "oil", unit: "btl", qty: 4 }, { prod: "chicken", unit: "pack", qty: 3 }] });
    await addSale({ daysAgo: 1, hour: 6, cashier: "aungmin", customerKey: "zin", method: "QR", qrRef: "KBZ-915620", items: [{ prod: "catfood", unit: "box", qty: 1 }, { prod: "dogfood", unit: "pack", qty: 1 }] }); // Dogfood now 2 (Low stock!)
    await addSale({ daysAgo: 1, hour: 9, cashier: "sumyat", customerKey: "pyae", method: "CASH", items: [{ prod: "fish", unit: "pack", qty: 2 }, { prod: "eggs", unit: "tray", qty: 1 }] });

    // Day 0 (TODAY — 6 fresh sales so Dashboard looks rich & alive!)
    await addSale({ daysAgo: 0, hour: 2, minute: 10, cashier: "aungmin", customerKey: "kyaw", method: "CASH", items: [{ prod: "apple", unit: "pack", qty: 1 }, { prod: "eggs", unit: "pcs", qty: 10 }] });
    await addSale({ daysAgo: 0, hour: 2, minute: 45, cashier: "hninei", customerKey: "may", method: "QR", qrRef: "KBZ-928401", items: [{ prod: "oil", unit: "btl", qty: 2 }, { prod: "chicken", unit: "pack", qty: 2 }] });
    await addSale({ tag: "ret3", daysAgo: 0, hour: 3, minute: 20, cashier: "sumyat", method: "CASH", items: [{ prod: "fish", unit: "pack", qty: 2 }, { prod: "cucumber", unit: "pcs", qty: 4 }] });
    await addSale({ daysAgo: 0, hour: 4, minute: 5, cashier: "aungmin", customerKey: "nandar", method: "QR", qrRef: "WAVE-558910", items: [{ prod: "beef", unit: "pack", qty: 1 }, { prod: "apple", unit: "pcs", qty: 6 }] }); // Beef now 3 (Low stock!)
    await addSale({ daysAgo: 0, hour: 4, minute: 35, cashier: "owner", customerKey: "eimon", method: "CASH", items: [{ prod: "oil", unit: "btl", qty: 1 }, { prod: "catfood", unit: "pack", qty: 5 }] });
    await addSale({ daysAgo: 0, hour: 5, minute: 10, cashier: "hninei", method: "CASH", items: [{ prod: "chicken", unit: "pack", qty: 1 }, { prod: "eggs", unit: "tray", qty: 1 }] });

    // 11. Seed 3 Clean Returns (including 1 today!)
    let retSeq = 1;
    async function addReturn({ saleTag, daysAgo, hour, minute, staffKey, reason, itemIndex, qty, restock, qrRef = null }) {
      const sale = createdSales[saleTag];
      const si = sale.items[itemIndex];
      const ts = fmtSqlDate(utcDaysAgo(daysAgo, hour, minute));
      const retNo = `RET-202612-${String(retSeq).padStart(3, "0")}`;
      const idempKey = `seed-ret-${retSeq}`;
      retSeq++;

      const retVal = qty * si.price;
      const baseQty = qty * si.factor;
      const cust = sale.customerKey ? customers[sale.customerKey] : null;
      const remainingEligible = sale.payable - retVal;
      const targetEarned = cust ? Math.floor(remainingEligible / 1000) : 0;
      const reversePts = cust ? Math.max(0, Math.min(cust.points, sale.earnedPts - targetEarned)) : 0;

      const [rRes] = await conn.execute(
        `INSERT INTO sale_returns
          (return_no, sale_id, processed_by, approved_by, reason, total_return_value, refund_method, refund_amount, loyalty_restore_points, loyalty_restore_value, earned_points_reversed, unrecovered_points, refund_reference_no, idempotency_key, completed_at, created_at)
         VALUES (?, ?, ?, NULL, ?, ?, ?, ?, 0, 0.00, ?, 0, ?, ?, ?, ?)`,
        [
          retNo,
          sale.id,
          staff[staffKey],
          reason,
          money(retVal),
          sale.method,
          money(retVal),
          reversePts,
          sale.method === "QR" ? qrRef : null,
          idempKey,
          ts,
          ts,
        ],
      );
      const retId = rRes.insertId;

      const [riRes] = await conn.execute(
        `INSERT INTO sale_return_items
          (sale_return_id, sale_item_id, quantity, base_quantity, unit_price_snapshot, return_value, restock, reason)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [retId, si.id, qty, baseQty, money(si.price), money(retVal), restock ? 1 : 0, reason],
      );

      if (restock) {
        const prod = products[si.prodKey];
        const before = prod.stock;
        const after = before + baseQty;
        prod.stock = after;
        await conn.execute(
          `UPDATE products SET stock_quantity = ?, updated_at = ? WHERE id = ?`,
          [after, ts, prod.id],
        );
        await conn.execute(
          `INSERT INTO inventory_movements
            (product_id, movement_type, quantity_change, quantity_before, quantity_after, reference_type, reference_id, reason, performed_by, operation_key, created_at)
           VALUES (?, 'RETURN', ?, ?, ?, 'SALE_RETURN_ITEM', ?, ?, ?, ?, ?)`,
          [prod.id, baseQty, before, after, riRes.insertId, reason, staff[staffKey], `seed-ret-item:${riRes.insertId}`, ts],
        );
      }

      if (cust && reversePts > 0) {
        cust.points -= reversePts;
        await conn.execute(
          `UPDATE customers SET points_balance = ?, updated_at = ? WHERE id = ?`,
          [cust.points, ts, cust.id],
        );
        await conn.execute(
          `INSERT INTO loyalty_transactions
            (customer_id, type, points_change, balance_after, sale_return_id, performed_by, operation_key, created_at)
           VALUES (?, 'REVERSE', ?, ?, ?, ?, ?, ?)`,
          [cust.id, -reversePts, cust.points, retId, staff[staffKey], `seed-ret:${retId}:reverse`, ts],
        );
      }
    }

    await addReturn({
      saleTag: "ret1",
      daysAgo: 3,
      hour: 5,
      minute: 10,
      staffKey: "hninei",
      reason: "Customer changed mind on extra apple pack",
      itemIndex: 1,
      qty: 1,
      restock: true,
    });
    await addReturn({
      saleTag: "ret2",
      daysAgo: 1,
      hour: 7,
      minute: 20,
      staffKey: "sumyat",
      reason: "Damaged pouch seal on 2 cat food packs",
      itemIndex: 1,
      qty: 2,
      restock: false,
      qrRef: "KBZ-REF-7712",
    });
    await addReturn({
      saleTag: "ret3",
      daysAgo: 0,
      hour: 4,
      minute: 50,
      staffKey: "aungmin",
      reason: "Customer returned 1 fish pack unopened",
      itemIndex: 0,
      qty: 1,
      restock: true,
    });

    await conn.commit();
    console.log("PORTFOLIO_SEED_OK");
  } catch (err) {
    await conn.rollback();
    console.error("PORTFOLIO_SEED_FAILED:", err);
    process.exitCode = 1;
  } finally {
    conn.release();
    await pool.end();
  }
}

seedPortfolio();
