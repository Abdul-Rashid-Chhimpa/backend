// ======================================================
// orderEmail.js   (BACKEND – put it next to your payment routes)
//
// Sends, right after a payment is verified as SUCCESS:
//   1) Customer  -> order confirmation (all order details) + Bill 1 attached
//   2) Admin     -> new order mail (all details) + the same Bill 1 attached
//
// Install:   npm i nodemailer
// Optional:  npm i puppeteer      (to attach the bill as a PDF;
//            without it the bill is attached as an .html file in the same format)
//
// Render Build Command (if using puppeteer):
//   npm install && npx puppeteer browsers install chrome
//
// .env needed:
//   MAIL_USER=pedwalifecreation4u@gmail.com
//   MAIL_PASS=<gmail app password>          (Google account -> Security -> App passwords)
//   ADMIN_EMAIL=pedwalifecreation4u@gmail.com   (optional, defaults to MAIL_USER)
//   FRONTEND_URL=https://pedwal.in              (logo is loaded from FRONTEND_URL/logowithqoute.png)
// ======================================================

const nodemailer = require("nodemailer");

// ------------------------------------------------------
// SETTINGS (same values as the frontend bill)
// ------------------------------------------------------

const INVOICE_PREFIX = "PLC";
const COMPANY_STATE = "rajasthan";
const LOGO_PATH = "/logowithqoute.png";
const TRANSPORT_MULTIPLY_QTY = false;
const UPI_ID = "pedwallifecreation4u@idfcbank";

const COMPANY = {
  name: "PEDWAL LIFE CREATION",
  address: "NAGAUR-341001, RAJASTHAN",
  email: "pedwalifecreation4u@gmail.com",
  phone: "+91 9887663598, +91 7412945826",
  gstin: "08AMKPA3583G1Z2",
  bankName: "IDFC FIRST BANK",
  accountNo: "10281392354",
  ifscCode: "IDFB0043314",
  bankAddress: "NAGAUR-341001 (RAJ)",
  proprietor: "Mohammed Arif",
};

const PAYMENT_QR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45" shape-rendering="crispEdges"><rect width="45" height="45" fill="#fff"/><path fill="#000" d="M4 4h7v1h-7zM12 4h2v1h-2zM15 4h2v1h-2zM19 4h1v1h-1zM21 4h1v1h-1zM23 4h3v1h-3zM27 4h6v1h-6zM34 4h7v1h-7zM4 5h1v1h-1zM10 5h1v1h-1zM12 5h1v1h-1zM14 5h2v1h-2zM18 5h1v1h-1zM22 5h2v1h-2zM25 5h1v1h-1zM27 5h3v1h-3zM34 5h1v1h-1zM40 5h1v1h-1zM4 6h1v1h-1zM6 6h3v1h-3zM10 6h1v1h-1zM12 6h2v1h-2zM15 6h2v1h-2zM20 6h1v1h-1zM22 6h2v1h-2zM25 6h5v1h-5zM31 6h1v1h-1zM34 6h1v1h-1zM36 6h3v1h-3zM40 6h1v1h-1zM4 7h1v1h-1zM6 7h3v1h-3zM10 7h1v1h-1zM14 7h2v1h-2zM17 7h2v1h-2zM21 7h1v1h-1zM24 7h2v1h-2zM27 7h1v1h-1zM29 7h1v1h-1zM32 7h1v1h-1zM34 7h1v1h-1zM36 7h3v1h-3zM40 7h1v1h-1zM4 8h1v1h-1zM6 8h3v1h-3zM10 8h1v1h-1zM12 8h4v1h-4zM17 8h1v1h-1zM19 8h2v1h-2zM22 8h1v1h-1zM25 8h1v1h-1zM32 8h1v1h-1zM34 8h1v1h-1zM36 8h3v1h-3zM40 8h1v1h-1zM4 9h1v1h-1zM10 9h1v1h-1zM13 9h1v1h-1zM15 9h2v1h-2zM18 9h1v1h-1zM24 9h4v1h-4zM30 9h1v1h-1zM34 9h1v1h-1zM40 9h1v1h-1zM4 10h7v1h-7zM12 10h1v1h-1zM14 10h1v1h-1zM16 10h1v1h-1zM18 10h1v1h-1zM20 10h1v1h-1zM22 10h1v1h-1zM24 10h1v1h-1zM26 10h1v1h-1zM28 10h1v1h-1zM30 10h1v1h-1zM32 10h1v1h-1zM34 10h7v1h-7zM13 11h1v1h-1zM15 11h1v1h-1zM17 11h3v1h-3zM21 11h3v1h-3zM25 11h1v1h-1zM27 11h3v1h-3zM32 11h1v1h-1zM4 12h1v1h-1zM7 12h7v1h-7zM15 12h1v1h-1zM23 12h1v1h-1zM25 12h2v1h-2zM31 12h1v1h-1zM33 12h1v1h-1zM36 12h1v1h-1zM38 12h3v1h-3zM18 13h1v1h-1zM20 13h3v1h-3zM27 13h1v1h-1zM30 13h1v1h-1zM33 13h5v1h-5zM4 14h1v1h-1zM6 14h1v1h-1zM8 14h4v1h-4zM13 14h3v1h-3zM17 14h1v1h-1zM19 14h11v1h-11zM32 14h2v1h-2zM35 14h1v1h-1zM37 14h2v1h-2zM40 14h1v1h-1zM6 15h1v1h-1zM8 15h2v1h-2zM11 15h4v1h-4zM16 15h1v1h-1zM18 15h1v1h-1zM20 15h2v1h-2zM23 15h2v1h-2zM28 15h1v1h-1zM30 15h1v1h-1zM34 15h2v1h-2zM38 15h3v1h-3zM4 16h1v1h-1zM6 16h1v1h-1zM9 16h2v1h-2zM13 16h2v1h-2zM16 16h5v1h-5zM28 16h1v1h-1zM32 16h3v1h-3zM39 16h2v1h-2zM5 17h1v1h-1zM9 17h1v1h-1zM13 17h1v1h-1zM15 17h3v1h-3zM19 17h2v1h-2zM22 17h1v1h-1zM25 17h1v1h-1zM27 17h1v1h-1zM30 17h4v1h-4zM36 17h1v1h-1zM38 17h1v1h-1zM6 18h1v1h-1zM9 18h3v1h-3zM13 18h2v1h-2zM16 18h1v1h-1zM19 18h2v1h-2zM22 18h2v1h-2zM25 18h1v1h-1zM31 18h3v1h-3zM38 18h3v1h-3zM4 19h2v1h-2zM7 19h1v1h-1zM9 19h1v1h-1zM13 19h1v1h-1zM16 19h1v1h-1zM19 19h1v1h-1zM25 19h2v1h-2zM29 19h1v1h-1zM32 19h2v1h-2zM36 19h1v1h-1zM38 19h1v1h-1zM40 19h1v1h-1zM6 20h2v1h-2zM9 20h2v1h-2zM12 20h1v1h-1zM14 20h1v1h-1zM21 20h2v1h-2zM27 20h2v1h-2zM30 20h2v1h-2zM33 20h2v1h-2zM38 20h3v1h-3zM5 21h2v1h-2zM12 21h1v1h-1zM14 21h2v1h-2zM17 21h2v1h-2zM21 21h1v1h-1zM26 21h1v1h-1zM32 21h1v1h-1zM37 21h1v1h-1zM4 22h1v1h-1zM9 22h3v1h-3zM13 22h2v1h-2zM16 22h3v1h-3zM20 22h2v1h-2zM23 22h1v1h-1zM25 22h2v1h-2zM28 22h3v1h-3zM32 22h1v1h-1zM36 22h1v1h-1zM38 22h1v1h-1zM40 22h1v1h-1zM4 23h2v1h-2zM9 23h1v1h-1zM12 23h1v1h-1zM14 23h1v1h-1zM16 23h2v1h-2zM19 23h2v1h-2zM22 23h3v1h-3zM26 23h2v1h-2zM29 23h1v1h-1zM32 23h2v1h-2zM39 23h2v1h-2zM5 24h3v1h-3zM9 24h2v1h-2zM12 24h1v1h-1zM15 24h4v1h-4zM20 24h2v1h-2zM23 24h2v1h-2zM28 24h1v1h-1zM30 24h2v1h-2zM33 24h5v1h-5zM39 24h2v1h-2zM5 25h2v1h-2zM16 25h1v1h-1zM18 25h2v1h-2zM21 25h4v1h-4zM27 25h1v1h-1zM29 25h3v1h-3zM33 25h1v1h-1zM35 25h2v1h-2zM39 25h1v1h-1zM5 26h4v1h-4zM10 26h2v1h-2zM13 26h1v1h-1zM19 26h2v1h-2zM24 26h5v1h-5zM30 26h3v1h-3zM34 26h1v1h-1zM36 26h3v1h-3zM40 26h1v1h-1zM9 27h1v1h-1zM11 27h2v1h-2zM14 27h2v1h-2zM18 27h1v1h-1zM20 27h1v1h-1zM22 27h3v1h-3zM26 27h1v1h-1zM29 27h2v1h-2zM33 27h2v1h-2zM38 27h2v1h-2zM4 28h3v1h-3zM10 28h1v1h-1zM14 28h3v1h-3zM19 28h1v1h-1zM21 28h1v1h-1zM24 28h5v1h-5zM33 28h1v1h-1zM35 28h3v1h-3zM40 28h1v1h-1zM4 29h1v1h-1zM6 29h2v1h-2zM9 29h1v1h-1zM11 29h1v1h-1zM14 29h1v1h-1zM17 29h2v1h-2zM22 29h2v1h-2zM30 29h2v1h-2zM33 29h1v1h-1zM36 29h1v1h-1zM39 29h1v1h-1zM4 30h2v1h-2zM7 30h1v1h-1zM10 30h4v1h-4zM17 30h3v1h-3zM21 30h1v1h-1zM25 30h1v1h-1zM27 30h5v1h-5zM34 30h1v1h-1zM36 30h5v1h-5zM4 31h1v1h-1zM6 31h4v1h-4zM12 31h3v1h-3zM16 31h2v1h-2zM20 31h1v1h-1zM22 31h2v1h-2zM26 31h1v1h-1zM30 31h1v1h-1zM34 31h1v1h-1zM36 31h1v1h-1zM4 32h1v1h-1zM6 32h2v1h-2zM9 32h2v1h-2zM13 32h2v1h-2zM17 32h3v1h-3zM23 32h2v1h-2zM26 32h1v1h-1zM28 32h2v1h-2zM31 32h8v1h-8zM12 33h2v1h-2zM15 33h2v1h-2zM19 33h1v1h-1zM21 33h6v1h-6zM29 33h1v1h-1zM31 33h2v1h-2zM36 33h2v1h-2zM39 33h1v1h-1zM4 34h7v1h-7zM12 34h1v1h-1zM16 34h1v1h-1zM18 34h6v1h-6zM27 34h1v1h-1zM29 34h2v1h-2zM32 34h1v1h-1zM34 34h1v1h-1zM36 34h1v1h-1zM39 34h2v1h-2zM4 35h1v1h-1zM10 35h1v1h-1zM12 35h2v1h-2zM15 35h2v1h-2zM19 35h1v1h-1zM25 35h1v1h-1zM28 35h3v1h-3zM32 35h1v1h-1zM36 35h1v1h-1zM39 35h1v1h-1zM4 36h1v1h-1zM6 36h3v1h-3zM10 36h1v1h-1zM12 36h2v1h-2zM15 36h1v1h-1zM19 36h2v1h-2zM22 36h1v1h-1zM24 36h2v1h-2zM27 36h3v1h-3zM31 36h7v1h-7zM4 37h1v1h-1zM6 37h3v1h-3zM10 37h1v1h-1zM12 37h5v1h-5zM24 37h3v1h-3zM29 37h7v1h-7zM37 37h2v1h-2zM4 38h1v1h-1zM6 38h3v1h-3zM10 38h1v1h-1zM13 38h1v1h-1zM15 38h1v1h-1zM17 38h2v1h-2zM22 38h1v1h-1zM25 38h1v1h-1zM27 38h2v1h-2zM31 38h1v1h-1zM33 38h1v1h-1zM35 38h3v1h-3zM39 38h2v1h-2zM4 39h1v1h-1zM10 39h1v1h-1zM13 39h1v1h-1zM18 39h2v1h-2zM21 39h1v1h-1zM31 39h10v1h-10zM4 40h7v1h-7zM12 40h5v1h-5zM20 40h1v1h-1zM23 40h2v1h-2zM28 40h1v1h-1zM31 40h1v1h-1zM40 40h1v1h-1z"/></svg>`;

const PAYMENT_QR_SRC = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  PAYMENT_QR_SVG
)}`;

// ------------------------------------------------------
// SMALL HELPERS
// ------------------------------------------------------

const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&")
    .replace(/</g, "<")
    .replace(/>/g, ">")
    .replace(/"/g, "&" + "quot;");


const fmt = (n) =>
  Number(n || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const inr = (n) =>
  `Rs. ${Number(n || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;

const positive = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const numberToWords = (num) => {
  if (!num || isNaN(num)) return "Rupees Zero Only";

  const a = [
    "", "One ", "Two ", "Three ", "Four ", "Five ", "Six ", "Seven ", "Eight ",
    "Nine ", "Ten ", "Eleven ", "Twelve ", "Thirteen ", "Fourteen ", "Fifteen ",
    "Sixteen ", "Seventeen ", "Eighteen ", "Nineteen ",
  ];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

  const inWords = (n) => {
    if ((n = n.toString()).length > 9) return "overflow";

    const m = ("000000000" + n)
      .substr(-9)
      .match(/^(\d{2})(\d{2})(\d{2})(\d{1})(\d{2})$/);

    if (!m) return "";

    const part = (x) => a[Number(x)] || b[x[0]] + " " + a[x[1]];

    let str = "";
    str += m[1] != 0 ? part(m[1]) + "Crore " : "";
    str += m[2] != 0 ? part(m[2]) + "Lakh " : "";
    str += m[3] != 0 ? part(m[3]) + "Thousand " : "";
    str += m[4] != 0 ? a[Number(m[4])] + "Hundred " : "";
    str += m[5] != 0 ? (str !== "" ? "and " : "") + part(m[5]) : "";

    return str;
  };

  return `Rupees ${inWords(Math.floor(num)).trim()} Only`;
};

const getFinancialYearLabel = (dateValue) => {
  const d = new Date(dateValue);
  if (isNaN(d.getTime())) return "00-00";
  const startYear = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return `${String(startYear).slice(-2)}-${String(startYear + 1).slice(-2)}`;
};

// ------------------------------------------------------
// INVOICE NUMBER – same serial logic as the website (starts from 1001
// per financial year, ordered by order creation time)
//   OrderModel = your mongoose Order model
// ------------------------------------------------------

const getInvoiceNumber = async (OrderModel, order) => {
  if (order.invoiceNumber) return order.invoiceNumber;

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
// CUSTOMER DETAILS (read from the saved order)
// ------------------------------------------------------

const getCustomer = (order) => {
  const ship = order.shippingAddress && typeof order.shippingAddress === "object"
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
    uniqueId: order.customerUniqueId || order.customerPhone || ship.phone || String(order._id),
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

// ------------------------------------------------------
// BILL (INVOICE) HTML – exactly the same layout as the website bill
// ------------------------------------------------------

const buildInvoiceHtml = ({ order, invoiceNumber, billCopy = 1 }) => {
  const customer = getCustomer(order);
  const items = order.items || [];

  const orderDate = new Date(order.createdAt || Date.now()).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    timeZone: "Asia/Kolkata",
  });

  const casesCount = Number(order.casesNumber) || 0;
  const casesNumber = casesCount > 0 ? String(casesCount) : "";

  const billLabel = billCopy === 2 ? " (Copy 2 – Parcel)" : "";

  const isIntraState = isRajasthanState(customer.state, customer.stateCode);

  const cName = escapeHtml(customer.name);
  const cAddress = escapeHtml(customer.address);
  const cGstin = escapeHtml(customer.gstin);
  const cMobile = escapeHtml(customer.uniqueId);
  const cState = escapeHtml(customer.state);
  const cStateCode = escapeHtml(customer.stateCode || (isIntraState ? "RJ (08)" : "N/A"));

  const frontend = String(process.env.FRONTEND_URL || "https://pedwal.in").replace(/\/$/, "");
  const logoUrl = `${frontend}${LOGO_PATH}`;

  const realHsns = [
    ...new Set(items.map((it) => String(it.hsnCode || "").trim()).filter(Boolean)),
  ];
  const hsnDisplay = realHsns.length > 0 ? realHsns.join(", ") : "-";

  let rows = "";
  let totalTaxable = 0;
  let totalCgst = 0;
  let totalSgst = 0;
  let totalIgst = 0;
  let totalTransport = 0;

  const shippingFee = positive(order.shippingCharge);

  items.forEach((item, i) => {
    const unitPrice = Number(item.price || 0);
    const qty = Number(item.quantity || 1);
    const taxable = unitPrice * qty;
    const gstRate = gstRateOf(item);
    const taxAmt = gstRate > 0 ? (taxable * gstRate) / 100 : 0;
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

    totalTaxable += taxable;
    totalCgst += cgstAmt;
    totalSgst += sgstAmt;
    totalIgst += igstAmt;
    totalTransport += transportAmt;

    const lineTotal = taxable + taxAmt + transportAmt;

    rows += `
      <tr>
        <td style="text-align:center;">${i + 1}</td>
        <td>${escapeHtml(item.title || item.name || "Product Item")}</td>
        <td style="text-align:center;">${escapeHtml(String(item.hsnCode || "").trim() || "-")}</td>
        <td style="text-align:center;">${qty}</td>
        <td style="text-align:center;">${escapeHtml(item.unit || "PCS")}</td>
        <td style="text-align:right;">${fmt(unitPrice)}</td>
        <td style="text-align:right;font-weight:bold;">${fmt(taxable)}</td>
        <td style="text-align:center;">${isIntraState ? cgstRate + "%" : "-"}</td>
        <td style="text-align:right;">${isIntraState ? fmt(cgstAmt) : "-"}</td>
        <td style="text-align:center;">${isIntraState ? sgstRate + "%" : "-"}</td>
        <td style="text-align:right;">${isIntraState ? fmt(sgstAmt) : "-"}</td>
        <td style="text-align:center;">${!isIntraState ? igstRate + "%" : "-"}</td>
        <td style="text-align:right;">${!isIntraState ? fmt(igstAmt) : "-"}</td>
        <td style="text-align:right;">${fmt(transportAmt)}</td>
        <td style="text-align:right;font-weight:bold;">${fmt(lineTotal)}</td>
      </tr>
    `;
  });

  if (shippingFee > 0) {
    totalTaxable += shippingFee;

    rows += `
      <tr>
        <td style="text-align:center;">${items.length + 1}</td>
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
      </tr>
    `;
  }

  // Empty rows – always exactly 15 cells (same as the table header)
  const filled = items.length + (shippingFee > 0 ? 1 : 0);
  const emptyRow = `<tr>${"<td> </td>".repeat(15)}</tr>`;
  for (let i = filled; i < Math.max(10, filled); i++) rows += emptyRow;

  const computedGrandTotal = totalTaxable + totalCgst + totalSgst + totalIgst + totalTransport;

  // The amount actually paid wins; the computed value is only a fallback
  const finalGrandTotal = Number(order.totalAmount || computedGrandTotal);

  const amountInWords = numberToWords(finalGrandTotal);

  const invoiceTitle = `Invoice_${invoiceNumber.replace(/\//g, "-")}${billLabel}`;

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8" />
      <title>${escapeHtml(invoiceTitle)}</title>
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
        @media print {
          body { padding: 0; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      </style>
    </head>
    <body>
      <div class="invoice-container">

        <div class="company-header">
          <img class="company-logo" src="${escapeHtml(logoUrl)}" alt="Pedwal Logo" onerror="this.style.display='none'" />
          <div class="company-info">
            <div class="company-name">${escapeHtml(COMPANY.name)}</div>
            <div class="company-sub">${escapeHtml(COMPANY.address)}</div>
            <div class="company-sub">E-mail Address:- ${escapeHtml(COMPANY.email)}</div>
            <div class="company-sub">Contact no. ${escapeHtml(COMPANY.phone)}</div>
          </div>
        </div>

        <div class="info-grid">

          <div class="info-box">
            <span class="info-title">INVOICE DETAILS</span>
            <div class="info-row"><span class="info-label">GSTIN no.</span><span>: ${escapeHtml(COMPANY.gstin)}</span></div>
            <div class="info-row"><span class="info-label">Name</span><span>: ${escapeHtml(COMPANY.name)}</span></div>
            <div class="info-row"><span class="info-label">Address</span><span>: ${escapeHtml(COMPANY.address)}</span></div>
            <div class="info-row"><span class="info-label">Invoice no.</span><span>: <strong>${escapeHtml(invoiceNumber)}</strong></span></div>
            <div class="info-row"><span class="info-label">Invoice Date</span><span>: ${orderDate}</span></div>
            <div class="info-row"><span class="info-label">HSN Code</span><span>: ${escapeHtml(hsnDisplay)}</span></div>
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
            ${rows}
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
          <tr>
            <td style="width:200px;font-weight:bold;">Total Taxable Value</td>
            <td>Rs. ${fmt(totalTaxable)}</td>
          </tr>
          ${
            isIntraState
              ? `
          <tr><td style="font-weight:bold;">Total CGST</td><td>Rs. ${fmt(totalCgst)}</td></tr>
          <tr><td style="font-weight:bold;">Total SGST</td><td>Rs. ${fmt(totalSgst)}</td></tr>
          `
              : `
          <tr><td style="font-weight:bold;">Total IGST</td><td>Rs. ${fmt(totalIgst)}</td></tr>
          `
          }
          <tr>
            <td style="font-weight:bold;">Total Transportation Charge</td>
            <td>Rs. ${fmt(totalTransport)}</td>
          </tr>
          <tr>
            <td style="font-weight:bold;">Total Invoice Value (in figure)</td>
            <td style="font-weight:bold;font-size:12px;">Rs. ${fmt(finalGrandTotal)}</td>
          </tr>
          <tr>
            <td style="font-weight:bold;">Total Invoice Value (in words)</td>
            <td style="font-weight:bold;font-size:11px;">${escapeHtml(amountInWords)}</td>
          </tr>
        </table>

        <div class="footer-grid">
          <div class="footer-left">
            <strong>TERMS & CONDITIONS AS BELOW:-</strong><br />
            1. Goods once sold will not be taken back.<br />
            2. 18% per month will be charged on the bill if not made within 30 days.<br />
            3. Subjected to 'RAJASTHAN' jurisdiction only.<br /><br />

            <div class="bank-wrap">
              <div>
                <strong>BANK DETAILS :</strong><br />
                NAME: ${escapeHtml(COMPANY.name)}<br />
                A/C NO.: ${escapeHtml(COMPANY.accountNo)}<br />
                IFSC CODE: ${escapeHtml(COMPANY.ifscCode)}<br />
                BANK: ${escapeHtml(COMPANY.bankName)}<br />
                ADDRESS: ${escapeHtml(COMPANY.bankAddress)}
              </div>

              <div class="qr-box">
                <img src="${PAYMENT_QR_SRC}" alt="Payment QR" />
                <div>SCAN TO PAY</div>
                <div class="upi-id">UPI ID: ${escapeHtml(UPI_ID)}</div>
                <div>IDFC FIRST Bank</div>
              </div>
            </div>
          </div>

          <div class="footer-right">
            <div><strong>For: ${escapeHtml(COMPANY.name)}</strong></div>
            <div style="margin-top:40px;">
              Signature: ________________________<br />
              Name: ${escapeHtml(COMPANY.proprietor)}<br />
              Status: PROPRIETOR<br />
              Date: ${orderDate}
            </div>
          </div>
        </div>

      </div>
    </body>
    </html>
  `;
};

// ------------------------------------------------------
// BILL FILE – PDF if puppeteer is installed, otherwise the same bill as .html
// ------------------------------------------------------

const buildBillAttachment = async (html, invoiceNumber) => {
  const baseName = `Invoice_${invoiceNumber.replace(/\//g, "-")}`;

  try {
    // eslint-disable-next-line global-require
    const puppeteer = require("puppeteer");

    const launchOptions = {
      headless: "new",
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
      ],
    };

    if (process.env.PUPPETEER_CACHE_DIR) {
      launchOptions.userDataDir = undefined;
    }

    const browser = await puppeteer.launch(launchOptions);

    try {
      const page = await browser.newPage();

      await page.setContent(html, { waitUntil: "networkidle0", timeout: 20000 });

      const pdf = await page.pdf({
        format: "A4",
        landscape: true,
        printBackground: true,
        margin: { top: "8mm", bottom: "8mm", left: "8mm", right: "8mm" },
      });

      return {
        filename: `${baseName}.pdf`,
        content: pdf,
        contentType: "application/pdf",
      };
    } finally {
      await browser.close();
    }
  } catch (err) {
    console.warn("PDF bill could not be generated, attaching HTML bill:", err.message);

    return {
      filename: `${baseName}.html`,
      content: Buffer.from(html, "utf-8"),
      contentType: "text/html",
    };
  }
};

// ------------------------------------------------------
// EMAIL BODY (order details)
// ------------------------------------------------------

const buildOrderSummaryHtml = ({ order, invoiceNumber, intro, audience }) => {
  const customer = getCustomer(order);
  const items = order.items || [];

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

  const itemRows = items
    .map(
      (it) => `
      <tr>
        <td style="padding:8px;border-bottom:1px solid #E6E8EB;">${escapeHtml(it.title || it.name || "Product")}</td>
        <td style="padding:8px;border-bottom:1px solid #E6E8EB;text-align:center;">${Number(it.quantity || 1)}</td>
        <td style="padding:8px;border-bottom:1px solid #E6E8EB;text-align:right;">${inr(it.price)}</td>
        <td style="padding:8px;border-bottom:1px solid #E6E8EB;text-align:center;">${gstRateOf(it)}%</td>
        <td style="padding:8px;border-bottom:1px solid #E6E8EB;text-align:right;">${inr(lineTransport(it))}</td>
        <td style="padding:8px;border-bottom:1px solid #E6E8EB;text-align:right;">${inr(Number(it.price || 0) * Number(it.quantity || 1))}</td>
      </tr>`
    )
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

  return `
  <div style="font-family:Arial,Helvetica,sans-serif;background:#F5F6F4;padding:20px;color:#15181C;">
    <div style="max-width:680px;margin:0 auto;background:#FBFAF8;border:1px solid #E6E8EB;border-radius:16px;overflow:hidden;">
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
              <th style="padding:8px;text-align:left;">Item</th>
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
          <tr><td style="padding:3px 0;color:#6B7280;">GST</td><td style="text-align:right;">${inr(gstTotal)}</td></tr>
          <tr><td style="padding:3px 0;color:#6B7280;">Transportation charge</td><td style="text-align:right;">${inr(transport)}</td></tr>
          <tr><td style="padding:8px 0;font-weight:bold;font-size:16px;border-top:1px solid #E6E8EB;">Total paid</td>
              <td style="text-align:right;font-weight:bold;font-size:16px;color:#C97F0F;border-top:1px solid #E6E8EB;">${inr(order.totalAmount)}</td></tr>
        </table>

        <p style="margin:16px 0 0;font-size:13px;color:#6B7280;">
          Your bill (Bill 1) is attached to this email. Bill 2 will be available in
          <b>My Orders</b> once your parcel details are updated.
        </p>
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
//
//   await sendOrderEmails(order, Order)
//     order = the saved order document (plain object or mongoose doc)
//     Order = your mongoose Order model (used for the invoice serial number)
//
// Returns { customer: boolean, admin: boolean }
// Never throws – a mail problem must never break the payment flow.
// ------------------------------------------------------

const sendOrderEmails = async (orderDoc, OrderModel) => {
  const result = { customer: false, admin: false };

  try {
    if (!process.env.MAIL_USER || !process.env.MAIL_PASS) {
      console.warn("MAIL_USER / MAIL_PASS missing – order emails skipped");
      return result;
    }

    const order = typeof orderDoc.toObject === "function" ? orderDoc.toObject() : orderDoc;

    const invoiceNumber = await getInvoiceNumber(OrderModel, order);

    const html = buildInvoiceHtml({ order, invoiceNumber, billCopy: 1 });

    const attachment = await buildBillAttachment(html, invoiceNumber);

    const mail = getTransporter();

    const customer = getCustomer(order);

    const shortId = String(order._id).slice(-8).toUpperCase();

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
              text: "We have received your payment. Here are your order details.",
            },
          }),
          attachments: [attachment],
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
            text: "A customer has completed the payment. The bill is attached.",
          },
        }),
        attachments: [attachment],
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

module.exports = { sendOrderEmails, buildInvoiceHtml, getInvoiceNumber };
