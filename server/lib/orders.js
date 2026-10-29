// Loads orders with their items in the shape the website uses.
export async function loadOrders(db, { userId = null } = {}) {
  const [orders] = await db.query(
    `SELECT o.id, o.order_no, o.status, o.delivery_method, o.delivery_address, o.subtotal, o.sst, o.total,
            o.payment_status, o.payment_ref, o.card_last4, o.created_at, o.updated_at,
            u.id AS user_id, u.name AS customer, u.email, u.phone
       FROM orders o JOIN users u ON u.id = o.user_id
      ${userId ? "WHERE o.user_id = ?" : ""}
      ORDER BY o.created_at DESC, o.id DESC`,
    userId ? [userId] : []
  );
  if (orders.length === 0) return [];

  const [items] = await db.query(
    "SELECT order_id, sku, product_name, variant_label, unit_price, unit_cost, qty FROM order_items WHERE order_id IN (?) ORDER BY id",
    [orders.map((o) => o.id)]
  );
  const byOrder = {};
  for (const i of items) {
    (byOrder[i.order_id] ||= []).push({
      sku: i.sku,
      name: i.product_name,
      variant: i.variant_label === "Standard" ? null : i.variant_label,
      qty: i.qty,
      price: i.unit_price,
      cost: i.unit_cost,
    });
  }

  return orders.map((o) => ({
    id: o.order_no,
    customerId: o.user_id,
    customer: o.customer,
    email: o.email,
    phone: o.phone,
    delivery: o.delivery_method,
    address: o.delivery_method === "Pickup" ? "Collect in store (Parit Raja)" : o.delivery_address,
    items: byOrder[o.id] || [],
    subtotal: o.subtotal,
    sst: o.sst,
    total: o.total,
    payment: o.payment_status,
    paymentRef: o.payment_ref,
    cardLast4: o.card_last4,
    status: o.status,
    date: o.created_at,
    updatedAt: o.updated_at,
  }));
}
