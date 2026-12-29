"use client";
/* Escolher um produto do catálogo para o recibo: busca, opções do produto (as mesmas do site),
   quantidade e personalização. O valor unitário é calculado como no site (unitPrice). */
import Foto from "@/components/Foto";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { brl, unitPrice, kitOptions, kitUnit } from "@/lib/data";
import { norm, moneyInput, round2 } from "@/lib/sales";

// nomes de grupo genéricos ("Opções:") não precisam aparecer na descrição
const GENERIC = new Set(["opcoes", "opcao", "opcoes disponiveis", "escolha", "escolha uma opcao"]);
const groupName = (n) => String(n || "").trim().replace(/:+$/, "");

export default function CatalogPicker({ onAdd, onClose }) {
  const [list, setList] = useState(null);
  const [cats, setCats] = useState({});
  const [q, setQ] = useState("");
  const [p, setP] = useState(null);

  useEffect(() => {
    Promise.all([
      supabase.from("products").select("id,name,price,promo_price,active,category_id,variations,options,sale_type,kit_qty,sale_note,specs,photos").order("name"),
      supabase.from("categories").select("id,name"),
    ]).then(([pr, ca]) => {
      setList((pr.data || []).sort((a, b) => (b.active !== false) - (a.active !== false) || a.name.localeCompare(b.name, "pt-BR", { numeric: true })));
      setCats(Object.fromEntries((ca.data || []).map((c) => [c.id, c.name])));
    });
  }, []);

  const t = norm(q);
  const shown = (list || []).filter((x) => !t || norm(x.name).includes(t) || norm(cats[x.category_id]).includes(t));

  return (
    <div className="ad-modal crop" role="dialog" aria-label="Adicionar produto do catálogo" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="crop-panel cp-panel">
        {!p ? (
          <>
            <h2>Adicionar do catálogo</h2>
            <input className="ad-input" placeholder="Buscar produto ou categoria" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
            <div className="cp-list">
              {list === null ? <p className="ad-muted">Carregando produtos…</p> : shown.length === 0 ? <p className="ad-muted">Nenhum produto encontrado.</p> : (
                <ul className="sv-picklist">
                  {shown.map((x) => (
                    <li key={x.id}>
                      <button onClick={() => setP(x)}>
                        <span className="cp-thumb">{x.photos?.[0] ? <Foto src={x.photos[0]} alt="" /> : null}</span>
                        <strong>{x.name}{x.active === false && <em className="ad-muted"> (inativo)</em>}</strong>
                        <span className="ad-muted">{cats[x.category_id] || "Sem categoria"}</span>
                        <b>{(x.variations || []).length ? "a partir de " : ""}{brl(unitPrice(x))}</b>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="ad-row end"><button className="ad-btn ghost" onClick={onClose}>Cancelar</button></div>
          </>
        ) : (
          <Configure p={p} onBack={() => setP(null)} onAdd={onAdd} />
        )}
      </div>
    </div>
  );
}

function Configure({ p, onBack, onAdd }) {
  const groups = p.variations || [];
  const options = p.options || [];
  const kits = p.sale_type === "kit" ? kitOptions(p) : [];
  const [kitIdx, setKitIdx] = useState(kits.length === 1 ? 0 : null);
  const [sel, setSel] = useState(() => Object.fromEntries(groups.map((g, gi) => [gi, g.values.length === 1 ? 0 : undefined]).filter(([, v]) => v !== undefined)));
  const [opt, setOpt] = useState({});
  const [qty, setQty] = useState("1");
  const [perso, setPerso] = useState("");
  const [err, setErr] = useState("");

  const kit = kits[kitIdx];
  const priced = kit && kit.price !== "" && kit.price != null ? { ...p, price: Number(kit.price), promo_price: null } : p;
  const unit = useMemo(() => unitPrice(priced, sel, opt), [sel, opt, kitIdx]);
  const n = Math.max(0, Number(String(qty).replace(",", ".")) || 0);

  function toggle(gi, ci) {
    const g = options[gi], cur = opt[gi] || [];
    const next = g.multiple ? (cur.includes(ci) ? cur.filter((x) => x !== ci) : [...cur, ci]) : (cur.includes(ci) && !g.required ? [] : [ci]);
    setOpt({ ...opt, [gi]: next }); setErr("");
  }

  function describe() {
    const parts = [];
    const kq = kit ? Number(kit.qty) : p.sale_type === "kit" ? Number(p.kit_qty) || 0 : 0;
    if (kq > 0) parts.push(`kit com ${kq} ${kitUnit(p)}`);
    groups.forEach((g, gi) => {
      const v = g.values[sel[gi]]; if (!v) return;
      const gn = groupName(g.name);
      parts.push(GENERIC.has(norm(gn)) || !gn ? v.label.trim() : `${gn}: ${v.label.trim()}`);
    });
    options.forEach((g, gi) => (opt[gi] || []).forEach((ci) => parts.push(`${groupName(g.name)}: ${g.choices[ci].label}`)));
    const per = perso.split(/\n+/).map((x) => x.trim()).filter(Boolean).join(" / ");
    if (per) parts.push(`Personalização: ${per}`);
    return [p.name.trim(), ...parts].join(" — ");
  }

  function add() {
    if (kits.length && !kit) return setErr("Escolha o kit.");
    for (let gi = 0; gi < groups.length; gi++) if (sel[gi] === undefined) return setErr(`Escolha uma opção em “${groupName(groups[gi].name)}”.`);
    for (let gi = 0; gi < options.length; gi++) if (options[gi].required && !(opt[gi] || []).length) return setErr(`Escolha uma opção em “${groupName(options[gi].name)}”.`);
    if (!(n > 0)) return setErr("Informe a quantidade.");
    onAdd({ description: describe(), qty: String(n).replace(".", ","), unit: moneyInput(unit), subtotal: moneyInput(round2(unit * n)) });
  }

  return (
    <>
      <h2>{p.name}</h2>
      <div className="cp-body">
        {kits.length > 1 && (
          <fieldset className="cp-group">
            <legend>Kit</legend>
            {kits.map((k, i) => (
              <button key={i} className={`cp-opt${kitIdx === i ? " on" : ""}`} onClick={() => { setKitIdx(i); setErr(""); }}>
                <span>Kit com {k.qty} {kitUnit(p)}</span>{k.price !== "" && k.price != null && <b>{brl(k.price)}</b>}
              </button>
            ))}
          </fieldset>
        )}
        {groups.map((g, gi) => (
          <fieldset key={gi} className="cp-group">
            <legend>{groupName(g.name) || "Opções"}</legend>
            {g.values.map((v, vi) => (
              <button key={vi} className={`cp-opt${sel[gi] === vi ? " on" : ""}`} onClick={() => { setSel({ ...sel, [gi]: vi }); setErr(""); }}>
                <span>{v.label}{v.available === false && <em className="ad-muted"> (indisponível no site)</em>}</span>
                {v.price !== "" && v.price != null && <b>{g.price_mode === "add" ? `+ ${brl(v.price)}` : brl(v.price)}</b>}
              </button>
            ))}
          </fieldset>
        ))}
        {options.map((g, gi) => (
          <fieldset key={gi} className="cp-group">
            <legend>{groupName(g.name)}{!g.required && <em className="ad-muted"> (opcional)</em>}</legend>
            {g.choices.map((c, ci) => (
              <button key={ci} className={`cp-opt${(opt[gi] || []).includes(ci) ? " on" : ""}`} onClick={() => toggle(gi, ci)}>
                <span>{c.label}</span>{Number(c.extra) > 0 && <b>+ {brl(c.extra)}</b>}
              </button>
            ))}
          </fieldset>
        ))}
        <div className="ad-grid2">
          <label className="ad-field"><span>Quantidade</span><input inputMode="decimal" value={qty} onChange={(e) => { setQty(e.target.value); setErr(""); }} /></label>
          <label className="ad-field"><span>Valor unitário</span><input value={brl(unit)} disabled /></label>
        </div>
        <label className="ad-field"><span>Personalização (opcional)</span>
          <input maxLength={300} value={perso} placeholder="Nome, frase ou data do evento" onChange={(e) => setPerso(e.target.value)} />
        </label>
        <p className="cp-desc"><span className="ad-muted">No recibo:</span> {describe()} · <b>{brl(round2(unit * n))}</b></p>
        <p className="ad-muted cp-tip">Depois de adicionar, ainda dá para mudar a descrição, a quantidade e o valor na linha do recibo.</p>
      </div>
      {err && <p className="ad-err" role="alert">{err}</p>}
      <div className="ad-row end">
        <button className="ad-btn ghost" onClick={onBack}>Voltar</button>
        <button className="ad-btn" onClick={add}>Adicionar ao recibo</button>
      </div>
    </>
  );
}
