"use client";
import { useEffect, useState } from "react";
import WaChooser from "./WaChooser";
import { markOwnerDevice } from "@/components/VisitTracker";
import { supabase, getRemember, setRemember, recoveryAtLoad } from "@/lib/supabase";
import { withDefaults } from "@/lib/data";
import { TabGeral, TabIdentidade, TabBanner, TabCores, TabHorarios, TabEntrega, TabSobre, TabAvaliacoes, TabPoliticas, TabPagamento } from "./SettingsTabs";
import Products from "./Products";

import Categories from "./Categories";
import Orders from "./Orders";
import Arts from "./Arts";
import ClientArts from "./ClientArts";
import Miolos from "./Miolos";
import Receipts from "./Receipts";
import Sales from "./Sales";
import Quotes from "./Quotes";
import Estudio from "./Estudio";
import NewVersion from "./NewVersion";
import { IconLayoutDashboard, IconPackage, IconShoppingBag, IconReceipt, IconChartBar, IconCalculator, IconBuildingStore, IconPhoto, IconPalette,
  IconClock, IconTruck, IconCreditCard, IconHeartHandshake, IconStar, IconShieldCheck, IconCategory, IconBrush, IconBook, IconDroplet, IconCamera } from "@tabler/icons-react";

const TABS = [
  ["dashboard", "Visão geral"], ["produtos", "Produtos"], ["pedidos", "Pedidos"], ["recibos", "Recibos"], ["vendas", "Gestão de vendas"], ["orcamentos", "Orçamentos"],
  ["loja", "Identidade da loja"], ["banner", "Banner de destaque"], ["cores", "Cores e fontes"],
  ["horarios", "Horário de funcionamento"], ["entrega", "Entrega e retirada"], ["pagamento", "Pagamento"], ["sobre", "Sobre nós"], ["avaliacoes", "Avaliações"], ["politicas", "Políticas"], ["categorias", "Categorias"], ["artes", "Artes disponíveis"], ["miolos", "Miolos disponíveis"], ["marca", "Artes com marca d'água"], ["estudio", "Estúdio de fotos"],
];
// menu lateral: grupos e ícones (a ordem das abas segue a dos grupos)
const ICONS = { dashboard: IconLayoutDashboard, produtos: IconPackage, pedidos: IconShoppingBag, recibos: IconReceipt, vendas: IconChartBar, orcamentos: IconCalculator,
  loja: IconBuildingStore, banner: IconPhoto, cores: IconPalette, horarios: IconClock, entrega: IconTruck, pagamento: IconCreditCard, sobre: IconHeartHandshake,
  avaliacoes: IconStar, politicas: IconShieldCheck, categorias: IconCategory, artes: IconBrush, miolos: IconBook, marca: IconDroplet, estudio: IconCamera };
const GROUPS = [
  ["Gestão", ["dashboard", "produtos", "pedidos", "recibos", "vendas", "orcamentos"]],
  ["Aparência do site", ["loja", "banner", "cores"]],
  ["Informações da loja", ["horarios", "entrega", "pagamento", "sobre", "avaliacoes", "politicas"]],
  ["Catálogo e artes", ["estudio", "categorias", "artes", "miolos", "marca"]],
];
const go = (t) => window.history.pushState(null, "", `/admin/${t}`);

const LAST_EMAIL = "ge-last-email";

function Login() {
  const [mode, setMode] = useState("login"); // login | forgot
  const [email, setEmail] = useState(""); const [pw, setPw] = useState("");
  const [remember, setRem] = useState(true);
  const [err, setErr] = useState(""); const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => {
    setRem(getRemember() || !localStorage.getItem(LAST_EMAIL));
    setEmail(localStorage.getItem(LAST_EMAIL) || "");
  }, []);
  async function login(e) {
    e.preventDefault(); setBusy(true); setErr("");
    setRemember(remember); // define onde a sessão será guardada antes de entrar
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: pw });
    if (error) setErr(/confirm/i.test(error.message) ? "Confirme o e-mail antes de entrar." : "E-mail ou senha incorretos.");
    else try { remember ? localStorage.setItem(LAST_EMAIL, email.trim()) : localStorage.removeItem(LAST_EMAIL); } catch {}
    setBusy(false);
  }
  async function forgot(e) {
    e.preventDefault(); setBusy(true); setErr(""); setMsg("");
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/admin/login` });
    if (error) setErr(/rate|seconds|limit/i.test(error.message) ? "Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo." : "Não foi possível enviar o e-mail agora. Tente de novo em instantes.");
    else setMsg("Se este e-mail tiver acesso ao painel, você vai receber um link para criar uma nova senha. Confira também a caixa de spam.");
    setBusy(false);
  }
  const switchTo = (m) => { setMode(m); setErr(""); setMsg(""); };
  return (
    <main className="ad-login">
      {mode === "login" ? (
        <form onSubmit={login}>
          <h1>Painel Gio Essenza</h1>
          <p>Entre para gerenciar o catálogo.</p>
          <label className="ad-field"><span>E-mail</span><input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
          <label className="ad-field"><span>Senha</span><input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required /></label>
          <label className="ad-check ad-remember"><input type="checkbox" checked={remember} onChange={(e) => setRem(e.target.checked)} /> Permanecer conectada</label>
          {err && <p className="ad-err">{err}</p>}
          <button className="ad-btn" disabled={busy}>{busy ? "Entrando…" : "Entrar"}</button>
          <button type="button" className="ad-link center" onClick={() => switchTo("forgot")}>Esqueci minha senha</button>
        </form>
      ) : (
        <form onSubmit={forgot}>
          <h1>Esqueci minha senha</h1>
          <p>Informe o e-mail de acesso. Enviaremos um link para você criar uma nova senha.</p>
          <label className="ad-field"><span>E-mail</span><input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></label>
          {err && <p className="ad-err">{err}</p>}
          {msg && <p className="ad-ok">{msg}</p>}
          <button className="ad-btn" disabled={busy}>{busy ? "Enviando…" : "Enviar link"}</button>
          <button type="button" className="ad-link center" onClick={() => switchTo("login")}>Voltar para o login</button>
        </form>
      )}
    </main>
  );
}

function NewPassword({ onDone }) {
  const [pw, setPw] = useState(""); const [pw2, setPw2] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  async function save(e) {
    e.preventDefault(); setErr("");
    if (pw.length < 6) return setErr("A senha precisa ter pelo menos 6 caracteres.");
    if (pw !== pw2) return setErr("As duas senhas não são iguais.");
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return setErr(/different|same/i.test(error.message) ? "A nova senha precisa ser diferente da anterior." : "Não foi possível salvar a senha. Peça um novo link e tente de novo.");
    onDone();
  }
  return (
    <main className="ad-login">
      <form onSubmit={save}>
        <h1>Criar nova senha</h1>
        <p>Escolha a nova senha de acesso ao painel.</p>
        <label className="ad-field"><span>Nova senha</span><input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} required autoFocus /></label>
        <label className="ad-field"><span>Repita a nova senha</span><input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required /></label>
        {err && <p className="ad-err">{err}</p>}
        <button className="ad-btn" disabled={busy}>{busy ? "Salvando…" : "Salvar nova senha"}</button>
      </form>
    </main>
  );
}

function Dashboard({ initialTab }) {
  const [tab, setTabState] = useState(TABS.some(([k]) => k === initialTab) ? initialTab : "dashboard");
  const [newProduct, setNewProduct] = useState(0);
  const setTab = (t, opts = {}) => { setTabState(t); go(t); if (opts.newProduct) setNewProduct((n) => n + 1); window.scrollTo(0, 0); };
  useEffect(() => {
    const f = () => { const t = window.location.pathname.split("/")[2] || "dashboard"; if (TABS.some(([k]) => k === t)) setTabState(t); };
    window.addEventListener("popstate", f); return () => window.removeEventListener("popstate", f);
  }, []);
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState(null);
  const [cats, setCats] = useState([]);
  const [prods, setProds] = useState([]);
  const [toast, setToast] = useState("");
  const [newOrders, setNewOrders] = useState(0);
  const [saving, setSaving] = useState(false);
  const [receiptIntent, setReceiptIntent] = useState(null); // pedido escolhido na Gestão de vendas

  async function load() {
    const [s, c, p] = await Promise.all([
      supabase.from("settings").select("data").eq("id", 1).maybeSingle(),
      supabase.from("categories").select("*").order("position"),
      supabase.from("products").select("*").order("position").order("created_at"),
    ]);
    supabase.from("orders").select("id", { count: "exact", head: true }).eq("status", "novo").then(({ count }) => setNewOrders(count || 0), () => {});
    const st = withDefaults(s.data?.data);
    setSaved(st); setDraft(st); setCats(c.data || []); setProds(p.data || []);
  }
  useEffect(() => { load(); }, []);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(""), 2600); return () => clearTimeout(t); } }, [toast]);

  useEffect(() => {
    const warn = (e) => { if (saved && draft && JSON.stringify(saved) !== JSON.stringify(draft)) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saved, draft]);
  if (!draft) return <div className="ad-loading">Carregando…</div>;
  const dirty = JSON.stringify(saved) !== JSON.stringify(draft);
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));

  async function save(next = draft) {
    setSaving(true);
    const { error } = await supabase.from("settings").upsert({ id: 1, data: next, updated_at: new Date().toISOString() });
    setSaving(false);
    if (error) return setToast("Não foi possível salvar: " + error.message);
    setSaved(next); setDraft(next); setToast("Alterações salvas");
  }

  const props = { s: draft, set, save, cats, prods, setToast, setTab };
  const isSettings = !["produtos", "categorias", "pedidos", "recibos", "vendas", "orcamentos", "marca", "estudio"].includes(tab);

  return (
    <div className="ad">
      <NewVersion />
      <aside className="ad-side">
        <div className="ad-brand">{draft.logo && <img src={draft.logo} alt="" />}<div><strong>{draft.name}</strong><span>Painel</span></div></div>
        <nav>{GROUPS.map(([g, keys]) => (
          <div key={g} className="ad-nav-group">
            <p className="ad-nav-title">{g}</p>
            {keys.map((k) => { const l = TABS.find(([x]) => x === k)?.[1]; const I = ICONS[k]; if (!l) return null;
              return <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{I && <I size={18} stroke={1.8} aria-hidden="true" />}<span>{l}</span>{k === "pedidos" && newOrders > 0 && <span className="ad-badge">{newOrders}</span>}</button>; })}
          </div>
        ))}</nav>
        <div className="ad-side-foot">
          <a href="/" target="_blank" rel="noreferrer">Ver catálogo</a>
          <button onClick={() => supabase.auth.signOut()}>Sair</button>
        </div>
      </aside>
      <main className="ad-main">
        {tab === "dashboard" && <TabGeral {...props} />}
        {tab === "loja" && <TabIdentidade {...props} />}
        {tab === "banner" && <TabBanner {...props} />}
        {tab === "cores" && <TabCores {...props} />}
        {tab === "horarios" && <TabHorarios {...props} />}
        {tab === "entrega" && <TabEntrega {...props} />}
        {tab === "pagamento" && <TabPagamento {...props} />}
        {tab === "sobre" && <TabSobre {...props} />}
        {tab === "avaliacoes" && <TabAvaliacoes {...props} />}
        {tab === "politicas" && <TabPoliticas {...props} />}
        {tab === "pedidos" && <Orders setToast={setToast} onCount={setNewOrders} settings={saved} saveSettings={save} />}
        {tab === "recibos" && <Receipts settings={saved} setToast={setToast} intent={receiptIntent} clearIntent={() => setReceiptIntent(null)} />}
        {tab === "vendas" && <Sales prods={prods} setToast={setToast} onReceipt={(order) => { setReceiptIntent({ order }); setTab("recibos"); }} />}
        {tab === "orcamentos" && <Quotes setToast={setToast} storeName={saved.name || "Gio Essenza"} />}
        {tab === "categorias" && <Categories cats={cats} setCats={setCats} prods={prods} setToast={setToast} setTab={setTab} />}
        {tab === "miolos" && <Miolos settings={saved} saveSettings={save} setToast={setToast} />}
        {tab === "marca" && <ClientArts settings={saved} saveSettings={save} setToast={setToast} />}
        {tab === "estudio" && <Estudio settings={saved} saveSettings={save} prods={prods} setProds={setProds} setToast={setToast} />}
        {tab === "artes" && <Arts settings={saved} saveSettings={save} setToast={setToast} />}
        {tab === "produtos" && <Products key={newProduct} startNew={newProduct > 0} settings={saved} cats={cats} prods={prods} setProds={setProds} setToast={setToast} setTab={setTab} />}
        {isSettings && (dirty || saving) && (
          <div className="ad-savebar">
            <span>⚠️ Alterações ainda não aparecem no site. Toque em salvar.</span>
            <button className="ad-btn ghost" onClick={() => setDraft(saved)} disabled={saving}>Descartar</button>
            <button className="ad-btn" onClick={() => save()} disabled={saving}>{saving ? "Salvando…" : "Salvar alterações"}</button>
          </div>
        )}
      </main>
      {toast && <div className="ad-toast" role="status">{toast}</div>}
      <WaChooser />
    </div>
  );
}

export default function Admin({ initialTab }) {
  const [session, setSession] = useState(undefined);
  const [recovery, setRecovery] = useState(recoveryAtLoad);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((e, s) => { setSession(s); if (e === "PASSWORD_RECOVERY") setRecovery(true); });
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (session === null && initialTab !== "login") window.history.replaceState(null, "", "/admin/login");
    if (session && window.location.pathname.startsWith("/admin/login")) window.history.replaceState(null, "", "/admin/dashboard");
  }, [session]);
  useEffect(() => { if (session) markOwnerDevice(session); }, [session]);
  if (session === undefined) return <div className="ad-loading">Carregando…</div>;
  if (recovery && session) return <NewPassword onDone={() => { setRecovery(false); window.history.replaceState(null, "", "/admin/dashboard"); }} />;
  return session ? <Dashboard initialTab={initialTab === "login" ? "dashboard" : initialTab} /> : <Login />;
}
