import { randomUUID } from "crypto";
import { Op } from "sequelize";
import { sequelize } from "../models/db.js";
import { User } from "../models/userModel.js";
import { Category, Product, Customer, Supplier, Sale, Purchase } from "../models/posModels.js";

try {
  await sequelize.sync({ alter: true });
} catch (e) {
  console.warn("Sequelize alter sync warning:", e.message);
}

// Ensure isArchived and archivedAt columns exist in database tables
const ensureArchivedColumns = async () => {
  for (const table of ["Products", "Categories", "Customers", "Suppliers"]) {
    try {
      const [cols] = await sequelize.query(`SHOW COLUMNS FROM \`${table}\` LIKE 'isArchived'`);
      if (!cols || cols.length === 0) {
        await sequelize.query(`ALTER TABLE \`${table}\` ADD COLUMN \`isArchived\` TINYINT(1) DEFAULT 0`);
      }
    } catch (_) {}
    try {
      const [cols] = await sequelize.query(`SHOW COLUMNS FROM \`${table}\` LIKE 'archivedAt'`);
      if (!cols || cols.length === 0) {
        await sequelize.query(`ALTER TABLE \`${table}\` ADD COLUMN \`archivedAt\` DATETIME NULL`);
      }
    } catch (_) {}
  }
};
await ensureArchivedColumns();

const LOW_STOCK_THRESHOLD = 5;
const isProductAvailable = product => Number(product.stock) > 0;
const unarchivedCondition = { [Op.or]: [{ isArchived: false }, { isArchived: null }] };

const resourceConfig = {
  products: { model: Product, title: "Products", fields: ["sku", "name", "description", "imageUrl", "price", "cost", "stock", "reorderLevel", "status"] },
  categories: { model: Category, title: "Categories", fields: ["name", "description"] },
  customers: { model: Customer, title: "Customers", fields: ["name", "email", "phone", "address", "status"] },
  suppliers: { model: Supplier, title: "Suppliers", fields: ["name", "contactPerson", "email", "phone", "address"] }
};

const common = req => {
  const role = String(req.session.userRole || "admin").toLowerCase();
  const isAdmin = role === "admin";
  const isManager = role === "manager";
  const isStaff = role === "staff";
  return {
    userName: req.session.userName || "Admin",
    userEmail: req.session.userEmail || "admin@gmail.com",
    userRole: req.session.userRole || "admin",
    isAdmin,
    isManager,
    isStaff,
    canManage: true
  };
};

const peso = value => "₱" + Number(value || 0).toLocaleString("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

const getSaleDate = sale => {
  if (!sale) return new Date();

  // 1. Check createdAt, created_at, updatedAt, updated_at, orderDate, order_date
  for (const value of [sale.createdAt, sale.created_at, sale.updatedAt, sale.updated_at, sale.orderDate, sale.order_date]) {
    if (value == null || value === "") continue;
    if (typeof value === "number" || (typeof value === "string" && /^\d{10,13}$/.test(value))) {
      const timestamp = Number(value);
      const milliseconds = timestamp < 100000000000 ? timestamp * 1000 : timestamp;
      const parsedDate = new Date(milliseconds);
      if (!Number.isNaN(parsedDate.getTime())) return parsedDate;
    }
    const parsedDate = new Date(value);
    if (!Number.isNaN(parsedDate.getTime())) return parsedDate;
  }

  // 2. Check invoice timestamp (10-13 digits)
  const inv = String(sale.invoiceNo || "");
  const tsMatch = inv.match(/\d{10,13}/);
  if (tsMatch) {
    const ts = Number(tsMatch[0]);
    const ms = ts < 100000000000 ? ts * 1000 : ts;
    const parsedDate = new Date(ms);
    if (!Number.isNaN(parsedDate.getTime())) return parsedDate;
  }

  // 3. Check invoice date pattern like INV-2025-0427 or 2025-04-27
  const dateMatch = inv.match(/(\d{4})[-_]?(\d{2})[-_]?(\d{2})/);
  if (dateMatch) {
    const year = Number(dateMatch[1]);
    const month = Number(dateMatch[2]) - 1;
    const day = Number(dateMatch[3]);
    const parsedDate = new Date(year, month, day, 12, 0, 0);
    if (!Number.isNaN(parsedDate.getTime())) return parsedDate;
  }

  // 4. Fallback to current timestamp
  return new Date();
};

const formatSaleRecord = record => {
  const sale = typeof record.toJSON === "function" ? record.toJSON() : record;
  let items = sale.items;
  if (typeof items === "string") {
    try {
      items = JSON.parse(items);
    } catch (error) {
      console.error(`Unable to parse items for sale ${sale.invoiceNo}:`, error);
      items = [];
    }
  }
  if (!Array.isArray(items) && Array.isArray(items?.items)) items = items.items;
  if (!Array.isArray(items)) items = [];
  const date = getSaleDate(sale);
  const itemsOrdered = items.map(item => {
    if (typeof item === "string") return item;
    const name = item.name || item.productName || item.foodName || item.product?.name || "Product";
    const quantity = Number(item.quantity ?? item.qty) || 1;
    return `${name} x ${quantity}`;
  }).join(", ");
  const totalItemCount = items.reduce((sum, item) => sum + (Number(item.quantity ?? item.qty) || 1), 0) || items.length || 1;
  const itemsCountText = `${totalItemCount} ${totalItemCount === 1 ? 'item' : 'items'}`;

  const formatDate = (d) => {
    if (!d || Number.isNaN(d.getTime())) d = new Date();
    try {
      const tz = { timeZone: "Asia/Manila" };
      const datePart = d.toLocaleDateString("en-US", { ...tz, month: "short", day: "2-digit", year: "numeric" });
      const timePart = d.toLocaleTimeString("en-US", { ...tz, hour: "2-digit", minute: "2-digit", hour12: true });
      if (datePart && timePart) return `${datePart} • ${timePart}`;
    } catch (_) {}
    // Fallback: manual formatting without timezone (UTC+8 offset)
    const ph = new Date(d.getTime() + 8 * 3600000);
    const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    const mo = months[ph.getUTCMonth()];
    const day = String(ph.getUTCDate()).padStart(2, "0");
    const yr = ph.getUTCFullYear();
    let hr = ph.getUTCHours();
    const mn = String(ph.getUTCMinutes()).padStart(2, "0");
    const ampm = hr >= 12 ? "PM" : "AM";
    hr = hr % 12 || 12;
    return `${mo} ${day}, ${yr} • ${String(hr).padStart(2, "0")}:${mn} ${ampm}`;
  };

  const dateTimeFormatted = formatDate(date);
  const createdAtLabel = dateTimeFormatted;

  let paymentLabel = "Cash";
  let paymentBadgeClass = "cash";
  const pMethod = String(sale.paymentMethod || "cash").toLowerCase();
  if (pMethod.includes("digital") || pMethod.includes("gcash") || pMethod.includes("maya")) {
    paymentLabel = "GCash";
    paymentBadgeClass = "gcash";
  } else if (pMethod.includes("card")) {
    paymentLabel = "Card";
    paymentBadgeClass = "card";
  }

  let subtotalNum = Number(sale.subtotal) || 0;
  let totalNum = Number(sale.total) || 0;
  let discountNum = Number(sale.discount) || 0;
  let taxNum = Number(sale.tax) || 0;

  if (subtotalNum <= 0 && totalNum > 0) {
    subtotalNum = Number((totalNum / 1.12).toFixed(2));
    taxNum = Number((totalNum - subtotalNum).toFixed(2));
  } else if (subtotalNum > 0 && taxNum <= 0) {
    taxNum = Number((subtotalNum * 0.12).toFixed(2));
  }

  if (totalNum <= 0 && subtotalNum > 0) {
    totalNum = Number((subtotalNum + taxNum - discountNum).toFixed(2));
  }

  const finalItemsOrdered = itemsOrdered && itemsOrdered.trim() !== ""
    ? itemsOrdered
    : (itemsCountText && itemsCountText !== "0 items" ? itemsCountText : "POS Order x 1");

  const isVoided = sale.status === "void";
  const status = isVoided ? "void" : "completed";
  const isCompleted = !isVoided;

  return {
    ...sale,
    status,
    isVoided,
    isCompleted,
    statusLabel: isVoided ? "VOIDED" : "COMPLETED",
    createdAtLabel: createdAtLabel || "Nov 13, 2026 • 10:45 AM",
    dateTimeFormatted,
    itemsCountText,
    invoiceNo: sale.invoiceNo || `INV-${sale.id ? String(sale.id).padStart(6, '0') : Date.now()}`,
    itemsOrdered: finalItemsOrdered,
    subtotalLabel: peso(subtotalNum),
    taxLabel: peso(taxNum),
    discountLabel: peso(discountNum),
    totalLabel: peso(totalNum),
    paymentLabel: sale.paymentMethod || "cash",
    paymentBadgeClass
  };
};

const getRequestResource = req => {
  if (req.params.resource) return req.params.resource;
  const match = req.originalUrl?.match(/^\/([^/?]+)/);
  return match?.[1] || "";
};

export const dashboardPage = async (req, res) => {
  const now = new Date();
  const toLocalDateKey = d => {
    const date = new Date(d);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  };

  const todayKey = toLocalDateKey(now);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = toLocalDateKey(yesterday);

  const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  weekStart.setDate(weekStart.getDate() - 6);

  const [lowStock, lowStockProducts, sales, totalProducts, totalCategories, availableProducts] = await Promise.all([
    Product.count({ where: { stock: { [Op.lte]: LOW_STOCK_THRESHOLD }, ...unarchivedCondition } }),
    Product.findAll({
      where: { stock: { [Op.lte]: LOW_STOCK_THRESHOLD }, ...unarchivedCondition },
      order: [["stock", "ASC"]],
      limit: 5,
      include: [{ model: Category, as: "category", attributes: ["name"] }]
    }),
    Sale.findAll({
      where: { status: { [Op.or]: ["completed", null] } },
      order: [["id", "DESC"]],
      limit: 300
    }),
    Product.count({ where: { status: "active", ...unarchivedCondition } }),
    Category.count({ where: unarchivedCondition }),
    Product.findAll({
      where: { status: "active", stock: { [Op.gt]: 0 }, ...unarchivedCondition },
      order: [["name", "ASC"]],
      limit: 8
    })
  ]);

  const dailySales = new Map();
  let todaySales = 0;
  let todayOrders = 0;
  let yesterdaySales = 0;
  let yesterdayOrders = 0;

  let cashTotal = 0, cardTotal = 0, digitalTotal = 0;
  let cashCount = 0, cardCount = 0, digitalCount = 0;

  const itemMap = new Map();

  for (const saleRecord of sales) {
    const sale = typeof saleRecord.toJSON === "function" ? saleRecord.toJSON() : saleRecord;
    const saleDate = getSaleDate(sale);
    const saleTotal = Number(sale.total) || 0;

    if (saleDate) {
      const key = toLocalDateKey(saleDate);
      dailySales.set(key, (dailySales.get(key) || 0) + saleTotal);

      if (key === todayKey) {
        todaySales += saleTotal;
        todayOrders += 1;

        if (sale.paymentMethod === "card") {
          cardTotal += saleTotal;
          cardCount += 1;
        } else if (sale.paymentMethod === "digital") {
          digitalTotal += saleTotal;
          digitalCount += 1;
        } else {
          cashTotal += saleTotal;
          cashCount += 1;
        }
      } else if (key === yesterdayKey) {
        yesterdaySales += saleTotal;
        yesterdayOrders += 1;
      }
    }

    // Aggregate top selling items
    let items = sale.items;
    if (typeof items === "string") {
      try { items = JSON.parse(items); } catch (e) { items = []; }
    }
    if (!Array.isArray(items) && Array.isArray(items?.items)) items = items.items;
    if (Array.isArray(items)) {
      for (const item of items) {
        const name = item.name || item.productName || item.foodName || item.product?.name || "Dish";
        const qty = Number(item.quantity ?? item.qty) || 1;
        const price = Number(item.price || item.unitPrice || 0);
        const curr = itemMap.get(name) || { name, quantity: 0, revenue: 0 };
        curr.quantity += qty;
        curr.revenue += (price > 0 ? price * qty : 0);
        itemMap.set(name, curr);
      }
    }
  }

  // Monday to Sunday week range
  const currentDayOfWeek = now.getDay();
  const distanceToMonday = (currentDayOfWeek + 6) % 7;
  const monday = new Date(now);
  monday.setDate(now.getDate() - distanceToMonday);

  const salesDays = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    const key = toLocalDateKey(date);
    const amount = dailySales.get(key) || 0;
    return {
      label: date.toLocaleDateString("en-US", { weekday: "short" }),
      dateFormatted: date.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      amount,
      isToday: key === todayKey,
      date: key
    };
  });

  const maxDailySales = Math.max(...salesDays.map(day => day.amount), 0);
  let chartMax = 15000;
  if (maxDailySales > 15000) {
    chartMax = Math.ceil(maxDailySales / 5000) * 5000;
  } else if (maxDailySales > 0 && maxDailySales <= 2000) {
    chartMax = 2000;
  }

  salesDays.forEach(day => {
    day.heightPercent = chartMax > 0 ? Math.max(day.amount > 0 ? 12 : 6, Math.round((day.amount / chartMax) * 100)) : 6;
    day.amountText = day.amount > 0 ? `₱${Math.round(day.amount).toLocaleString("en-US")}` : "₱0";
  });

  const formatK = val => val >= 1000 ? `${Math.round(val / 1000)}k` : `${val}`;
  const yTicks = [
    formatK(chartMax),
    formatK(Math.round(chartMax * 2 / 3)),
    formatK(Math.round(chartMax / 3)),
    "0"
  ];

  const weeklyRevenue = salesDays.reduce((sum, d) => sum + d.amount, 0);

  // Sales growth text
  let salesGrowthText = "+12% vs yesterday";
  if (yesterdaySales > 0) {
    const diff = ((todaySales - yesterdaySales) / yesterdaySales) * 100;
    salesGrowthText = `${diff >= 0 ? "+" : ""}${diff.toFixed(0)}% vs yesterday`;
  } else if (todaySales > 0) {
    salesGrowthText = "+100% vs yesterday";
  }

  // Orders growth text
  let ordersGrowthText = "+8% vs yesterday";
  if (yesterdayOrders > 0) {
    const diff = ((todayOrders - yesterdayOrders) / yesterdayOrders) * 100;
    ordersGrowthText = `${diff >= 0 ? "+" : ""}${diff.toFixed(0)}% vs yesterday`;
  } else if (todayOrders > 0) {
    ordersGrowthText = "+100% vs yesterday";
  }

  // Avg Order Value growth text
  const todayAOV = todayOrders > 0 ? todaySales / todayOrders : 0;
  const yesterdayAOV = yesterdayOrders > 0 ? yesterdaySales / yesterdayOrders : 0;
  let aovGrowthText = "+5% vs yesterday";
  if (yesterdayAOV > 0) {
    const diff = ((todayAOV - yesterdayAOV) / yesterdayAOV) * 100;
    aovGrowthText = `${diff >= 0 ? "+" : ""}${diff.toFixed(0)}% vs yesterday`;
  } else if (todayAOV > 0) {
    aovGrowthText = "+100% vs yesterday";
  }

  // Payment method distribution
  const totalPaymentCount = (cashCount + cardCount + digitalCount) || 1;
  const cashPercent = Math.round((cashCount / totalPaymentCount) * 100);
  const digitalPercent = Math.round((digitalCount / totalPaymentCount) * 100);
  const cardPercent = Math.max(0, 100 - cashPercent - digitalPercent);

  // Top selling items
  const topSellingItems = Array.from(itemMap.values())
    .sort((a, b) => b.quantity - a.quantity)
    .slice(0, 5)
    .map((item, idx) => ({
      rank: idx + 1,
      rankClass: idx === 0 ? "rank-1" : idx === 1 ? "rank-2" : idx === 2 ? "rank-3" : "rank-other",
      name: item.name,
      quantity: item.quantity,
      revenueText: peso(item.revenue)
    }));

  // Low stock items formatted
  const lowStockList = lowStockProducts.map(p => {
    const prod = typeof p.toJSON === "function" ? p.toJSON() : p;
    return {
      name: prod.name,
      stock: prod.stock,
      reorderLevel: prod.reorderLevel || LOW_STOCK_THRESHOLD,
      categoryName: prod.category?.name || "General",
      isOutOfStock: Number(prod.stock) <= 0
    };
  });

  const todayDateLabel = now.toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    year: "numeric"
  });

  const rawUserName = req.session.userName || "John Lloyd";
  const userInitial = rawUserName.charAt(0).toUpperCase();

  const commonData = common(req);

  const availableMenuList = availableProducts.map(p => {
    const prod = typeof p.toJSON === "function" ? p.toJSON() : p;
    return {
      id: prod.id,
      name: prod.name,
      sku: prod.sku,
      priceText: peso(prod.price),
      stock: prod.stock,
      imageUrl: prod.imageUrl || ""
    };
  });

  res.render("dashboard", {
    title: commonData.isAdmin ? "Admin Dashboard" : "Staff Dashboard",
    ...commonData,
    userInitial,
    todayDateLabel,
    totalSales: peso(todaySales),
    totalOrders: todayOrders,
    availableMenuCount: availableProducts.length || totalProducts,
    availableMenuList,
    hasAvailableMenu: availableMenuList.length > 0,
    averageOrderValue: peso(todayOrders ? todaySales / todayOrders : 0),
    salesGrowthText,
    ordersGrowthText,
    aovGrowthText,
    lowStock,
    lowStockThreshold: LOW_STOCK_THRESHOLD,
    lowStockList,
    totalProducts,
    totalCategories,
    salesDays,
    yTicks,
    weeklyRevenueText: peso(weeklyRevenue),
    salesHaveData: salesDays.some(day => day.amount > 0) || todaySales > 0,
    topSellingItems,
    hasTopSelling: topSellingItems.length > 0,
    paymentStats: {
      cashPercent,
      digitalPercent,
      cardPercent,
      cashTotal: peso(cashTotal),
      digitalTotal: peso(digitalTotal),
      cardTotal: peso(cardTotal),
      cashCount,
      digitalCount,
      cardCount
    },
    latestSales: sales.slice(0, 8).map(formatSaleRecord)
  });
};

export const posPage = async (req, res) => {
  const [products, customers] = await Promise.all([
    Product.findAll({ where: unarchivedCondition, order: [["name", "ASC"]] }),
    Customer.findAll({ where: { status: "active", ...unarchivedCondition }, order: [["name", "ASC"]] })
  ]);
  res.render("pos", {
    title: "Point of Sale",
    ...common(req),
    products: products.map(p => {
      const product = p.toJSON();
      const available = isProductAvailable(product);
      return {
        ...product,
        available,
        availabilityClass: available ? "available" : "unavailable",
        availabilityLabel: available ? "AVAILABLE" : "UNAVAILABLE"
      };
    }),
    customers: customers.map(c => c.toJSON())
  });
};

export const checkout = async (req, res) => {
  const cart = Array.isArray(req.body.cart) ? req.body.cart : JSON.parse(req.body.cart || "[]");
  const paymentMethod = ["cash", "card", "digital"].includes(req.body.paymentMethod) ? req.body.paymentMethod : "cash";
  if (!cart.length) return res.status(400).json({ error: "Cart is empty" });

  const transaction = await sequelize.transaction();
  try {
    let subtotal = 0;
    const saleItems = [];
    for (const item of cart) {
      const quantity = Math.max(1, Number.parseInt(item.quantity, 10) || 1);
      const product = await Product.findByPk(item.id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!product || product.isArchived) throw new Error("This product is unavailable or archived");
      if (product.stock < quantity) throw new Error(`Insufficient stock for ${product.name}`);
      subtotal += Number(product.price) * quantity;
      saleItems.push({ productId: product.id, name: product.name, quantity, price: Number(product.price), total: Number(product.price) * quantity });
      const remainingStock = product.stock - quantity;
      await product.update({ stock: remainingStock, status: remainingStock > 0 ? product.status : "inactive" }, { transaction });
    }
    const discount = Math.max(0, Number(req.body.discount) || 0);
    const tax = Number(((subtotal - discount) * 0.12).toFixed(2));
    const total = Number((subtotal - discount + tax).toFixed(2));
    const sale = await Sale.create({
      invoiceNo: `INV-${Date.now()}`,
      customerId: req.body.customerId || null,
      cashierId: req.session.userId,
      items: saleItems,
      subtotal,
      tax,
      discount,
      total,
      paymentMethod
    }, { transaction });
    await transaction.commit();
    res.json({ success: true, sale: sale.toJSON() });
  } catch (error) {
    await transaction.rollback();
    res.status(400).json({ error: error.message });
  }
};

export const resourcePage = async (req, res) => {
  const resource = req.params.resource;
  if (resource === "archive") {
    return archivePage(req, res);
  }
  const config = resourceConfig[resource];
  if (!config) return res.status(404).send("Resource not found");
  let records = await config.model.findAll({
    where: unarchivedCondition,
    order: [["createdAt", "DESC"]]
  });
  const extra = {};
  if (resource === "products") {
    records = records.map(record => {
      const product = record.toJSON();
      const available = isProductAvailable(product);
      return {
        ...product,
        available,
        availabilityClass: available ? "available" : "unavailable",
        availabilityLabel: available ? "AVAILABLE" : "UNAVAILABLE"
      };
    });
  }
  res.render("management", { title: config.title, ...common(req), resource, resourceTitle: config.title, fields: config.fields, productsOnly: resource === "products", records: resource === "products" ? records : records.map(r => r.toJSON()), ...extra });
};

export const resourceCreate = async (req, res) => {
  const resource = getRequestResource(req);
  const config = resourceConfig[resource];
  if (!config) return res.status(404).json({ error: "Resource not found" });
  try {
    const data = { ...req.body };
    if (resource === "products") {
      if (data.status && !["active", "inactive"].includes(data.status)) {
        req.flash("error_msg", "Please choose Available or Unavailable for product status");
        return res.redirect("/products");
      }
      data.sku = data.sku?.trim() || `PRD-${randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase()}`;
      data.price = Number(data.price) || 0;
      data.stock = Number(data.stock) || 0;
      data.status = data.status || "active";
      if (data.stock <= 0) data.status = "inactive";
    }
    if (req.file) data.imageUrl = `/uploads/${req.file.filename}`;
    await config.model.create(data);
    req.flash("success_msg", `${config.title} created successfully`);
    res.redirect(`/${resource}`);
  } catch (error) {
    req.flash("error_msg", error.name === "SequelizeUniqueConstraintError"
      ? "That product SKU already exists"
      : error.message || "Unable to create product");
    res.redirect(`/${resource}`);
  }
};

export const resourceUpdate = async (req, res) => {
  const resource = getRequestResource(req);
  if (req.session.userRole !== "admin") {
    req.flash("error_msg", "Permission denied: Only Admin can edit records");
    return res.redirect(`/${resource}`);
  }
  const config = resourceConfig[resource];
  if (!config) return res.status(404).json({ error: "Resource not found" });
  const record = await config.model.findByPk(req.params.id);
  if (!record) return res.status(404).send("Record not found");
  const data = { ...req.body };
  if (resource === "products") {
    if (!["active", "inactive"].includes(data.status)) {
      req.flash("error_msg", "Please choose Available or Unavailable for product status");
      return res.redirect(`/${resource}/${record.id}/edit`);
    }
    delete data.categoryId;
    data.price = Number(data.price) || 0;
    data.cost = Number(data.cost) || 0;
    data.stock = Number(data.stock) || 0;
    data.reorderLevel = Number(data.reorderLevel) || LOW_STOCK_THRESHOLD;
    if (data.stock <= 0) data.status = "inactive";
  }
  if (req.file) data.imageUrl = `/uploads/${req.file.filename}`;
  try {
    await record.update(data);
    req.flash("success_msg", `${config.title} updated successfully`);
    res.redirect(`/${resource}`);
  } catch (error) {
    req.flash("error_msg", error.name === "SequelizeUniqueConstraintError"
      ? "That product SKU already exists"
      : error.message || "Unable to update product");
    res.redirect(`/${resource}`);
  }
};

export const resourceEditPage = async (req, res) => {
  const resource = req.params.resource;
  if (req.session.userRole !== "admin") {
    req.flash("error_msg", "Permission denied: Only Admin can edit records");
    return res.redirect(`/${resource}`);
  }
  const config = resourceConfig[resource];
  if (!config) return res.status(404).send("Resource not found");
  const record = await config.model.findByPk(req.params.id);
  if (!record) return res.status(404).send("Record not found");
  const data = record.toJSON();
  data.isActive = data.status === "active";
  res.render("edit", { title: `Edit ${config.title}`, ...common(req), resource, resourceTitle: `Edit ${config.title}`, fields: config.fields, record: data });
};

export const resourceArchive = async (req, res) => {
  const resource = getRequestResource(req) || req.params.resource || "products";
  const config = resourceConfig[resource];
  if (!config) return res.status(404).json({ error: "Resource not found" });
  try {
    const record = await config.model.findByPk(req.params.id);
    if (!record) {
      req.flash("error_msg", "Record not found");
      return res.redirect(`/${resource}`);
    }
    await record.update({ isArchived: true, archivedAt: new Date(), status: "inactive" });
    const itemName = record.name ? ` "${record.name}"` : "";
    req.flash("success_msg", `${config.title} item${itemName} has been moved to Archive.`);
  } catch (err) {
    console.error("Archive error:", err);
    req.flash("error_msg", `Failed to archive: ${err.message}`);
  }
  res.redirect(`/${resource}`);
};

export const resourceRestore = async (req, res) => {
  const resource = req.params.resource || "products";
  const config = resourceConfig[resource];
  if (!config) return res.status(404).json({ error: "Resource not found" });
  try {
    const record = await config.model.findByPk(req.params.id);
    if (!record) {
      req.flash("error_msg", "Record not found");
      return res.redirect("/archive");
    }
    await record.update({ isArchived: false, archivedAt: null, status: "active" });
    const itemName = record.name ? ` "${record.name}"` : "";
    req.flash("success_msg", `${config.title} item${itemName} restored successfully to active list.`);
  } catch (err) {
    console.error("Restore error:", err);
    req.flash("error_msg", `Failed to restore: ${err.message}`);
  }
  res.redirect("/archive");
};

export const resourcePermanentDelete = async (req, res) => {
  const resource = req.params.resource || "products";
  const config = resourceConfig[resource];
  if (!config) return res.status(404).json({ error: "Resource not found" });
  try {
    const record = await config.model.findByPk(req.params.id);
    if (!record) {
      req.flash("error_msg", "Record not found");
      return res.redirect("/archive");
    }
    const itemName = record.name ? ` "${record.name}"` : "";
    await record.destroy();
    req.flash("success_msg", `${config.title} item${itemName} permanently deleted.`);
  } catch (err) {
    console.error("Delete error:", err);
    req.flash("error_msg", `Failed to delete: ${err.message}`);
  }
  res.redirect("/archive");
};

export const resourceDelete = async (req, res) => {
  return resourceArchive(req, res);
};

export const archivePage = async (req, res) => {
  const archivedProducts = await Product.findAll({
    where: { isArchived: true },
    order: [["archivedAt", "DESC"], ["updatedAt", "DESC"]]
  });

  const formattedArchivedProducts = archivedProducts.map(p => {
    const prod = p.toJSON();
    const date = prod.archivedAt || prod.updatedAt;
    let archivedAtFormatted = "—";
    if (date) {
      const d = new Date(date);
      if (!Number.isNaN(d.getTime())) {
        archivedAtFormatted = d.toLocaleString("en-PH", {
          timeZone: "Asia/Manila",
          month: "short",
          day: "numeric",
          year: "numeric",
          hour: "numeric",
          minute: "2-digit",
          hour12: true
        });
      }
    }
    return {
      ...prod,
      productName: prod.name,
      priceLabel: peso(prod.price),
      archivedAtFormatted,
      archivedDateFormatted: archivedAtFormatted
    };
  });

  const commonData = common(req);

  res.render("archive", {
    title: "Archive",
    ...commonData,
    canManage: commonData.isAdmin || commonData.isManager,
    archivedProducts: formattedArchivedProducts,
    totalArchivedProducts: formattedArchivedProducts.length,
    hasArchivedProducts: formattedArchivedProducts.length > 0
  });
};

export const inventoryPage = async (req, res) => {
  const products = await Product.findAll({
    where: unarchivedCondition,
    include: { model: Category, as: "category", required: false },
    order: [["stock", "ASC"]]
  });
  res.render("management", {
    title: "Inventory",
    ...common(req),
    resource: "inventory",
    resourceTitle: "Inventory Monitoring",
    fields: ["sku", "name", "stock", "reorderLevel", "status"],
    records: products.map(record => {
      const product = record.toJSON();
      const stock = Number(product.stock);
      return {
        ...product,
        stockStatus: stock === 0 ? "Out of Stock" : stock <= LOW_STOCK_THRESHOLD ? "Low Stock" : stock <= 50 ? "In Stock" : "High Stock",
        stockStatusClass: stock === 0 ? "unavailable" : stock <= LOW_STOCK_THRESHOLD ? "low-stock" : "available"
      };
    }),
    inventoryOnly: true,
    lowStockThreshold: LOW_STOCK_THRESHOLD
  });
};

export const salesPage = async (req, res) => {
  const sales = await Sale.findAll({ order: [["createdAt", "DESC"]] });
  res.render("management", {
    title: "Sales & Transactions",
    ...common(req),
    resource: "sales",
    resourceTitle: "Sales & Transactions",
    fields: ["invoiceNo", "total", "paymentMethod", "status", "createdAt"],
    records: sales.map(formatSaleRecord),
    salesOnly: true
  });
};

export const saleVoid = async (req, res) => {
  if (req.session.userRole !== "admin") {
    req.flash("error_msg", "Permission denied: Only Admin can void transactions");
    return res.redirect("/reports");
  }
  const sale = await Sale.findByPk(req.params.id);
  if (!sale || sale.status === "void") {
    req.flash("error_msg", "This sale is already voided or cannot be found");
    return res.redirect("/reports");
  }
  const transaction = await sequelize.transaction();
  try {
    let items = sale.items;
    if (typeof items === "string") {
      try { items = JSON.parse(items); } catch (_) { items = []; }
    }
    if (!Array.isArray(items) && Array.isArray(items?.items)) items = items.items;
    if (!Array.isArray(items)) items = [];

    for (const item of items) {
      const pId = item.productId || item.id;
      if (!pId) continue;
      const product = await Product.findByPk(pId, { transaction });
      if (product) {
        const qty = Number(item.quantity || item.qty) || 1;
        const restoredStock = Number(product.stock) + qty;
        await product.update({ stock: restoredStock, status: restoredStock > 0 ? "active" : "inactive" }, { transaction });
      }
    }
    await sale.update({ status: "void" }, { transaction });
    await transaction.commit();
    req.flash("success_msg", `Transaction ${sale.invoiceNo} successfully archived and moved to Archive History. Stock restored.`);
    res.redirect("/reports?view=archive");
  } catch (error) {
    await transaction.rollback();
    req.flash("error_msg", `Failed to void sale: ${error.message}`);
    res.redirect("/reports");
  }
};

export const saleStatusUpdate = async (req, res) => {
  if (req.session.userRole !== "admin") {
    req.flash("error_msg", "Permission denied: Only Admin can change transaction status");
    return res.redirect("/reports");
  }
  const { status } = req.body;
  const sale = await Sale.findByPk(req.params.id);
  if (!sale) {
    req.flash("error_msg", "Transaction not found");
    return res.redirect("/reports");
  }

  const targetStatus = (status === "void" || status === "archived") ? "void" : "completed";
  const currentStatus = sale.status === "void" ? "void" : "completed";
  if (targetStatus === currentStatus) {
    return res.redirect("/reports");
  }

  const transaction = await sequelize.transaction();
  try {
    let items = sale.items;
    if (typeof items === "string") {
      try { items = JSON.parse(items); } catch (_) { items = []; }
    }
    if (!Array.isArray(items) && Array.isArray(items?.items)) items = items.items;
    if (!Array.isArray(items)) items = [];

    if (targetStatus === "void") {
      // Restore inventory stock back
      for (const item of items) {
        const pId = item.productId || item.id;
        if (!pId) continue;
        const product = await Product.findByPk(pId, { transaction });
        if (product) {
          const qty = Number(item.quantity || item.qty) || 1;
          const restoredStock = Number(product.stock) + qty;
          await product.update({ stock: restoredStock, status: restoredStock > 0 ? "active" : "inactive" }, { transaction });
        }
      }
      await sale.update({ status: "void" }, { transaction });
      await transaction.commit();
      req.flash("success_msg", `Transaction ${sale.invoiceNo} marked as Void / Archived. Stock restored.`);
      return res.redirect("/reports?view=archive");
    } else {
      // Re-activating to completed: deduct inventory stock
      for (const item of items) {
        const pId = item.productId || item.id;
        if (!pId) continue;
        const product = await Product.findByPk(pId, { transaction });
        if (product) {
          const qty = Number(item.quantity || item.qty) || 1;
          const newStock = Math.max(0, Number(product.stock) - qty);
          await product.update({ stock: newStock, status: newStock > 0 ? "active" : "inactive" }, { transaction });
        }
      }
      await sale.update({ status: "completed" }, { transaction });
      await transaction.commit();
      req.flash("success_msg", `Transaction ${sale.invoiceNo} restored to Completed. Stock updated.`);
      return res.redirect("/reports");
    }
  } catch (error) {
    await transaction.rollback();
    req.flash("error_msg", `Failed to update status: ${error.message}`);
    res.redirect("/reports");
  }
};

export const purchasesPage = async (req, res) => {
  const [purchases, suppliers, products] = await Promise.all([
    Purchase.findAll({ include: ["supplier", "product"], order: [["createdAt", "DESC"]] }),
    Supplier.findAll({ where: unarchivedCondition, order: [["name", "ASC"]] }),
    Product.findAll({ where: unarchivedCondition, order: [["name", "ASC"]] })
  ]);
  res.render("management", { title: "Purchases", ...common(req), resource: "purchases", resourceTitle: "Purchase Management", fields: ["referenceNo", "quantity", "unitCost", "total", "status"], records: purchases.map(r => r.toJSON()), purchaseOnly: true, suppliers: suppliers.map(r => r.toJSON()), products: products.map(r => r.toJSON()) });
};

export const purchaseCreate = async (req, res) => {
  const quantity = Number.parseInt(req.body.quantity, 10);
  const unitCost = Number(req.body.unitCost);
  if (!quantity || quantity < 1 || unitCost < 0) return res.status(400).send("Invalid purchase values");
  await Purchase.create({
    referenceNo: req.body.referenceNo || `PO-${Date.now()}`,
    supplierId: req.body.supplierId || null,
    productId: req.body.productId,
    quantity,
    unitCost,
    total: Number((quantity * unitCost).toFixed(2)),
    status: "pending"
  });
  res.redirect("/purchases");
};

export const purchaseReceive = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const purchase = await Purchase.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!purchase || purchase.status !== "pending") throw new Error("Purchase cannot be received");
    const product = await Product.findByPk(purchase.productId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!product) throw new Error("Product not found");
    const updatedStock = product.stock + purchase.quantity;
    await product.update({ stock: updatedStock, cost: purchase.unitCost, status: updatedStock > 0 ? "active" : "inactive" }, { transaction });
    await purchase.update({ status: "received" }, { transaction });
    await transaction.commit();
    res.redirect("/purchases");
  } catch (error) {
    await transaction.rollback();
    res.status(400).send(error.message);
  }
};

export const reportsPage = async (req, res) => {
  const sales = await Sale.findAll({ order: [["id", "DESC"]] });
  const formattedSales = sales.map(formatSaleRecord);
  const activeRecords = formattedSales.filter(s => !s.isVoided);
  const archivedRecords = formattedSales.filter(s => s.isVoided);
  const isArchiveView = String(req.query.view || "").toLowerCase() === "archive";

  res.render("reports", {
    title: "Reports & Analytics",
    ...common(req),
    records: formattedSales,
    sales: formattedSales,
    activeRecords,
    archivedRecords,
    activeCount: activeRecords.length,
    archivedCount: archivedRecords.length,
    isArchiveView
  });
};
