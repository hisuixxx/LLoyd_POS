/*
    MIT License
    
    Copyright (c) 2025 Christian I. Cabrera || XianFire Framework
    Mindoro State University - Philippines
*/
    
import express from "express";
import multer from "multer";
import fs from "fs";
import path from "path";
import { homePage } from "../controllers/homeController.js";
const router = express.Router();
router.get("/", homePage);

const uploadsDir = path.join(process.cwd(), "uploads");
fs.mkdirSync(uploadsDir, { recursive: true });
const productUpload = multer({
  storage: multer.diskStorage({
    destination: uploadsDir,
    filename: (req, file, callback) => {
      const safeName = file.originalname.replace(/[^a-zA-Z0-9.-]/g, "_");
      callback(null, `${Date.now()}-${safeName}`);
    }
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, callback) => {
    callback(null, /^image\/(jpeg|png|webp|gif)$/i.test(file.mimetype));
  }
});

import { loginPage, registerPage, forgotPasswordPage, resetPassword, loginUser, registerUser, logoutUser, usersPage, createUser, updateUserRole, deleteUser } from "../controllers/authController.js";
import { requireAuth, requireRole } from "../middleware/authMiddleware.js";
import {
  dashboardPage, posPage, checkout, resourcePage, resourceCreate, resourceUpdate, resourceDelete,
  inventoryPage, salesPage, saleVoid, saleStatusUpdate, purchasesPage, purchaseCreate, purchaseReceive, reportsPage, resourceEditPage,
  archivePage, resourceArchive, resourceRestore, resourcePermanentDelete
} from "../controllers/businessController.js";

router.get("/login", loginPage);
router.post("/login", loginUser);
router.get("/register", registerPage);
router.post("/register", registerUser);
router.get("/forgot-password", forgotPasswordPage);
router.post("/forgot-password", resetPassword);
router.get("/dashboard", requireAuth, dashboardPage);
router.get("/logout", logoutUser);

// Point of Sale (Accessible to Admin, Manager, Cashier, Staff)
router.get("/pos", requireAuth, requireRole("admin", "manager", "cashier", "staff"), posPage);
router.post("/pos/checkout", requireAuth, requireRole("admin", "manager", "cashier", "staff"), checkout);

// Inventory (Admin & Manager only)
router.get("/inventory", requireAuth, requireRole("admin", "manager"), inventoryPage);

// Sales & Transactions redirect to Reports
router.get("/sales", requireAuth, (req, res) => res.redirect("/reports"));

// Void / Archive sale (Strictly Admin only)
router.post("/sales/:id/void", requireAuth, requireRole("admin"), saleVoid);

// Update sale status (completed <-> void/archived) (Strictly Admin only)
router.post("/sales/:id/status", requireAuth, requireRole("admin"), saleStatusUpdate);

// Purchases (Admin & Manager only)
router.get("/purchases", requireAuth, requireRole("admin", "manager"), purchasesPage);
router.post("/purchases", requireAuth, requireRole("admin", "manager"), purchaseCreate);
router.post("/purchases/:id/receive", requireAuth, requireRole("admin", "manager"), purchaseReceive);

// Reports & Analytics (Accessible to Admin, Manager, Cashier, Staff)
router.get("/reports", requireAuth, requireRole("admin", "manager", "cashier", "staff"), reportsPage);

// Archive Center (Accessible to all logged-in roles)
router.get("/archive", requireAuth, archivePage);
router.post("/archive/products/:id/restore", requireAuth, (req, res, next) => {
  req.params.resource = "products";
  next();
}, resourceRestore);
router.post("/archive/products/:id/delete", requireAuth, (req, res, next) => {
  req.params.resource = "products";
  next();
}, resourcePermanentDelete);
router.post("/archive/:resource/:id/restore", requireAuth, resourceRestore);
router.post("/archive/:resource/:id/delete", requireAuth, resourcePermanentDelete);

// User Accounts Management (Strictly Admin only)
router.get("/users", requireAuth, requireRole("admin"), usersPage);
router.post("/users", requireAuth, requireRole("admin"), createUser);
router.post("/users/:id/role", requireAuth, requireRole("admin"), updateUserRole);
router.post("/users/:id/delete", requireAuth, requireRole("admin"), deleteUser);

// Products - View catalog (Accessible to Staff, Cashier, Manager, Admin)
router.get("/products",
  requireAuth,
  requireRole("admin", "manager", "cashier", "staff"),
  (req, res, next) => {
    req.params.resource = "products";
    next();
  },
  resourcePage
);

// Products - Add / Edit / Archive / Delete (Strictly Admin only)
router.post("/products",
  requireAuth,
  requireRole("admin"),
  productUpload.single("imageFile"),
  (req, res, next) => {
    req.params.resource = "products";
    next();
  },
  resourceCreate
);
router.post("/products/:id/update",
  requireAuth,
  requireRole("admin"),
  productUpload.single("imageFile"),
  (req, res, next) => {
    req.params.resource = "products";
    next();
  },
  resourceUpdate
);
router.post("/products/:id/archive",
  requireAuth,
  (req, res, next) => {
    req.params.resource = "products";
    next();
  },
  resourceArchive
);
router.post("/products/:id/restore",
  requireAuth,
  (req, res, next) => {
    req.params.resource = "products";
    next();
  },
  resourceRestore
);
router.post("/products/:id/delete",
  requireAuth,
  (req, res, next) => {
    req.params.resource = "products";
    next();
  },
  resourceArchive
);

// Generic resources (Categories, Customers, Suppliers - Admin & Manager only)
router.get("/:resource", requireAuth, requireRole("admin", "manager"), resourcePage);
router.get("/:resource/:id/edit", requireAuth, requireRole("admin"), resourceEditPage);
router.post("/:resource", requireAuth, requireRole("admin"), resourceCreate);
router.post("/:resource/:id/update", requireAuth, requireRole("admin"), resourceUpdate);
router.post("/:resource/:id/archive", requireAuth, resourceArchive);
router.post("/:resource/:id/restore", requireAuth, resourceRestore);
router.post("/:resource/:id/delete", requireAuth, resourceArchive);

export default router;
