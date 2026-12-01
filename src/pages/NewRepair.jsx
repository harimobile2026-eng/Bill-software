import React, { useEffect, useMemo, useState } from "react";
import { PlusCircle, Save, RotateCcw, User, Smartphone, Lock, CalendarClock, IndianRupee, ClipboardList, ExternalLink, Eye, EyeOff } from "lucide-react";
import { supabase } from "../supabaseClient";
import PatternLock from "../components/PatternLock";
import {
  ACCESSORIES, CONDITIONS, PAYMENT_METHODS, CEIR_HOME, toLocalInput, fromLocalInput, digitsOnly, formatAadhaar,
} from "../lib/format";

const OTHER = "__other__";

const defaultDelivery = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(18, 0, 0, 0);
  return toLocalInput(d);
};

const blank = (shop) => ({
  phone: "", name: "", alt_phone: "", email: "", address: "", aadhaar: "",
  brand: "", model: "", modelOther: "", imei: "", imei2: "", color: "", storage: "",
  imei_check_status: "not_checked",
  issue: "", description: "",
  accessories: [], conditions: [], condition_notes: "",
  lock_type: "none", pattern: "", pin: "", password: "",
  received_at: toLocalInput(new Date()), expected_delivery_at: defaultDelivery(),
  estimated_cost: "", advance: "", advance_method: "cash", technician: "",
  warranty_days: shop?.default_warranty_days ?? 30,
});

export default function NewRepair({ shop, brands, models, issues, notify, changed, openReceipt }) {
  const [f, setF] = useState(() => blank(shop));
  const [existing, setExisting] = useState(null); // customer found by phone
  const [saving, setSaving] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [errors, setErrors] = useState({});

  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const toggle = (k, v) => setF((s) => ({ ...s, [k]: s[k].includes(v) ? s[k].filter((x) => x !== v) : [...s[k], v] }));

  useEffect(() => {
    if (shop && f.warranty_days === 30 && shop.default_warranty_days != null) set("warranty_days", shop.default_warranty_days);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shop]);

  const activeBrands = brands.filter((b) => b.is_active);
  const brandRow = brands.find((b) => b.name === f.brand);
  const brandModels = useMemo(
    () => (brandRow ? models.filter((m) => m.brand_id === brandRow.id && m.is_active) : []),
    [brandRow, models]
  );
  const useOtherModel = f.model === OTHER || (f.brand && brandModels.length === 0);

  // existing customer? look up by phone once 10 digits are typed
  useEffect(() => {
    const phone = f.phone.trim();
    if (phone.length < 10) { setExisting(null); return; }
    let cancelled = false;
    supabase.from("customers_view").select("*").eq("phone", phone).maybeSingle().then(({ data }) => {
      if (cancelled) return;
      setExisting(data || null);
      if (data) {
        setF((s) => ({
          ...s,
          name: s.name || data.name || "",
          alt_phone: s.alt_phone || data.alt_phone || "",
          email: s.email || data.email || "",
          address: s.address || data.address || "",
          aadhaar: s.aadhaar || formatAadhaar(data.aadhaar_number) || "",
        }));
      }
    });
    return () => { cancelled = true; };
  }, [f.phone]);

  const onIssue = (name) => {
    const row = issues.find((i) => i.name === name);
    setF((s) => ({ ...s, issue: name, estimated_cost: s.estimated_cost || (row?.default_price != null ? String(row.default_price) : "") }));
  };

  const validate = () => {
    const e = {};
    if (f.phone.trim().length < 10) e.phone = "Enter a 10-digit phone number";
    if (!f.name.trim()) e.name = "Required";
    if (!f.brand) e.brand = "Required";
    const model = useOtherModel ? f.modelOther.trim() : f.model;
    if (!model) e.model = "Required";
    if (!f.issue) e.issue = "Required";
    if (f.imei && f.imei.length !== 15) e.imei = "IMEI has 15 digits";
    if (f.imei2 && f.imei2.length !== 15) e.imei2 = "IMEI has 15 digits";
    const aad = digitsOnly(f.aadhaar);
    if (aad && aad.length !== 12) e.aadhaar = "Aadhaar has 12 digits";
    if (f.lock_type === "pattern" && f.pattern.split("-").filter(Boolean).length < 4) e.lock = "Draw the pattern (at least 4 dots)";
    if (f.lock_type === "pin" && !f.pin) e.lock = "Enter the PIN";
    if (f.lock_type === "password" && !f.password) e.lock = "Enter the password";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const save = async () => {
    if (!validate()) { notify("Please fill the highlighted fields.", "error"); return; }
    setSaving(true);
    try {
      // 1. customer: reuse by phone number, update details typed now
      const cust = {
        name: f.name.trim(),
        phone: f.phone.trim(),
        alt_phone: f.alt_phone.trim() || null,
        email: f.email.trim() || null,
        address: f.address.trim() || null,
        aadhaar_number: digitsOnly(f.aadhaar) || null,
      };
      let customerId = existing?.id;
      if (customerId) {
        const { error } = await supabase.from("customers").update(cust).eq("id", customerId);
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from("customers").insert(cust).select("id").single();
        if (error) throw error;
        customerId = data.id;
      }

      // 2. the repair
      const lockValue = f.lock_type === "pattern" ? f.pattern : f.lock_type === "pin" ? f.pin : f.lock_type === "password" ? f.password : null;
      const { data: rep, error: rErr } = await supabase
        .from("repairs")
        .insert({
          customer_id: customerId,
          brand_name: f.brand,
          model_name: useOtherModel ? f.modelOther.trim() : f.model,
          imei: f.imei || null,
          imei2: f.imei2 || null,
          device_color: f.color.trim() || null,
          storage_variant: f.storage.trim() || null,
          imei_check_status: f.imei_check_status,
          imei_checked_at: f.imei_check_status !== "not_checked" ? new Date().toISOString() : null,
          issue_type: f.issue,
          problem_description: f.description.trim() || null,
          lock_type: f.lock_type,
          lock_value: lockValue,
          accessories: f.accessories,
          device_condition: f.conditions,
          condition_notes: f.condition_notes.trim() || null,
          received_at: fromLocalInput(f.received_at) || new Date().toISOString(),
          expected_delivery_at: fromLocalInput(f.expected_delivery_at),
          estimated_cost: Number(f.estimated_cost || 0),
          technician: f.technician.trim() || null,
          warranty_days: Number(f.warranty_days || 0),
        })
        .select("id, repair_no")
        .single();
      if (rErr) throw rErr;

      // 3. advance payment
      if (Number(f.advance) > 0) {
        const { error } = await supabase.from("repair_payments").insert({
          repair_id: rep.id, amount: Number(f.advance), method: f.advance_method, note: "Advance",
        });
        if (error) throw error;
      }

      notify(`Repair ${rep.repair_no} saved.`);
      changed();
      reset();
      openReceipt(rep.id);
    } catch (err) {
      notify("Could not save: " + (err.message || err), "error");
    } finally {
      setSaving(false);
    }
  };

  const reset = () => {
    setF(blank(shop));
    setExisting(null);
    setErrors({});
    setShowSecret(false);
  };

  const Err = ({ k }) => (errors[k] ? <div className="error-text" style={{ margin: 0 }}>{errors[k]}</div> : null);

  return (
    <>
      <div className="card">
        <div className="card-head">
          <span className="title"><PlusCircle size={18} /> New Repair / Job Card</span>
        </div>
        <div className="card-body">
          <div className="grid-2">
            {/* ---------------- left column ---------------- */}
            <div>
              <div className="section-label"><User size={15} /> Customer</div>
              <div className="grid-2" style={{ gap: 12 }}>
                <div className="field">
                  <label>Phone Number <span className="req">*</span></label>
                  <input className="input" inputMode="numeric" value={f.phone} onChange={(e) => set("phone", digitsOnly(e.target.value, 10))} placeholder="10-digit mobile" />
                  <Err k="phone" />
                  {existing && <div className="hint" style={{ color: "var(--green)" }}>Existing customer · {existing.repair_count} earlier repair(s)</div>}
                </div>
                <div className="field">
                  <label>Customer Name <span className="req">*</span></label>
                  <input className="input" value={f.name} onChange={(e) => set("name", e.target.value)} />
                  <Err k="name" />
                </div>
                <div className="field">
                  <label>Alternate Phone</label>
                  <input className="input" inputMode="numeric" value={f.alt_phone} onChange={(e) => set("alt_phone", digitsOnly(e.target.value, 10))} />
                </div>
                <div className="field">
                  <label>Aadhaar Number <span className="hint">(optional)</span></label>
                  <input className="input" inputMode="numeric" value={f.aadhaar} onChange={(e) => set("aadhaar", formatAadhaar(e.target.value))} placeholder="XXXX XXXX XXXX" />
                  <Err k="aadhaar" />
                </div>
                <div className="field">
                  <label>Email <span className="hint">(for e-mail receipt)</span></label>
                  <input className="input" type="email" value={f.email} onChange={(e) => set("email", e.target.value)} />
                </div>
                <div className="field">
                  <label>Address / Area</label>
                  <input className="input" value={f.address} onChange={(e) => set("address", e.target.value)} />
                </div>
              </div>

              <div className="divider" />
              <div className="section-label"><Smartphone size={15} /> Phone Details</div>
              <div className="grid-2" style={{ gap: 12 }}>
                <div className="field">
                  <label>Phone Brand <span className="req">*</span></label>
                  <select className="input" value={f.brand} onChange={(e) => setF((s) => ({ ...s, brand: e.target.value, model: "", modelOther: "" }))}>
                    <option value="">Select brand</option>
                    {activeBrands.map((b) => <option key={b.id}>{b.name}</option>)}
                  </select>
                  <Err k="brand" />
                </div>
                <div className="field">
                  <label>Phone Model <span className="req">*</span></label>
                  {brandModels.length > 0 && (
                    <select className="input" value={f.model} onChange={(e) => set("model", e.target.value)} disabled={!f.brand}>
                      <option value="">Select model</option>
                      {brandModels.map((m) => <option key={m.id}>{m.name}</option>)}
                      <option value={OTHER}>Other (type the model)</option>
                    </select>
                  )}
                  {useOtherModel && (
                    <input className="input" style={{ marginTop: brandModels.length ? 6 : 0 }} placeholder="Type the model" value={f.modelOther}
                      onChange={(e) => set("modelOther", e.target.value)} disabled={!f.brand} />
                  )}
                  {!f.brand && <input className="input" disabled placeholder="Select a brand first" />}
                  <Err k="model" />
                </div>
                <div className="field">
                  <label>IMEI Number <span className="hint">(dial *#06#)</span></label>
                  <input className="input mono" inputMode="numeric" value={f.imei} onChange={(e) => set("imei", digitsOnly(e.target.value, 15))} />
                  <Err k="imei" />
                </div>
                <div className="field">
                  <label>IMEI 2 <span className="hint">(dual SIM)</span></label>
                  <input className="input mono" inputMode="numeric" value={f.imei2} onChange={(e) => set("imei2", digitsOnly(e.target.value, 15))} />
                  <Err k="imei2" />
                </div>
                <div className="field">
                  <label>Colour</label>
                  <input className="input" value={f.color} onChange={(e) => set("color", e.target.value)} />
                </div>
                <div className="field">
                  <label>RAM / Storage</label>
                  <input className="input" value={f.storage} onChange={(e) => set("storage", e.target.value)} placeholder="e.g. 8GB / 128GB" />
                </div>
                <div className="field span-2">
                  <label>IMEI check on CEIR</label>
                  <div className="input-row" style={{ flexWrap: "wrap" }}>
                    <select className="input" style={{ maxWidth: 220 }} value={f.imei_check_status} onChange={(e) => set("imei_check_status", e.target.value)}>
                      <option value="not_checked">Not checked</option>
                      <option value="clear">Clear (not blocked)</option>
                      <option value="blocked">BLOCKED / reported</option>
                    </select>
                    <a className="btn btn-light btn-sm" href={CEIR_HOME} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Open CEIR</a>
                  </div>
                  {f.imei_check_status === "blocked" && <div className="error-text" style={{ margin: 0 }}>This IMEI is blocked — think twice before accepting the phone.</div>}
                </div>
              </div>

              <div className="divider" />
              <div className="section-label"><ClipboardList size={15} /> Problem & Condition</div>
              <div className="field">
                <label>Issue Type <span className="req">*</span></label>
                <select className="input" value={f.issue} onChange={(e) => onIssue(e.target.value)}>
                  <option value="">Select issue</option>
                  {issues.filter((i) => i.is_active).map((i) => <option key={i.id}>{i.name}</option>)}
                </select>
                <Err k="issue" />
              </div>
              <div className="field">
                <label>Problem Description</label>
                <textarea className="input" value={f.description} onChange={(e) => set("description", e.target.value)} placeholder="What the customer says is wrong" />
              </div>
              <div className="field">
                <label>Accessories received with the phone</label>
                <div className="chips">
                  {ACCESSORIES.map((a) => (
                    <button type="button" key={a} className={"chip" + (f.accessories.includes(a) ? " on" : "")} onClick={() => toggle("accessories", a)}>{a}</button>
                  ))}
                </div>
              </div>
              <div className="field">
                <label>Phone condition at receipt</label>
                <div className="chips">
                  {CONDITIONS.map((c) => (
                    <button type="button" key={c} className={"chip" + (f.conditions.includes(c) ? " on warn" : "")} onClick={() => toggle("conditions", c)}>{c}</button>
                  ))}
                </div>
              </div>
              <div className="field">
                <label>Condition notes</label>
                <input className="input" value={f.condition_notes} onChange={(e) => set("condition_notes", e.target.value)} placeholder="e.g. small crack on top-left corner" />
              </div>
            </div>

            {/* ---------------- right column ---------------- */}
            <div>
              <div className="section-label"><CalendarClock size={15} /> Dates</div>
              <div className="grid-2" style={{ gap: 12 }}>
                <div className="field">
                  <label>Received Date & Time</label>
                  <input className="input" type="datetime-local" value={f.received_at} onChange={(e) => set("received_at", e.target.value)} />
                </div>
                <div className="field">
                  <label>Expected Delivery</label>
                  <input className="input" type="datetime-local" value={f.expected_delivery_at} onChange={(e) => set("expected_delivery_at", e.target.value)} />
                </div>
              </div>

              <div className="divider" />
              <div className="section-label"><Lock size={15} /> Lock / PIN Verification</div>
              <div className="tabs" style={{ marginBottom: 12 }}>
                {[["none", "No Lock"], ["pattern", "Pattern"], ["pin", "PIN"], ["password", "Password"]].map(([k, l]) => (
                  <button type="button" key={k} className={"tab" + (f.lock_type === k ? " active" : "")} onClick={() => set("lock_type", k)}>{l}</button>
                ))}
              </div>
              {f.lock_type === "pattern" && (
                <div className="pattern-wrap">
                  <PatternLock value={f.pattern} onChange={(v) => set("pattern", v)} />
                  <div className="pattern-help">
                    Draw the customer's pattern with the mouse or your finger. The blue dot is the start.
                    <div className="mono" style={{ margin: "8px 0", color: "var(--text)" }}>{f.pattern || "—"}</div>
                    <button type="button" className="btn btn-light btn-sm" onClick={() => set("pattern", "")}>Clear pattern</button>
                  </div>
                </div>
              )}
              {(f.lock_type === "pin" || f.lock_type === "password") && (
                <div className="field">
                  <label>{f.lock_type === "pin" ? "PIN" : "Password"}</label>
                  <div className="input-row">
                    <input
                      className="input mono"
                      type={showSecret ? "text" : "password"}
                      inputMode={f.lock_type === "pin" ? "numeric" : "text"}
                      value={f.lock_type === "pin" ? f.pin : f.password}
                      onChange={(e) => set(f.lock_type, f.lock_type === "pin" ? digitsOnly(e.target.value, 16) : e.target.value)}
                      autoComplete="off"
                    />
                    <button type="button" className="icon-btn" onClick={() => setShowSecret((x) => !x)}>{showSecret ? <EyeOff size={16} /> : <Eye size={16} />}</button>
                  </div>
                </div>
              )}
              {f.lock_type === "none" && <div className="hint">No screen lock, or the customer has removed it.</div>}
              <Err k="lock" />
              <div className="hint" style={{ marginTop: 8 }}>The lock is printed only on the shop's job card, never on the customer copy.</div>

              <div className="divider" style={{ marginTop: 16 }} />
              <div className="section-label"><IndianRupee size={15} /> Estimate & Advance</div>
              <div className="grid-2" style={{ gap: 12 }}>
                <div className="field">
                  <label>Estimated Cost (₹)</label>
                  <input className="input" type="number" min="0" value={f.estimated_cost} onChange={(e) => set("estimated_cost", e.target.value)} />
                </div>
                <div className="field">
                  <label>Warranty (days)</label>
                  <input className="input" type="number" min="0" value={f.warranty_days} onChange={(e) => set("warranty_days", e.target.value)} />
                </div>
                <div className="field">
                  <label>Advance Paid (₹)</label>
                  <input className="input" type="number" min="0" value={f.advance} onChange={(e) => set("advance", e.target.value)} />
                </div>
                <div className="field">
                  <label>Advance paid by</label>
                  <select className="input" value={f.advance_method} onChange={(e) => set("advance_method", e.target.value)}>
                    {PAYMENT_METHODS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
                  </select>
                </div>
                <div className="field span-2">
                  <label>Technician</label>
                  <input className="input" value={f.technician} onChange={(e) => set("technician", e.target.value)} placeholder="Who will repair it" />
                </div>
              </div>
            </div>
          </div>

          <div className="divider" />
          <div className="actions">
            <button className="btn btn-light" onClick={reset} disabled={saving}><RotateCcw size={16} /> Reset</button>
            <button className="btn btn-primary" onClick={save} disabled={saving}><Save size={16} /> {saving ? "Saving…" : "Save Repair & Print"}</button>
          </div>
        </div>
      </div>
    </>
  );
}
