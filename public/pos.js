const cart = new Map();

const money = value => new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP"
}).format(value);

function renderCart() {
  const container = document.getElementById("cartItems");
  if (!container) return;
  if (!cart.size) {
    container.innerHTML = '<p class="empty-cart">Cart is empty</p>';
  } else {
    container.innerHTML = [...cart.values()].map(item => `
      <div class="cart-item">
        <div><strong>${item.name}</strong><small>${money(item.price)} each</small></div>
        <div class="quantity-control">
          <button data-action="minus" data-id="${item.id}" type="button">-</button>
          <span>${item.quantity}</span>
          <button data-action="plus" data-id="${item.id}" type="button">+</button>
        </div>
        <strong>${money(item.price * item.quantity)}</strong>
      </div>`).join("");
  }
  const subtotal = [...cart.values()].reduce((sum, item) => sum + item.price * item.quantity, 0);
  const tax = subtotal * 0.12;
  document.getElementById("subtotal").textContent = money(subtotal);
  document.getElementById("tax").textContent = money(tax);
  document.getElementById("total").textContent = money(subtotal + tax);
}

function addProductToCart(productCard) {
  const id = Number(productCard.dataset.id);
  const stock = Number(productCard.dataset.stock);
  const price = Number(productCard.dataset.price);
  if (!Number.isInteger(id) || !Number.isFinite(stock) || !Number.isFinite(price)) {
    console.error("Invalid POS product data", productCard.dataset);
    alert("Unable to add this product. Please refresh the page.");
    return;
  }
  if (stock <= 0) {
    alert("This product is out of stock");
    return;
  }
  const existing = cart.get(id);
  if ((existing?.quantity || 0) >= stock) {
    alert("Stock limit reached");
    return;
  }
  if (existing) existing.quantity++;
  else cart.set(id, { id, name: productCard.dataset.name, price, quantity: 1, stock });
  renderCart();
  productCard.classList.add("product-card-added");
  window.setTimeout(() => productCard.classList.remove("product-card-added"), 500);
}

document.querySelector(".product-grid")?.addEventListener("click", event => {
  const productCard = event.target instanceof Element ? event.target.closest(".product-card") : null;
  if (productCard) addProductToCart(productCard);
});

document.querySelector(".product-grid")?.addEventListener("keydown", event => {
  if (event.key !== "Enter" && event.key !== " ") return;
  const productCard = event.target instanceof Element ? event.target.closest(".product-card") : null;
  if (!productCard) return;
  event.preventDefault();
  addProductToCart(productCard);
});

document.getElementById("cartItems")?.addEventListener("click", event => {
  const button = event.target instanceof Element ? event.target.closest("button") : null;
  if (!button) return;
  const id = Number(button.dataset.id);
  const item = cart.get(id);
  if (!item) return;
  if (button.dataset.action === "plus" && item.quantity < item.stock) item.quantity++;
  if (button.dataset.action === "minus") item.quantity--;
  if (item.quantity <= 0) cart.delete(id);
  renderCart();
});

document.getElementById("productSearch")?.addEventListener("input", event => {
  applyCatalogFilters(event.target.value.toLowerCase());
});

function applyCatalogFilters(query) {
  document.querySelectorAll(".product-card").forEach(card => {
    const searchText = card.dataset.name.toLowerCase();
    card.style.display = searchText.includes(query) ? "" : "none";
  });
}

function showReceiptModal(sale, customerName) {
  const modal = document.getElementById("receiptModal");
  if (!modal) return;

  document.getElementById("receiptInvoice").textContent = sale.invoiceNo || `INV-${Date.now()}`;

  const now = new Date();
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const mo = months[now.getMonth()];
  const day = String(now.getDate()).padStart(2, "0");
  const yr = now.getFullYear();
  let hr = now.getHours();
  const mn = String(now.getMinutes()).padStart(2, "0");
  const ampm = hr >= 12 ? "PM" : "AM";
  hr = hr % 12 || 12;
  document.getElementById("receiptDate").textContent = `${mo} ${day}, ${yr} • ${String(hr).padStart(2, "0")}:${mn} ${ampm}`;

  document.getElementById("receiptCustomer").textContent = customerName || "Walk-in";

  let payLabel = "Cash";
  const pMethod = String(sale.paymentMethod || "cash").toLowerCase();
  if (pMethod.includes("digital") || pMethod.includes("gcash") || pMethod.includes("maya")) {
    payLabel = "GCash";
  } else if (pMethod.includes("card")) {
    payLabel = "Card";
  }
  document.getElementById("receiptPayment").textContent = payLabel;

  const itemsList = document.getElementById("receiptItemsList");
  let items = sale.items;
  if (typeof items === "string") {
    try { items = JSON.parse(items); } catch (_) { items = []; }
  }
  if (!Array.isArray(items)) items = [];

  itemsList.innerHTML = items.map(item => `
    <tr>
      <td><strong>${item.name || item.productName || 'Item'}</strong></td>
      <td style="text-align:center;">${item.quantity || 1}</td>
      <td style="text-align:right;">₱${Number(item.price || 0).toFixed(2)}</td>
      <td style="text-align:right;"><strong>₱${Number(item.total || (Number(item.price || 0) * (Number(item.quantity) || 1))).toFixed(2)}</strong></td>
    </tr>
  `).join("");

  document.getElementById("receiptSubtotal").textContent = `₱${Number(sale.subtotal || 0).toFixed(2)}`;
  document.getElementById("receiptTax").textContent = `₱${Number(sale.tax || 0).toFixed(2)}`;

  const discountRow = document.getElementById("receiptDiscountRow");
  if (sale.discount && Number(sale.discount) > 0) {
    if (discountRow) {
      discountRow.style.display = "flex";
      document.getElementById("receiptDiscount").textContent = `-₱${Number(sale.discount).toFixed(2)}`;
    }
  } else if (discountRow) {
    discountRow.style.display = "none";
  }

  document.getElementById("receiptTotal").textContent = `₱${Number(sale.total || 0).toFixed(2)}`;

  modal.style.display = "flex";
  modal.setAttribute("aria-hidden", "false");
}

document.getElementById("checkoutBtn")?.addEventListener("click", async () => {
  if (!cart.size) return alert("Cart is empty");
  const button = document.getElementById("checkoutBtn");
  button.disabled = true;
  try {
    const customerSelect = document.getElementById("customerId");
    const customerName = customerSelect && customerSelect.selectedIndex >= 0 && customerSelect.value
      ? customerSelect.options[customerSelect.selectedIndex].text
      : "Walk-in";

    const body = {
      cart: [...cart.values()].map(item => ({ id: item.id, quantity: item.quantity })),
      customerId: customerSelect?.value || null,
      paymentMethod: document.getElementById("paymentMethod")?.value || "cash"
    };

    const response = await fetch("/pos/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const result = await response.json();
    if (!response.ok) {
      alert(result.error || "Checkout failed");
      return;
    }

    // Show the official receipt modal instead of plain alert
    showReceiptModal(result.sale, customerName);
    cart.clear();
    renderCart();
  } catch (error) {
    console.error("Checkout failed:", error);
    alert("Unable to complete the sale. Check your connection and try again.");
  } finally {
    button.disabled = false;
  }
});

document.getElementById("printReceiptBtn")?.addEventListener("click", () => {
  window.print();
});

document.getElementById("closeReceiptBtn")?.addEventListener("click", () => {
  const modal = document.getElementById("receiptModal");
  if (modal) modal.style.display = "none";
  window.location.reload();
});

document.getElementById("clearCartBtn")?.addEventListener("click", () => {
  if (!cart.size || window.confirm("Clear all items from the cart?")) {
    cart.clear();
    renderCart();
  }
});
