const { Resend } = require("resend");
// NEW: renders the bill HTML into a real PDF file (instead of an .html file)
const puppeteer = require("puppeteer");

const INVOICE_PREFIX = "PLC";
const COMPANY_STATE = "rajasthan";
const TRANSPORT_MULTIPLY_QTY = false;

const COMPANY = {
  name: "PEDWAL LIFE CREATION",
  address: "NAGAUR-341001, RAJASTHAN",
  email: "pedwalifecreation4u@gmail.com",
  phone: "+91 9887663598, +91 7412945826",
  gstin: "08AMKPA3583G1Z2",
  website: "https://www.pedwal.in", // NEW
};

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
// NEW: the product table is wrapped in a horizontally-scrollable div so
// it never gets squished/cut off on narrow mobile screens — it scrolls
// sideways instead. A minimum table width forces that scroll to kick in
// rather than letting columns collapse unreadably.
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

        <!-- NEW: scroll wrapper so the table scrolls sideways on mobile instead of getting cut off -->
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
// BILL HTML used as the source for the PDF (full invoice document,
// fixed desktop-style width — this is a print-style document, not an
// email-client view, so it is not built to be scrolled on a phone).
// ======================================================
const buildBillHtmlDocument = (order, invoiceNumber) => {
  const customer = getCustomer(order);
  const { items, isIntraState, subtotal, gstTotal, transport, grandTotal } =
    computeTotals(order, customer);

  const orderDate = new Date(order.createdAt || Date.now()).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  });

  const rows = items
    .map((it, idx) => {
      const qty = Number(it.quantity || 1);
      const unitPrice = Number(it.price || 0);
      const lineAmount = unitPrice * qty;
      const rate = gstRateOf(it);
      const itemTransport = lineTransport(it);
      return `
      <tr>
        <td>${idx + 1}</td>
        <td><b>${escapeHtml(it.title || it.name || "Product")}</b><br/><small>HSN: ${escapeHtml(it.hsnCode || "-")} | Unit: ${escapeHtml(it.unit || "PCS")}</small></td>
        <td style="text-align:center;">${qty}</td>
        <td style="text-align:right;">${inr(unitPrice)}</td>
        <td style="text-align:center;">${rate}%</td>
        <td style="text-align:right;">${inr(itemTransport)}</td>
        <td style="text-align:right;"><b>${inr(lineAmount)}</b></td>
      </tr>`;
    })
    .join("");

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Invoice ${escapeHtml(invoiceNumber)}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #15181C; margin: 24px; }
    .box { max-width: 800px; margin: auto; border: 1px solid #D1D5DB; padding: 24px; border-radius: 8px; }
    .top { display: flex; justify-content: space-between; border-bottom: 2px solid #15181C; padding-bottom: 12px; margin-bottom: 16px; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 13px; }
    th, td { border: 1px solid #D1D5DB; padding: 8px; }
    th { background: #F3F4F6; text-align: left; }
    .totals { width: 320px; margin-left: auto; margin-top: 14px; font-size: 14px; }
    .totals td { border: none; padding: 4px 6px; }
    .grand td { border-top: 1px solid #15181C; font-weight: bold; font-size: 15px; }
    .site-link { color: #2B4A5E; text-decoration: none; font-weight: bold; }
  </style>
</head>
<body>
  <div class="box">
    <div class="top">
      <div>
        <h2 style="margin:0;">${escapeHtml(COMPANY.name)}</h2>
        <div>${escapeHtml(COMPANY.address)}</div>
        <div>GSTIN: ${escapeHtml(COMPANY.gstin)}</div>
        <div>${escapeHtml(COMPANY.email)} | ${escapeHtml(COMPANY.phone)}</div>
        <div><a class="site-link" href="${escapeHtml(COMPANY.website)}">${escapeHtml(COMPANY.website.replace(/^https?:\/\//, ""))}</a></div>
      </div>
      <div style="text-align:right;">
        <h3 style="margin:0;">TAX INVOICE / BILL</h3>
        <div><b>Invoice No.:</b> ${escapeHtml(invoiceNumber)}</div>
        <div><b>Order ID:</b> ${String(order._id).slice(-8).toUpperCase()}</div>
        <div><b>Date:</b> ${escapeHtml(orderDate)}</div>
        ${order.paymentId ? `<div><b>Txn ID:</b> ${escapeHtml(order.paymentId)}</div>` : ""}
      </div>
    </div>

    <div style="margin-bottom:14px;font-size:13px;">
      <b>Billed / Shipped To:</b> ${escapeHtml(customer.name)} (${escapeHtml(customer.phone)})<br/>
      <b>Address:</b> ${escapeHtml(customer.address)}, ${escapeHtml(customer.state)}<br/>
      <b>Customer GSTIN:</b> ${escapeHtml(customer.gstin)}
    </div>

    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>Item</th>
          <th style="text-align:center;">Qty</th>
          <th style="text-align:right;">Rate</th>
          <th style="text-align:center;">GST</th>
          <th style="text-align:right;">Transport</th>
          <th style="text-align:right;">Amount</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>

    <table class="totals">
      <tr><td>Subtotal</td><td style="text-align:right;">${inr(subtotal)}</td></tr>
      <tr><td>GST (${isIntraState ? "CGST + SGST" : "IGST"})</td><td style="text-align:right;">${inr(gstTotal)}</td></tr>
      <tr><td>Transport</td><td style="text-align:right;">${inr(transport)}</td></tr>
      <tr class="grand"><td>Total Paid</td><td style="text-align:right;">${inr(grandTotal)}</td></tr>
    </table>
  </div>
</body>
</html>`;
};

// ======================================================
// Shared, reusable browser instance (NEW)
// Launching Chromium is the slow/expensive part of PDF generation, so one
// instance is kept alive and reused across every invoice instead of being
// launched and closed for each email.
// ======================================================
let browserPromise = null;

const getBrowser = async () => {
  if (!browserPromise) {
    browserPromise = puppeteer
      .launch({
        headless: "new",
        args: [
          "--no-sandbox",
          "--disable-setuid-sandbox",
          "--disable-dev-shm-usage",
        ],
      })
      .catch((err) => {
        browserPromise = null; // allow a retry on the next call
        throw err;
      });
  }
  return browserPromise;
};

// ======================================================
// NEW: builds the bill as an actual PDF attachment (instead of an .html
// file). Same look as before — same HTML/CSS — just rendered to PDF by a
// headless Chromium instead of being left for the customer to print.
// ======================================================
const buildBillAttachment = async (order, invoiceNumber) => {
  const billHtml = buildBillHtmlDocument(order, invoiceNumber);
  const safeInvoice = String(invoiceNumber || "bill").replace(/[^a-zA-Z0-9_-]/g, "_");

  let page;
  try {
    const browser = await getBrowser();
    page = await browser.newPage();
    await page.setContent(billHtml, { waitUntil: "networkidle0" });

    const pdfBuffer = await page.pdf({
      format: "A4",
      printBackground: true,
      margin: { top: "16px", bottom: "16px", left: "16px", right: "16px" },
    });

    return {
      filename: `Invoice-${safeInvoice}.pdf`,
      content: Buffer.from(pdfBuffer).toString("base64"),
    };
  } catch (err) {
    console.error("PDF generation failed, falling back to HTML bill:", err.message);
    // Fallback so an email still goes out with *a* bill even if Chromium
    // fails to launch (e.g. missing system deps on a fresh server).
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

    // NEW: PDF generation is async now
    const attachments = [await buildBillAttachment(order, invoiceNumber)];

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
};
