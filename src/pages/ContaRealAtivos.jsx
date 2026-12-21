import { Check, LoaderCircle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api, lerValor, money, valorDigitado } from "../api.js";

// Decimal do Prisma chega como string.
const numero = (valor) => Number(valor || 0);
const tom = (valor) => (valor > 0 ? "text-ok" : valor < 0 ? "text-danger" : "text-muted");

const percentual = (resultado, base) => {
  if (!base) return "";
  const pct = (resultado / base) * 100;
  const texto = Math.abs(pct).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${pct > 0 ? "+" : pct < 0 ? "-" : ""}${texto}%`;
};

const normalizar = (texto) =>
  String(texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toUpperCase();

/** Soma todas as vendas de cada ativo (todos os anos) e junta os dividendos recebidos. */
export function agruparPorAtivo(vendas, dividendos) {
  const mapa = new Map();
  for (const v of vendas) {
    const quantidade = numero(v.quantidade);
    const compra = quantidade * numero(v.valorCompra);
    const venda = quantidade * numero(v.valorVenda);
    const linha = mapa.get(v.ativo) ?? { ativo: v.ativo, tipo: v.tipo, vendas: 0, quantidade: 0, compra: 0, venda: 0 };
    linha.vendas += 1;
    linha.quantidade += quantidade;
    linha.compra += compra;
    linha.venda += venda;
    mapa.set(v.ativo, linha);
  }
  return [...mapa.values()].map((linha) => {
    const resultado = linha.venda - linha.compra;
    const dividendo = numero(dividendos[linha.ativo]);
    return { ...linha, resultado, dividendo, real: resultado + dividendo };
  });
}

export default function ContaRealAtivos({ vendas, tipos, onErro, onLinhas }) {
  const [dividendos, setDividendos] = useState({});
  const [tipo, setTipo] = useState("");
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState("");
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    api.vendasAtivos
      .dividendos()
      .then((lista) => setDividendos(Object.fromEntries(lista.map((d) => [d.ativo, numero(d.valor)]))))
      .catch((err) => onErro(err.message))
      .finally(() => setCarregando(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const linhas = useMemo(() => {
    const termo = normalizar(busca);
    const lista = agruparPorAtivo(vendas, dividendos).filter(
      (l) => (!tipo || l.tipo === tipo) && (!termo || normalizar(l.ativo).includes(termo))
    );
    if (ordem === "ganho") return lista.sort((a, b) => b.real - a.real);
    if (ordem === "perda") return lista.sort((a, b) => a.real - b.real);
    return lista.sort((a, b) => a.ativo.localeCompare(b.ativo));
  }, [vendas, dividendos, tipo, busca, ordem]);

  // O pai usa as linhas filtradas para exportar a conta real.
  useEffect(() => onLinhas?.(linhas), [linhas]); // eslint-disable-line react-hooks/exhaustive-deps

  const totais = useMemo(
    () =>
      linhas.reduce(
        (acc, l) => ({
          compra: acc.compra + l.compra,
          resultado: acc.resultado + l.resultado,
          dividendo: acc.dividendo + l.dividendo,
          real: acc.real + l.real
        }),
        { compra: 0, resultado: 0, dividendo: 0, real: 0 }
      ),
    [linhas]
  );

  const salvarDividendo = async (ativo, valor) => {
    await api.vendasAtivos.salvarDividendo(ativo, valor);
    setDividendos((atual) => ({ ...atual, [ativo]: valor }));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <select className="field md:w-44" value={tipo} onChange={(e) => setTipo(e.target.value)}>
          <option value="">Todos os tipos</option>
          {tipos.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <input className="field md:flex-1" type="search" placeholder="Buscar ativo" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <div className="flex shrink-0 gap-4 px-1">
          {[
            ["ganho", "Maior ganho", "accent-emerald-400"],
            ["perda", "Maior perda", "accent-red-400"]
          ].map(([valor, rotulo, cor]) => (
            <label key={valor} className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-muted hover:text-ink">
              <input
                type="checkbox"
                className={`h-4 w-4 cursor-pointer ${cor}`}
                checked={ordem === valor}
                onChange={(e) => setOrdem(e.target.checked ? valor : "")}
              />
              {rotulo}
            </label>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <div className="panel">
          <p className="text-[11px] font-semibold tracking-wider text-muted">Ganhos/perdas nas vendas</p>
          <strong className={`mt-2 block text-xl font-bold tracking-tight ${tom(totais.resultado)}`}>{money(totais.resultado)}</strong>
        </div>
        <div className="panel">
          <p className="text-[11px] font-semibold tracking-wider text-muted">Dividendos recebidos</p>
          <strong className="mt-2 block text-xl font-bold tracking-tight text-ok">{money(totais.dividendo)}</strong>
        </div>
        <div className="panel relative col-span-2 overflow-hidden lg:col-span-1">
          <div className={`pointer-events-none absolute inset-x-0 top-0 h-px ${totais.real >= 0 ? "bg-emerald-400/60" : "bg-red-400/60"}`} />
          <p className="text-[11px] font-semibold tracking-wider text-muted">Total real · {linhas.length} ativo(s)</p>
          <strong className={`mt-2 block text-2xl font-extrabold tracking-tight ${tom(totais.real)}`}>
            {money(totais.real)} <span className="ml-1 text-sm font-bold">{percentual(totais.real, totais.compra)}</span>
          </strong>
        </div>
      </div>

      <div className="panel overflow-x-auto p-0">
        <table className="w-full border-collapse md:min-w-[900px]">
          <thead>
            <tr>
              <th className="table-cell">Ativo</th>
              <th className="table-cell max-md:hidden">Tipo</th>
              <th className="table-cell text-right max-md:hidden">Vendas</th>
              <th className="table-cell text-right max-md:hidden">Total compra</th>
              <th className="table-cell text-right max-md:hidden">Total venda</th>
              <th className="table-cell text-right">Perda/Ganho</th>
              <th className="table-cell w-44 text-right">Dividendos recebidos</th>
              <th className="table-cell text-right">Total real</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.ativo}>
                <td className="table-cell font-semibold">{l.ativo}</td>
                <td className="table-cell max-md:hidden">
                  <span className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[11px] font-semibold">{l.tipo}</span>
                </td>
                <td className="table-cell text-right text-muted max-md:hidden">{l.vendas}</td>
                <td className="table-cell text-right text-muted max-md:hidden">{money(l.compra)}</td>
                <td className="table-cell text-right text-muted max-md:hidden">{money(l.venda)}</td>
                <td className={`table-cell text-right font-semibold ${tom(l.resultado)}`}>
                  {money(l.resultado)} <span className="ml-1 text-xs font-medium">{percentual(l.resultado, l.compra)}</span>
                </td>
                <td className="table-cell text-right">
                  <CampoDividendo valor={l.dividendo} onSalvar={(v) => salvarDividendo(l.ativo, v)} onErro={onErro} />
                </td>
                <td className={`table-cell text-right font-bold ${tom(l.real)}`}>
                  {money(l.real)} <span className="ml-1 text-xs font-medium">{percentual(l.real, l.compra)}</span>
                </td>
              </tr>
            ))}
            {!linhas.length && (
              <tr>
                <td className="table-cell py-10 text-center text-muted" colSpan={8}>
                  {carregando ? "Carregando..." : "Nenhum ativo no filtro."}
                </td>
              </tr>
            )}
          </tbody>
          {linhas.length > 0 && (
            <tfoot>
              <tr className="font-semibold">
                <td className="table-cell">Total</td>
                <td className="table-cell max-md:hidden" colSpan={2} />
                <td className="table-cell text-right max-md:hidden">{money(totais.compra)}</td>
                <td className="table-cell max-md:hidden" />
                <td className={`table-cell text-right ${tom(totais.resultado)}`}>{money(totais.resultado)}</td>
                <td className="table-cell text-right text-ok">{money(totais.dividendo)}</td>
                <td className={`table-cell text-right ${tom(totais.real)}`}>
                  {money(totais.real)} <span className="ml-1 text-xs font-medium">{percentual(totais.real, totais.compra)}</span>
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <p className="text-xs text-muted">
        Total real = perda/ganho nas vendas + dividendos recebidos. Os dividendos são o total do ativo (todos os anos): digite e saia do campo (ou Enter) para salvar.
      </p>
    </div>
  );
}

/** Campo de dividendos: salva ao sair do campo ou com Enter. */
function CampoDividendo({ valor, onSalvar, onErro }) {
  const formatar = (v) => (v ? v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }) : "");
  const [texto, setTexto] = useState(formatar(valor));
  const [estado, setEstado] = useState("");

  useEffect(() => setTexto(formatar(valor)), [valor]);

  const salvar = async () => {
    const novo = texto.trim() ? lerValor(texto) : 0;
    if (Math.abs(novo - valor) < 0.005) {
      setTexto(formatar(valor));
      return;
    }
    setEstado("salvando");
    try {
      await onSalvar(novo);
      setEstado("ok");
      setTimeout(() => setEstado(""), 1500);
    } catch (err) {
      setEstado("");
      setTexto(formatar(valor));
      onErro(err.message);
    }
  };

  return (
    <div className="flex items-center justify-end gap-1.5">
      {estado === "salvando" && <LoaderCircle size={14} className="animate-spin text-muted" />}
      {estado === "ok" && <Check size={14} className="text-ok" />}
      <input
        className="field h-9 w-32 text-right"
        inputMode="decimal"
        placeholder="R$ 0,00"
        value={texto}
        onChange={(e) => setTexto(valorDigitado(e.target.value))}
        onFocus={(e) => e.target.select()}
        onBlur={salvar}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        aria-label="Dividendos recebidos"
      />
    </div>
  );
}
