"use client";
import { useEffect } from "react";

/* Telas de escolha (arte, miolo) abertas por cima do produto: ao abrir, entra uma posição no
   histórico do navegador; o "voltar" do celular/navegador fecha a tela e o cliente continua no
   produto com tudo o que já escolheu. Copia o estado do Next.js para ele não recarregar a página. */
export function usePickerBack(open, onClosed) {
  useEffect(() => {
    if (!open) return;
    window.history.pushState({ ...(window.history.state || {}), __picker: 1 }, "");
    const pop = () => onClosed();
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
}
// fechar pela tela: volta uma posição (o popstate acima fecha a tela)
export const closePicker = () => window.history.back();
