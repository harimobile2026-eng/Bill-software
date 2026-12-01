import React, { useEffect, useState } from "react";
import { Activity } from "lucide-react";
import { supabase } from "../supabaseClient";
import { RepairTable } from "./Dashboard";
import { OPEN_STATUSES } from "../lib/format";

const FILTERS = [
  { key: "open", label: "Ongoing", statuses: OPEN_STATUSES },
  { key: "ready", label: "Ready for Delivery", statuses: ["ready"] },
  { key: "due", label: "Balance Due", statuses: null },
  { key: "delivered", label: "Delivered", statuses: ["delivered"] },
  { key: "closed", label: "Cancelled / Not Repairable", statuses: ["cancelled", "not_repairable"] },
  { key: "all", label: "All", statuses: null },
];

export default function Repairs({ search, openRepair, openReceipt, refreshKey, notify }) {
  const [filter, setFilter] = useState("open");
  const [rows, setRows] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setRows(null);
      let q = supabase.from("repairs_view").select("*").order("received_at", { ascending: false }).limit(300);
      const term = search.trim().replace(/[,()%]/g, " ").trim();
      if (term) {
        // a search looks through every repair, whatever the tab
        const like = `%${term}%`;
        q = q.or(
          ["repair_no", "customer_name", "customer_phone", "imei", "imei2", "model_name", "brand_name"]
            .map((c) => `${c}.ilike.${like}`)
            .join(",")
        );
      } else {
        const fl = FILTERS.find((x) => x.key === filter);
        if (fl.statuses) q = q.in("status", fl.statuses);
        if (filter === "due") q = q.gt("balance_due", 0).not("status", "in", "(cancelled)");
      }
      const { data, error } = await q;
      if (cancelled) return;
      if (error) notify("Could not load repairs: " + error.message, "error");
      setRows(data || []);
    };
    load();
    return () => { cancelled = true; };
  }, [filter, search, refreshKey, notify]);

  return (
    <>
      <h1 className="page-title">Repair Tracking</h1>
      <p className="page-sub">
        {search.trim() ? <>Search results for <b>“{search.trim()}”</b> across all repairs.</> : "Click a repair to update its status, add parts or take payment."}
      </p>
      <div className="card">
        <div className="card-head">
          <span className="title"><Activity size={18} /> Repairs</span>
          {rows && <span className="small" style={{ opacity: 0.8 }}>{rows.length} shown</span>}
        </div>
        {!search.trim() && (
          <div className="tabs" style={{ padding: "0 10px" }}>
            {FILTERS.map((x) => (
              <button key={x.key} className={"tab" + (filter === x.key ? " active" : "")} onClick={() => setFilter(x.key)}>{x.label}</button>
            ))}
          </div>
        )}
        <RepairTable rows={rows} openRepair={openRepair} openReceipt={openReceipt} />
      </div>
    </>
  );
}
