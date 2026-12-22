import bcrypt from 'bcrypt';
import pool from '../../src/config/db.ts';
import { env } from '../../src/config/env.ts';
import { createProductSchema } from '../../src/modules/products/products.schema.ts';
import { createProduct, getProductById } from '../../src/modules/products/products.service.ts';
import { createSupplierSchema } from '../../src/modules/suppliers/suppliers.schema.ts';
import { createSupplier } from '../../src/modules/suppliers/suppliers.service.ts';
import { createCustomerSchema } from '../../src/modules/customers/customers.schema.ts';
import { createCustomer } from '../../src/modules/customers/customers.service.ts';
import { createPurchseSchema } from '../../src/modules/purchases/purchases.schema.ts';
import { createPurchase } from '../../src/modules/purchases/purchases.service.ts';
import { createSaleSchema } from '../../src/modules/sales/sales.schema.ts';
import { createSale, getSaleById } from '../../src/modules/sales/sales.service.ts';
import { createReturnSchema } from '../../src/modules/returns/returns.schema.ts';
import { createReturn } from '../../src/modules/returns/returns.service.ts';

// Local fictional retail data. No existing records are overwritten.
// Each business transaction uses the application's locking, snapshots and ledgers.
const prefix = 'retail-demo-v1';
async function rows(sql, values = []) {
  return (await pool.execute(sql, values))[0];
}
async function one(sql, values = []) {
  return (await rows(sql, values))[0];
}
async function insert(sql, values) {
  const [result] = await pool.execute(sql, values);
  return String(result.insertId);
}

async function seed() {
  if (env.NODE_ENV !== 'development') throw new Error('Run only against a local development database');
  const actor = await one("SELECT id FROM users WHERE role='OWNER' AND is_active=1 ORDER BY id LIMIT 1");
  if (!actor) throw new Error('An active Owner is required');

  // A named database lock prevents two copies of this seed running together.
  const lock = await pool.getConnection();
  const [locked] = await lock.execute('SELECT GET_LOCK(?, 0) AS acquired', [prefix]);
  if (Number(locked[0].acquired) !== 1) { lock.release(); throw new Error('Seed is already running'); }
  try {
    const staff = [];
    for (const [username, name] of [['demo.su', 'Su Myat Noe'], ['demo.kyaw', 'Kyaw Zin Htet']]) {
      let user = await one('SELECT id, is_active FROM users WHERE username=?', [username]);
      if (!user) {
        const hash = await bcrypt.hash('SeloDemo123!', 12);
        const id = await insert("INSERT INTO users (name,username,password_hash,role,is_active,created_at,updated_at) VALUES (?,?,?,'CASHIER',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))", [name, username, hash]);
        user = { id, is_active: 1 };
      }
      if (!user.is_active) throw new Error('Demo cashier is inactive');
      staff.push(user.id);
    }

    const categoryIds = [];
    for (const [root, child] of [['Pantry Essentials', 'Oil & Seasonings'], ['Personal Care', 'Bath & Hygiene']]) {
      let parent = await one('SELECT id FROM categories WHERE name=? AND parent_id IS NULL AND is_active=1 ORDER BY id LIMIT 1', [root]);
      if (!parent) parent = { id: await insert('INSERT INTO categories (name,parent_id,created_at,updated_at) VALUES (?,NULL,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))', [root]) };
      let category = await one('SELECT id FROM categories WHERE name=? AND parent_id=? AND is_active=1 LIMIT 1', [child, parent.id]);
      if (!category) category = { id: await insert('INSERT INTO categories (name,parent_id,created_at,updated_at) VALUES (?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))', [child, parent.id]) };
      categoryIds.push(category.id);
    }

    const unitIds = {};
    for (const [code, name] of [['bottle','Bottle'], ['pack','Pack'], ['carton','Carton'], ['tube','Tube'], ['tin','Tin']]) {
      let unit = await one('SELECT id,is_active FROM units WHERE code=?', [code]);
      if (!unit) unit = { id: await insert('INSERT INTO units (name,code) VALUES (?,?)', [name,code]), is_active: 1 };
      if (!unit.is_active) throw new Error('Required unit is inactive: ' + code);
      unitIds[code] = unit.id;
    }

    const suppliers = [];
    for (const [name, contact, address] of [
      ['Golden Basket Wholesale', 'U Min Thein', 'Bayint Naung, Yangon'],
      ['Ayeyar Pantry Distribution', 'Daw Nilar', 'Hlaing, Yangon'],
      ['Mandalay Daily Essentials', 'U Zaw Htet', 'Chan Aye Thar Zan, Mandalay'],
      ['Shwe Thazin Personal Care', 'Daw Khin Myat', 'Tamwe, Yangon'],
      ['Green Leaf Household Supply', 'Ko Wai Yan', 'North Dagon, Yangon'],
    ]) {
      let supplier = await one('SELECT id FROM suppliers WHERE name=? AND notes=? LIMIT 1', [name,prefix]);
      if (!supplier) supplier = await createSupplier(createSupplierSchema.parse({ name, contactPerson: contact, address, notes: prefix }));
      suppliers.push(supplier.id);
    }

    const customers = [];
    for (const name of ['May Sandi', 'Aung Pyae Phyo', 'Khin Wint Wah', 'Thiri Mon', 'Nay Lin Oo', 'Ei Phyu Sin', 'Zin Mar Tun', 'Htet Myat Aung']) {
      let customer = await one('SELECT id FROM customers WHERE name=? AND notes=? LIMIT 1', [name,prefix]);
      if (!customer) customer = await createCustomer(createCustomerSchema.parse({ name, notes: prefix }));
      customers.push(customer.id);
    }

    const catalog = [
      ['OIL', 'Sunflower Cooking Oil 1L', 'bottle', 4500, 12, 0],
      ['FSH', 'Fish Sauce 700ml', 'bottle', 3800, 12, 0],
      ['NDL', 'Chicken Instant Noodles 60g', 'pack', 900, 30, 0],
      ['SHP', 'Daily Care Shampoo 400ml', 'bottle', 6500, 12, 1],
      ['TTH', 'Fresh Mint Toothpaste 120g', 'tube', 4200, 24, 1],
      ['TSU', 'Facial Tissue 200 Sheets', 'pack', 2800, 24, 1],
      ['DTG', 'Laundry Detergent 500g', 'pack', 5200, 12, 1],
      ['MLK', 'Sweetened Condensed Milk 390g', 'tin', 3500, 24, 0],
    ];
    const products = [];
    for (const [code,name,base,price,factor,category] of catalog) {
      const sku = 'RETAIL-' + code + '-001';
      let product = await one('SELECT id FROM products WHERE sku=?', [sku]);
      if (!product) product = await createProduct(createProductSchema.parse({
        sku, name, categoryId: categoryIds[category], baseUnitId: unitIds[base], minStockLevel: 12,
        units: [
          { unitId: unitIds[base], conversionFactor: 1, sellingPrice: price.toFixed(2), barcode: sku + '-SINGLE' },
          { unitId: unitIds.carton, conversionFactor: factor, sellingPrice: (price * factor * 0.95).toFixed(2), barcode: sku + '-CARTON' },
        ],
      }));
      products.push(await getProductById(product.id, 'OWNER'));
    }

    for (let i=0; i<12; i++) {
      const index = i % 8, product = products[index];
      const unit = product.units.find(unit => unit.conversionFactor === 1);
      await createPurchase(createPurchseSchema.parse({
        supplierId: suppliers[i % suppliers.length], notes: 'Local retail demonstration receiving',
        idempotencyKey: prefix + ':purchase:' + i,
        items: [{ productUnitId: unit.id, quantity: index === 6 ? 8 : index === 7 ? 5 : 150, unitCost: (catalog[index][3] * 0.7).toFixed(2) }],
      }), actor.id);
    }

    const sales = [];
    for (let i=0; i<24; i++) {
      const indexes = i === 0 ? [0,3] : i === 22 ? [6] : i === 23 ? [7] : [i%6,(i+1)%6,(i+2)%6];
      const items = indexes.map(index => ({
        productUnitId: products[index].units.find(unit => unit.conversionFactor === 1).id,
        quantity: i === 0 ? 30 : i === 22 ? 6 : i === 23 ? 5 : 2 + (i%4),
      }));
      const result = await createSale(createSaleSchema.parse({
        idempotencyKey: prefix + ':sale:' + i,
        customerId: i === 1 ? customers[0] : i%4 === 3 ? null : customers[i%8],
        loyaltyRedeemedPoints: i === 1 ? 100 : 0,
        items,
        payment: i%2 === 0 ? { method:'CASH', tenderedAmount:'500000.00' }
          : { method:'QR', manuallyConfirmed:true, referenceNo:'DEMO-TRANSFER-' + String(i+1).padStart(3,'0') },
      }), staff[i%2]);
      sales.push(result.sale.id);
    }

    for (const [i, full, restock, reason] of [
      [0,false,true,'Customer selected the wrong size'],
      [1,true,true,'Duplicate household purchase'],
      [2,false,true,'Customer changed item preference'],
      [3,false,false,'Packaging damaged; not suitable for resale'],
      [22,true,false,'Detergent packaging leaked'],
    ]) {
      // Skip completed returns so reruns never request a second partial return.
      const key = prefix + ':return:' + i;
      if (await one('SELECT id FROM sale_returns WHERE idempotency_key=?', [key])) continue;
      const sale = await getSaleById(sales[i], 'OWNER');
      const selected = full ? sale.items : [sale.items[0]];
      await createReturn(createReturnSchema.parse({
        idempotencyKey:key, saleId:sale.id, reason,
        expectedRefundAmount:full ? sale.totalPayable : selected[0].unitPrice,
        qrRefundConfirmed:sale.payment?.method === 'QR',
        refundReferenceNo:sale.payment?.method === 'QR' ? 'DEMO-REFUND-' + i : null,
        items:selected.map(item => ({ saleItemId:item.id, quantity:full ? item.quantity : 1, restock, reason })),
      }), { id:actor.id, role:'OWNER' });
    }
    console.log(JSON.stringify({ message:'Retail scenarios seeded', products:products.length, purchases:12, sales:sales.length, returns:5 }));
  } finally {
    await lock.execute('SELECT RELEASE_LOCK(?)', [prefix]);
    lock.release();
  }
}

seed().catch(error => { console.error(error.message); process.exitCode=1; }).finally(() => pool.end());
