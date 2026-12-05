// ======================================================
// orderEmail.js   (BACKEND – put it next to your payment routes)
//
// Sends, right after a payment is verified as SUCCESS:
//   1) Customer  -> order confirmation (all order + product details & images)
//   2) Admin     -> new order mail (all order + product details & images)
//
// Install:   npm i nodemailer
//
// .env needed:
//   MAIL_USER=pedwalifecreation4u@gmail.com
//   MAIL_PASS=<gmail app password>          (Google account -> Security -> App passwords)
//   ADMIN_EMAIL=pedwalifecreation4u@gmail.com   (optional, defaults to MAIL_USER)
//   FRONTEND_URL=https://pedwal.in              (used for relative image URLs if needed)
// ======================================================

const nodemailer = require("nodemailer");

// ------------------------------------------------------
// SETTINGS
// ------------------------------------------------------

const INVOICE_PREFIX = "PLC";
const COMPANY_STATE = "rajasthan";
const TRANSPORT_MULTIPLY_QTY = false;

const COMPANY = {
  name: "PEDWAL LIFE CREATION",
  address: "NAGAUR-341001, RAJASTHAN",
  email: "pedwalifecreation4u@gmail.com",
  phone: "+91 9887663598, +91 7412945826",
  gstin: "08AMKPA3583G1Z2",
};

// ------------------------------------------------------
// SMALL HELPERS
// ------------------------------------------------------

const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&")
    .replace(/</g, "<")
    .replace(/>/g, ">")
    .replace(/"/g, "&" + "quot;");

const inr = (n) =>
  `Rs. ${Number(n || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;

const positive = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const getFinancialYearLabel = (dateValue) => {
  const d = new Date(dateValue);
  if (isNaN(d.getTime())) return "00-00";
  const startYear = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return `${String(startYear).slice(-2)}-${String(startYear + 1).slice(-2)}`;
};

// ------------------------------------------------------
// INVOICE NUMBER – same serial logic as the website
// ------------------------------------------------------

const getInvoiceNumber = async (OrderModel, order) => {
  if (order.invoiceNumber) return order.invoiceNumber;
  if (!OrderModel || typeof OrderModel.find !== "function") {
    return `${INVOICE_PREFIX}/00-00/1001`;
  }

  const all = await OrderModel.find({}, "_id createdAt").lean();

  const sorted = all.sort((x, y) => {
    const tx = new Date(x.createdAt || 0).getTime();
    const ty = new Date(y.createdAt || 0).getTime();
    if (tx !== ty) return tx - ty;
    return String(x._id).localeCompare(String(y._id));
  });

  const counters = {};
  let result = `${INVOICE_PREFIX}/00-00/1001`;

  sorted.forEach((o) => {
    const fy = getFinancialYearLabel(o.createdAt);
    counters[fy] = (counters[fy] || 1000) + 1;

    if (String(o._id) === String(order._id)) {
      result = `${INVOICE_PREFIX}/${fy}/${String(counters[fy]).padStart(4, "0")}`;
    }
  });

  return result;
};

// ------------------------------------------------------
// CUSTOMER & PRODUCT HELPERS
// ------------------------------------------------------

const getCustomer = (order) => {
  const ship =
    order.shippingAddress && typeof order.shippingAddress === "object"
      ? order.shippingAddress
      : {};

  const addressParts = [
    order.customerAddress || ship.address,
    ship.city,
    ship.pincode,
  ].filter(Boolean);

  return {
    name: order.customerName || ship.name || "Customer",
    email: order.customerEmail || "",
    phone: order.customerPhone || ship.phone || "",
    address: addressParts.length ? addressParts.join(", ") : "N/A",
    gstin: order.customerGstin || "N/A",
    uniqueId:
      order.customerUniqueId || order.customerPhone || ship.phone || String(order._id),
    state: String(order.customerState || ship.state || "Rajasthan").trim(),
    stateCode: String(order.customerStateCode || ship.stateCode || "").trim(),
  };
};

const isRajasthanState = (stateName, stateCode) => {
  const s = String(stateName || "").trim().toLowerCase();
  const c = String(stateCode || "").trim().toLowerCase();
  return (
    s === COMPANY_STATE ||
    s.includes(COMPANY_STATE) ||
    s === "rj" ||
    c === "rj" ||
    c === "08" ||
    c.includes("(08)")
  );
};

const lineTransport = (item) => {
  const base = positive(item.transportCharge);
  if (base === 0) return 0;
  return TRANSPORT_MULTIPLY_QTY ? base * Number(item.quantity || 1) : base;
};

const gstRateOf = (item) =>
  [item.gstRate, item.gst, item.gstPercent, item.taxRate]
    .map(Number)
    .find((n) => Number.isFinite(n) && n > 0) || 0;

const getProductImageUrl = (item) => {
  const rawCandidate =
    item?.image ||
    item?.img ||
    item?.thumbnail ||
    item?.imageUrl ||
    item?.photo ||
    (Array.isArray(item?.images) && item.images.length > 0
      ? typeof item.images[0] === "string"
        ? item.images[0]
        : item.images[0]?.url || item.images[0]?.secure_url
      : "");

  const raw = String(rawCandidate || "").trim();
  if (!raw) return "";

  if (/^https?:\/\//i.test(raw) || /^data:image\//i.test(raw)) {
    return raw;
  }

  const baseUrl = String(process.env.FRONTEND_URL || "https://pedwal.in").replace(
    /\/+$/,
    ""
  );
  const cleanPath = raw.replace(/^\/+/, "");
  return `${baseUrl}/${cleanPath}`;
};

// ------------------------------------------------------
// EMAIL BODY (order + product details with product images)
// ------------------------------------------------------

const buildOrderSummaryHtml = ({ order, invoiceNumber, intro, audience }) => {
  const customer = getCustomer(order);
  const items = order.items || [];
  const isIntraState = isRajasthanState(customer.state, customer.stateCode);

  const subtotal = items.reduce(
    (a, it) => a + Number(it.price || 0) * Number(it.quantity || 1),
    0
  );

  const gstTotal = items.reduce((a, it) => {
    const taxable = Number(it.price || 0) * Number(it.quantity || 1);
    const rate = gstRateOf(it);
    return a + (rate > 0 ? (taxable * rate) / 100 : 0);
  }, 0);

  const transport =
    items.reduce((a, it) => a + lineTransport(it), 0) + positive(order.shippingCharge);

  const grandTotal = Number(order.totalAmount || subtotal + gstTotal + transport);

  const itemRows = items
    .map((it) => {
      const qty = Number(it.quantity || 1);
      const unitPrice = Number(it.price || 0);
      const lineAmount = unitPrice * qty;
      const rate = gstRateOf(it);
      const itemTransport = lineTransport(it);
      const imgUrl = getProductImageUrl(it);
      const title = escapeHtml(it.title || it.name || "Product");
      const hsn = String(it.hsnCode || "").trim();
      const unit = String(it.unit || "PCS").trim();

      const imageHtml = imgUrl
        ? `<img src="${escapeHtml(imgUrl)}" alt="${title}" width="64" height="64" style="width:64px;height:64px;object-fit:cover;border-radius:8px;border:1px solid #E6E8EB;display:block;" />`
        : `<div style="width:64px;height:64px;border-radius:8px;background:#F1F2EF;border:1px solid #E6E8EB;display:flex;align-items:center;justify-content:center;font-size:10px;color:#6B7280;text-align:center;">No Image</div>`;

      return `
      <tr>
        <td style="padding:10px 8px;border-bottom:1px solid #E6E8EB;vertical-align:top;width:72px;">
          ${imageHtml}
        </td>
        <td style="padding:10px 8px;border-bottom:1px solid #E6E8EB;vertical-align:top;">
          <div style="font-weight:bold;color:#15181C;font-size:13px;margin-bottom:3px;">${title}</div>
          <div style="font-size:11px;color:#6B7280;">
            Unit: ${escapeHtml(unit)}${hsn ? ` · HSN: ${escapeHtml(hsn)}` : ""}
          </div>
        </td>
        <td style="padding:10px 8px;border-bottom:1px solid #E6E8EB;text-align:center;vertical-align:top;">${qty}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #E6E8EB;text-align:right;vertical-align:top;">${inr(unitPrice)}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #E6E8EB;text-align:center;vertical-align:top;">${rate}%</td>
        <td style="padding:10px 8px;border-bottom:1px solid #E6E8EB;text-align:right;vertical-align:top;">${inr(itemTransport)}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #E6E8EB;text-align:right;font-weight:bold;vertical-align:top;">${inr(lineAmount)}</td>
      </tr>`;
    })
    .join("");

  const orderDate = new Date(order.createdAt || Date.now()).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  });

  const adminBlock =
    audience === "admin"
      ? `
      <p style="margin:0 0 4px;"><b>Customer:</b> ${escapeHtml(customer.name)}</p>
      <p style="margin:0 0 4px;"><b>Email:</b> ${escapeHtml(customer.email)}</p>
      <p style="margin:0 0 4px;"><b>Phone:</b> ${escapeHtml(customer.phone)}</p>
      <p style="margin:0 0 4px;"><b>GSTIN:</b> ${escapeHtml(customer.gstin)}</p>`
      : "";

  const gstBreakdownRow = isIntraState
    ? `<tr><td style="padding:3px 0;color:#6B7280;">GST (CGST + SGST)</td><td style="text-align:right;">${inr(gstTotal)}</td></tr>`
    : `<tr><td style="padding:3px 0;color:#6B7280;">GST (IGST)</td><td style="text-align:right;">${inr(gstTotal)}</td></tr>`;

  return `
  <div style="font-family:Arial,Helvetica,sans-serif;background:#F5F6F4;padding:20px;color:#15181C;">
    <div style="max-width:720px;margin:0 auto;background:#FBFAF8;border:1px solid #E6E8EB;border-radius:16px;overflow:hidden;">
      <div style="height:8px;background:linear-gradient(90deg,#2DD4BF,#38BDF8,#3B82F6);"></div>

      <div style="padding:24px;">
        <h2 style="margin:0 0 6px;">${escapeHtml(intro.title)}</h2>
        <p style="margin:0 0 16px;color:#6B7280;font-size:14px;">${escapeHtml(intro.text)}</p>

        <div style="background:#E4F3E9;border:1px solid #B7DFC4;color:#1D7A43;border-radius:10px;padding:10px 12px;font-weight:bold;font-size:14px;margin-bottom:16px;">
          Payment Successful
        </div>

        <p style="margin:0 0 4px;"><b>Order ID:</b> ${String(order._id).slice(-8).toUpperCase()}</p>
        <p style="margin:0 0 4px;"><b>Invoice No.:</b> ${escapeHtml(invoiceNumber)}</p>
        <p style="margin:0 0 4px;"><b>Order date:</b> ${orderDate}</p>
        ${order.paymentId ? `<p style="margin:0 0 4px;"><b>Transaction ID:</b> ${escapeHtml(order.paymentId)}</p>` : ""}
        ${adminBlock}
        <p style="margin:0 0 16px;"><b>Delivery address:</b> ${escapeHtml(customer.name)}, ${escapeHtml(customer.address)}, ${escapeHtml(customer.state)}</p>

        <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:16px;">
          <thead>
            <tr style="background:#F1F2EF;">
              <th style="padding:8px;text-align:left;">Image</th>
              <th style="padding:8px;text-align:left;">Product Details</th>
              <th style="padding:8px;">Qty</th>
              <th style="padding:8px;text-align:right;">Price</th>
              <th style="padding:8px;">GST</th>
              <th style="padding:8px;text-align:right;">Transport</th>
              <th style="padding:8px;text-align:right;">Amount</th>
            </tr>
          </thead>
          <tbody>${itemRows}</tbody>
        </table>

        <table style="width:100%;font-size:14px;">
          <tr><td style="padding:3px 0;color:#6B7280;">Subtotal</td><td style="text-align:right;">${inr(subtotal)}</td></tr>
          ${gstBreakdownRow}
          <tr><td style="padding:3px 0;color:#6B7280;">Transportation charge</td><td style="text-align:right;">${inr(transport)}</td></tr>
          <tr>
            <td style="padding:8px 0;font-weight:bold;font-size:16px;border-top:1px solid #E6E8EB;">Total paid</td>
            <td style="text-align:right;font-weight:bold;font-size:16px;color:#C97F0F;border-top:1px solid #E6E8EB;">${inr(grandTotal)}</td>
          </tr>
        </table>
      </div>

      <div style="padding:14px 24px;background:#F1F2EF;font-size:12px;color:#6B7280;">
        ${escapeHtml(COMPANY.name)} · ${escapeHtml(COMPANY.address)}<br/>
        ${escapeHtml(COMPANY.email)} · ${escapeHtml(COMPANY.phone)}
      </div>
    </div>
  </div>`;
};

// ------------------------------------------------------
// MAIL TRANSPORT
// ------------------------------------------------------

let cachedTransporter = null;
let cachedAuthKey = "";

const getTransporter = () => {
  const user = process.env.MAIL_USER;
  const pass = process.env.MAIL_PASS;
  const authKey = `${user || ""}::${pass || ""}`;

  if (cachedTransporter && cachedAuthKey === authKey) {
    return cachedTransporter;
  }

  cachedAuthKey = authKey;
  cachedTransporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user, pass },
  });

  return cachedTransporter;
};

// ------------------------------------------------------
// MAIN: call this once after the order is created (payment SUCCESS)
// ------------------------------------------------------

const sendOrderEmails = async (orderDoc, OrderModel) => {
  const result = { customer: false, admin: false };

  try {
    if (!process.env.MAIL_USER || !process.env.MAIL_PASS) {
      console.warn("MAIL_USER / MAIL_PASS missing – order emails skipped");
      return result;
    }

    const order =
      orderDoc && typeof orderDoc.toObject === "function"
        ? orderDoc.toObject()
        : orderDoc || {};

    const invoiceNumber = await getInvoiceNumber(OrderModel, order);
    const mail = getTransporter();
    const customer = getCustomer(order);
    const shortId = String(order._id || "").slice(-8).toUpperCase();

    // ---------- 1) CUSTOMER ----------
    if (customer.email) {
      try {
        await mail.sendMail({
          from: `"${COMPANY.name}" <${process.env.MAIL_USER}>`,
          to: customer.email,
          subject: `Order Confirmed #${shortId} – Payment Successful | ${COMPANY.name}`,
          html: buildOrderSummaryHtml({
            order,
            invoiceNumber,
            audience: "customer",
            intro: {
              title: `Thank you for your order, ${customer.name}!`,
              text: "We have received your payment. Here are your ordered product details.",
            },
          }),
        });

        result.customer = true;
      } catch (err) {
        console.error("Customer order email failed:", err.message);
      }
    }

    // ---------- 2) ADMIN ----------
    try {
      await mail.sendMail({
        from: `"${COMPANY.name} Orders" <${process.env.MAIL_USER}>`,
        to: process.env.ADMIN_EMAIL || process.env.MAIL_USER,
        subject: `New Paid Order #${shortId} – ${customer.name} – ${inr(order.totalAmount)}`,
        html: buildOrderSummaryHtml({
          order,
          invoiceNumber,
          audience: "admin",
          intro: {
            title: "New order received",
            text: "A customer has completed the payment. Ordered product details are below.",
          },
        }),
      });

      result.admin = true;
    } catch (err) {
      console.error("Admin order email failed:", err.message);
    }
  } catch (err) {
    console.error("sendOrderEmails error:", err);
  }

  return result;
};

module.exports = {
  sendOrderEmails,
  getInvoiceNumber,
  buildOrderSummaryHtml,
};
