"use client";
import { useEffect } from "react";

// Se o link de "Esqueci minha senha" cair em outra página do site (por exemplo, na página
// inicial configurada no Supabase), leva para o painel mantendo o token do endereço.
export default function RecoveryRedirect() {
  useEffect(() => {
    const { pathname, hash } = window.location;
    if (!pathname.startsWith("/admin") && /type=recovery/.test(hash)) window.location.replace(`/admin/login${hash}`);
  }, []);
  return null;
}
