import React, { useEffect, useState } from "react";
import { Settings, Save, KeyRound } from "lucide-react";
import { supabase } from "../supabaseClient";

const FIELDS = ["shop_name", "tagline", "address", "phone", "alt_phone", "email", "gstin", "default_warranty_days", "receipt_terms"];

export default function ShopSettings({ shop, reloadMasters, notify }) {
  const [f, setF] = useState(null);
  const [saving, setSaving] = useState(false);
  const [pw, setPw] = useState({ a: "", b: "" });

  useEffect(() => {
    if (shop) setF(Object.fromEntries(FIELDS.map((k) => [k, shop[k] ?? ""])));
  }, [shop]);

  if (!f) return <div className="empty">Loading…</div>;
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));

  const save = async () => {
    if (!f.shop_name.trim()) { notify("Shop name is required.", "error"); return; }
    setSaving(true);
    const payload = Object.fromEntries(FIELDS.map((k) => [k, typeof f[k] === "string" ? f[k].trim() || null : f[k]]));
    payload.default_warranty_days = Number(f.default_warranty_days || 0);
    payload.shop_name = f.shop_name.trim();
    const { error } = await supabase.from("shop_settings").upsert({ id: 1, ...payload });
    setSaving(false);
    if (error) { notify("Could not save: " + error.message, "error"); return; }
    notify("Shop details saved.");
    reloadMasters();
  };

  const changePassword = async () => {
    if (pw.a.length < 8) { notify("Use at least 8 characters.", "error"); return; }
    if (pw.a !== pw.b) { notify("The two passwords do not match.", "error"); return; }
    const { error } = await supabase.auth.updateUser({ password: pw.a });
    if (error) { notify("Could not change the password: " + error.message, "error"); return; }
    setPw({ a: "", b: "" });
    notify("Password changed.");
  };

  return (
    <>
      <h1 className="page-title">Shop Settings</h1>
      <p className="page-sub">These details are printed at the top and bottom of every receipt.</p>
      <div className="card">
        <div className="card-head"><span className="title"><Settings size={18} /> Shop Details</span></div>
        <div className="card-body">
          <div className="grid-2">
            <div className="field"><label>Shop Name <span className="req">*</span></label><input className="input" value={f.shop_name} onChange={(e) => set("shop_name", e.target.value)} /></div>
            <div className="field"><label>Tagline</label><input className="input" value={f.tagline} onChange={(e) => set("tagline", e.target.value)} placeholder="e.g. All Mobile Service & Accessories" /></div>
            <div className="field span-2"><label>Address</label><input className="input" value={f.address} onChange={(e) => set("address", e.target.value)} /></div>
            <div className="field"><label>Phone</label><input className="input" value={f.phone} onChange={(e) => set("phone", e.target.value)} /></div>
            <div className="field"><label>Alternate Phone / WhatsApp</label><input className="input" value={f.alt_phone} onChange={(e) => set("alt_phone", e.target.value)} /></div>
            <div className="field"><label>Email</label><input className="input" value={f.email} onChange={(e) => set("email", e.target.value)} /></div>
            <div className="field"><label>GSTIN <span className="hint">(optional)</span></label><input className="input" value={f.gstin} onChange={(e) => set("gstin", e.target.value.toUpperCase())} /></div>
            <div className="field"><label>Default warranty (days)</label><input className="input" type="number" min="0" value={f.default_warranty_days} onChange={(e) => set("default_warranty_days", e.target.value)} /></div>
            <div className="field span-2">
              <label>Terms & Conditions <span className="hint">(printed on every receipt)</span></label>
              <textarea className="input" rows={7} value={f.receipt_terms} onChange={(e) => set("receipt_terms", e.target.value)} />
            </div>
          </div>
          <div className="actions"><button className="btn btn-primary" onClick={save} disabled={saving}><Save size={16} /> {saving ? "Saving…" : "Save"}</button></div>
        </div>
      </div>

      <div className="card" style={{ maxWidth: 520 }}>
        <div className="card-head"><span className="title"><KeyRound size={18} /> Change Login Password</span></div>
        <div className="card-body">
          <div className="field"><label>New password</label><input className="input" type="password" value={pw.a} onChange={(e) => setPw({ ...pw, a: e.target.value })} autoComplete="new-password" /></div>
          <div className="field"><label>Repeat new password</label><input className="input" type="password" value={pw.b} onChange={(e) => setPw({ ...pw, b: e.target.value })} autoComplete="new-password" /></div>
          <div className="actions"><button className="btn btn-primary" onClick={changePassword}>Change Password</button></div>
        </div>
      </div>
    </>
  );
}
