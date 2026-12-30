"use client";
/* Ícone dos botões de categoria: escolhido pelo nome da categoria (vale para categorias novas também) */
import { IconHome, IconLayoutGrid, IconPalette, IconBabyCarriage, IconHeartbeat, IconBackpack, IconBriefcase, IconCalendar, IconNotebook, IconBook,
  IconChefHat, IconPaw, IconConfetti, IconTag, IconPhoto, IconSticker, IconCup, IconGift, IconSparkles, IconCake, IconScissors, IconBook2 } from "@tabler/icons-react";

const norm = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const RULES = [
  [/beb|baby|maternidade/, IconBabyCarriage], [/gestante|gravid|saude|glicem/, IconHeartbeat], [/escol|infantil|creche|crianca/, IconBackpack],
  [/empreend|negocio|empresa/, IconBriefcase], [/agenda|planner/, IconCalendar], [/caderno|bloco/, IconNotebook], [/devocion|biblia|\bfe\b|religi/, IconBook],
  [/receita|cozinha/, IconChefHat], [/pet/, IconPaw], [/topo|bolo/, IconCake], [/festa|aniversar/, IconConfetti], [/adesivo|etiqueta/, IconSticker],
  [/caneca|copo/, IconCup], [/lembranc|presente|brinde/, IconGift], [/foto/, IconPhoto], [/acessor/, IconSparkles], [/tag/, IconTag],
  [/papelaria/, IconScissors], [/miolo/, IconBook2], [/arte/, IconPalette], [/livro/, IconBook],
];
export const KIND = { home: IconHome, all: IconLayoutGrid, arts: IconPalette, miolos: IconBook2 };
export default function CatIcon({ name, kind }) {
  const I = (kind && KIND[kind]) || RULES.find(([re]) => re.test(norm(name)))?.[1] || IconTag;
  return <I size={18} stroke={1.8} aria-hidden="true" />;
}
