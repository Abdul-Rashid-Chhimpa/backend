const { Resend } = require("resend");

// ======================================================
// PDF ENGINE
// puppeteer-core + @sparticuz/chromium instead of plain "puppeteer":
// @sparticuz/chromium ships a Chromium build (with its own bundled shared
// libraries) that is built to run on minimal Linux hosts like Render's
// default Node runtime. Plain "puppeteer" downloads a full desktop
// Chromium that often fails to *launch* on such hosts (missing system
// libs like libnss3/libatk, etc.) — that launch failure is almost
// certainly why the PDF step was silently failing and falling back to
// the old .html attachment.
// Install with:
//   npm install puppeteer-core @sparticuz/chromium
//   npm uninstall puppeteer   (if it was installed before)
// ======================================================
const puppeteer = require("puppeteer-core");
const chromium = require("@sparticuz/chromium");

const INVOICE_PREFIX = "PLC";
const COMPANY_STATE = "rajasthan";
const TRANSPORT_MULTIPLY_QTY = false;

const COMPANY = {
  name: "PEDWAL LIFE CREATION",
  address: "NAGAUR-341001, RAJASTHAN",
  email: "pedwalifecreation4u@gmail.com",
  phone: "+91 9887663598, +91 7412945826",
  gstin: "08AMKPA3583G1Z2",
  website: "https://www.pedwal.in",
  // NEW: needed for the full tax-invoice footer (bank details)
  bankName: "IDFC FIRST BANK",
  accountNo: "10281392354",
  ifscCode: "IDFB0043314",
  bankAddress: "NAGAUR-341001 (RAJ)",
  proprietor: "Mohammed Arif",
};

// Company logo – must be publicly reachable at this URL on the live site
// (served from the frontend's /public folder, e.g. https://pedwal.in/logowithqoute.png)
const LOGO_PATH = "/logowithqoute.png";

// Same UPI QR used in MyOrders.jsx (static SVG, safe to embed directly)
const UPI_ID = "pedwallifecreation4u@idfcbank";
const PAYMENT_QR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45" shape-rendering="crispEdges"><rect width="45" height="45" fill="#fff"/><path fill="#000" d="M4 4h7v1h-7zM12 4h2v1h-2zM15 4h2v1h-2zM19 4h1v1h-1zM21 4h1v1h-1zM23 4h3v1h-3zM27 4h6v1h-6zM34 4h7v1h-7zM4 5h1v1h-1zM10 5h1v1h-1zM12 5h1v1h-1zM14 5h2v1h-2zM18 5h1v1h-1zM22 5h2v1h-2zM25 5h1v1h-1zM27 5h3v1h-3zM34 5h1v1h-1zM40 5h1v1h-1zM4 6h1v1h-1zM6 6h3v1h-3zM10 6h1v1h-1zM12 6h2v1h-2zM15 6h2v1h-2zM20 6h1v1h-1zM22 6h2v1h-2zM25 6h5v1h-5zM31 6h1v1h-1zM34 6h1v1h-1zM36 6h3v1h-3zM40 6h1v1h-1zM4 7h1v1h-1zM6 7h3v1h-3zM10 7h1v1h-1zM14 7h2v1h-2zM17 7h2v1h-2zM21 7h1v1h-1zM24 7h2v1h-2zM27 7h1v1h-1zM29 7h1v1h-1zM32 7h1v1h-1zM34 7h1v1h-1zM36 7h3v1h-3zM40 7h1v1h-1zM4 8h1v1h-1zM6 8h3v1h-3zM10 8h1v1h-1zM12 8h4v1h-4zM17 8h1v1h-1zM19 8h2v1h-2zM22 8h1v1h-1zM25 8h1v1h-1zM32 8h1v1h-1zM34 8h1v1h-1zM36 8h3v1h-3zM40 8h1v1h-1zM4 9h1v1h-1zM10 9h1v1h-1zM13 9h1v1h-1zM15 9h2v1h-2zM18 9h1v1h-1zM24 9h4v1h-4zM30 9h1v1h-1zM34 9h1v1h-1zM40 9h1v1h-1zM4 10h7v1h-7zM12 10h1v1h-1zM14 10h1v1h-1zM16 10h1v1h-1zM18 10h1v1h-1zM20 10h1v1h-1zM22 10h1v1h-1zM24 10h1v1h-1zM26 10h1v1h-1zM28 10h1v1h-1zM30 10h1v1h-1zM32 10h1v1h-1zM34 10h7v1h-7zM13 11h1v1h-1zM15 11h1v1h-1zM17 11h3v1h-3zM21 11h3v1h-3zM25 11h1v1h-1zM27 11h3v1h-3zM32 11h1v1h-1zM4 12h1v1h-1zM7 12h7v1h-7zM15 12h1v1h-1zM23 12h1v1h-1zM25 12h2v1h-2zM31 12h1v1h-1zM33 12h1v1h-1zM36 12h1v1h-1zM38 12h3v1h-3zM18 13h1v1h-1zM20 13h3v1h-3zM27 13h1v1h-1zM30 13h1v1h-1zM33 13h5v1h-5zM4 14h1v1h-1zM6 14h1v1h-1zM8 14h4v1h-4zM13 14h3v1h-3zM17 14h1v1h-1zM19 14h11v1h-11zM32 14h2v1h-2zM35 14h1v1h-1zM37 14h2v1h-2zM40 14h1v1h-1zM6 15h1v1h-1zM8 15h2v1h-2zM11 15h4v1h-4zM16 15h1v1h-1zM18 15h1v1h-1zM20 15h2v1h-2zM23 15h2v1h-2zM28 15h1v1h-1zM30 15h1v1h-1zM34 15h2v1h-2zM38 15h3v1h-3zM4 16h1v1h-1zM6 16h1v1h-1zM9 16h2v1h-2zM13 16h2v1h-2zM16 16h5v1h-5zM28 16h1v1h-1zM32 16h3v1h-3zM39 16h2v1h-2zM5 17h1v1h-1zM9 17h1v1h-1zM13 17h1v1h-1zM15 17h3v1h-3zM19 17h2v1h-2zM22 17h1v1h-1zM25 17h1v1h-1zM27 17h1v1h-1zM30 17h4v1h-4zM36 17h1v1h-1zM38 17h1v1h-1zM6 18h1v1h-1zM9 18h3v1h-3zM13 18h2v1h-2zM16 18h1v1h-1zM19 18h2v1h-2zM22 18h2v1h-2zM25 18h1v1h-1zM31 18h3v1h-3zM38 18h3v1h-3zM4 19h2v1h-2zM7 19h1v1h-1zM9 19h1v1h-1zM13 19h1v1h-1zM16 19h1v1h-1zM19 19h1v1h-1zM25 19h2v1h-2zM29 19h1v1h-1zM32 19h2v1h-2zM36 19h1v1h-1zM38 19h1v1h-1zM40 19h1v1h-1zM6 20h2v1h-2zM9 20h2v1h-2zM12 20h1v1h-1zM14 20h1v1h-1zM21 20h2v1h-2zM27 20h2v1h-2zM30 20h2v1h-2zM33 20h2v1h-2zM38 20h3v1h-3zM5 21h2v1h-2zM12 21h1v1h-1zM14 21h2v1h-2zM17 21h2v1h-2zM21 21h1v1h-1zM26 21h1v1h-1zM32 21h1v1h-1zM37 21h1v1h-1zM4 22h1v1h-1zM9 22h3v1h-3zM13 22h2v1h-2zM16 22h3v1h-3zM20 22h2v1h-2zM23 22h1v1h-1zM25 22h2v1h-2zM28 22h3v1h-3zM32 22h1v1h-1zM36 22h1v1h-1zM38 22h1v1h-1zM40 22h1v1h-1zM4 23h2v1h-2zM9 23h1v1h-1zM12 23h1v1h-1zM14 23h1v1h-1zM16 23h2v1h-2zM19 23h2v1h-2zM22 23h3v1h-3zM26 23h2v1h-2zM29 23h1v1h-1zM32 23h2v1h-2zM39 23h2v1h-2zM5 24h3v1h-3zM9 24h2v1h-2zM12 24h1v1h-1zM15 24h4v1h-4zM20 24h2v1h-2zM23 24h2v1h-2zM28 24h1v1h-1zM30 24h2v1h-2zM33 24h5v1h-5zM39 24h2v1h-2zM5 25h2v1h-2zM16 25h1v1h-1zM18 25h2v1h-2zM21 25h4v1h-4zM27 25h1v1h-1zM29 25h3v1h-3zM33 25h1v1h-1zM35 25h2v1h-2zM39 25h1v1h-1zM5 26h4v1h-4zM10 26h2v1h-2zM13 26h1v1h-1zM19 26h2v1h-2zM24 26h5v1h-5zM30 26h3v1h-3zM34 26h1v1h-1zM36 26h3v1h-3zM40 26h1v1h-1zM9 27h1v1h-1zM11 27h2v1h-2zM14 27h2v1h-2zM18 27h1v1h-1zM20 27h1v1h-1zM22 27h3v1h-3zM26 27h1v1h-1zM29 27h2v1h-2zM33 27h2v1h-2zM38 27h2v1h-2zM4 28h3v1h-3zM10 28h1v1h-1zM14 28h3v1h-3zM19 28h1v1h-1zM21 28h1v1h-1zM24 28h5v1h-5zM33 28h1v1h-1zM35 28h3v1h-3zM40 28h1v1h-1zM4 29h1v1h-1zM6 29h2v1h-2zM9 29h1v1h-1zM11 29h1v1h-1zM14 29h1v1h-1zM17 29h2v1h-2zM22 29h2v1h-2zM30 29h2v1h-2zM33 29h1v1h-1zM36 29h1v1h-1zM39 29h1v1h-1zM4 30h2v1h-2zM7 30h1v1h-1zM10 30h4v1h-4zM17 30h3v1h-3zM21 30h1v1h-1zM25 30h1v1h-1zM27 30h5v1h-5zM34 30h1v1h-1zM36 30h5v1h-5zM4 31h1v1h-1zM6 31h4v1h-4zM12 31h3v1h-3zM16 31h2v1h-2zM20 31h1v1h-1zM22 31h2v1h-2zM26 31h1v1h-1zM30 31h1v1h-1zM34 31h1v1h-1zM36 31h1v1h-1zM4 32h1v1h-1zM6 32h2v1h-2zM9 32h2v1h-2zM13 32h2v1h-2zM17 32h3v1h-3zM23 32h2v1h-2zM26 32h1v1h-1zM28 32h2v1h-2zM31 32h8v1h-8zM12 33h2v1h-2zM15 33h2v1h-2zM19 33h1v1h-1zM21 33h6v1h-6zM29 33h1v1h-1zM31 33h2v1h-2zM36 33h2v1h-2zM39 33h1v1h-1zM4 34h7v1h-7zM12 34h1v1h-1zM16 34h1v1h-1zM18 34h6v1h-6zM27 34h1v1h-1zM29 34h2v1h-2zM32 34h1v1h-1zM34 34h1v1h-1zM36 34h1v1h-1zM39 34h2v1h-2zM4 35h1v1h-1zM10 35h1v1h-1zM12 35h2v1h-2zM15 35h2v1h-2zM19 35h1v1h-1zM25 35h1v1h-1zM28 35h3v1h-3zM32 35h1v1h-1zM36 35h1v1h-1zM39 35h1v1h-1zM4 36h1v1h-1zM6 36h3v1h-3zM10 36h1v1h-1zM12 36h2v1h-2zM15 36h1v1h-1zM19 36h2v1h-2zM22 36h1v1h-1zM24 36h2v1h-2zM27 36h3v1h-3zM31 36h7v1h-7zM4 37h1v1h-1zM6 37h3v1h-3zM10 37h1v1h-1zM12 37h5v1h-5zM24 37h3v1h-3zM29 37h7v1h-7zM37 37h2v1h-2zM4 38h1v1h-1zM6 38h3v1h-3zM10 38h1v1h-1zM13 38h1v1h-1zM15 38h1v1h-1zM17 38h2v1h-2zM22 38h1v1h-1zM25 38h1v1h-1zM27 38h2v1h-2zM31 38h1v1h-1zM33 38h1v1h-1zM35 38h3v1h-3zM39 38h2v1h-2zM4 39h1v1h-1zM10 39h1v1h-1zM13 39h1v1h-1zM18 39h2v1h-2zM21 39h1v1h-1zM31 39h10v1h-10zM4 40h7v1h-7zM12 40h5v1h-5zM20 40h1v1h-1zM23 40h2v1h-2zM28 40h1v1h-1zM31 40h1v1h-1zM40 40h1v1h-1z"/></svg>`;
const PAYMENT_QR_SRC = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  PAYMENT_QR_SVG
)}`;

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

// Simple customer shape used by the inline email body (buildOrderSummaryHtml)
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

const getItemHsn = (item) => String(item?.hsnCode || "").trim();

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

const computeTotals = (order, customer) => {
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

  return { items, isIntraState, subtotal, gstTotal, transport, grandTotal };
};

// ======================================================
// EMAIL BODY (shown inside the mail client, e.g. Gmail on mobile)
// Scrollable table wrapper + website link kept from the previous update.
// ======================================================
const buildOrderSummaryHtml = ({ order, invoiceNumber, intro, audience }) => {
  const customer = getCustomer(order);
  const { items, isIntraState, subtotal, gstTotal, transport, grandTotal } =
    computeTotals(order, customer);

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
        <td style="padding:10px 8px;border-bottom:1px solid #E6E8EB;vertical-align:top;min-width:140px;">
          <div style="font-weight:bold;color:#15181C;font-size:13px;margin-bottom:3px;">${title}</div>
          <div style="font-size:11px;color:#6B7280;">
            Unit: ${escapeHtml(unit)}${hsn ? ` · HSN: ${escapeHtml(hsn)}` : ""}
          </div>
        </td>
        <td style="padding:10px 8px;border-bottom:1px solid #E6E8EB;text-align:center;vertical-align:top;white-space:nowrap;">${qty}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #E6E8EB;text-align:right;vertical-align:top;white-space:nowrap;">${inr(unitPrice)}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #E6E8EB;text-align:center;vertical-align:top;white-space:nowrap;">${rate}%</td>
        <td style="padding:10px 8px;border-bottom:1px solid #E6E8EB;text-align:right;vertical-align:top;white-space:nowrap;">${inr(itemTransport)}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #E6E8EB;text-align:right;font-weight:bold;vertical-align:top;white-space:nowrap;">${inr(lineAmount)}</td>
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
          Payment Successful · Bill Attached (PDF)
        </div>

        <p style="margin:0 0 4px;"><b>Order ID:</b> ${String(order._id).slice(-8).toUpperCase()}</p>
        <p style="margin:0 0 4px;"><b>Invoice No.:</b> ${escapeHtml(invoiceNumber)}</p>
        <p style="margin:0 0 4px;"><b>Order date:</b> ${orderDate}</p>
        ${order.paymentId ? `<p style="margin:0 0 4px;"><b>Transaction ID:</b> ${escapeHtml(order.paymentId)}</p>` : ""}
        ${adminBlock}
        <p style="margin:0 0 16px;"><b>Delivery address:</b> ${escapeHtml(customer.name)}, ${escapeHtml(customer.address)}, ${escapeHtml(customer.state)}</p>

        <div style="width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch;margin-bottom:16px;">
          <table style="width:100%;min-width:560px;border-collapse:collapse;font-size:13px;">
            <thead>
              <tr style="background:#F1F2EF;">
                <th style="padding:8px;text-align:left;white-space:nowrap;">Image</th>
                <th style="padding:8px;text-align:left;white-space:nowrap;">Product Details</th>
                <th style="padding:8px;white-space:nowrap;">Qty</th>
                <th style="padding:8px;text-align:right;white-space:nowrap;">Price</th>
                <th style="padding:8px;white-space:nowrap;">GST</th>
                <th style="padding:8px;text-align:right;white-space:nowrap;">Transport</th>
                <th style="padding:8px;text-align:right;white-space:nowrap;">Amount</th>
              </tr>
            </thead>
            <tbody>${itemRows}</tbody>
          </table>
        </div>
        <p style="margin:0 0 16px;font-size:11px;color:#6B7280;">Tip: swipe the table sideways on mobile to see all columns.</p>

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
        ${escapeHtml(COMPANY.email)} · ${escapeHtml(COMPANY.phone)}<br/>
        <a href="${escapeHtml(COMPANY.website)}" style="color:#2B4A5E;text-decoration:none;font-weight:bold;">${escapeHtml(COMPANY.website.replace(/^https?:\/\//, ""))}</a>
      </div>
    </div>
  </div>`;
};

// ======================================================
// NUMBER TO WORDS (ported from MyOrders.jsx)
// ======================================================
const numberToWords = (num) => {
  if (!num || isNaN(num)) {
    return "Rupees Zero Only";
  }

  const a = [
    "", "One ", "Two ", "Three ", "Four ", "Five ", "Six ", "Seven ", "Eight ", "Nine ",
    "Ten ", "Eleven ", "Twelve ", "Thirteen ", "Fourteen ", "Fifteen ", "Sixteen ",
    "Seventeen ", "Eighteen ", "Nineteen ",
  ];

  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

  const inWords = (n) => {
    if ((n = n.toString()).length > 9) return "overflow";

    const n_array = ("000000000" + n)
      .substr(-9)
      .match(/^(\d{2})(\d{2})(\d{2})(\d{1})(\d{2})$/);

    if (!n_array) return "";

    let str = "";

    str += n_array[1] != 0 ? (a[Number(n_array[1])] || b[n_array[1][0]] + " " + a[n_array[1][1]]) + "Crore " : "";
    str += n_array[2] != 0 ? (a[Number(n_array[2])] || b[n_array[2][0]] + " " + a[n_array[2][1]]) + "Lakh " : "";
    str += n_array[3] != 0 ? (a[Number(n_array[3])] || b[n_array[3][0]] + " " + a[n_array[3][1]]) + "Thousand " : "";
    str += n_array[4] != 0 ? (a[Number(n_array[4])] || b[n_array[4][0]] + " " + a[n_array[4][1]]) + "Hundred " : "";
    str += n_array[5] != 0
      ? (str !== "" ? "and " : "") + (a[Number(n_array[5])] || b[n_array[5][0]] + " " + a[n_array[5][1]])
      : "";

    return str;
  };

  return `Rupees ${inWords(Math.floor(num)).trim()} Only`;
};

// ======================================================
// FULL TAX INVOICE (ported from MyOrders.jsx buildInvoiceHtml)
// This is the exact "Bill" layout used in the My Orders page — logo,
// three-column info grid, GST/HSN items table, bank details + QR,
// terms & signature. Used as the PDF attachment source.
// ======================================================

const getInvoiceCustomerMobile = (order) =>
  order?.customerPhone ||
  order?.shippingAddress?.phone ||
  "N/A";

const getInvoiceItemHsn = (item) => getItemHsn(item) || "-";

const buildInvoiceHtml = (order, invoiceNumber, billCopy = 1) => {
  const company = COMPANY;
  const casesCount = Number(order.casesNumber) || 0;

  const orderDate = order.createdAt
    ? new Date(order.createdAt).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "2-digit",
        year: "2-digit",
      })
    : "N/A";

  const casesNumber = casesCount > 0 ? String(casesCount) : "";
  const billLabel = billCopy === 2 ? " (Copy 2 – Parcel)" : "";

  const customerState = String(
    order.customerState || order.shippingAddress?.state || "Rajasthan"
  ).trim();
  const customerStateCode = String(order.customerStateCode || "").trim();
  const isIntraState = isRajasthanState(customerState, customerStateCode);

  const customerMobile = getInvoiceCustomerMobile(order);

  const fmt = (n) =>
    Number(n || 0).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const cName = escapeHtml(order.customerName || order.shippingAddress?.name || "Customer");
  const cAddress = escapeHtml(
    order.customerAddress ||
      (order.shippingAddress
        ? [order.shippingAddress.address, order.shippingAddress.city, order.shippingAddress.pincode]
            .filter(Boolean)
            .join(", ")
        : "") ||
      "N/A"
  );
  const cGstin = escapeHtml(order.customerGstin || "N/A");
  const cMobile = escapeHtml(customerMobile);
  const cState = escapeHtml(customerState);
  const cStateCode = escapeHtml(customerStateCode || (isIntraState ? "RJ (08)" : "N/A"));

  const baseUrl = String(process.env.FRONTEND_URL || "https://pedwal.in").replace(/\/+$/, "");
  const logoUrl = `${baseUrl}${LOGO_PATH}`;

  const itemsList = order.items || [];

  const realHsns = [...new Set(itemsList.map((it) => getInvoiceItemHsn(it)).filter((h) => h && h !== "-"))];
  const hsnDisplay = realHsns.length > 0 ? realHsns.join(", ") : "-";

  let itemsTableRows = "";
  let totalTaxable = 0;
  let totalCgst = 0;
  let totalSgst = 0;
  let totalIgst = 0;
  let totalTransport = 0;

  const shippingFee = positive(order.shippingCharge);

  itemsList.forEach((item, i) => {
    const unitPrice = Number(item.price || 0);
    const qty = Number(item.quantity || 1);
    const taxableValue = unitPrice * qty;
    const gstRate = gstRateOf(item);
    const taxAmt = gstRate > 0 ? (taxableValue * gstRate) / 100 : 0;
    const transportAmt = lineTransport(item);

    let cgstRate = 0, sgstRate = 0, igstRate = 0;
    let cgstAmt = 0, sgstAmt = 0, igstAmt = 0;

    if (isIntraState) {
      cgstRate = gstRate / 2;
      sgstRate = gstRate / 2;
      cgstAmt = taxAmt / 2;
      sgstAmt = taxAmt / 2;
    } else {
      igstRate = gstRate;
      igstAmt = taxAmt;
    }

    totalTaxable += taxableValue;
    totalCgst += cgstAmt;
    totalSgst += sgstAmt;
    totalIgst += igstAmt;
    totalTransport += transportAmt;

    const lineTotal = taxableValue + taxAmt + transportAmt;

    itemsTableRows += `
      <tr>
        <td style="text-align:center;">${i + 1}</td>
        <td>${escapeHtml(item.title || item.name || "Product Item")}</td>
        <td style="text-align:center;">${getInvoiceItemHsn(item)}</td>
        <td style="text-align:center;">${qty}</td>
        <td style="text-align:center;">${escapeHtml(item.unit || "PCS")}</td>
        <td style="text-align:right;">${fmt(unitPrice)}</td>
        <td style="text-align:right;font-weight:bold;">${fmt(taxableValue)}</td>
        <td style="text-align:center;">${isIntraState ? cgstRate + "%" : "-"}</td>
        <td style="text-align:right;">${isIntraState ? fmt(cgstAmt) : "-"}</td>
        <td style="text-align:center;">${isIntraState ? sgstRate + "%" : "-"}</td>
        <td style="text-align:right;">${isIntraState ? fmt(sgstAmt) : "-"}</td>
        <td style="text-align:center;">${!isIntraState ? igstRate + "%" : "-"}</td>
        <td style="text-align:right;">${!isIntraState ? fmt(igstAmt) : "-"}</td>
        <td style="text-align:right;">${fmt(transportAmt)}</td>
        <td style="text-align:right;font-weight:bold;">${fmt(lineTotal)}</td>
      </tr>`;
  });

  if (shippingFee > 0) {
    totalTaxable += shippingFee;

    itemsTableRows += `
      <tr>
        <td style="text-align:center;">${itemsList.length + 1}</td>
        <td>Delivery / Shipping Charge</td>
        <td style="text-align:center;">9965</td>
        <td style="text-align:center;">1</td>
        <td style="text-align:center;">NOS</td>
        <td style="text-align:right;">${fmt(shippingFee)}</td>
        <td style="text-align:right;font-weight:bold;">${fmt(shippingFee)}</td>
        <td style="text-align:center;">${isIntraState ? "0%" : "-"}</td>
        <td style="text-align:right;">${isIntraState ? "0.00" : "-"}</td>
        <td style="text-align:center;">${isIntraState ? "0%" : "-"}</td>
        <td style="text-align:right;">${isIntraState ? "0.00" : "-"}</td>
        <td style="text-align:center;">${!isIntraState ? "0%" : "-"}</td>
        <td style="text-align:right;">${!isIntraState ? "0.00" : "-"}</td>
        <td style="text-align:right;">0.00</td>
        <td style="text-align:right;font-weight:bold;">${fmt(shippingFee)}</td>
      </tr>`;
  }

  const totalFilledRows = itemsList.length + (shippingFee > 0 ? 1 : 0);
  const minRows = Math.max(10, totalFilledRows);
  const emptyRow = `<tr>${"<td>&nbsp;</td>".repeat(15)}</tr>`;
  for (let i = totalFilledRows; i < minRows; i++) {
    itemsTableRows += emptyRow;
  }

  const totalGstAmount = totalCgst + totalSgst + totalIgst;
  const computedGrandTotal = totalTaxable + totalGstAmount + totalTransport;
  const finalGrandTotal = Number(order.totalAmount || computedGrandTotal);
  const amountInWords = numberToWords(finalGrandTotal);

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8" />
      <title>Invoice ${escapeHtml(invoiceNumber)}${billLabel}</title>
      <style>
        * { box-sizing: border-box; font-family: Arial, sans-serif; font-size: 11px; }
        body { padding: 10px; background: #fff; color: #000; }
        .invoice-container { width: 100%; max-width: 950px; margin: 0 auto; border: 2px solid #000; padding: 10px; }
        .company-header { display: flex; align-items: center; gap: 12px; border-bottom: 2px solid #000; padding-bottom: 8px; margin-bottom: 5px; }
        .company-logo { width: 70px; height: 70px; object-fit: contain; flex-shrink: 0; }
        .company-info { flex: 1; text-align: center; }
        .company-name { font-size: 20px; font-weight: bold; letter-spacing: 0.5px; }
        .company-sub { font-size: 11px; font-weight: bold; margin-top: 2px; }
        .info-grid { display: grid; grid-template-columns: 1.2fr 1.2fr 1fr; border: 1px solid #000; margin-bottom: 5px; }
        .info-box { padding: 5px; border-right: 1px solid #000; }
        .info-box:last-child { border-right: none; }
        .info-title { font-weight: bold; text-decoration: underline; font-size: 10px; margin-bottom: 4px; display: block; text-transform: uppercase; }
        .info-row { display: flex; margin-bottom: 2px; }
        .info-label { width: 85px; font-weight: bold; flex-shrink: 0; }
        table.invoice-table { width: 100%; border-collapse: collapse; margin-bottom: 5px; }
        table.invoice-table th, table.invoice-table td { border: 1px solid #000; padding: 4px 3px; font-size: 10px; }
        table.invoice-table th { background: #f2f2f2; text-align: center; font-weight: bold; }
        .total-row td { font-weight: bold; background: #fafafa; }
        .summary-table { width: 100%; border-collapse: collapse; margin-bottom: 5px; }
        .summary-table td { border: 1px solid #000; padding: 4px; font-size: 11px; }
        .footer-grid { display: grid; grid-template-columns: 1.5fr 1fr; border: 1px solid #000; margin-top: 5px; }
        .footer-left { border-right: 1px solid #000; padding: 5px; }
        .bank-wrap { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
        .qr-box { text-align: center; flex-shrink: 0; }
        .qr-box img { width: 110px; height: 110px; border: 1px solid #000; padding: 2px; }
        .qr-box div { font-size: 9px; font-weight: bold; margin-top: 2px; }
        .qr-box .upi-id { font-size: 8px; font-weight: normal; max-width: 115px; word-break: break-all; }
        .footer-right { padding: 5px; display: flex; flex-direction: column; justify-content: space-between; }
        .site-link { color: #2B4A5E; text-decoration: none; font-weight: bold; }
      </style>
    </head>
    <body>
      <div class="invoice-container">
        <div class="company-header">
          <img class="company-logo" src="${logoUrl}" alt="Pedwal Logo" />
          <div class="company-info">
            <div class="company-name">${company.name}</div>
            <div class="company-sub">${company.address}</div>
            <div class="company-sub">E-mail Address:- ${company.email}</div>
            <div class="company-sub">Contact no. ${company.phone}</div>
            <div class="company-sub"><a class="site-link" href="${company.website}">${company.website.replace(/^https?:\/\//, "")}</a></div>
          </div>
        </div>

        <div class="info-grid">
          <div class="info-box">
            <span class="info-title">INVOICE DETAILS</span>
            <div class="info-row"><span class="info-label">GSTIN no.</span><span>: ${company.gstin}</span></div>
            <div class="info-row"><span class="info-label">Name</span><span>: ${company.name}</span></div>
            <div class="info-row"><span class="info-label">Address</span><span>: ${company.address}</span></div>
            <div class="info-row"><span class="info-label">Invoice no.</span><span>: <strong>${escapeHtml(invoiceNumber)}</strong></span></div>
            <div class="info-row"><span class="info-label">Invoice Date</span><span>: ${orderDate}</span></div>
            <div class="info-row"><span class="info-label">HSN Code</span><span>: ${hsnDisplay}</span></div>
            <div class="info-row"><span class="info-label">Cases No.</span><span>: ${casesNumber ? escapeHtml(casesNumber) : "____________"}</span></div>
          </div>

          <div class="info-box">
            <span class="info-title">DETAILS OF RECEIVER (BILLED TO)</span>
            <div class="info-row"><span class="info-label">Name</span><span>: ${cName}</span></div>
            <div class="info-row"><span class="info-label">Unique ID</span><span>: ${cMobile}</span></div>
            <div class="info-row"><span class="info-label">Address</span><span>: ${cAddress}</span></div>
            <div class="info-row"><span class="info-label">State</span><span>: ${cState}</span></div>
            <div class="info-row"><span class="info-label">State Code</span><span>: ${cStateCode}</span></div>
            <div class="info-row"><span class="info-label">GSTIN No.</span><span>: ${cGstin}</span></div>
            <div class="info-row"><span class="info-label">GST Type</span><span>: ${isIntraState ? "CGST + SGST (Intra-state)" : "IGST (Inter-state)"}</span></div>
          </div>

          <div class="info-box">
            <span class="info-title">DETAILS OF CONSIGNEE (SHIPPED TO)</span>
            <div class="info-row"><span class="info-label">Name</span><span>: ${cName}</span></div>
            <div class="info-row"><span class="info-label">Address</span><span>: ${cAddress}</span></div>
            <div class="info-row"><span class="info-label">State</span><span>: ${cState}</span></div>
            <div class="info-row"><span class="info-label">State Code</span><span>: ${cStateCode}</span></div>
            <div class="info-row"><span class="info-label">GSTIN no.</span><span>: ${cGstin}</span></div>
          </div>
        </div>

        <table class="invoice-table">
          <thead>
            <tr>
              <th rowspan="2">S.R. NO.</th>
              <th rowspan="2">Description</th>
              <th rowspan="2">HSN Code</th>
              <th rowspan="2">Qty.</th>
              <th rowspan="2">Unit</th>
              <th rowspan="2">Rs / Unit</th>
              <th rowspan="2">Taxable Value</th>
              <th colspan="2">CGST</th>
              <th colspan="2">SGST</th>
              <th colspan="2">IGST</th>
              <th rowspan="2">Transport Charge</th>
              <th rowspan="2">Total</th>
            </tr>
            <tr>
              <th>Rate</th><th>Amount</th>
              <th>Rate</th><th>Amount</th>
              <th>Rate</th><th>Amount</th>
            </tr>
          </thead>
          <tbody>
            ${itemsTableRows}
            <tr class="total-row">
              <td colspan="6" style="text-align:right;">Total</td>
              <td style="text-align:right;">${fmt(totalTaxable)}</td>
              <td></td>
              <td style="text-align:right;">${isIntraState ? fmt(totalCgst) : "-"}</td>
              <td></td>
              <td style="text-align:right;">${isIntraState ? fmt(totalSgst) : "-"}</td>
              <td></td>
              <td style="text-align:right;">${!isIntraState ? fmt(totalIgst) : "-"}</td>
              <td style="text-align:right;">${fmt(totalTransport)}</td>
              <td style="text-align:right;">${fmt(finalGrandTotal)}</td>
            </tr>
          </tbody>
        </table>

        <table class="summary-table">
          <tr><td style="width:200px;font-weight:bold;">Total Taxable Value</td><td>Rs. ${fmt(totalTaxable)}</td></tr>
          ${
            isIntraState
              ? `<tr><td style="font-weight:bold;">Total CGST</td><td>Rs. ${fmt(totalCgst)}</td></tr>
                 <tr><td style="font-weight:bold;">Total SGST</td><td>Rs. ${fmt(totalSgst)}</td></tr>`
              : `<tr><td style="font-weight:bold;">Total IGST</td><td>Rs. ${fmt(totalIgst)}</td></tr>`
          }
          <tr><td style="font-weight:bold;">Total Transportation Charge</td><td>Rs. ${fmt(totalTransport)}</td></tr>
          <tr><td style="font-weight:bold;">Total Invoice Value (in figure)</td><td style="font-weight:bold;font-size:12px;">Rs. ${fmt(finalGrandTotal)}</td></tr>
          <tr><td style="font-weight:bold;">Total Invoice Value (in words)</td><td style="font-weight:bold;font-size:11px;">${amountInWords}</td></tr>
        </table>

        <div class="footer-grid">
          <div class="footer-left">
            <strong>TERMS &amp; CONDITIONS AS BELOW:-</strong><br/>
            1. Goods once sold will not be taken back.<br/>
            2. 18% per month will be charged on the bill if not made within 30 days.<br/>
            3. Subjected to 'RAJASTHAN' jurisdiction only.<br/><br/>
            <div class="bank-wrap">
              <div>
                <strong>BANK DETAILS :</strong><br/>
                NAME: ${company.name}<br/>
                A/C NO.: ${company.accountNo}<br/>
                IFSC CODE: ${company.ifscCode}<br/>
                BANK: ${company.bankName}<br/>
                ADDRESS: ${company.bankAddress}
              </div>
              <div class="qr-box">
                <img src="${PAYMENT_QR_SRC}" alt="Payment QR" />
                <div>SCAN TO PAY</div>
                <div class="upi-id">UPI ID: ${UPI_ID}</div>
                <div>IDFC FIRST Bank</div>
              </div>
            </div>
          </div>
          <div class="footer-right">
            <div><strong>For: ${company.name}</strong></div>
            <div style="margin-top:40px;">
              Signature: ________________________<br/>
              Name: ${company.proprietor}<br/>
              Status: PROPRIETOR<br/>
              Date: ${orderDate}
            </div>
          </div>
        </div>
      </div>
    </body>
    </html>`;
};

// ======================================================
// Shared, reusable headless browser instance.
// Launching Chromium is the slow/expensive part of PDF generation, so one
// instance is kept alive and reused across every invoice instead of being
// launched and closed for each email.
// ======================================================
let browserPromise = null;

const getBrowser = async () => {
  if (!browserPromise) {
    browserPromise = (async () => {
      const executablePath = await chromium.executablePath();
      return puppeteer.launch({
        args: chromium.args,
        defaultViewport: chromium.defaultViewport,
        executablePath,
        headless: chromium.headless,
      });
    })().catch((err) => {
      browserPromise = null; // allow a retry on the next call
      throw err;
    });
  }
  return browserPromise;
};

// ======================================================
// Builds the bill as an actual PDF attachment, using the full tax-invoice
// layout above. Falls back to an .html attachment ONLY if PDF rendering
// genuinely fails (e.g. Chromium couldn't launch) — logged loudly so it's
// easy to spot in Render logs.
// ======================================================
const buildBillAttachment = async (order, invoiceNumber, billCopy = 1) => {
  const billHtml = buildInvoiceHtml(order, invoiceNumber, billCopy);
  const safeInvoice = String(invoiceNumber || "bill").replace(/[^a-zA-Z0-9_-]/g, "_");

  let page;
  try {
    const browser = await getBrowser();
    page = await browser.newPage();
    await page.setContent(billHtml, { waitUntil: "networkidle0" });

    const pdfBuffer = await page.pdf({
      format: "A3",
      landscape: true,
      printBackground: true,
      margin: { top: "16px", bottom: "16px", left: "16px", right: "16px" },
    });

    return {
      filename: `Invoice-${safeInvoice}.pdf`,
      content: Buffer.from(pdfBuffer).toString("base64"),
    };
  } catch (err) {
    console.error(
      "### PDF GENERATION FAILED — sending .html bill instead. Fix this! Error:",
      err.message
    );
    return {
      filename: `Invoice-${safeInvoice}.html`,
      content: Buffer.from(billHtml, "utf-8").toString("base64"),
    };
  } finally {
    if (page) {
      try {
        await page.close();
      } catch (_) {
        // ignore close errors
      }
    }
  }
};

let cachedResend = null;
let cachedApiKey = "";

const getResendClient = () => {
  const apiKey =
    process.env.Email_Key || process.env.RESEND_API_KEY || process.env.Key;
  if (!apiKey) return null;

  if (cachedResend && cachedApiKey === apiKey) {
    return cachedResend;
  }

  cachedApiKey = apiKey;
  cachedResend = new Resend(apiKey);
  return cachedResend;
};

const getFromAddress = (displayName) => {
  const configured = String(
    process.env.RESEND_FROM_EMAIL ||
      process.env.EMAIL_FROM ||
      (process.env.NODE_ENV === "production"
        ? "noreply@pedwal.in"
        : "onboarding@resend.dev")
  ).trim();

  if (!configured) return "";
  if (configured.includes("<") && configured.includes(">")) {
    return configured;
  }
  return `"${displayName}" <${configured}>`;
};

const sendOrderEmails = async (orderDoc, OrderModel) => {
  const result = { customer: false, admin: false };

  try {
    const resend = getResendClient();
    const fromCustomer = getFromAddress(COMPANY.name);
    const fromAdmin = getFromAddress(`${COMPANY.name} Orders`);

    if (!resend || !fromCustomer) {
      console.warn(
        "Email_Key / RESEND_API_KEY / RESEND_FROM_EMAIL missing – order emails skipped"
      );
      return result;
    }

    const order =
      orderDoc && typeof orderDoc.toObject === "function"
        ? orderDoc.toObject()
        : orderDoc || {};

    const invoiceNumber = await getInvoiceNumber(OrderModel, order);
    const customer = getCustomer(order);
    const shortId = String(order._id || "").slice(-8).toUpperCase();
    const adminRecipient = process.env.ADMIN_EMAIL || COMPANY.email;

    const attachments = [await buildBillAttachment(order, invoiceNumber, 1)];

    if (customer.email) {
      try {
        const { error } = await resend.emails.send({
          from: fromCustomer,
          to: [customer.email],
          subject: `Order Confirmed #${shortId} – Payment Successful | ${COMPANY.name}`,
          attachments,
          html: buildOrderSummaryHtml({
            order,
            invoiceNumber,
            audience: "customer",
            intro: {
              title: `Thank you for your order, ${customer.name}!`,
              text: "We have received your payment. Here are your ordered product details and attached bill.",
            },
          }),
        });

        if (error) {
          console.error("Customer order email (Resend) failed:", error);
        } else {
          result.customer = true;
        }
      } catch (err) {
        console.error("Customer order email failed:", err.message);
      }
    }

    if (adminRecipient) {
      try {
        const { error } = await resend.emails.send({
          from: fromAdmin,
          to: [adminRecipient],
          subject: `New Paid Order #${shortId} – ${customer.name} – ${inr(order.totalAmount)}`,
          attachments,
          html: buildOrderSummaryHtml({
            order,
            invoiceNumber,
            audience: "admin",
            intro: {
              title: "New order received",
              text: "A customer has completed the payment. Ordered product details and bill are attached.",
            },
          }),
        });

        if (error) {
          console.error("Admin order email (Resend) failed:", error);
        } else {
          result.admin = true;
        }
      } catch (err) {
        console.error("Admin order email failed:", err.message);
      }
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
  buildBillAttachment,
  buildInvoiceHtml,
};
