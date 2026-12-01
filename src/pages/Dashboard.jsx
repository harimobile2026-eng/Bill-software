import React, { useEffect, useState } from "react";
import { Users, Wrench, PackageCheck, IndianRupee, Activity, ArrowRight, Eye, Printer, Info, ExternalLink } from "lucide-react";
import { supabase } from "../supabaseClient";
import { OPEN_STATUSES, statusInfo, inr, fmtDateTime, CEIR_HOME } from "../lib/format";

export default function Dashboard({ go, openRepair, openReceipt, refreshKey, notify }) {
  const [stats, setStats] = useState({ customers: 0, open: 0, ready: 0, today: 0, month: 0 });
  const [recent, setRecent] = useState(null);

  useEffect(() => {
    const load = async () => {
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const month = new Date(today.getFullYear(), today.getMonth(), 1);
      const [c, o, r, pToday, pMonth, rec] = await Promise.all([
        supabase.from("customers").select("id", { count: "exact", head: true }),
        supabase.from("repairs").select("id", { count: "exact", head: true }).in("status", OPEN_STATUSES),
        supabase.from("repairs").select("id", { count: "exact", head: true }).eq("status", "ready"),
        supabase.from("repair_payments").select("amount").gte("paid_at", today.toISOString()),
        supabase.from("repair_payments").select("amount").gte("paid_at", month.toISOString()),
        supabase.from("repairs_view").select("*").order("received_at", { ascending: false }).limit(8),
      ]);
      const err = c.error || o.error || r.error || pToday.error || pMonth.error || rec.error;
      if (err) notify("Could not load the dashboard: " + err.message, "error");
      const sum = (rows) => (rows || []).reduce((a, x) => a + Number(x.amount || 0), 0);
      setStats({ customers: c.count || 0, open: o.count || 0, ready: r.count || 0, today: sum(pToday.data), month: sum(pMonth.data) });
      setRecent(rec.data || []);
    };
    load();
  }, [refreshKey, notify]);

  return (
    <>
      <h1 className="page-title">Dashboard</h1>
      <p className="page-sub">Today at a glance.</p>

      <div className="stats">
        <button className="stat blue" onClick={() => go("customers")}>
          <Users size={34} />
          <div><div className="num">{stats.customers}</div><div className="lbl">Total Customers</div></div>
        </button>
        <button className="stat green" onClick={() => go("repairs")}>
          <Wrench size={34} />
          <div><div className="num">{stats.open}</div><div className="lbl">Ongoing Repairs</div></div>
        </button>
        <button className="stat purple" onClick={() => go("repairs")}>
          <PackageCheck size={34} />
          <div><div className="num">{stats.ready}</div><div className="lbl">Ready for Delivery</div></div>
        </button>
        <div className="stat orange" style={{ cursor: "default" }}>
          <IndianRupee size={34} />
          <div><div className="num">{inr(stats.today)}</div><div className="lbl">Collected today · {inr(stats.month)} this month</div></div>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <span className="title"><Activity size={18} /> Repair Tracking</span>
          <button className="btn btn-ghost-white" onClick={() => go("repairs")}>View All <ArrowRight size={14} /></button>
        </div>
        <RepairTable rows={recent} openRepair={openRepair} openReceipt={openReceipt} />
      </div>

      <div className="info-box" style={{ marginBottom: 18 }}>
        <div style={{ display: "flex", gap: 12 }}>
          <Info size={26} color="#1d6fe0" style={{ flexShrink: 0 }} />
          <div>
            <b style={{ fontSize: 16 }}>IMEI Verification (Manual)</b>
            <ol>
              <li>Dial <b>*#06#</b> on the customer's phone and note the IMEI.</li>
              <li>Open the CEIR (Sanchar Saathi) portal and check whether the IMEI is blocked / reported stolen.</li>
              <li>Record the result on the repair (Clear / Blocked). Do not accept a blocked phone.</li>
            </ol>
          </div>
        </div>
        <a className="btn btn-primary" href={CEIR_HOME} target="_blank" rel="noreferrer"><ExternalLink size={16} /> Open CEIR Website</a>
      </div>
    </>
  );
}

// also used on the Repairs and Customers pages
export function RepairTable({ rows, openRepair, openReceipt, showCustomer = true }) {
  if (rows === null) return <div className="empty">Loading…</div>;
  if (rows.length === 0) return <div className="empty">No repairs yet.</div>;
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Repair ID</th>
            {showCustomer && <th>Customer</th>}
            <th>Phone Model</th>
            <th>Issue</th>
            <th>Received</th>
            <th>Status</th>
            <th className="right">Total / Balance</th>
            <th className="right">Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const s = statusInfo(r.status);
            return (
              <tr key={r.id} className="click" onClick={() => openRepair(r.id)}>
                <td className="mono"><b>{r.repair_no}</b></td>
                {showCustomer && (
                  <td>
                    <div style={{ fontWeight: 600 }}>{r.customer_name}</div>
                    <div className="small muted">{r.customer_phone}</div>
                  </td>
                )}
                <td>{r.brand_name} {r.model_name}</td>
                <td>{r.issue_type}</td>
                <td className="small">{fmtDateTime(r.received_at)}</td>
                <td><span className={"badge " + s.badge}>{s.label}</span></td>
                <td className="right">
                  <div>{inr(r.total_amount || r.estimated_cost)}</div>
                  {Number(r.balance_due) > 0 && <div className="small" style={{ color: "var(--red)" }}>Due {inr(r.balance_due)}</div>}
                </td>
                <td className="right" onClick={(e) => e.stopPropagation()}>
                  <div style={{ display: "inline-flex", gap: 6 }}>
                    <button className="icon-btn" title="View / update" onClick={() => openRepair(r.id)}><Eye size={16} /></button>
                    <button className="icon-btn" title="Print receipt" onClick={() => openReceipt(r.id)}><Printer size={16} /></button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
