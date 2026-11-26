export const requireAuth = (req, res, next) => {
  if (!req.session.userId) return res.redirect("/login");
  next();
};

export const requireRole = (...roles) => (req, res, next) => {
  if (!req.session.userId) return res.redirect("/login");
  const userRole = String(req.session.userRole || "").toLowerCase();
  const allowed = roles.map(r => String(r).toLowerCase());
  if (!allowed.includes(userRole)) {
    return res.status(403).send("You do not have permission to access this page.");
  }
  next();
};
