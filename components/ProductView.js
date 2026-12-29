"use client";
import Foto from "@/components/Foto";
import Link from "next/link";
import ArtPicker from "./ArtPicker";
import MioloPicker from "./MioloPicker";
import { usePickerBack, closePicker } from "./usePickerBack";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase, uploadReference } from "@/lib/supabase";
import { mioloFits } from "@/lib/miolos";
import { brl, hasPromo, productAvailable, valueAvailable, cssVars, unitPrice, maxQty, saleBadge, specSections, filled, kitOptions, kitUnit, importantText, PRAZO_NOTE, artExtraNote, artSend } from "@/lib/data";
import { addToCart } from "@/lib/cart";
import { logView } from "@/lib/track";
import CartButton from "./CartButton";
import { artWhat, artTitle } from "@/lib/artFolders";
import TopoBuilder from "./TopoBuilder";
import CustomSize, { customQuote, useCustomCfg, minTierPrice } from "./CustomSize";
import { withTopo, topoPrice, minTopoPrice, topoMissing } from "@/lib/topo";

const suggestions = (f) => String(f.suggestions || "").split("\n").map((x) => x.trim()).filter(Boolean);

export default function ProductView({ settings: s, product: p, categoryName, preview = false, onPick = null, seedPhoto = "" }) {
  // onPick: usado no painel (editar pedido) — em vez de ir para o carrinho, devolve o item montado
  const putItem = (it) => (onPick ? onPick(it) : addToCart(it));
  const isTopo = !!p.specs?.topo; // orçamento de topo de bolo (foto, descrição, tamanho, modelo, papel)
  const csSpec = p.specs?.custom_size || {};
  const csOnly = !isTopo && !!csSpec.on && !!csSpec.only; // só tamanho personalizado: as opções fixas ficam escondidas
  const groups = isTopo || csOnly ? [] : p.variations || [];
  // grupo condicional: { when: { group: "Tipo de caderneta", match: "reforma" } } só aparece (e só é obrigatório)
  // quando a opção escolhida no outro grupo contém o texto de "match"
  // grupos alternativos: 2+ grupos (sem condição) que definem o preço, ex.: "Disco Redondo" e "Placa Retangular".
  // O cliente escolhe UM tipo e só as opções dele aparecem; para o outro tipo, faz outro item no carrinho.
  const altIdx = groups.map((g, gi) => (!g.when?.group && g.price_mode !== "add" && (g.values || []).some((v) => Number(v.price) > 0) ? gi : -1)).filter((gi) => gi >= 0);
  const isAlt = altIdx.length > 1;
  const [altPick, setAltPick] = useState(null);
  const shown = (gi, s = sel, a = altPick) => {
    if (isAlt && altIdx.includes(gi) && gi !== a) return false;
    const w = groups[gi]?.when; if (!w?.group) return true;
    const oi = groups.findIndex((g) => String(g.name).trim().toLowerCase() === String(w.group).trim().toLowerCase());
    if (oi >= 0 && !shown(oi, s, a)) return false;
    const val = oi >= 0 ? groups[oi].values?.[s[oi]] : null;
    return !!val && String(val.label || "").toLowerCase().includes(String(w.match || "").toLowerCase());
  };
  const options = isTopo ? [] : p.options || [];
  const fields = isTopo ? [] : p.custom_fields || [];
  const [topoCfg, setTopoCfg] = useState(null);
  const [tv, setTv] = useState({ photo: (p.specs?.topo && /referencias\//.test(seedPhoto || "") && seedPhoto) || "", ageOn: null, age: "", nameOn: null, name: "", size: null, other: "", shape: null, tiers: null, side: null, metal: null });
  const [topoTried, setTopoTried] = useState(false);
  useEffect(() => {
    if (!isTopo) return;
    supabase.from("topo_config").select("data").eq("id", 1).maybeSingle().then(({ data }) => setTopoCfg(withTopo(data?.data)));
  }, [isTopo]);
  const kits = p.sale_type === "kit" ? kitOptions(p) : [];
  const [kitIdx, setKitIdx] = useState(kits.length === 1 ? 0 : null);
  const kit = kits[kitIdx];
  const kitQty = kit ? Number(kit.qty) : Number(p.kit_qty) || 0;
  const isKit = p.sale_type === "kit" && kitQty > 1;
  const priced = kit && kit.price !== "" && kit.price != null ? { ...p, price: Number(kit.price), promo_price: null } : p;

  const [idx, setIdx] = useState(0);
  const [touch, setTouch] = useState(null);
  const [sel, setSel] = useState({});
  // tamanho personalizado (adesivo, tag, cartão…): botão extra no 1º grupo de opções, preço calculado pela folha
  const csOn = !isTopo && !!csSpec.on && (csOnly || (p.variations || []).length > 0);
  const csCfg = useCustomCfg(csSpec.paper || "", csOn);
  const [cs, setCs] = useState({ shape: "ret", w: "", h: "", qty: "" });
  const csSel = csOn && (csOnly || sel[0] === "custom");
  const csQ = csSel ? customQuote(csCfg, cs, csSpec.tiers) : null;
  const csLine = () => `${cs.shape === "red" ? `redondo de ${String(cs.w).replace(".", ",")} cm` : `${String(cs.w).replace(".", ",")} × ${String(cs.h).replace(".", ",")} cm`} · ${csQ.qty} unidades`;
  const [opt, setOpt] = useState({});
  const [txt, setTxt] = useState({});         // texto de opção adicional "g-c"
  const [mode, setMode] = useState({});       // campo -> "single" | "each"
  const [cf, setCf] = useState({});           // "campo-unidade" -> texto
  const [perso, setPerso] = useState("");
  const persoBase = !isTopo && !!p.specs?.perso_field; // campo livre de nome/frase: só quando ligado no cadastro do produto
  const artFolder = isTopo ? "" : p.specs?.art_folder || "";
  const [art, setArt] = useState(null);       // arte escolhida no catálogo
  // fora das etiquetas escolares, o cliente escolhe uma arte do catálogo OU envia uma foto de referência (obrigatório um dos dois)
  const refOn = !isTopo && !!p.specs?.art_ref; // botão "foto de referência" ligado no cadastro
  const [artRef, setArtRef] = useState("");
  const AS = isTopo ? null : artSend(p);       // cliente envia a arte pronta; criar a arte é cobrado
  const [artMode, setArtMode] = useState("");  // "tenho" | "criar"
  // com "Cliente envia a arte", a personalização só existe quando a loja cria a arte (arte pronta vai como está)
  const persoOn = persoBase && (!AS || artMode === "criar");
  const [artFile, setArtFile] = useState("");  // arte pronta enviada pelo site
  const [fileBusy, setFileBusy] = useState(false);
  async function pickArtFile(e) {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    setFileBusy(true); setErr("");
    try { setArtFile(await uploadReference(f, true)); setNeed(""); setAdded(false); } catch (er) { setErr(er.message); }
    setFileBusy(false);
  }
  const [refBusy, setRefBusy] = useState(false);
  async function pickRef(e) {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    setRefBusy(true); setErr("");
    try { setArtRef(await uploadReference(f)); setArt(null); setNeed(""); setAdded(false); } catch (er) { setErr(er.message); }
    setRefBusy(false);
  }
  const [artOpen, setArtOpen] = useState(false);
  const [mioloOpen, setMioloOpen] = useState(false);
  const [need, setNeed] = useState("");       // destaca a linha que falta (ex.: miolo)
  usePickerBack(artOpen, () => setArtOpen(false));
  usePickerBack(mioloOpen, () => setMioloOpen(false));     // frase ou nome para personalização (opcional, todos os produtos)
  const [qty, setQty] = useState(1);
  const [err, setErr] = useState("");
  const [added, setAdded] = useState(false);
  useEffect(() => { if (!preview) logView(p.id); }, [p.id]);
  const mioloCat = isTopo ? "" : p.specs?.miolo_cat || "";
  const [miolos, setMiolos] = useState([]);
  const [miolo, setMiolo] = useState(null);
  useEffect(() => {
    if (!mioloCat) return;
    // "*" = todos os miolos; senão, os miolos de um produto (ex.: Agenda Escolar)
    const q = (cols) => {
      let x = supabase.from("miolos").select(cols).eq("published", true);
      if (mioloCat !== "*") x = x.eq("product", mioloCat);
      return x.order("product").order("subtype").order("position").order("created_at");
    };
    q("id,product,subtype,name,description,pages,grupo,pdf_pages").then(({ data, error }) =>
      error ? q("id,product,subtype,name,description,pages").then(({ data }) => setMiolos(data || [])) : setMiolos(data || []));
  }, [mioloCat]);

  // Miolo × quantidade de páginas: quando o produto tem opções "N páginas" (ex.: 220 = 2 dias por página,
  // 400 = 1 dia por página), o miolo precisa caber na opção escolhida.
  const pageGroup = useMemo(() => (isTopo ? -1 : (p.variations || []).findIndex((g) => (g.values || []).filter((v) => /\d+\s*páginas/i.test(v.label)).length >= 2)), [p]);
  const optPages = pageGroup >= 0 && sel[pageGroup] != null && sel[pageGroup] !== "custom" ? parseInt(String(p.variations[pageGroup].values[sel[pageGroup]]?.label).match(/(\d+)\s*páginas/i)?.[1], 10) || null : null;
  const fitMiolos = useMemo(() => {
    if (pageGroup < 0) return miolos;
    if (!optPages) return [];
    const f = miolos.filter((m) => mioloFits(m, optPages));
    // nenhum miolo na faixa (ex.: devocional de 400 páginas): mostra os que cabem nas páginas da opção
    return f.length ? f : miolos.filter((m) => !m.pdf_pages || m.pdf_pages <= optPages * 1.1);
  }, [miolos, pageGroup, optPages]);
  useEffect(() => { if (miolo && pageGroup >= 0 && optPages && !fitMiolos.some((m) => m.id === miolo.id)) setMiolo(null); }, [optPages]);

  // opções que dispensam a escolha do miolo ("Reforma da caderneta antiga" aproveita o miolo do cliente; "miolo em branco" do bloco)
  const noMiolo = !isTopo && (p.variations || []).some((g, gi) => { const v = g.values?.[sel[gi]]; return v && /reforma|miolo em branco/i.test(v.label || ""); });
  useEffect(() => { if (noMiolo && miolo) setMiolo(null); }, [noMiolo]);

  const basePrice = useMemo(() => unitPrice(priced, sel, opt), [sel, opt, p, kitIdx]);
  const topoVal = isTopo && topoCfg ? topoPrice(topoCfg, tv) : null;
  const toConfirm = isTopo && tv.size === "outro"; // valor a confirmar pelo WhatsApp
  const price = isTopo ? topoVal ?? 0 : csSel ? (csQ?.fits ? csQ.price : 0) : basePrice;
  const artFee = AS && artMode === "criar" ? AS.fee : 0; // cobrado 1 vez por arte, não por unidade
  const setTopo = (o) => { setTv((x) => ({ ...x, ...o })); setErr(""); setAdded(false); };
  const max = maxQty(p, sel);
  const available = productAvailable(p) && (max == null || max > 0);
  const specs = specSections(p.specs);
  const badge = saleBadge(p);
  const photos = [...new Set(p.photos || [])]; // fotos de variação só valem se estiverem entre as fotos do produto
  const units = (fi) => (isKit && mode[fi] === "each" ? kitQty : 1);

  function pickAlt(gi) {
    const next = { ...sel };
    groups.forEach((_, i) => { if (!shown(i, next, gi)) delete next[i]; }); // opções do outro tipo saem do preço
    setAltPick(gi); setSel(next); setErr(""); setAdded(false);
  }
  function pickValue(gi, vi) {
    const next = { ...sel, [gi]: vi };
    groups.forEach((_, i) => { if (!shown(i, next)) delete next[i]; }); // opção de grupo que sumiu não conta no preço
    setSel(next); setErr(""); setAdded(false);
    const ph = groups[gi].values[vi].photo; if (ph && photos.indexOf(ph) >= 0) setIdx(photos.indexOf(ph));
  }
  function toggleChoice(gi, ci) {
    const g = options[gi]; const cur = opt[gi] || [];
    const next = g.multiple ? (cur.includes(ci) ? cur.filter((x) => x !== ci) : [...cur, ci]) : (cur.includes(ci) && !g.required ? [] : [ci]);
    setOpt({ ...opt, [gi]: next }); setErr(""); setAdded(false);
  }

  function addTopo() {
    const t = topoCfg;
    if (!t) return;
    // no painel (pedido montado pela loja) só o que muda o preço é obrigatório
    const miss = topoMissing(t, tv).filter(([k]) => !onPick || !["photo", "age", "name"].includes(k));
    if (miss.length) {
      setTopoTried(true);
      document.getElementById(`topo-${miss[0][0]}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return setErr(`Escolha todas as opções do topo antes de continuar. Falta: ${miss.map(([, l]) => l).join(", ")}.`);
    }
    const z = tv.size === "outro" ? null : t.sizes[tv.size];
    const lines = [
      `Bolo: ${z ? `${z.label}${z.hint ? ` (${z.hint})` : ""}` : `outro tamanho — ${tv.other.trim()} (valor a confirmar)`} · ${tv.shape} · ${tv.tiers} ${tv.tiers > 1 ? "andares" : "andar"}`,
      `Aplique na lateral: ${tv.side ? `sim (acetato em ${tv.tiers} ${tv.tiers > 1 ? "andares" : "andar"})` : "não"}`,
      ...(topoCfg.metals.length ? [`Papel especial: ${tv.metal ? `lamicote ${tv.metal.toLowerCase()}` : "não precisa"}`] : []),
      `Idade no topo: ${tv.ageOn ? tv.age.trim() : "não"}`,
      `Nome no topo: ${tv.nameOn ? tv.name.trim() : "não"}`,
    ];
    // link curto do próprio site: no WhatsApp ele vira a prévia com a foto (o WhatsApp não aceita anexo por link)
    const path = tv.photo.split("/referencias/")[1];
    lines.unshift(`Foto de referência: ${path ? `${window.location.origin}/ref/${path}` : tv.photo}`);
    const key = JSON.stringify([p.id, lines]);
    putItem({ key, id: p.id, name: p.name, photo: tv.photo || p.photos?.[0] || null, qty, max, price: z ? price : 0, lines, sale_type: "unit", kit_qty: null, kit_unit: kitUnit(p), prazo: p.specs?.prazo || "", sale_note: "", ...(z ? {} : { to_confirm: true }) });
    setAdded(true); setErr("");
  }

  function add() {
    if (isTopo) return addTopo();
    if (kits.length && !kit) return setErr("Escolha a quantidade do kit.");
    if (isAlt && altPick == null) { document.getElementById("row-alt")?.scrollIntoView({ behavior: "smooth", block: "center" }); return setErr(`Escolha entre ${altIdx.map((i) => `“${String(groups[i].name).trim()}”`).join(" ou ")}.`); }
    for (let gi = 0; gi < groups.length; gi++) if (shown(gi) && sel[gi] === undefined) return setErr(`Escolha uma opção em “${groups[gi].name}”.`);
    if (csSel) {
      if (!csQ) return setErr(cs.shape === "red" ? "Informe o diâmetro e a quantidade." : "Informe a largura, a altura e a quantidade.");
      if (!csQ.fits) return setErr("Essa medida não cabe na folha. Fale com a gente pelo WhatsApp.");
    }
    for (let gi = 0; gi < options.length; gi++) {
      const g = options[gi]; const cur = opt[gi] || [];
      if (g.required && !cur.length && !onPick) return setErr(`Escolha uma opção em “${g.name}”.`);
      for (const ci of cur) if (!onPick && g.choices[ci].input && !String(txt[`${gi}-${ci}`] || "").trim()) return setErr(`Preencha o campo de “${g.choices[ci].label}”.`);
    }
    for (let fi = 0; fi < fields.length; fi++) {
      if (!fields[fi].required || onPick) continue; // no painel, campos de texto são opcionais
      for (let u = 0; u < units(fi); u++) if (!String(cf[`${fi}-${u}`] || "").trim()) return setErr(`Preencha “${fields[fi].label}”${units(fi) > 1 ? ` da unidade ${u + 1}` : ""}.`);
    }
    if (miolos.length && !miolo && !noMiolo) {
      setNeed("miolo"); document.getElementById("row-miolo")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return setErr("Escolha o miolo.");
    }
    if (AS && !onPick && (!artMode || (artMode === "tenho" && !artFile) || (artMode === "criar" && !artRef))) {
      setNeed("arte"); document.getElementById("row-arte")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return setErr(!artMode ? "Conte se você já tem a arte ou se precisa que a gente crie." : artMode === "tenho" ? "Adicione a sua arte para a confecção." : "Envie um modelo de referência para a criação da arte.");
    }
    if (!AS && !onPick && refOn && artFolder && !art && !artRef) {
      setNeed("arte"); document.getElementById("row-arte")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return setErr(`Escolha ${artWhat(p.specs)} no catálogo ou envie uma foto de referência.`);
    }
    if (max != null && qty > max) return setErr(`Só há ${max} disponível(is).`);

    const lines = [];
    if (kit && kits.length > 1) lines.push(`Kit: ${kit.qty} ${kitUnit(p)}`);
    const nm = (n) => String(n).trim().replace(/:+$/, "");
    if (csOnly) lines.push(`Tamanho: ${csLine()}`);
    groups.forEach((g, gi) => shown(gi) && lines.push(`${nm(g.name)}: ${gi === 0 && csSel
      ? `Tamanho personalizado — ${csLine()}`
      : `${String(g.values[sel[gi]].label).trim().replace(/\s*\n+\s*/g, " · ")}${g.price_mode === "add" && Number(g.values[sel[gi]].price) > 0 ? ` (+${brl(g.values[sel[gi]].price)})` : ""}`}`));
    options.forEach((g, gi) => (opt[gi] || []).forEach((ci) => {
      const c = g.choices[ci]; const t = txt[`${gi}-${ci}`];
      lines.push(`${nm(g.name)}: ${c.label}${t ? ` — ${t.trim()}` : ""}${Number(c.extra) ? ` (+${brl(c.extra)})` : ""}`);
    }));
    fields.forEach((f, fi) => {
      const n = units(fi);
      const vals = Array.from({ length: n }, (_, u) => String(cf[`${fi}-${u}`] || "").trim());
      if (!vals.some(Boolean)) return;
      if (n === 1) lines.push(`${f.label}: ${vals[0]}${isKit ? " (igual para todo o kit)" : ""}`);
      else vals.forEach((v, u) => v && lines.push(`${f.label} — unidade ${u + 1}: ${v}`));
    });
    if (miolo) lines.push(`Miolo: ${[miolo.product, miolo.subtype, miolo.name].filter(Boolean).join(" — ")}`);
    if (AS && artMode === "tenho") lines.push(!artFile ? "Arte pronta do cliente (combinada pelo WhatsApp)" : `Arte pronta do cliente: ${artFile.includes("/referencias/") ? `${window.location.origin}/ref/${artFile.split("/referencias/")[1]}` : artFile}`);
    const artTerms = AS ? `inclui até ${AS.n} ${AS.n === 1 ? "alteração" : "alterações"}${AS.extra > 0 ? `; a partir da ${AS.n + 1}ª, +${brl(AS.extra)} por alteração` : ""}` : "";
    if (AS && artMode === "criar") {
      lines.push(`Arte: criação pela loja (1 arte, cobrada à parte)`);
      if (artRef) lines.push(`Referência para a arte: ${artRef.includes("/referencias/") ? `${window.location.origin}/ref/${artRef.split("/referencias/")[1]}` : artRef}`);
    }
    if (AS) { /* arte tratada acima */ } else if (art) lines.push(`Arte: ${art.label} (${art.gallery})`);
    if (!AS && !art && artRef) {
      const path = artRef.split("/referencias/")[1];
      lines.push(`Referência da arte (foto do cliente): ${path ? `${window.location.origin}/ref/${path}` : artRef}`);
    }
    const per = !persoOn ? "" : perso.split(/\n+/).map((t) => t.trim()).filter(Boolean).join(" / ");
    if (per) lines.push(`Personalização: ${per}`);
    const key = JSON.stringify([p.id, lines]);
    putItem({ key, id: p.id, name: p.name, photo: p.photos?.[0] || null, qty, max, price: onPick && artFee ? Math.round((price + artFee / qty) * 100) / 100 : price, lines: onPick && artFee ? [...lines, `Criação da arte: ${brl(artFee)} (${artTerms})`] : lines, sale_type: p.sale_type || "unit", kit_qty: kit ? kitQty : p.kit_qty || null, kit_unit: kitUnit(p), prazo: p.specs?.prazo || "", sale_note: p.sale_note || "",
      ...(csSel ? { meta: { sheets: csQ.sheets, per: csQ.per, each: csQ.each, paper: csCfg?.paper?.name || "" } } : {}) }); // folhas: só para o painel
    if (artFee && !onPick) addToCart({ key: `${key}#arte`, parent: key, id: p.id, name: `Criação da arte — ${p.name}`, photo: artRef || null, qty: 1, max: 1, price: artFee,
      lines: [`1 arte para o item acima — ${artTerms}`], sale_type: "unit", kit_qty: null, kit_unit: "", prazo: "", sale_note: "", art_fee: true });
    if (isAlt && !onPick) { setAltPick(null); setSel({}); }
    setAdded(true); setErr("");
  }

  const Back = preview ? "span" : Link;
  const media = [...photos.map((u) => ({ t: "img", u })), ...(p.specs?.videos || []).map((u) => ({ t: "vid", u }))];
  const n = media.length;
  const go = (d) => n > 1 && setIdx((idx + d + n) % n);
  return (
    <main className={`cat${preview ? " is-preview" : ""}`} style={cssVars(s.colors, s.fonts, s.shadow)}>
      <nav className="pbar">
        {preview ? <span className="nav-btn">Voltar</span> : (
          <button className="nav-btn" onClick={() => {
            let fromList = false;
            try { fromList = sessionStorage.getItem("cat-back") === "1"; sessionStorage.removeItem("cat-back"); } catch {}
            const same = document.referrer && new URL(document.referrer).host === window.location.host;
            if ((fromList || same) && window.history.length > 1) window.history.back();
            else window.location.href = p.category_id ? `/?c=${p.category_id}` : "/";
          }}>Voltar</button>
        )}
        {!preview && <CartButton />}
      </nav>
      <article className="prod">
        <div className="gallery">
          <div className="gallery-main" onTouchStart={(e) => setTouch(e.touches[0].clientX)}
            onTouchEnd={(e) => { if (touch !== null) { const dx = e.changedTouches[0].clientX - touch; if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1); setTouch(null); } }}>
            {media[idx]?.t === "vid" ? <GalleryVideo key={media[idx].u} src={media[idx].u} sound={(p.specs?.videos_sound || []).includes(media[idx].u)} />
              : media[idx] ? <Foto w={1200} src={media[idx].u} alt={`${p.name} — foto ${idx + 1}`} /> : <span className="ph big">{p.name?.charAt(0)}</span>}
            {n > 1 && (
              <>
                {/* toque em qualquer lado (foto ou vídeo) também passa; no vídeo, o meio pausa/continua */}
                <button className="gal-tap prev" onClick={() => go(-1)} tabIndex={-1} aria-hidden="true" />
                <button className="gal-tap next" onClick={() => go(1)} tabIndex={-1} aria-hidden="true" />
                <button className="gal-nav prev" onClick={() => go(-1)} aria-label="Foto anterior"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
                <button className="gal-nav next" onClick={() => go(1)} aria-label="Próxima foto"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
                <span className="gal-count">{idx + 1} / {n}</span>
              </>
            )}
          </div>
          {n > 1 && (
            <div className="thumbs">{media.map((m, i) => (
              <button key={m.u} className={`${i === idx ? "on" : ""}${m.t === "vid" ? " vthumb" : ""}`} onClick={() => setIdx(i)} aria-label={m.t === "vid" ? "Ver vídeo" : `Ver foto ${i + 1}`}>{m.t === "vid" ? "▶" : <Foto src={m.u} alt="" />}</button>
            ))}</div>
          )}
          {n > 1 && <p className="hint center">Toque nas miniaturas ou deslize para ver fotos e vídeos.</p>}
        </div>
        <div className="prod-info">
          {categoryName && <p className="pcat">{categoryName}</p>}
          <h1>{p.name}</h1>
          {badge && <p className="sale-badge">{badge}</p>}
          <div className="price big">
            {toConfirm ? <strong className="to-confirm">Valor a confirmar pelo WhatsApp</strong> : <>
            {((isTopo && topoVal == null) || (csOnly && !csQ?.fits)) && <small className="from">a partir de </small>}
            <strong>{brl(isTopo && topoVal == null ? (topoCfg ? minTopoPrice(topoCfg) : Number(p.price) || 0) : csOnly && !csQ?.fits ? (minTierPrice(csSpec.tiers) ?? Number(p.price)) : price + artFee)}</strong>
            {hasPromo(p) && <><s>{brl(p.price)}</s><span className="badge promo">Promoção</span></>}
            </>}
          </div>
          {!available && <p className="unavail">Produto indisponível no momento.</p>}

          {kits.length > 1 && (
            <fieldset className="pick">
              <legend>Quantidade do kit</legend>
              <div className="pills">{kits.map((o, i) => (
                <button key={i} className={kitIdx === i ? "on" : ""} onClick={() => { setKitIdx(i); setErr(""); setAdded(false); }}>
                  {o.qty} {kitUnit(p)}{o.price !== "" && o.price != null && <small>{brl(o.price)}</small>}
                </button>
              ))}</div>
            </fieldset>
          )}
          {csOnly && csSpec.round !== false && (
            <fieldset className="pick">
              <legend>Modelo</legend>
              <CustomSize part="shape" v={cs} set={(o) => { setCs((x) => ({ ...x, ...o })); setErr(""); setAdded(false); }} />
            </fieldset>
          )}
          {csOnly && (
            <fieldset className="pick">
              <legend>Medidas</legend>
              <CustomSize part="size" v={cs} set={(o) => { setCs((x) => ({ ...x, ...o })); setErr(""); setAdded(false); }} round={csSpec.round !== false} />
              {csQ?.fits && <p className="csize-price">Valor: <strong>{brl(csQ.price)}</strong> para {csQ.qty} unidades</p>}
              {csQ && !csQ.fits && <p className="err">Essa medida não cabe na folha. Fale com a gente pelo WhatsApp.</p>}
              {!csCfg && <p className="hint">Carregando…</p>}
            </fieldset>
          )}
          {isAlt && (
            <fieldset id="row-alt" className="pick">
              <legend>Escolha o tipo</legend>
              <div className="pills">{altIdx.map((gi) => {
                const ps = groups[gi].values.map((v) => Number(v.price)).filter((n) => n > 0);
                return (
                  <button key={gi} className={altPick === gi ? "on" : ""} onClick={() => pickAlt(gi)} aria-pressed={altPick === gi}>
                    <span className="v-label"><b className="v-head">{String(groups[gi].name).trim()}</b></span>{ps.length > 0 && <small>a partir de {brl(Math.min(...ps))}</small>}
                  </button>
                );
              })}</div>
              <small className="hint">Escolha um tipo por vez. Para pedir o outro tipo também, adicione ao carrinho e depois escolha o outro.</small>
            </fieldset>
          )}
          {groups.map((g, gi) => shown(gi) && (
            <fieldset key={gi} className="pick">
              <legend>{g.name}</legend>
              <div className="pills">{g.values.map((v, vi) => {
                const ok = valueAvailable(p, v);
                const pr = v.price !== "" && v.price != null ? (g.price_mode === "add" ? `+${brl(v.price)}` : brl(v.price)) : "";
                return (
                  <button key={vi} disabled={!ok} className={sel[gi] === vi ? "on" : ""} onClick={() => pickValue(gi, vi)}>
                    <span className="v-label">{(() => { const [h, ...r] = String(v.label).trim().split(/\n+/); return <><b className="v-head">{h}</b>{r.length > 0 && <span className="v-rest">{r.join("\n")}</span>}</>; })()}</span>{pr && <small>{pr}</small>}{!ok && <small>esgotado</small>}
                  </button>
                );
              })}
              {gi === 0 && csOn && (
                <button className={csSel ? "on" : ""} onClick={() => { setSel({ ...sel, 0: "custom" }); setErr(""); setAdded(false); }}>
                  <span className="v-label"><b className="v-head">Tamanho personalizado</b><span className="v-rest">outra medida ou quantidade</span></span>
                  {csQ?.fits && <small>{brl(csQ.price)}</small>}
                </button>
              )}</div>
              {g.values[sel[gi]]?.note && <p className="v-note">{g.values[sel[gi]].note}</p>}
              {gi === 0 && csSel && <>
                <CustomSize v={cs} set={(o) => { setCs((x) => ({ ...x, ...o })); setErr(""); setAdded(false); }} round={p.specs?.custom_size?.round !== false} />
                {csQ?.fits && <p className="csize-price">Valor: <strong>{brl(csQ.price)}</strong> para {csQ.qty} unidades</p>}
                {csQ && !csQ.fits && <p className="err">Essa medida não cabe na folha. Fale com a gente pelo WhatsApp.</p>}
                {!csCfg && <p className="hint">Carregando…</p>}
              </>}
            </fieldset>
          ))}

          {options.map((g, gi) => (
            <fieldset key={gi} className="pick">
              <legend>{g.name}{!g.required && <em> (opcional)</em>}{g.multiple && <em> — pode escolher mais de uma</em>}</legend>
              <div className="pills">{g.choices.map((c, ci) => (
                <button key={ci} className={(opt[gi] || []).includes(ci) ? "on" : ""} onClick={() => toggleChoice(gi, ci)}>
                  {c.label}{Number(c.extra) > 0 && <small>+{brl(c.extra)}</small>}
                </button>
              ))}</div>
              {g.choices.map((c, ci) => c.input && (opt[gi] || []).includes(ci) && (
                <input key={ci} className="opt-input" placeholder={`Escreva aqui: ${c.label.toLowerCase()}`} value={txt[`${gi}-${ci}`] || ""}
                  onChange={(e) => setTxt({ ...txt, [`${gi}-${ci}`]: e.target.value })} maxLength={120} />
              ))}
            </fieldset>
          ))}

          {fields.map((f, fi) => {
            const sug = suggestions(f);
            const n = units(fi);
            return (
              <fieldset key={fi} className="pick">
                <legend>{f.label}{!f.required && <em> (opcional)</em>}</legend>
                {filled(f.instruction) && <p className="hint">{f.instruction}</p>}
                {isKit && (
                  <div className="pills">
                    <button className={mode[fi] !== "each" ? "on" : ""} onClick={() => setMode({ ...mode, [fi]: "single" })}>Mesmo texto para o kit todo</button>
                    <button className={mode[fi] === "each" ? "on" : ""} onClick={() => setMode({ ...mode, [fi]: "each" })}>Um texto para cada uma ({kitQty} {kitUnit(p)})</button>
                  </div>
                )}
                {sug.length > 0 && <datalist id={`sug-${fi}`}>{sug.map((x) => <option key={x} value={x} />)}</datalist>}
                {Array.from({ length: n }, (_, u) => {
                  const k = `${fi}-${u}`; const val = cf[k] || "";
                  const set = (v) => { setCf({ ...cf, [k]: v }); setErr(""); setAdded(false); };
                  return (
                    <div key={u} className="cf-row">
                      {n > 1 && <span>Unidade {u + 1}</span>}
                      {sug.length > 0 && f.allow_free === false ? (
                        <select className="opt-input" value={val} onChange={(e) => set(e.target.value)}>
                          <option value="">Escolha uma opção</option>
                          {sug.map((x) => <option key={x}>{x}</option>)}
                        </select>
                      ) : (
                        <input className="opt-input" list={sug.length ? `sug-${fi}` : undefined} value={val} maxLength={Number(f.max) || 200}
                          placeholder={sug.length ? "Escolha uma sugestão ou escreva" : "Escreva aqui"} onChange={(e) => set(e.target.value)} />
                      )}
                      {Number(f.max) > 0 && <small className="count">{val.length}/{f.max}</small>}
                    </div>
                  );
                })}
              </fieldset>
            );
          })}

          {!noMiolo && miolos.length > 0 && pageGroup >= 0 && !optPages && !miolo && (
            <p id="row-miolo" className={`choice-row hint-row${need === "miolo" ? " need" : ""}`}><span className="choice-ico" aria-hidden="true">📄</span><span>Escolha primeiro a quantidade de páginas para ver os miolos.</span></p>
          )}
          {!noMiolo && miolos.length > 0 && (pageGroup < 0 || optPages || miolo) && (
            miolo ? (
              <div id="row-miolo" className="choice-row done">
                {miolo.pages?.[0] ? <img src={miolo.pages[0].thumb} alt="" /> : <span className="choice-ico" aria-hidden="true">📄</span>}
                <div><strong>{miolo.name}</strong><small>Miolo · {[miolo.product, miolo.subtype].filter(Boolean).join(" · ")}</small></div>
                <button type="button" className="link-btn" onClick={() => setMioloOpen(true)}>Trocar</button>
              </div>
            ) : (
              <button id="row-miolo" type="button" className={`choice-row${need === "miolo" ? " need" : ""}`} onClick={() => setMioloOpen(true)}>
                <span className="choice-ico" aria-hidden="true">📄</span>
                <strong>Escolher o miolo</strong>
                <span className="tag req">obrigatório</span><span className="choice-go" aria-hidden="true">›</span>
              </button>
            )
          )}
          {mioloOpen && <MioloPicker miolos={fitMiolos} chosen={miolo} mark={s.arts?.watermark || ""} onClose={closePicker}
            onPick={(m) => { setMiolo(m); setNeed(""); setErr(""); setAdded(false); closePicker(); }} />}

          {AS && (
            <fieldset id="row-arte" className={`pick art-send${need === "arte" && !artMode ? " need" : ""}`}>
              <legend>Arte para a confecção</legend>
              <div className="art-send-opts">
                <button type="button" className={`art-send-opt${artMode === "tenho" ? " on" : ""}`} onClick={() => { setArtMode("tenho"); setNeed(""); setErr(""); setAdded(false); }} aria-pressed={artMode === "tenho"}>
                  <strong>Já tenho a arte</strong><span>sem custo</span>
                </button>
                <button type="button" className={`art-send-opt${artMode === "criar" ? " on" : ""}`} onClick={() => { setArtMode("criar"); setNeed(""); setErr(""); setAdded(false); }} aria-pressed={artMode === "criar"}>
                  <strong>Preciso que criem a arte</strong><span>+ {brl(AS.fee)}</span>
                </button>
              </div>
              <small className="hint art-send-one">Cada pedido é de <strong>1 arte</strong>, com 1 imagem. Para artes diferentes, adicione cada uma ao carrinho separadamente{AS.fee > 0 ? <> (cada arte criada custa {brl(AS.fee)})</> : null}.</small>
              {artMode === "tenho" && (artFile ? (
                <div className="choice-row done">
                  <img src={artFile} alt="" />
                  <div><strong>Sua arte foi enviada</strong><small>Vamos confeccionar com essa arte</small></div>
                  <span className="choice-acts">
                    <label className="link-btn">Trocar<input type="file" accept="image/*" onChange={pickArtFile} hidden /></label>
                    <button type="button" className="link-btn" onClick={() => { setArtFile(""); setAdded(false); }}>Remover</button>
                  </span>
                </div>
              ) : <>
                <label className={`choice-row${need === "arte" ? " need" : ""}${fileBusy ? " busy" : ""}`}>
                  <input type="file" accept="image/*" onChange={pickArtFile} hidden disabled={fileBusy} />
                  <span className="choice-ico" aria-hidden="true">📤</span>
                  <strong>{fileBusy ? "Enviando a arte…" : "Adicione sua arte aqui"}</strong><span className="choice-go" aria-hidden="true">›</span>
                </label>
                <small className="hint">Envio da arte para a confecção: mande a arte pronta, no arquivo original (PNG ou JPG). Ela é salva sem perder qualidade.</small>
              </>)}
              {artMode === "criar" && <>
                <p className="art-send-note">A criação da arte inclui até <strong>{AS.n} {AS.n === 1 ? "alteração" : "alterações"}</strong>.{AS.extra > 0 ? <> A partir da {AS.n + 1}ª alteração, é cobrado <strong>{brl(AS.extra)}</strong> por alteração.</> : null}</p>
                {artRef ? (
                  <div className="choice-row done">
                    <img src={artRef} alt="" />
                    <div><strong>Sua referência</strong><small>A gente cria a arte a partir dela</small></div>
                    <span className="choice-acts">
                      <label className="link-btn">Trocar<input type="file" accept="image/*" onChange={pickRef} hidden /></label>
                      <button type="button" className="link-btn" onClick={() => { setArtRef(""); setAdded(false); }}>Remover</button>
                    </span>
                  </div>
                ) : (
                  <>
                    <label className={`choice-row${need === "arte" ? " need" : ""}${refBusy ? " busy" : ""}`}>
                      <input type="file" accept="image/*" onChange={pickRef} hidden disabled={refBusy} />
                      <span className="choice-ico" aria-hidden="true">📷</span>
                      <strong>{refBusy ? "Enviando a imagem…" : "Enviar um modelo de referência"}</strong><span className="choice-go" aria-hidden="true">›</span>
                    </label>
                    <small className="hint">Mande a imagem de uma arte que você viu e gostou, para criarmos a sua parecida.</small>
                  </>
                )}
              </>}
            </fieldset>
          )}
          {!AS && (artFolder || refOn) && (
            art ? (
              <div className="choice-row done">
                <Foto src={art.thumb} alt="" />
                <div><strong>{art.label}</strong><small>{artTitle(artWhat(p.specs))} · {art.gallery}</small></div>
                <span className="choice-acts">
                  <button type="button" className="link-btn" onClick={() => setArtOpen(true)}>Trocar</button>
                  <button type="button" className="link-btn" onClick={() => { setArt(null); setAdded(false); }}>Remover</button>
                </span>
              </div>
            ) : (
              artRef ? (
                <div id="row-arte" className="choice-row done">
                  <img src={artRef} alt="" />
                  <div><strong>Sua foto de referência</strong><small>{artTitle(artWhat(p.specs))} · a gente faz a partir dela</small></div>
                  <span className="choice-acts">
                    <label className="link-btn">Trocar<input type="file" accept="image/*" onChange={pickRef} hidden /></label>
                    <button type="button" className="link-btn" onClick={() => { setArtRef(""); setAdded(false); }}>Remover</button>
                  </span>
                </div>
              ) : (
                <div id="row-arte" className={refOn ? `art-or${need === "arte" ? " need" : ""}` : ""}>
                  {artFolder && <button type="button" className={`choice-row${refOn && need === "arte" ? " need" : ""}`} onClick={() => setArtOpen(true)}>
                    <span className="choice-ico" aria-hidden="true">🎨</span>
                    <strong>Escolher {artWhat(p.specs)}</strong>
                    {!refOn && <span className="tag">opcional</span>}<span className="choice-go" aria-hidden="true">›</span>
                  </button>}
                  {refOn && <>
                    {artFolder && <p className="art-or-sep">ou</p>}
                    <label className={`choice-row${need === "arte" ? " need" : ""}${refBusy ? " busy" : ""}`}>
                      <input type="file" accept="image/*" onChange={pickRef} hidden disabled={refBusy} />
                      <span className="choice-ico" aria-hidden="true">📷</span>
                      <strong>{refBusy ? "Enviando a imagem…" : "Enviar uma foto de referência"}</strong>
                      {!artFolder && <span className="tag">opcional</span>}<span className="choice-go" aria-hidden="true">›</span>
                    </label>
                    <small className="hint">{artFolder ? `Escolha uma arte do catálogo ou mande a imagem de como você quer ${artWhat(p.specs)}. Um dos dois é obrigatório.` : "Se tiver um modelo de como você quer, envie a imagem aqui."}</small>
                  </>}
                </div>
              )
            )
          )}
          {artOpen && <ArtPicker folder={artFolder} types={s.mockups} onClose={closePicker}
            onPick={(a) => { setArt(a); setArtRef(""); setNeed(""); setErr(""); setAdded(false); closePicker(); }} />}

          {persoOn && (
            <fieldset className="pick perso">
              <legend>{AS ? "Descreva o que você quer na arte" : "Descreva a personalização"} <em>(opcional)</em></legend>
              <textarea className="opt-input" rows={2} maxLength={300} value={perso} placeholder={AS ? "Ex.: com a minha logo, meu Instagram e meu telefone" : undefined}
                onChange={(e) => { setPerso(e.target.value); setErr(""); setAdded(false); }} />
              {perso.length > 240 && <small className="count">{perso.length}/300</small>}
            </fieldset>
          )}

          {isTopo && (topoCfg ? <TopoBuilder t={topoCfg} v={tv} set={setTopo} tried={topoTried} /> : <p className="hint">Carregando…</p>)}

          {err && <p className="err" role="alert">{err}</p>}
          {available && (
            <div className="buy">
              <div className="qty" aria-label="Quantidade">
                <button onClick={() => setQty(Math.max(1, qty - 1))} aria-label="Diminuir">−</button>
                <span>{qty}</span>
                <button onClick={() => setQty(max == null ? qty + 1 : Math.min(max, qty + 1))} aria-label="Aumentar">+</button>
              </div>
              <button className="btn grow" onClick={add} disabled={preview && !onPick}>{onPick ? `Salvar no pedido${(isTopo && topoVal == null) || toConfirm ? "" : ` · ${brl(price * qty + artFee)}`}` : (isTopo && topoVal == null) || toConfirm ? "Adicionar ao carrinho" : `Adicionar ao carrinho · ${brl(price * qty + artFee)}`}</button>
            </div>
          )}
          {added && (
            <div className="added">
              <p>✓ Produto adicionado ao carrinho.</p>
              <div className="added-btns">
                <Link href="/carrinho" className="btn">Ir para o carrinho</Link>
                <Link href={p.category_id ? `/?c=${p.category_id}` : "/"} className="btn ghost">Retornar ao catálogo</Link>
              </div>
            </div>
          )}

          {filled(p.specs?.prazo) && <p className="prazo-line">⏱ Prazo de confecção: <strong>{p.specs.prazo}</strong><small>{PRAZO_NOTE}</small></p>}
          {(() => { const X = artExtraNote(p, s); return X && (
            <p className="art-note" role="note"><span aria-hidden="true">🎨</span><span><strong>Arte inclusa com até {X.n} {X.n === 1 ? "alteração" : "alterações"} por produto.</strong>{X.price > 0 ? ` A partir da ${X.next}ª alteração, é cobrado ${brl(X.price)} por alteração.` : ""}</span></p>
          ); })()}
          {(p.description || specs.length > 0 || importantText(p)) && (
            <details className="pdetails">
              <summary>Ver descrição completa do produto</summary>
              {p.description && <div className="pdesc">{p.description.split("\n").map((l, i) => <p key={i}>{l}</p>)}</div>}
              {specs.length > 0 && (
                <dl className="specs">
                  {specs.map((sec) => (
                    <div key={sec.title}><dt>{sec.title}</dt>{sec.items.map((it, i) => <dd key={i}>{it}</dd>)}</div>
                  ))}
                </dl>
              )}
              {importantText(p) && <div className="important"><strong>Importante</strong><p>{importantText(p)}</p></div>}
            </details>
          )}
        </div>
      </article>
    </main>
  );
}

/* Vídeo da galeria: toca sozinho, em loop, sem som (a não ser que o produto marque "com som"),
   preenchendo o quadro. Sem os controles do navegador, para o toque nas laterais e o deslizar
   passarem para a próxima foto/vídeo como nas fotos. Toque no meio pausa/continua. */
function GalleryVideo({ src, sound }) {
  const ref = useRef(null);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const [prog, setProg] = useState(0);
  useEffect(() => { const v = ref.current; if (!v) return; v.muted = true; v.play().catch(() => setPaused(true)); }, []);
  const toggle = () => { const v = ref.current; if (!v) return; if (v.paused) { v.play().catch(() => {}); setPaused(false); } else { v.pause(); setPaused(true); } };
  return (
    <>
      <video ref={ref} src={src} muted playsInline loop autoPlay preload="auto"
        onTimeUpdate={(e) => setProg(e.currentTarget.duration ? e.currentTarget.currentTime / e.currentTarget.duration : 0)} />
      <button className="gal-play" onClick={toggle} aria-label={paused ? "Tocar vídeo" : "Pausar vídeo"}>
        {paused && <span><svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor" /></svg></span>}
      </button>
      {sound && (
        <button className="gal-sound" onClick={() => { const v = ref.current; if (!v) return; v.muted = !muted; setMuted(!muted); if (v.paused) { v.play().catch(() => {}); setPaused(false); } }} aria-label={muted ? "Ligar o som" : "Desligar o som"}>
          {muted ? "🔇" : "🔊"}
        </button>
      )}
      <span className="gal-prog" style={{ transform: `scaleX(${prog})` }} />
    </>
  );
}

