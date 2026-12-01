import React, { useEffect, useState } from "react";
import { Users, X, Save, Trash2, MessageCircle, Search } from "lucide-react";
import { supabase } from "../supabaseClient";
import { RepairTable } from "./Dashboard";
import { fmtDate, digitsOnly, formatAadhaar, maskAadhaar, waLink } from "../lib/format";

export default function Customers({ notify, refreshKey, changed, openRepair, openReceipt }) {
  const [rows, setRows] = useState(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(null); // customer being viewed

  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(async () => {
      let query = supabase.from("customers_view").select("*").order("last_visit", { ascending: false, nullsFirst: false }).limit(300);
      const term = q.trim().replace(/[,()%]/g, " ").trim();
      if (term) query = query.or(`name.ilike.%${term}%,phone.ilike.%${term}%,alt_phone.ilike.%${term}%`);
      const { data, error } = await query;
      if (cancelled) return;
      if (error) notify("Could not load customers: " + error.message, "error");
      setRows(data || []);
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
  }, [q, refreshKey, notify]);

  return (
    <>
      <h1 className="page-title">Customers</h1>
      <p className="page-sub">Everyone who has given a phone for repair. Click a customer to edit or see their repairs.</p>
      <div className="card">
        <div className="card-head">
          <span className="title"><Users size={18} /> Customers</span>
          {rows && <span className="small" style={{ opacity: 0.8 }}>{rows.length} shown</span>}
        </div>
        <div className="card-body" style={{ paddingBottom: 0 }}>
          <div className="search-box" style={{ maxWidth: 380, marginBottom: 12 }}>
            <Search size={16} color="#6a7489" />
            <input placeholder="Name or phone" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
        {rows === null ? <div className="empty">Loading…</div> : rows.length === 0 ? <div className="empty">No customers found.</div> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Name</th><th>Phone</th><th>Area</th><th className="right">Repairs</th><th>Last visit</th></tr></thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id} className="click" onClick={() => setOpen(c)}>
                    <td><b>{c.name}</b></td>
                    <td>{c.phone}{c.alt_phone ? <span className="muted small"> / {c.alt_phone}</span> : null}</td>
                    <td className="muted">{c.address || "—"}</td>
                    <td className="right">{c.repair_count}</td>
                    <td className="small">{fmtDate(c.last_visit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {open && (
        <CustomerModal customer={open} onClose={() => setOpen(null)} notify={notify} changed={changed}
          openRepair={openRepair} openReceipt={openReceipt} />
      )}
    </>
  );
}

function CustomerModal({ customer, onClose, notify, changed, openRepair, openReceipt }) {
  const [f, setF] = useState({
    name: customer.name || "", phone: customer.phone || "", alt_phone: customer.alt_phone || "",
    email: customer.email || "", address: customer.address || "", aadhaar: formatAadhaar(customer.aadhaar_number),
    notes: customer.notes || "",
  });
  const [repairs, setRepairs] = useState(null);
  const [showAadhaar, setShowAadhaar] = useState(false);
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));

  useEffect(() => {
    supabase.from("repairs_view").select("*").eq("customer_id", customer.id).order("received_at", { ascending: false })
      .then(({ data }) => setRepairs(data || []));
  }, [customer.id]);

  const save = async () => {
    if (!f.name.trim() || f.phone.trim().length < 10) { notify("Name and a 10-digit phone are required.", "error"); return; }
    const aad = digitsOnly(f.aadhaar);
    if (aad && aad.length !== 12) { notify("Aadhaar has 12 digits.", "error"); return; }
    const { error } = await supabase.from("customers").update({
      name: f.name.trim(), phone: f.phone.trim(), alt_phone: f.alt_phone.trim() || null, email: f.email.trim() || null,
      address: f.address.trim() || null, aadhaar_number: aad || null, notes: f.notes.trim() || null,
    }).eq("id", customer.id);
    if (error) {
      notify(error.code === "23505" ? "Another customer already has this phone number." : "Could not save: " + error.message, "error");
      return;
    }
    notify("Customer saved.");
    changed(); onClose();
  };

  const remove = async () => {
    if (repairs?.length) { notify("This customer has repairs, so they cannot be deleted.", "error"); return; }
    if (!window.confirm(`Delete ${customer.name}?`)) return;
    const { error } = await supabase.from("customers").delete().eq("id", customer.id);
    if (error) { notify("Could not delete: " + error.message, "error"); return; }
    notify("Customer deleted.");
    changed(); onClose();
  };

  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="card-head">
          <span className="title">{customer.name}</span>
          <button className="btn btn-ghost-white" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="card-body">
          <div className="grid-3">
            <div className="field"><label>Name</label><input className="input" value={f.name} onChange={(e) => set("name", e.target.value)} /></div>
            <div className="field"><label>Phone</label><input className="input" value={f.phone} onChange={(e) => set("phone", digitsOnly(e.target.value, 10))} /></div>
            <div className="field"><label>Alternate Phone</label><input className="input" value={f.alt_phone} onChange={(e) => set("alt_phone", digitsOnly(e.target.value, 10))} /></div>
            <div className="field"><label>Email</label><input className="input" value={f.email} onChange={(e) => set("email", e.target.value)} /></div>
            <div className="field"><label>Address / Area</label><input className="input" value={f.address} onChange={(e) => set("address", e.target.value)} /></div>
            <div className="field">
              <label>Aadhaar <button type="button" className="chip" style={{ padding: "1px 8px", marginLeft: 6 }} onClick={() => setShowAadhaar((x) => !x)}>{showAadhaar ? "hide" : "show"}</button></label>
              {showAadhaar
                ? <input className="input" value={f.aadhaar} onChange={(e) => set("aadhaar", formatAadhaar(e.target.value))} />
                : <input className="input" value={maskAadhaar(f.aadhaar) || "—"} disabled />}
            </div>
          </div>
          <div className="field"><label>Notes</label><input className="input" value={f.notes} onChange={(e) => set("notes", e.target.value)} /></div>

          <div className="section-label" style={{ marginTop: 10 }}>Repairs</div>
          <div className="card" style={{ boxShadow: "none" }}>
            <RepairTable rows={repairs} openRepair={openRepair} openReceipt={openReceipt} showCustomer={false} />
          </div>
        </div>
        <div className="modal-foot" style={{ justifyContent: "space-between" }}>
          <button className="btn btn-danger btn-sm" onClick={remove}><Trash2 size={14} /> Delete</button>
          <div className="actions">
            <a className="btn btn-light" href={waLink(f.phone, `Hello ${f.name}, `)} target="_blank" rel="noreferrer"><MessageCircle size={16} color="#12a36b" /> WhatsApp</a>
            <button className="btn btn-primary" onClick={save}><Save size={16} /> Save</button>
          </div>
        </div>
      </div>
    </div>
  );
}
