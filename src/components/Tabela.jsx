import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { money } from "../api.js";

const CELULAR = "(max-width: 767px)";

// Celular: as tabelas mostram so data, nome, valor e botoes.
export function useCelular() {
  const [celular, setCelular] = useState(() => window.matchMedia(CELULAR).matches);
  useEffect(() => {
    const media = window.matchMedia(CELULAR);
    const mudar = () => setCelular(media.matches);
    media.addEventListener("change", mudar);
    return () => media.removeEventListener("change", mudar);
  }, []);
  return celular;
}

// Celular: sem o "R$", para sobrar espaco para o nome.
export const valorCurto = (valor) => money(valor).replace(/R\$\s*/, "");

const comparar = (a, b) => {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), "pt-BR", { sensitivity: "base", numeric: true });
};

const vazio = (valor) => valor === null || valor === undefined || valor === "";

// Ordena pela coluna clicada. 1o clique: crescente; 2o: decrescente; 3o: volta a ordem normal da tela.
// colunas = { chave: (item) => valor }; vazios ficam sempre no fim.
export function useOrdenacao(itens, colunas) {
  const [ordem, setOrdem] = useState({ coluna: null, desc: false });

  const alternar = (coluna) =>
    setOrdem((atual) => {
      if (atual.coluna !== coluna) return { coluna, desc: false };
      return atual.desc ? { coluna: null, desc: false } : { coluna, desc: true };
    });

  const ordenados = useMemo(() => {
    const ler = colunas[ordem.coluna];
    if (!ler) return itens;
    return [...itens].sort((a, b) => {
      const va = ler(a);
      const vb = ler(b);
      if (vazio(va) || vazio(vb)) return Number(vazio(va)) - Number(vazio(vb));
      return comparar(va, vb) * (ordem.desc ? -1 : 1);
    });
  }, [itens, ordem, colunas]);

  return { ordenados, ordem, alternar };
}

// Cabecalho clicavel da tabela.
export function ThOrdenar({ coluna, ordem, onOrdenar, className = "", children }) {
  const ativa = ordem.coluna === coluna;
  const Icone = !ativa ? ChevronsUpDown : ordem.desc ? ArrowDown : ArrowUp;
  return (
    <th className={`table-cell ${className}`} aria-sort={ativa ? (ordem.desc ? "descending" : "ascending") : "none"}>
      <button
        type="button"
        className={`inline-flex items-center gap-1 whitespace-nowrap transition hover:text-ink ${ativa ? "text-ink" : ""}`}
        onClick={() => onOrdenar(coluna)}
        title="Ordenar por esta coluna"
      >
        {children}
        <Icone size={12} className={ativa ? "" : "opacity-40"} aria-hidden="true" />
      </button>
    </th>
  );
}
