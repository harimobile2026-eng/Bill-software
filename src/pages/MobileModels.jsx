import React, { useState } from "react";
import { Smartphone, Plus, Trash2, Tag, Wrench } from "lucide-react";
import { supabase } from "../supabaseClient";

// "Mobile Models" — the lists behind the New Repair dropdowns: brands, the models of each brand, and issue types.
export default function MobileModels({ brands, models, issues, reloadMasters, notify }) {
  const [brandId, setBrandId] = useState(null);
  const [newBrand, setNewBrand] = useState("");
  const [newModels, setNewModels] = useState("");
  const [newIssue, setNewIssue] = useState({ name: "", default_price: "" });
  const [modelFilter, setModelFilter] = useState("");

  const selected = brands.find((b) => b.id === brandId) || brands[0];
  const brandModels = selected ? models.filter((m) => m.brand_id === selected.id) : [];
  const shownModels = brandModels.filter((m) => m.name.toLowerCase().includes(modelFilter.trim().toLowerCase()));

  const run = async (promise, okText) => {
    const { error } = await promise;
    if (error) {
      notify(error.code === "23505" ? "That name already exists." : error.code === "23503" ? "It is in use, so it cannot be deleted. Switch it off instead." : error.message, "error");
      return false;
    }
    if (okText) notify(okText);
    await reloadMasters();
    return true;
  };

  // ---- brands ----
  const addBrand = async () => {
    const name = newBrand.trim();
    if (!name) return;
    if (await run(supabase.from("phone_brands").insert({ name, sort_order: 100 }), `Brand “${name}” added.`)) setNewBrand("");
  };
  const deleteBrand = async (b) => {
    const count = models.filter((m) => m.brand_id === b.id).length;
    if (!window.confirm(`Delete brand “${b.name}”${count ? ` and its ${count} model(s)` : ""}? Old repairs keep their brand name.`)) return;
    if (await run(supabase.from("phone_brands").delete().eq("id", b.id), "Brand deleted.")) setBrandId(null);
  };

  // ---- models: one per line, or separated by commas ----
  const addModels = async () => {
    if (!selected) return;
    const names = [...new Set(newModels.split(/[\n,]/).map((s) => s.trim()).filter(Boolean))]
      .filter((n) => !brandModels.some((m) => m.name.toLowerCase() === n.toLowerCase()));
    if (names.length === 0) { notify("Nothing new to add.", "error"); return; }
    if (await run(supabase.from("phone_models").insert(names.map((name) => ({ brand_id: selected.id, name }))), `${names.length} model(s) added to ${selected.name}.`)) setNewModels("");
  };

  // ---- issue types ----
  const addIssue = async () => {
    const name = newIssue.name.trim();
    if (!name) return;
    const price = newIssue.default_price === "" ? null : Number(newIssue.default_price);
    if (await run(supabase.from("issue_types").insert({ name, default_price: price, sort_order: 100 }), `Issue “${name}” added.`)) setNewIssue({ name: "", default_price: "" });
  };
  const savePrice = (i, v) => {
    const price = v === "" ? null : Number(v);
    if (price === (i.default_price == null ? null : Number(i.default_price))) return;
    run(supabase.from("issue_types").update({ default_price: price }).eq("id", i.id), "Price saved.");
  };

  return (
    <>
      <h1 className="page-title">Mobile Models</h1>
      <p className="page-sub">The brands, models and issue types offered on the New Repair form. Switch an entry off to hide it without deleting it.</p>

      <div className="grid-2">
        {/* brands */}
        <div className="card">
          <div className="card-head"><span className="title"><Tag size={18} /> Brands</span><span className="small" style={{ opacity: 0.8 }}>{brands.length}</span></div>
          <div className="card-body">
            <div className="input-row" style={{ marginBottom: 12 }}>
              <input className="input" placeholder="New brand, e.g. Lava" value={newBrand} onChange={(e) => setNewBrand(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addBrand()} />
              <button className="btn btn-primary btn-sm" onClick={addBrand}><Plus size={14} /> Add</button>
            </div>
            <div style={{ maxHeight: 460, overflowY: "auto" }}>
              {brands.map((b) => {
                const count = models.filter((m) => m.brand_id === b.id).length;
                const isSel = selected?.id === b.id;
                return (
                  <div key={b.id} onClick={() => setBrandId(b.id)}
                    style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", borderRadius: 8, cursor: "pointer",
                      background: isSel ? "var(--blue-soft)" : "transparent", opacity: b.is_active ? 1 : 0.5 }}>
                    <Smartphone size={15} color={isSel ? "#1d6fe0" : "#6a7489"} />
                    <span style={{ flex: 1, fontWeight: isSel ? 700 : 500 }}>{b.name}</span>
                    <span className="small muted">{count} models</span>
                    <label className="small" onClick={(e) => e.stopPropagation()} title="Show on the New Repair form">
                      <input type="checkbox" checked={b.is_active} onChange={(e) => run(supabase.from("phone_brands").update({ is_active: e.target.checked }).eq("id", b.id))} /> on
                    </label>
                    <button className="icon-btn danger" style={{ width: 28, height: 28 }} onClick={(e) => { e.stopPropagation(); deleteBrand(b); }}><Trash2 size={13} /></button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* models of the selected brand */}
        <div className="card">
          <div className="card-head"><span className="title"><Smartphone size={18} /> {selected ? `${selected.name} models` : "Models"}</span><span className="small" style={{ opacity: 0.8 }}>{brandModels.length}</span></div>
          <div className="card-body">
            {!selected ? <div className="empty">Add a brand first.</div> : (
              <>
                <div className="field">
                  <label>Add models <span className="hint">(one per line, or separated by commas)</span></label>
                  <textarea className="input" rows={3} placeholder={"Galaxy A55\nGalaxy M35"} value={newModels} onChange={(e) => setNewModels(e.target.value)} />
                  <div className="actions" style={{ marginTop: 6 }}><button className="btn btn-primary btn-sm" onClick={addModels}><Plus size={14} /> Add to {selected.name}</button></div>
                </div>
                <input className="input" style={{ marginBottom: 8 }} placeholder="Filter models" value={modelFilter} onChange={(e) => setModelFilter(e.target.value)} />
                <div style={{ maxHeight: 330, overflowY: "auto" }}>
                  {shownModels.length === 0 && <div className="empty">No models.</div>}
                  {shownModels.map((m) => (
                    <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 4px", borderBottom: "1px solid #edf0f6", opacity: m.is_active ? 1 : 0.5 }}>
                      <span style={{ flex: 1 }}>{m.name}</span>
                      <label className="small" title="Show on the New Repair form">
                        <input type="checkbox" checked={m.is_active} onChange={(e) => run(supabase.from("phone_models").update({ is_active: e.target.checked }).eq("id", m.id))} /> on
                      </label>
                      <button className="icon-btn danger" style={{ width: 28, height: 28 }}
                        onClick={() => window.confirm(`Delete model “${m.name}”?`) && run(supabase.from("phone_models").delete().eq("id", m.id), "Model deleted.")}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* issue types */}
      <div className="card">
        <div className="card-head"><span className="title"><Wrench size={18} /> Issue Types</span><span className="small" style={{ opacity: 0.8 }}>{issues.length}</span></div>
        <div className="card-body">
          <div className="input-row" style={{ marginBottom: 12, flexWrap: "wrap" }}>
            <input className="input" style={{ flex: 2, minWidth: 180 }} placeholder="New issue, e.g. Mic not working" value={newIssue.name} onChange={(e) => setNewIssue({ ...newIssue, name: e.target.value })} />
            <input className="input" style={{ flex: 1, minWidth: 120 }} type="number" min="0" placeholder="Usual price ₹ (optional)" value={newIssue.default_price} onChange={(e) => setNewIssue({ ...newIssue, default_price: e.target.value })} />
            <button className="btn btn-primary btn-sm" onClick={addIssue}><Plus size={14} /> Add</button>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Issue</th><th>Usual price (pre-fills the estimate)</th><th>Shown</th><th></th></tr></thead>
              <tbody>
                {issues.map((i) => (
                  <tr key={i.id} style={{ opacity: i.is_active ? 1 : 0.5 }}>
                    <td><b>{i.name}</b></td>
                    <td><input className="input" style={{ maxWidth: 140 }} type="number" min="0" defaultValue={i.default_price ?? ""} placeholder="—" onBlur={(e) => savePrice(i, e.target.value)} /></td>
                    <td><input type="checkbox" checked={i.is_active} onChange={(e) => run(supabase.from("issue_types").update({ is_active: e.target.checked }).eq("id", i.id))} /></td>
                    <td className="right">
                      <button className="icon-btn danger" onClick={() => window.confirm(`Delete “${i.name}”? Old repairs keep it.`) && run(supabase.from("issue_types").delete().eq("id", i.id), "Issue deleted.")}><Trash2 size={14} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}
