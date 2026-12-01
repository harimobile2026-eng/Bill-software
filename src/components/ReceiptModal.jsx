import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, Printer, MessageCircle, FileDown, Mail, Share2 } from "lucide-react";
import { supabase } from "../supabaseClient";
import PatternLock from "./PatternLock";
import { statusInfo, PAYMENT_METHODS, IMEI_STATUS, inr, fmtDateTime, fmtDate, maskAadhaar, waLink } from "../lib/format";

const COPIES = [
  { key: "customer", label: "Customer Copy" },
  { key: "job", label: "Shop Job Card" },
  { key: "both", label: "Both" },
];
const SIZES = [
  { key: "a4", label: "A4" },
  { key: "a5", label: "A5" },
  { key: "thermal", label: "80mm Thermal" },
];

export default function ReceiptModal({ repairId, onClose, shop, notify }) {
  const [data, setData] = useState(null);
  const [copy, setCopy] = useState(() => localStorage.getItem("receipt.copy") || "customer");
  const [size, setSize] = useState(() => localStorage.getItem("receipt.size") || "a5");

  const pdfRef = useRef(null);           // hidden customer copy used to build the PDF
  const [pdf, setPdf] = useState(null);  // { blob, size } – built ahead so the share opens instantly
  const [sharing, setSharing] = useState(false);

  useEffect(() => { try { localStorage.setItem("receipt.copy", copy); localStorage.setItem("receipt.size", size); } catch { /* ignore */ } }, [copy, size]);

  // build the PDF in the background whenever the receipt or paper size changes
  useEffect(() => {
    if (!data) return;
    let cancelled = false;
    setPdf(null);
    const t = setTimeout(async () => {
      try {
        const blob = await buildReceiptPdf(pdfRef.current, size);
        if (!cancelled) setPdf({ blob, size });
      } catch { /* built again on click */ }
    }, 300);
    return () => { cancelled = true; clearTimeout(t); };
  }, [data, size]);

  useEffect(() => {
    (async () => {
      const [a, b, c] = await Promise.all([
        supabase.from("repairs_view").select("*").eq("id", repairId).single(),
        supabase.from("repair_parts").select("*").eq("repair_id", repairId).order("created_at"),
        supabase.from("repair_payments").select("*").eq("repair_id", repairId).order("paid_at"),
      ]);
      if (a.error) { notify("Could not load the receipt: " + a.error.message, "error"); onClose(); return; }
      setData({ r: a.data, parts: b.data || [], payments: c.data || [] });
    })();
  }, [repairId, notify, onClose]);

  if (!data) return <div className="modal-back"><div className="modal narrow"><div className="empty">Loading…</div></div></div>;
  const { r } = data;

  const copies = copy === "both" ? ["customer", "job"] : [copy];
  const receipts = copies.map((c, i) => (
    <React.Fragment key={c}>
      {i > 0 && (size === "a4" ? <div className="r-cut" /> : <div style={{ pageBreakBefore: "always", breakBefore: "page" }} />)}
      <Receipt {...data} shop={shop || {}} kind={c} size={size} />
    </React.Fragment>
  ));

  const text = shareText(r, shop || {});
  const print = (asPdf) => {
    if (asPdf) notify("In the print window, choose “Save as PDF” as the printer.");
    setTimeout(() => window.print(), asPdf ? 600 : 50);
  };

  // Share the customer-copy PDF. On phones (and Chrome/Edge on Windows) this opens the
  // share sheet, where the user picks WhatsApp → the customer's chat. Where sharing files
  // isn't supported, the PDF is downloaded and the customer's WhatsApp chat is opened.
  const sharePdf = async () => {
    setSharing(true);
    try {
      const blob = pdf && pdf.size === size ? pdf.blob : await buildReceiptPdf(pdfRef.current, size);
      const fileName = `Receipt-${r.repair_no}.pdf`;
      const file = new File([blob], fileName, { type: "application/pdf" });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: `Repair receipt ${r.repair_no}`, text });
          return;
        } catch (e) {
          if (e.name === "AbortError") return; // user closed the share sheet
          // otherwise fall through to download
        }
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = fileName;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      window.open(waLink(r.customer_phone, text), "_blank", "noopener");
      notify(`PDF saved as ${fileName}. In the WhatsApp chat, tap 📎 and attach it.`);
    } catch (e) {
      notify("Could not create the PDF: " + (e?.message || e), "error");
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: 1000 }}>
        <div className="card-head">
          <span className="title"><Printer size={18} /> Print & Share — {r.repair_no}</span>
          <button className="btn btn-ghost-white" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="receipt-toolbar">
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
            <div className="chips">{COPIES.map((x) => <button key={x.key} className={"chip" + (copy === x.key ? " on" : "")} onClick={() => setCopy(x.key)}>{x.label}</button>)}</div>
            <div className="chips">{SIZES.map((x) => <button key={x.key} className={"chip" + (size === x.key ? " on" : "")} onClick={() => setSize(x.key)}>{x.label}</button>)}</div>
          </div>
        </div>
        <div className="receipt-stage"><div>{receipts}</div></div>
        <div className="modal-foot" style={{ justifyContent: "center" }}>
          <button className="btn btn-primary" onClick={() => print(false)}><Printer size={16} /> Print Receipt</button>
          <a className="btn btn-green" href={waLink(r.customer_phone, text)} target="_blank" rel="noreferrer"><MessageCircle size={16} /> Share on WhatsApp</a>
          <button className="btn btn-green" onClick={sharePdf} disabled={sharing} title="Send the customer copy as a PDF">
            <Share2 size={16} /> {sharing ? "Preparing PDF…" : "Share PDF on WhatsApp"}
          </button>
          <button className="btn btn-purple" onClick={() => print(true)}><FileDown size={16} /> Download PDF</button>
          {r.customer_email
            ? <a className="btn btn-orange" href={`mailto:${r.customer_email}?subject=${encodeURIComponent(`Repair receipt ${r.repair_no} - ${shop?.shop_name || ""}`)}&body=${encodeURIComponent(text)}`}><Mail size={16} /> Email Receipt</a>
            : <button className="btn btn-orange" disabled title="Add the customer's email on the Customers page"><Mail size={16} /> Email Receipt</button>}
        </div>
      </div>

      {/* off-screen customer copy used only to build the shareable PDF (never the job card – it has the lock code) */}
      <div aria-hidden="true" style={{ position: "fixed", left: -10000, top: 0, pointerEvents: "none" }}>
        <div ref={pdfRef}>
          <Receipt {...data} shop={shop || {}} kind="customer" size={size} />
        </div>
      </div>

      {/* what is actually printed: a copy outside the app, so the printout has only the receipt */}
      {createPortal(
        <div className="print-portal">
          <style>{`@page { ${size === "a4" ? "size: A4;" : size === "a5" ? "size: A5;" : "size: 80mm auto;"} margin: ${size === "thermal" ? "0" : "6mm"}; }`}</style>
          {receipts}
        </div>,
        document.body
      )}
    </div>
  );
}

function Receipt({ r, parts, payments, shop, kind, size }) {
  const job = kind === "job";
  const s = statusInfo(r.status);
  const hasBill = Number(r.service_charge) > 0 || parts.length > 0;
  const warrantyUntil = r.delivered_at && r.warranty_days > 0
    ? new Date(new Date(r.delivered_at).getTime() + r.warranty_days * 86400000) : null;

  const Row = ({ k, v }) => (v || v === 0 ? <div className="r-row"><span className="k">{k}</span><span className="v">{v}</span></div> : null);

  return (
    <div className={"receipt size-" + size}>
      <div className="r-head">
        <div className="r-shop">{shop.shop_name || "Mobile Service Center"}</div>
        {shop.tagline && <div>{shop.tagline}</div>}
        {shop.address && <div>{shop.address}</div>}
        <div>
          {[shop.phone && `Ph: ${shop.phone}`, shop.alt_phone, shop.email].filter(Boolean).join(" · ")}
        </div>
        {shop.gstin && <div>GSTIN: {shop.gstin}</div>}
      </div>

      <div className="r-title">
        <span>{job ? "JOB CARD — SHOP COPY" : "SERVICE RECEIPT"}</span>
        <span>No: {r.repair_no}</span>
      </div>

      <div className="r-grid">
        <div>
          <div className="r-sec">Customer</div>
          <Row k="Name" v={r.customer_name} />
          <Row k="Phone" v={[r.customer_phone, r.customer_alt_phone].filter(Boolean).join(" / ")} />
          <Row k="Aadhaar" v={maskAadhaar(r.customer_aadhaar)} />
          <Row k="Address" v={r.customer_address} />
        </div>
        <div>
          <div className="r-sec">Dates</div>
          <Row k="Received" v={fmtDateTime(r.received_at)} />
          <Row k="Expected" v={r.expected_delivery_at ? fmtDateTime(r.expected_delivery_at) : null} />
          {r.delivered_at && <Row k="Delivered" v={fmtDateTime(r.delivered_at)} />}
          <Row k="Status" v={s.label} />
        </div>
      </div>

      <div className="r-sec">Phone</div>
      <div className="r-grid">
        <div>
          <Row k="Model" v={`${r.brand_name} ${r.model_name}`} />
          <Row k="IMEI" v={r.imei && <span className="mono">{r.imei}</span>} />
          <Row k="IMEI 2" v={r.imei2 && <span className="mono">{r.imei2}</span>} />
        </div>
        <div>
          <Row k="Colour" v={r.device_color} />
          <Row k="RAM / Storage" v={r.storage_variant} />
          {job && <Row k="CEIR check" v={IMEI_STATUS[r.imei_check_status]?.label} />}
        </div>
      </div>

      <div className="r-sec">Problem</div>
      <Row k="Issue" v={r.issue_type} />
      <Row k="Details" v={r.problem_description} />
      <Row k="Work done" v={r.diagnosis} />
      <Row k="Accessories" v={r.accessories?.length ? r.accessories.join(", ") : "None (phone only)"} />
      <Row k="Condition" v={[r.device_condition?.join(", "), r.condition_notes].filter(Boolean).join(" — ") || null} />

      {job && (
        <>
          <div className="r-sec">For the technician</div>
          <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
            <div style={{ flex: 1 }}>
              <Row k="Lock" v={r.lock_type === "none" ? "No lock" : r.lock_type.toUpperCase()} />
              {(r.lock_type === "pin" || r.lock_type === "password") && <Row k={r.lock_type === "pin" ? "PIN" : "Password"} v={<span className="mono" style={{ fontSize: "1.2em" }}>{r.lock_value}</span>} />}
              {r.lock_type === "pattern" && <Row k="Pattern" v={<span className="mono">{r.lock_value}</span>} />}
              <Row k="Technician" v={r.technician} />
              <Row k="Notes" v={r.internal_notes} />
            </div>
            {r.lock_type === "pattern" && <PatternLock value={r.lock_value} readOnly size={size === "thermal" ? 90 : 110} />}
          </div>
        </>
      )}

      <div className="r-sec">Charges</div>
      {hasBill ? (
        <table className="r-table">
          <thead><tr><th>Description</th><th className="r">Qty</th><th className="r">Amount</th></tr></thead>
          <tbody>
            {Number(r.service_charge) > 0 && <tr><td>Service charge</td><td className="r">1</td><td className="r">{inr(r.service_charge)}</td></tr>}
            {parts.map((p) => <tr key={p.id}><td>{p.part_name}</td><td className="r">{p.quantity}</td><td className="r">{inr(p.unit_price * p.quantity)}</td></tr>)}
            {Number(r.discount) > 0 && <tr><td>Discount</td><td></td><td className="r">− {inr(r.discount)}</td></tr>}
            <tr className="r-total"><td>Total</td><td></td><td className="r">{inr(r.total_amount)}</td></tr>
          </tbody>
        </table>
      ) : (
        <Row k="Estimate" v={<span className="r-total">{inr(r.estimated_cost)}</span>} />
      )}
      {payments.map((p) => (
        <Row key={p.id} k={p.note || "Paid"} v={`${inr(p.amount)} (${PAYMENT_METHODS.find((m) => m.key === p.method)?.label || p.method}, ${fmtDate(p.paid_at)})`} />
      ))}
      <div className="r-row r-total"><span className="k">Balance</span>
        <span className="v">{inr(hasBill ? r.balance_due : Math.max(0, Number(r.estimated_cost) - Number(r.paid_amount)))}</span>
      </div>
      {r.warranty_days > 0 && (
        <Row k="Warranty" v={`${r.warranty_days} days${warrantyUntil ? ` (till ${fmtDate(warrantyUntil)})` : " from delivery"} — on the replaced part / same fault`} />
      )}

      {!job && shop.receipt_terms && (
        <>
          <div className="r-sec">Terms & Conditions</div>
          <div className="r-terms">{shop.receipt_terms}</div>
        </>
      )}

      <div className="r-sign">
        <div>Customer Signature</div>
        <div>For {shop.shop_name || "the shop"}</div>
      </div>
      {!job && <div style={{ textAlign: "center", marginTop: 10, fontSize: "0.9em" }}>Thank you! Please bring this receipt when you collect your phone.</div>}
    </div>
  );
}

// Renders the receipt element to a PDF sized to the chosen paper (A4 / A5 / 80mm roll).
// Libraries are loaded only when needed so the app's first load stays small.
async function buildReceiptPdf(node, size) {
  if (!node) throw new Error("receipt not ready");
  const el = node.querySelector(".receipt") || node;
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);
  const canvas = await html2canvas(el, { scale: 2, backgroundColor: "#ffffff", useCORS: true, logging: false });
  const img = canvas.toDataURL("image/jpeg", 0.92);

  const pageW = size === "a4" ? 210 : size === "a5" ? 148 : 80;
  const imgH = (canvas.height * pageW) / canvas.width;

  if (size === "thermal") {
    // one continuous strip, like a till roll
    const pdf = new jsPDF({ unit: "mm", format: [80, imgH], orientation: imgH >= 80 ? "portrait" : "landscape" });
    pdf.addImage(img, "JPEG", 0, 0, 80, imgH);
    return pdf.output("blob");
  }

  const pageH = size === "a4" ? 297 : 210;
  const pdf = new jsPDF({ unit: "mm", format: size });
  let y = 0;
  pdf.addImage(img, "JPEG", 0, y, pageW, imgH);
  while (imgH + y > pageH + 1) { // long receipts continue on the next page
    y -= pageH;
    pdf.addPage();
    pdf.addImage(img, "JPEG", 0, y, pageW, imgH);
  }
  return pdf.output("blob");
}

function shareText(r, shop) {
  const hasBill = Number(r.service_charge) > 0 || Number(r.parts_total) > 0;
  const lines = [
    `*${shop.shop_name || "Mobile Service Center"}*`,
    `Repair receipt *${r.repair_no}*`,
    ``,
    `Customer: ${r.customer_name}`,
    `Phone: ${r.brand_name} ${r.model_name}${r.imei ? ` (IMEI ${r.imei})` : ""}`,
    `Issue: ${r.issue_type}`,
    `Received: ${fmtDateTime(r.received_at)}`,
    r.expected_delivery_at ? `Expected delivery: ${fmtDateTime(r.expected_delivery_at)}` : null,
    `Status: ${statusInfo(r.status).label}`,
    hasBill ? `Total: ${inr(r.total_amount)}` : `Estimate: ${inr(r.estimated_cost)}`,
    Number(r.paid_amount) > 0 ? `Paid: ${inr(r.paid_amount)}` : null,
    `Balance: ${inr(hasBill ? r.balance_due : Math.max(0, Number(r.estimated_cost) - Number(r.paid_amount)))}`,
    ``,
    shop.phone ? `Contact: ${shop.phone}` : null,
    `Please bring this receipt when you collect your phone.`,
  ];
  return lines.filter((l) => l !== null).join("\n");
}
