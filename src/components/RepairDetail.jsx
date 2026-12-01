import React, { useCallback, useEffect, useState } from "react";
import { X, Save, Printer, Trash2, Plus, MessageCircle, Eye, EyeOff, CheckCircle2, PackageCheck, ExternalLink } from "lucide-react";
import { supabase } from "../supabaseClient";
import PatternLock from "./PatternLock";
import {
  STATUSES, statusInfo, PAYMENT_METHODS, IMEI_STATUS, CEIR_HOME, inr, fmtDateTime, toLocalInput, fromLocalInput,
  waLink, digitsOnly,
} from "../lib/format";

const EDITABLE = [
  "brand_name", "model_name", "imei", "imei2", "device_color", "storage_variant", "issue_type", "problem_description",
  "diagnosis", "technician", "internal_notes", "condition_notes", "imei_check_status", "estimated_cost",
  "service_charge", "discount", "warranty_days", "expected_delivery_at", "status",
];

export default function RepairDetail({ repairId, onClose, notify, changed, openReceipt, shop, issues }) {
  const [r, setR] = useState(null);
  const [form, setForm] = useState({});
  const [parts, setParts] = useState([]);
  const [payments, setPayments] = useState([]);
  const [history, setHistory] = useState([]);
  const [saving, setSaving] = useState(false);
  const [showLock, setShowLock] = useState(false);
  const [newPart, setNewPart] = useState({ part_name: "", quantity: 1, unit_cost: "", unit_price: "" });
  const [newPay, setNewPay] = useState({ amount: "", method: "cash", note: "" });

  const load = useCallback(async () => {
    const [a, b, c, d] = await Promise.all([
      supabase.from("repairs_view").select("*").eq("id", repairId).single(),
      supabase.from("repair_parts").select("*").eq("repair_id", repairId).order("created_at"),
      supabase.from("repair_payments").select("*").eq("repair_id", repairId).order("paid_at"),
      supabase.from("repair_status_history").select("*").eq("repair_id", repairId).order("changed_at"),
    ]);
    if (a.error) { notify("Could not open the repair: " + a.error.message, "error"); onClose(); return; }
    setR(a.data);
    const f = {};
    EDITABLE.forEach((k) => (f[k] = a.data[k] ?? ""));
    f.expected_delivery_at = toLocalInput(a.data.expected_delivery_at);
    setForm(f);
    setParts(b.data || []);
    setPayments(c.data || []);
    setHistory(d.data || []);
  }, [repairId, notify, onClose]);

  useEffect(() => { load(); }, [load]);

  const set = (k, v) => setForm((s) => ({ ...s, [k]: v }));
  const dirty = r && EDITABLE.some((k) => {
    const orig = k === "expected_delivery_at" ? toLocalInput(r[k]) : (r[k] ?? "");
    return String(form[k] ?? "") !== String(orig);
  });

  const saveRepair = async (overrides = {}) => {
    const f = { ...form, ...overrides };
    setSaving(true);
    const payload = {
      ...Object.fromEntries(EDITABLE.map((k) => [k, f[k] === "" ? null : f[k]])),
      estimated_cost: Number(f.estimated_cost || 0),
      service_charge: Number(f.service_charge || 0),
      discount: Number(f.discount || 0),
      warranty_days: Number(f.warranty_days || 0),
      expected_delivery_at: fromLocalInput(f.expected_delivery_at),
      brand_name: f.brand_name || r.brand_name,
      model_name: f.model_name || r.model_name,
      issue_type: f.issue_type || r.issue_type,
    };
    if (f.imei_check_status !== r.imei_check_status) payload.imei_checked_at = f.imei_check_status === "not_checked" ? null : new Date().toISOString();
    if (f.status === "delivered" && r.status !== "delivered") payload.delivered_at = new Date().toISOString();
    if (f.status !== "delivered") payload.delivered_at = null;
    const { error } = await supabase.from("repairs").update(payload).eq("id", repairId);
    setSaving(false);
    if (error) { notify("Could not save: " + error.message, "error"); return false; }
    notify("Saved.");
    changed();
    await load();
    return true;
  };

  const quickStatus = async (status) => {
    if (status === "delivered" && Number(r.balance_due) > 0 &&
        !window.confirm(`Balance of ${inr(r.balance_due)} is still due. Mark as delivered anyway?`)) return;
    await saveRepair({ status });
  };

  const addPart = async () => {
    if (!newPart.part_name.trim()) { notify("Enter the part name.", "error"); return; }
    const { error } = await supabase.from("repair_parts").insert({
      repair_id: repairId,
      part_name: newPart.part_name.trim(),
      quantity: Math.max(1, Number(newPart.quantity || 1)),
      unit_cost: Number(newPart.unit_cost || 0),
      unit_price: Number(newPart.unit_price || 0),
    });
    if (error) { notify("Could not add the part: " + error.message, "error"); return; }
    setNewPart({ part_name: "", quantity: 1, unit_cost: "", unit_price: "" });
    changed(); load();
  };
  const deletePart = async (id) => {
    if (!window.confirm("Remove this part?")) return;
    const { error } = await supabase.from("repair_parts").delete().eq("id", id);
    if (error) notify(error.message, "error");
    changed(); load();
  };

  const addPayment = async () => {
    const amount = Number(newPay.amount);
    if (!amount) { notify("Enter the amount.", "error"); return; }
    const { error } = await supabase.from("repair_payments").insert({
      repair_id: repairId, amount, method: newPay.method, note: newPay.note.trim() || null,
    });
    if (error) { notify("Could not record the payment: " + error.message, "error"); return; }
    setNewPay({ amount: "", method: "cash", note: "" });
    notify(`Payment of ${inr(amount)} recorded.`);
    changed(); load();
  };
  const deletePayment = async (id) => {
    if (!window.confirm("Delete this payment entry?")) return;
    const { error } = await supabase.from("repair_payments").delete().eq("id", id);
    if (error) notify(error.message, "error");
    changed(); load();
  };

  const deleteRepair = async () => {
    if (!window.confirm(`Delete repair ${r.repair_no} with its parts and payments? This cannot be undone.`)) return;
    const { error } = await supabase.from("repairs").delete().eq("id", repairId);
    if (error) { notify("Could not delete: " + error.message, "error"); return; }
    notify(`Repair ${r.repair_no} deleted.`);
    changed(); onClose();
  };

  if (!r) {
    return <div className="modal-back"><div className="modal narrow"><div className="empty">Loading…</div></div></div>;
  }

  const s = statusInfo(r.status);
  const readyMsg =
    `Hello ${r.customer_name}, your ${r.brand_name} ${r.model_name} (Repair ID ${r.repair_no}) is ready for pickup at ${shop?.shop_name || "our shop"}.` +
    (Number(r.balance_due) > 0 ? ` Balance to pay: ${inr(r.balance_due)}.` : "") +
    (shop?.phone ? ` Call ${shop.phone} for details.` : "");
  const statusMsg =
    `Hello ${r.customer_name}, update on your ${r.brand_name} ${r.model_name} (Repair ID ${r.repair_no}): ${s.label}.` +
    (shop?.shop_name ? ` - ${shop.shop_name}` : "");

  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && !dirty && onClose()}>
      <div className="modal">
        <div className="card-head">
          <span className="title">
            Repair <span className="mono">{r.repair_no}</span>
            <span className={"badge " + s.badge}>{s.label}</span>
          </span>
          <button className="btn btn-ghost-white" onClick={() => (!dirty || window.confirm("Close without saving your changes?")) && onClose()}><X size={16} /></button>
        </div>

        <div className="card-body">
          {/* quick actions */}
          <div className="actions" style={{ justifyContent: "flex-start", marginBottom: 16 }}>
            {r.status !== "ready" && r.status !== "delivered" && (
              <button className="btn btn-green btn-sm" onClick={() => quickStatus("ready")}><CheckCircle2 size={15} /> Mark Ready</button>
            )}
            {r.status !== "delivered" && (
              <button className="btn btn-primary btn-sm" onClick={() => quickStatus("delivered")}><PackageCheck size={15} /> Deliver to Customer</button>
            )}
            <a className="btn btn-light btn-sm" href={waLink(r.customer_phone, r.status === "ready" ? readyMsg : statusMsg)} target="_blank" rel="noreferrer">
              <MessageCircle size={15} color="#12a36b" /> WhatsApp {r.status === "ready" ? "“Ready for pickup”" : "status"}
            </a>
            <button className="btn btn-light btn-sm" onClick={() => openReceipt(repairId)}><Printer size={15} /> Print / Share Receipt</button>
          </div>

          <div className="grid-2">
            {/* ---------- left ---------- */}
            <div>
              <div className="section-label">Customer</div>
              <div className="kv" style={{ marginBottom: 14 }}>
                <span className="k">Name</span><span><b>{r.customer_name}</b></span>
                <span className="k">Phone</span><span><a href={"tel:" + r.customer_phone}>{r.customer_phone}</a>{r.customer_alt_phone ? ` / ${r.customer_alt_phone}` : ""}</span>
                {r.customer_email && (<><span className="k">Email</span><span>{r.customer_email}</span></>)}
                {r.customer_address && (<><span className="k">Address</span><span>{r.customer_address}</span></>)}
                <span className="k">Received</span><span>{fmtDateTime(r.received_at)}</span>
                {r.delivered_at && (<><span className="k">Delivered</span><span>{fmtDateTime(r.delivered_at)}</span></>)}
              </div>

              <div className="section-label">Phone & Problem</div>
              <div className="grid-2" style={{ gap: 10 }}>
                <Field label="Brand"><input className="input" value={form.brand_name} onChange={(e) => set("brand_name", e.target.value)} /></Field>
                <Field label="Model"><input className="input" value={form.model_name} onChange={(e) => set("model_name", e.target.value)} /></Field>
                <Field label="IMEI"><input className="input mono" value={form.imei} onChange={(e) => set("imei", digitsOnly(e.target.value, 15))} /></Field>
                <Field label="IMEI 2"><input className="input mono" value={form.imei2} onChange={(e) => set("imei2", digitsOnly(e.target.value, 15))} /></Field>
                <Field label="Colour"><input className="input" value={form.device_color} onChange={(e) => set("device_color", e.target.value)} /></Field>
                <Field label="RAM / Storage"><input className="input" value={form.storage_variant} onChange={(e) => set("storage_variant", e.target.value)} /></Field>
                <Field label="IMEI check (CEIR)">
                  <div className="input-row">
                    <select className="input" value={form.imei_check_status} onChange={(e) => set("imei_check_status", e.target.value)}>
                      {Object.entries(IMEI_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                    </select>
                    <a className="icon-btn" href={CEIR_HOME} target="_blank" rel="noreferrer" title="Open CEIR"><ExternalLink size={15} /></a>
                  </div>
                </Field>
                <Field label="Issue Type">
                  <select className="input" value={form.issue_type} onChange={(e) => set("issue_type", e.target.value)}>
                    {!issues.some((i) => i.name === form.issue_type) && <option>{form.issue_type}</option>}
                    {issues.filter((i) => i.is_active || i.name === form.issue_type).map((i) => <option key={i.id}>{i.name}</option>)}
                  </select>
                </Field>
              </div>
              <Field label="Problem (customer's words)"><textarea className="input" value={form.problem_description} onChange={(e) => set("problem_description", e.target.value)} /></Field>
              <Field label="Diagnosis / work done (printed on receipt)"><textarea className="input" value={form.diagnosis} onChange={(e) => set("diagnosis", e.target.value)} /></Field>

              {(r.accessories?.length > 0 || r.device_condition?.length > 0) && (
                <div style={{ marginBottom: 12 }}>
                  {r.accessories?.length > 0 && <div className="small" style={{ marginBottom: 6 }}><b>Accessories:</b> {r.accessories.join(", ")}</div>}
                  {r.device_condition?.length > 0 && <div className="small"><b>Condition:</b> {r.device_condition.join(", ")}</div>}
                </div>
              )}
              <Field label="Condition notes"><input className="input" value={form.condition_notes} onChange={(e) => set("condition_notes", e.target.value)} /></Field>

              <div className="section-label">Lock</div>
              {r.lock_type === "none" ? (
                <div className="small muted" style={{ marginBottom: 12 }}>No lock given.</div>
              ) : (
                <div style={{ marginBottom: 12 }}>
                  <button className="btn btn-light btn-sm" onClick={() => setShowLock((x) => !x)}>
                    {showLock ? <EyeOff size={14} /> : <Eye size={14} />} {showLock ? "Hide" : "Show"} {r.lock_type}
                  </button>
                  {showLock && (
                    <div style={{ marginTop: 10 }}>
                      {r.lock_type === "pattern"
                        ? <div className="pattern-wrap"><PatternLock value={r.lock_value} readOnly size={150} /><span className="mono">{r.lock_value}</span></div>
                        : <span className="mono" style={{ fontSize: 18 }}>{r.lock_value}</span>}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* ---------- right ---------- */}
            <div>
              <div className="section-label">Work</div>
              <div className="grid-2" style={{ gap: 10 }}>
                <Field label="Status">
                  <select className="input" value={form.status} onChange={(e) => set("status", e.target.value)}>
                    {STATUSES.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
                  </select>
                </Field>
                <Field label="Technician"><input className="input" value={form.technician} onChange={(e) => set("technician", e.target.value)} /></Field>
                <Field label="Expected Delivery"><input className="input" type="datetime-local" value={form.expected_delivery_at} onChange={(e) => set("expected_delivery_at", e.target.value)} /></Field>
                <Field label="Warranty (days)"><input className="input" type="number" min="0" value={form.warranty_days} onChange={(e) => set("warranty_days", e.target.value)} /></Field>
              </div>
              <Field label="Internal notes (never printed)"><textarea className="input" value={form.internal_notes} onChange={(e) => set("internal_notes", e.target.value)} /></Field>

              <div className="section-label">Charges</div>
              <div className="grid-3">
                <Field label="Estimate (₹)"><input className="input" type="number" min="0" value={form.estimated_cost} onChange={(e) => set("estimated_cost", e.target.value)} /></Field>
                <Field label="Service charge (₹)"><input className="input" type="number" min="0" value={form.service_charge} onChange={(e) => set("service_charge", e.target.value)} /></Field>
                <Field label="Discount (₹)"><input className="input" type="number" min="0" value={form.discount} onChange={(e) => set("discount", e.target.value)} /></Field>
              </div>
              <div className="actions" style={{ marginBottom: 16 }}>
                <button className="btn btn-primary" disabled={!dirty || saving} onClick={() => saveRepair()}><Save size={16} /> {saving ? "Saving…" : "Save Changes"}</button>
              </div>

              <div className="section-label">Spare Parts Used</div>
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Part</th><th className="right">Qty</th><th className="right">Cost</th><th className="right">Price</th><th></th></tr></thead>
                  <tbody>
                    {parts.map((p) => (
                      <tr key={p.id}>
                        <td>{p.part_name}</td>
                        <td className="right">{p.quantity}</td>
                        <td className="right muted">{inr(p.unit_cost)}</td>
                        <td className="right">{inr(p.unit_price * p.quantity)}</td>
                        <td className="right"><button className="icon-btn danger" onClick={() => deletePart(p.id)}><Trash2 size={14} /></button></td>
                      </tr>
                    ))}
                    <tr>
                      <td><input className="input" placeholder="e.g. Display combo" value={newPart.part_name} onChange={(e) => setNewPart({ ...newPart, part_name: e.target.value })} /></td>
                      <td><input className="input" style={{ width: 56 }} type="number" min="1" value={newPart.quantity} onChange={(e) => setNewPart({ ...newPart, quantity: e.target.value })} /></td>
                      <td><input className="input" style={{ width: 82 }} type="number" min="0" placeholder="Cost" value={newPart.unit_cost} onChange={(e) => setNewPart({ ...newPart, unit_cost: e.target.value })} /></td>
                      <td><input className="input" style={{ width: 82 }} type="number" min="0" placeholder="Price" value={newPart.unit_price} onChange={(e) => setNewPart({ ...newPart, unit_price: e.target.value })} /></td>
                      <td><button className="icon-btn" title="Add part" onClick={addPart}><Plus size={16} /></button></td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="hint" style={{ margin: "4px 0 16px" }}>Cost = what the shop paid (not printed). Price = what the customer pays.</div>

              <div className="money-box" style={{ marginBottom: 16 }}>
                <div className="money-row"><span>Service charge</span><span>{inr(r.service_charge)}</span></div>
                <div className="money-row"><span>Parts</span><span>{inr(r.parts_total)}</span></div>
                {Number(r.discount) > 0 && <div className="money-row"><span>Discount</span><span>− {inr(r.discount)}</span></div>}
                <div className="money-row total"><span>Total</span><span>{inr(r.total_amount)}</span></div>
                <div className="money-row"><span>Paid</span><span style={{ color: "var(--green)" }}>{inr(r.paid_amount)}</span></div>
                <div className="money-row total"><span>Balance Due</span><span style={{ color: Number(r.balance_due) > 0 ? "var(--red)" : "var(--green)" }}>{inr(r.balance_due)}</span></div>
                {Number(r.parts_cost) > 0 && <div className="money-row small muted"><span>Profit (total − parts cost)</span><span>{inr(r.total_amount - r.parts_cost)}</span></div>}
              </div>

              <div className="section-label">Payments</div>
              {payments.length === 0 && <div className="small muted" style={{ marginBottom: 8 }}>No payments yet.</div>}
              {payments.map((p) => (
                <div key={p.id} className="money-row" style={{ borderBottom: "1px solid #edf0f6" }}>
                  <span>
                    <b>{inr(p.amount)}</b> · {PAYMENT_METHODS.find((m) => m.key === p.method)?.label || p.method}
                    {p.note ? ` · ${p.note}` : ""}
                    <div className="small muted">{fmtDateTime(p.paid_at)}</div>
                  </span>
                  <button className="icon-btn danger" onClick={() => deletePayment(p.id)}><Trash2 size={14} /></button>
                </div>
              ))}
              <div className="input-row" style={{ marginTop: 10, flexWrap: "wrap" }}>
                <input className="input" style={{ width: 110 }} type="number" placeholder={Number(r.balance_due) > 0 ? String(r.balance_due) : "Amount"}
                  value={newPay.amount} onChange={(e) => setNewPay({ ...newPay, amount: e.target.value })} />
                <select className="input" style={{ width: 130 }} value={newPay.method} onChange={(e) => setNewPay({ ...newPay, method: e.target.value })}>
                  {PAYMENT_METHODS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
                </select>
                <input className="input" style={{ flex: 1, minWidth: 100 }} placeholder="Note" value={newPay.note} onChange={(e) => setNewPay({ ...newPay, note: e.target.value })} />
                {Number(r.balance_due) > 0 && !newPay.amount && (
                  <button className="btn btn-light btn-sm" onClick={() => setNewPay({ ...newPay, amount: String(r.balance_due) })}>Full balance</button>
                )}
                <button className="btn btn-green btn-sm" onClick={addPayment}><Plus size={14} /> Add</button>
              </div>

              <div className="section-label" style={{ marginTop: 18 }}>Status History</div>
              {history.map((h) => (
                <div key={h.id} className="small" style={{ padding: "3px 0" }}>
                  <span className={"badge " + statusInfo(h.status).badge}>{statusInfo(h.status).label}</span>
                  <span className="muted"> · {fmtDateTime(h.changed_at)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="modal-foot" style={{ justifyContent: "space-between" }}>
          <button className="btn btn-danger btn-sm" onClick={deleteRepair}><Trash2 size={14} /> Delete Repair</button>
          <div className="actions">
            <button className="btn btn-light" onClick={() => (!dirty || window.confirm("Close without saving your changes?")) && onClose()}>Close</button>
            <button className="btn btn-primary" disabled={!dirty || saving} onClick={() => saveRepair()}><Save size={16} /> Save Changes</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return <div className="field"><label>{label}</label>{children}</div>;
}
