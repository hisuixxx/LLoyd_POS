import { sequelize } from "./models/db.js";
import "./models/userModel.js";

try {
  await sequelize.authenticate();
  console.log("Connected to MySQL database.");
  await sequelize.sync({ alter: true });
  console.log("Database tables synchronized.");
} catch (error) {
  console.error("Migration failed:", error.message);
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
