import React, { useCallback, useEffect, useState } from "react";
import {
  LayoutDashboard, PlusCircle, Wrench, Users, Smartphone, Settings, LogOut, Search, Menu, X,
} from "lucide-react";
import { supabase } from "./supabaseClient";
import Dashboard from "./pages/Dashboard";
import NewRepair from "./pages/NewRepair";
import Repairs from "./pages/Repairs";
import Customers from "./pages/Customers";
import MobileModels from "./pages/MobileModels";
import ShopSettings from "./pages/ShopSettings";
import RepairDetail from "./components/RepairDetail";
import ReceiptModal from "./components/ReceiptModal";

const NAV = [
  { key: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { key: "new", label: "New Repair", icon: PlusCircle },
  { key: "repairs", label: "Repair Tracking", icon: Wrench },
  { key: "customers", label: "Customers", icon: Users },
  { key: "models", label: "Mobile Models", icon: Smartphone },
  { key: "settings", label: "Shop Settings", icon: Settings },
];

// ============================================================
// Login gate — one shop login (created in Supabase -> Authentication)
// Supabase logs in with an e-mail address, so a plain username ("Hari") is the user
// "hari@repairshop.local" in Supabase. A full e-mail address typed here is used as it is.
// ============================================================
export const LOGIN_DOMAIN = "repairshop.local";
const toLoginEmail = (name) => {
  const v = name.trim();
  return v.includes("@") ? v : `${v.toLowerCase()}@${LOGIN_DOMAIN}`;
};
const displayName = (email) =>
  email && email.endsWith("@" + LOGIN_DOMAIN) ? email.slice(0, -(LOGIN_DOMAIN.length + 1)) : email;
export default function App() {
  const [session, setSession] = useState(undefined); // undefined = still checking

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  if (session === undefined) return <div className="empty" style={{ paddingTop: 120 }}>Loading…</div>;
  if (!session) return <LoginScreen />;
  return <ShopApp email={session.user.email} />;
}

function LoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: toLoginEmail(email), password });
    setBusy(false);
    if (error) setError(error.message === "Invalid login credentials" ? "Wrong username or password." : error.message);
  };

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={submit}>
        <div className="brand" style={{ color: "var(--navy)", padding: "0 0 18px" }}>
          <div className="brand-logo"><Smartphone size={20} color="#fff" /></div>
          <div>
            <div className="brand-name">Mobile Repair Shop</div>
            <div className="brand-sub" style={{ color: "var(--muted)" }}>Sign in to continue</div>
          </div>
        </div>
        <div className="field">
          <label>Username</label>
          <input className="input" type="text" autoCapitalize="none" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        </div>
        <div className="field">
          <label>Password</label>
          <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
        {error && <div className="error-text">{error}</div>}
        <button className="btn btn-primary" style={{ width: "100%", marginTop: 6 }} disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </div>
  );
}

// ============================================================
// The shop app
// ============================================================
function ShopApp({ email }) {
  const [page, setPage] = useState("dashboard");
  const [menuOpen, setMenuOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [toast, setToast] = useState(null);
  const [openRepairId, setOpenRepairId] = useState(null);
  const [receiptRepairId, setReceiptRepairId] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  // masters used by several screens
  const [shop, setShop] = useState(null);
  const [brands, setBrands] = useState([]);
  const [models, setModels] = useState([]);
  const [issues, setIssues] = useState([]);

  const notify = useCallback((text, type = "ok") => {
    setToast({ text, type });
    setTimeout(() => setToast(null), 3500);
  }, []);

  const loadMasters = useCallback(async () => {
    const [s, b, m, i] = await Promise.all([
      supabase.from("shop_settings").select("*").eq("id", 1).maybeSingle(),
      supabase.from("phone_brands").select("*").order("sort_order").order("name"),
      supabase.from("phone_models").select("*").order("name"),
      supabase.from("issue_types").select("*").order("sort_order").order("name"),
    ]);
    const err = s.error || b.error || m.error || i.error;
    if (err) notify("Could not load data: " + err.message + " — has schema.sql been run?", "error");
    setShop(s.data || {});
    setBrands(b.data || []);
    setModels(m.data || []);
    setIssues(i.data || []);
  }, [notify]);

  useEffect(() => { loadMasters(); }, [loadMasters]);

  const go = (key) => {
    setPage(key);
    setMenuOpen(false);
    window.scrollTo(0, 0);
  };
  const changed = () => setRefreshKey((k) => k + 1);

  const onSearch = (e) => {
    e.preventDefault();
    if (search.trim()) go("repairs");
  };

  const shared = { shop, brands, models, issues, notify, go, refreshKey, changed, reloadMasters: loadMasters,
    openRepair: setOpenRepairId, openReceipt: setReceiptRepairId };

  return (
    <div className="layout">
      <aside className={"sidebar" + (menuOpen ? " open" : "")}>
        <div className="brand">
          <div className="brand-logo"><Smartphone size={20} color="#fff" /></div>
          <div style={{ minWidth: 0 }}>
            <div className="brand-name">{shop?.shop_name || "Mobile Repair Shop"}</div>
            <div className="brand-sub">{shop?.tagline || "Repair & Service"}</div>
          </div>
          <button className="icon-btn menu-btn" style={{ marginLeft: "auto" }} onClick={() => setMenuOpen(false)}><X size={16} /></button>
        </div>
        {NAV.map(({ key, label, icon: Icon }) => (
          <button key={key} className={"nav-item" + (page === key ? " active" : "")} onClick={() => go(key)}>
            <Icon size={18} /> {label}
          </button>
        ))}
        <div className="sidebar-foot">
          <div className="sidebar-user">Signed in as <b style={{ color: "#fff" }}>{displayName(email)}</b></div>
          <button className="nav-item" onClick={() => supabase.auth.signOut()}><LogOut size={18} /> Sign out</button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setMenuOpen(true)}><Menu size={18} /></button>
          <form className="search-box" onSubmit={onSearch}>
            <Search size={17} color="#6a7489" />
            <input
              placeholder="Search customer, phone, IMEI or repair ID…"
              value={search}
              onChange={(e) => { setSearch(e.target.value); if (page !== "repairs" && e.target.value.trim()) setPage("repairs"); }}
            />
            {search && <button type="button" className="icon-btn" style={{ border: "none", width: 26, height: 26 }} onClick={() => setSearch("")}><X size={14} /></button>}
          </form>
          <button className="btn btn-primary" onClick={() => go("new")}><PlusCircle size={16} /> <span>New Repair</span></button>
        </header>

        <main className="content">
          {page === "dashboard" && <Dashboard {...shared} />}
          {page === "new" && <NewRepair {...shared} />}
          {page === "repairs" && <Repairs {...shared} search={search} />}
          {page === "customers" && <Customers {...shared} />}
          {page === "models" && <MobileModels {...shared} />}
          {page === "settings" && <ShopSettings {...shared} />}
        </main>
      </div>

      {openRepairId && (
        <RepairDetail
          {...shared}
          repairId={openRepairId}
          onClose={() => setOpenRepairId(null)}
        />
      )}
      {receiptRepairId && (
        <ReceiptModal {...shared} repairId={receiptRepairId} onClose={() => setReceiptRepairId(null)} />
      )}
      {toast && <div className={"toast" + (toast.type === "error" ? " error" : "")}>{toast.text}</div>}
    </div>
  );
}
