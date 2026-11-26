/*
    MIT License
    
    Copyright (c) 2025 Christian I. Cabrera || XianFire Framework
    Mindoro State University - Philippines
*/
    
import bcrypt from "bcrypt";
import { Op } from "sequelize";
import { User, sequelize } from "../models/userModel.js";
await sequelize.sync();

export const seedDefaultUsers = async () => {
  try {
    // 1. Ensure Default Admin Account
    let admin = await User.findOne({ where: { role: "admin" } });
    if (!admin) {
      const hashed = await bcrypt.hash("admin123", 10);
      admin = await User.create({
        name: "Admin User",
        email: "admin@restopos.com",
        password: hashed,
        role: "admin"
      });
      console.log("✅ Default Admin account ready: admin@restopos.com / admin123");
    }

    // 2. Ensure Default Staff Account
    let staff = await User.findOne({ where: { role: "staff" } });
    if (!staff) {
      const hashed = await bcrypt.hash("staff123", 10);
      staff = await User.create({
        name: "Staff User",
        email: "staff@restopos.com",
        password: hashed,
        role: "staff"
      });
      console.log("✅ Default Staff account ready: staff@restopos.com / staff123");
    }
  } catch (err) {
    console.warn("User auto-seed note:", err.message);
  }
};
// Seed immediately on controller load
seedDefaultUsers();

export const loginPage = (req, res) => res.render("login", { title: "Login" });
export const registerPage = (req, res) => res.render("register", { title: "Register" });
export const forgotPasswordPage = (req, res) => res.render("forgotpassword", { title: "Forgot Password" });
export const dashboardPage = (req, res) => {
  if (!req.session.userId) return res.redirect("/login");
  const role = String(req.session.userRole || "staff").toLowerCase();
  res.render("dashboard", {
    title: role === "admin" ? "Admin Dashboard" : "Staff Dashboard",
    userName: req.session.userName || (role === "admin" ? "Admin" : "Staff Member"),
    userRole: req.session.userRole || "staff",
    isAdmin: role === "admin",
    isStaff: role === "staff"
  });
};

export const loginUser = async (req, res) => {
  const { email, password } = req.body;
  const rawInput = (email || "").trim();
  if (!rawInput || !password) {
    req.flash("error_msg", "Please enter your email/username and password.");
    return res.redirect("/login");
  }

  await seedDefaultUsers();

  const lower = rawInput.toLowerCase();
  let user = await User.findOne({ where: { email: rawInput } });
  if (!user) {
    user = await User.findOne({
      where: {
        [Op.or]: [
          { email: lower },
          { email: `${lower}@restopos.com` },
          { email: `${lower}@gmail.com` },
          { name: rawInput },
          { role: lower }
        ]
      }
    });
  }

  if (!user) {
    req.flash("error_msg", "User not found. Try staff@restopos.com or admin@restopos.com");
    return res.redirect("/login");
  }

  const match = await bcrypt.compare(password, user.password);
  if (!match) {
    req.flash("error_msg", "Incorrect password. Please try again.");
    return res.redirect("/login");
  }

  req.session.userId = user.id;
  req.session.userName = user.name;
  req.session.userRole = user.role;
  req.session.userEmail = user.email;
  res.redirect("/dashboard");
};

export const registerUser = async (req, res) => {
  const { name, email, password, role } = req.body;
  if (!name || !email || !password || password.length < 6) {
    req.flash("error_msg", "Name, email, and a password of at least 6 characters are required.");
    return res.redirect("/register");
  }
  const existingUser = await User.findOne({ where: { email } });
  if (existingUser) {
    req.flash("error_msg", "An account with this email already exists.");
    return res.redirect("/register");
  }
  const hashed = await bcrypt.hash(password, 10);
  const allowedRoles = ["staff", "cashier", "manager", "client", "admin"];
  const userRole = allowedRoles.includes(role) ? role : "staff";
  const user = await User.create({ name, email, password: hashed, role: userRole });
  req.session.userId = user.id;
  req.session.userName = user.name;
  req.session.userRole = user.role;
  req.session.userEmail = user.email;
  res.redirect("/dashboard");
};

export const logoutUser = (req, res) => {
  req.session.destroy();
  res.redirect("/login");
};

export const resetPassword = async (req, res) => {
  const { email, password, confirmPassword } = req.body;
  if (!email || !password || password !== confirmPassword) {
    req.flash("error_msg", "Passwords do not match or required fields are missing.");
    return res.redirect("/forgot-password");
  }
  const user = await User.findOne({ where: { email } });
  if (!user) {
    req.flash("error_msg", "Account not found.");
    return res.redirect("/forgot-password");
  }
  user.password = await bcrypt.hash(password, 10);
  await user.save();
  req.flash("success_msg", "Password updated successfully. You can now login.");
  res.redirect("/login");
};

export const usersPage = async (req, res) => {
  const users = await User.findAll({ order: [["createdAt", "DESC"]] });
  res.render("users", {
    title: "User Management",
    userName: req.session.userName || "Admin",
    userRole: req.session.userRole || "admin",
    isAdmin: true,
    users: users.map(user => ({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt
    }))
  });
};

export const createUser = async (req, res) => {
  const { name, email, password, role } = req.body;
  const allowedRoles = ["admin", "manager", "cashier", "staff", "client"];
  if (!name || !email || !password || !allowedRoles.includes(role)) {
    req.flash("error_msg", "Invalid user information.");
    return res.redirect("/users");
  }
  const existing = await User.findOne({ where: { email } });
  if (existing) {
    req.flash("error_msg", "An account with this email already exists.");
    return res.redirect("/users");
  }
  await User.create({ name, email, password: await bcrypt.hash(password, 10), role });
  req.flash("success_msg", `New ${role} account created successfully.`);
  res.redirect("/users");
};

export const updateUserRole = async (req, res) => {
  const allowedRoles = ["admin", "manager", "cashier", "staff", "client"];
  if (!allowedRoles.includes(req.body.role)) {
    req.flash("error_msg", "Invalid role selected.");
    return res.redirect("/users");
  }
  const user = await User.findByPk(req.params.id);
  if (!user) {
    req.flash("error_msg", "User not found.");
    return res.redirect("/users");
  }
  await user.update({ role: req.body.role });
  req.flash("success_msg", "User role updated successfully.");
  res.redirect("/users");
};

export const deleteUser = async (req, res) => {
  if (Number(req.params.id) === Number(req.session.userId)) {
    req.flash("error_msg", "You cannot delete your current account.");
    return res.redirect("/users");
  }
  const deleted = await User.destroy({ where: { id: req.params.id } });
  if (!deleted) {
    req.flash("error_msg", "User not found.");
    return res.redirect("/users");
  }
  req.flash("success_msg", "User account deleted successfully.");
  res.redirect("/users");
};
