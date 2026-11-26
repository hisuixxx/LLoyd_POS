import { DataTypes } from "sequelize";
import { sequelize } from "./db.js";

export const Category = sequelize.define("Category", {
  name: { type: DataTypes.STRING, allowNull: false, unique: true },
  description: DataTypes.STRING,
  isArchived: { type: DataTypes.BOOLEAN, defaultValue: false },
  archivedAt: { type: DataTypes.DATE, allowNull: true }
});

export const Product = sequelize.define("Product", {
  sku: { type: DataTypes.STRING, allowNull: false, unique: true },
  name: { type: DataTypes.STRING, allowNull: false },
  description: DataTypes.TEXT,
  categoryId: DataTypes.INTEGER,
  imageUrl: { type: DataTypes.STRING(500), allowNull: true },
  price: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
  cost: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
  stock: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  reorderLevel: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 5 },
  status: { type: DataTypes.ENUM("active", "inactive"), defaultValue: "active" },
  isArchived: { type: DataTypes.BOOLEAN, defaultValue: false },
  archivedAt: { type: DataTypes.DATE, allowNull: true }
});

export const Customer = sequelize.define("Customer", {
  name: { type: DataTypes.STRING, allowNull: false },
  email: DataTypes.STRING,
  phone: DataTypes.STRING,
  address: DataTypes.STRING,
  status: { type: DataTypes.ENUM("active", "inactive"), defaultValue: "active" },
  isArchived: { type: DataTypes.BOOLEAN, defaultValue: false },
  archivedAt: { type: DataTypes.DATE, allowNull: true }
});

export const Supplier = sequelize.define("Supplier", {
  name: { type: DataTypes.STRING, allowNull: false },
  contactPerson: DataTypes.STRING,
  email: DataTypes.STRING,
  phone: DataTypes.STRING,
  address: DataTypes.STRING,
  isArchived: { type: DataTypes.BOOLEAN, defaultValue: false },
  archivedAt: { type: DataTypes.DATE, allowNull: true }
});

export const Sale = sequelize.define("Sale", {
  invoiceNo: { type: DataTypes.STRING, allowNull: false, unique: true },
  customerId: DataTypes.INTEGER,
  cashierId: DataTypes.INTEGER,
  items: { type: DataTypes.JSON, allowNull: false },
  subtotal: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
  tax: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
  discount: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
  total: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
  paymentMethod: { type: DataTypes.ENUM("cash", "card", "digital"), defaultValue: "cash" },
  status: { type: DataTypes.ENUM("completed", "void", "refunded"), defaultValue: "completed" }
});

export const Purchase = sequelize.define("Purchase", {
  referenceNo: { type: DataTypes.STRING, allowNull: false, unique: true },
  supplierId: DataTypes.INTEGER,
  productId: DataTypes.INTEGER,
  quantity: { type: DataTypes.INTEGER, allowNull: false },
  unitCost: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
  total: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
  status: { type: DataTypes.ENUM("pending", "received", "cancelled"), defaultValue: "pending" }
});

Product.belongsTo(Category, { foreignKey: "categoryId", as: "category" });
Sale.belongsTo(Customer, { foreignKey: "customerId", as: "customer" });
Purchase.belongsTo(Supplier, { foreignKey: "supplierId", as: "supplier" });
Purchase.belongsTo(Product, { foreignKey: "productId", as: "product" });
