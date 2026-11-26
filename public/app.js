document.addEventListener("submit", event => {
  const form = event.target.closest(".confirm-action");
  if (!form) return;
  const message = form.dataset.confirm || "Are you sure?";
  if (!window.confirm(message)) event.preventDefault();
});

document.querySelectorAll(".role-form select[data-current-role]").forEach(select => {
  select.value = select.dataset.currentRole;
});

const syncThemeColor = () => {
  let themeColor = document.querySelector('meta[name="theme-color"]');
  if (!themeColor) {
    themeColor = document.createElement("meta");
    themeColor.name = "theme-color";
    document.head.appendChild(themeColor);
  }
  themeColor.content = window.matchMedia("(prefers-color-scheme: dark)").matches ? "#111512" : "#ffffff";
};

syncThemeColor();
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", syncThemeColor);

document.querySelectorAll("[data-user-avatar]").forEach(avatar => {
  const parts = avatar.textContent.trim().split(/\s+/).filter(Boolean);
  avatar.textContent = parts.length > 1
    ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
    : (parts[0]?.[0] || "U").toUpperCase();
});

const currentPath = window.location.pathname.replace(/\/$/, "") || "/";
const sideLinks = [...document.querySelectorAll(".side-nav a")];
let currentSideLink = null;
let currentSideLinkLength = -1;
sideLinks.forEach(link => {
  const linkPath = new URL(link.href, window.location.origin).pathname.replace(/\/$/, "") || "/";
  const isMatch = linkPath === currentPath || (linkPath !== "/" && currentPath.startsWith(`${linkPath}/`));
  if (isMatch && linkPath.length > currentSideLinkLength) {
    currentSideLink = link;
    currentSideLinkLength = linkPath.length;
  }
});
sideLinks.forEach(link => {
  const isCurrent = link === currentSideLink;
  link.classList.toggle("active", isCurrent);
  if (isCurrent) link.setAttribute("aria-current", "page");
  else link.removeAttribute("aria-current");
});

const productModal = document.getElementById("productModal");
const openProductModal = document.getElementById("openProductModal");
const closeProductModal = document.getElementById("closeProductModal");
if (productModal && openProductModal) {
  const showProductModal = () => {
    productModal.classList.add("open");
    productModal.setAttribute("aria-hidden", "false");
    productModal.querySelector("input")?.focus();
  };
  const hideProductModal = () => {
    productModal.classList.remove("open");
    productModal.setAttribute("aria-hidden", "true");
  };
  openProductModal.addEventListener("click", showProductModal);
  closeProductModal?.addEventListener("click", hideProductModal);
  productModal.addEventListener("click", event => {
    if (event.target === productModal) hideProductModal();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") hideProductModal();
  });
}


// Automatically format any unknown order dates into Month Day, Year • Time
const formatAllDates = () => {
  document.querySelectorAll("td").forEach(td => {
    const text = td.textContent.trim();
    if (text === "Order time unknown" || text === "Order date unavailable") {
      const row = td.closest("tr");
      let parsedDate = null;
      if (row) {
        const rowText = row.textContent;
        const tsMatch = rowText.match(/\d{10,13}/);
        if (tsMatch) {
          const ts = Number(tsMatch[0]);
          const ms = ts < 100000000000 ? ts * 1000 : ts;
          const d = new Date(ms);
          if (!Number.isNaN(d.getTime())) parsedDate = d;
        }
      }
      if (!parsedDate) parsedDate = new Date();

      const dStr = parsedDate.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" });
      const tStr = parsedDate.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true });
      td.textContent = `${dStr} • ${tStr}`;
    }
  });
};

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", formatAllDates);
} else {
  formatAllDates();
}


// Ensure Product Status displays properly on /products page only
const syncProductStatus = () => {
  if (!window.location.pathname.startsWith("/products")) return;
  document.querySelectorAll("table.data-table tbody tr").forEach(row => {
    const statusSpan = row.querySelector(".status");
    if (!statusSpan) return;
    const text = statusSpan.textContent.trim().toUpperCase();
    if (text.includes("AVAILABLE") && !text.includes("UNAVAILABLE")) {
      statusSpan.className = "status available status-available";
      statusSpan.textContent = "AVAILABLE";
    } else if (text.includes("UNAVAILABLE")) {
      statusSpan.className = "status unavailable status-unavailable";
      statusSpan.textContent = "UNAVAILABLE";
    }
  });
};

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", syncProductStatus);
} else {
  syncProductStatus();
}
