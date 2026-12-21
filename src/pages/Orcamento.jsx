import { Check, Pencil, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api, lerValor, money, valorDigitado } from "../api.js";
import Notice from "../components/Notice.jsx";
import { BarraOrcamento, consumoPorCategoria, itensDoOrcamento, situacao, textoPartes } from "../components/Orcamento.jsx";
import PageTitle from "../components/PageTitle.jsx";

const monthNames = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

// Sugestao de teto: media dos 3 meses anteriores, arredondada para cima de 50 em 50.
const arredondar50 = (v) => Math.ceil(v / 50) * 50;

export default function Orcamento({ ano, setAno }) {
  const [mes, setMes] = useState(new Date().getMonth() + 1);
  const [categorias, setCategorias] = useState([]);
  // Itens por "ano-mes" (o mes escolhido e os 3 anteriores, mesmo virando o ano).
  const [itensPorMes, setItensPorMes] = useState(new Map());
  const [editando, setEditando] = useState(null);
  const [valorTeto, setValorTeto] = useState("");
  const [mostrarZeradas, setMostrarZeradas] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(true);

  const carregar = async () => {
    const anos = Number(mes) <= 3 ? [Number(ano) - 1, Number(ano)] : [Number(ano)];
    const [cats, ...resumos] = await Promise.all([api.categorias.listar(), ...anos.map((a) => api.resumo(a))]);
    const mapa = new Map();
    resumos.forEach((r) => r.meses.forEach((m) => mapa.set(`${r.ano}-${m.mes}`, itensDoOrcamento(m))));
    setCategorias(cats);
    setItensPorMes(mapa);
  };

  useEffect(() => {
    setLoading(true);
    setError("");
    carregar()
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [mes, ano]);

  const linhas = useMemo(() => {
    const atual = consumoPorCategoria(itensPorMes.get(`${ano}-${Number(mes)}`));
    const anteriores = [1, 2, 3].map((k) => {
      const d = new Date(Number(ano), Number(mes) - 1 - k, 1);
      return consumoPorCategoria(itensPorMes.get(`${d.getFullYear()}-${d.getMonth() + 1}`));
    });
    return categorias
      .filter((cat) => cat.tipo === "DESPESA" && !cat.guardaDinheiro)
      .map((cat) => {
        const c = atual.get(cat.id) || { pago: 0, pendente: 0, partes: null };
        const media = anteriores.reduce((s, m) => s + (m.get(cat.id)?.pago || 0), 0) / 3;
        return { ...cat, pago: c.pago, pendente: c.pendente, partes: c.partes, media };
      });
  }, [categorias, itensPorMes, mes, ano]);

  const comTeto = linhas.filter((l) => l.tetoMensal).sort((a, b) => b.pago / b.tetoMensal - a.pago / a.tetoMensal);
  const semTetoTodas = linhas.filter((l) => !l.tetoMensal && (l.pago > 0 || l.pendente > 0 || l.media > 0)).sort((a, b) => b.media - a.media || b.pago - a.pago);
  // Zerada no mes (sem gasto nem pendente) so aparece se pedir.
  const semTeto = mostrarZeradas ? semTetoTodas : semTetoTodas.filter((l) => l.pago > 0 || l.pendente > 0);
  const zeradas = semTetoTodas.length - semTetoTodas.filter((l) => l.pago > 0 || l.pendente > 0).length;
  const total = comTeto.reduce(
    (acc, l) => ({ teto: acc.teto + l.tetoMensal, pago: acc.pago + l.pago, previsto: acc.previsto + l.pago + l.pendente }),
    { teto: 0, pago: 0, previsto: 0 }
  );

  const abrirEdicao = (linha) => {
    setError("");
    setSuccess("");
    setEditando(linha.id);
    setValorTeto(linha.tetoMensal ? String(linha.tetoMensal).replace(".", ",") : linha.media ? String(arredondar50(linha.media)) : "");
  };

  const salvarTeto = async (linha, valor) => {
    setError("");
    setSuccess("");
    try {
      const numero = valor === null ? null : lerValor(valor);
      if (numero !== null && (!Number.isFinite(numero) || numero <= 0)) {
        setError("Informe um teto maior que zero.");
        return;
      }
      await api.categorias.atualizar(linha.id, { tetoMensal: numero });
      setSuccess(numero === null ? `${linha.nome}: teto removido.` : `${linha.nome}: teto de ${money(numero)} por mês.`);
      setEditando(null);
      setCategorias(await api.categorias.listar());
    } catch (err) {
      setError(err.message);
    }
  };

  const editor = (linha) => (
    <form
      className="flex items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        salvarTeto(linha, valorTeto);
      }}
    >
      <input
        className="field !h-8 w-28 !py-0 text-sm"
        inputMode="decimal"
        autoFocus
        placeholder="Teto"
        value={valorTeto}
        onChange={(event) => setValorTeto(valorDigitado(event.target.value))}
        aria-label={`Teto de ${linha.nome}`}
      />
      <button className="btn-secondary !h-8 !w-8 !p-0" type="submit" title="Salvar teto" aria-label="Salvar teto">
        <Check size={14} />
      </button>
      <button className="btn-secondary !h-8 !w-8 !p-0" type="button" onClick={() => setEditando(null)} title="Cancelar" aria-label="Cancelar">
        <X size={14} />
      </button>
    </form>
  );

  return (
    <section>
      <PageTitle
        title="Orçamento"
        actions={
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <select className="field w-full sm:w-44" value={mes} onChange={(event) => setMes(Number(event.target.value))}>
              {monthNames.map((name, index) => (
                <option key={name} value={index + 1}>
                  {name}
                </option>
              ))}
            </select>
            <input className="field w-full sm:w-28" type="number" value={ano} onChange={(event) => setAno(Number(event.target.value))} />
          </div>
        }
      />
      <Notice error={error} success={success} />

      <p className="mt-2 text-sm text-muted">
        Teto de gasto por categoria, igual para todos os meses. Amarelo a partir de 80%, vermelho a partir de 100%. Cada categoria conta tudo o que foi gasto nela, inclusive o que foi comprado no cartão (aparece como "cartão" na conta). O cartão é fatura + adiantamentos. Guardar dinheiro fica de fora.
      </p>

      <div className="mt-4 grid gap-3 md:grid-cols-4">
        <Resumo label="Teto do mês" value={total.teto} tone="text-ink" />
        <Resumo label="Gasto (pago)" value={total.pago} tone={situacao(total.pago, total.teto).texto} />
        <Resumo label="Previsto (com pendentes)" value={total.previsto} tone={situacao(total.previsto, total.teto).texto} />
        <Resumo label="Ainda pode gastar" value={Math.max(0, total.teto - total.previsto)} tone="text-ok" />
      </div>

      {loading ? (
        <p className="mt-6 text-sm text-muted">Carregando...</p>
      ) : (
        <>
          <div className="panel mt-4 space-y-4">
            <h2 className="font-semibold">Com teto</h2>
            {!comTeto.length && <p className="text-sm text-muted">Nenhuma categoria com teto ainda. Defina abaixo, começando pelas que mais pesam.</p>}
            {comTeto.map((l) => {
              const s = situacao(l.pago, l.tetoMensal);
              return (
                <div key={l.id} className="space-y-1.5 border-b border-line pb-3 last:border-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">
                      {l.nome}
                      {s.rotulo && <span className={`ml-2 text-xs font-semibold ${s.texto}`}>{s.rotulo}</span>}
                    </span>
                    {editando === l.id ? (
                      editor(l)
                    ) : (
                      <span className="flex items-center gap-2 text-sm">
                        <strong className={s.texto}>{money(l.pago)}</strong>
                        <span className="text-muted">
                          de {money(l.tetoMensal)} ({Math.round(s.pct * 100)}%)
                        </span>
                        <button className="btn-secondary !h-7 !w-7 !p-0" type="button" onClick={() => abrirEdicao(l)} title="Alterar teto" aria-label={`Alterar teto de ${l.nome}`}>
                          <Pencil size={12} />
                        </button>
                        <button className="btn-secondary !h-7 !w-7 !p-0" type="button" onClick={() => salvarTeto(l, null)} title="Remover teto" aria-label={`Remover teto de ${l.nome}`}>
                          <X size={12} />
                        </button>
                      </span>
                    )}
                  </div>
                  <BarraOrcamento pago={l.pago} pendente={l.pendente} teto={l.tetoMensal} />
                  {textoPartes(l.partes, l.nome, l.pendente) && <p className="text-xs text-muted">{textoPartes(l.partes, l.nome, l.pendente)}</p>}
                  <p className="text-xs text-muted">
                    {l.pendente > 0 ? `+ ${money(l.pendente)} pendente → previsto ${money(l.pago + l.pendente)} · ` : ""}
                    média dos 3 meses anteriores: {money(l.media)}
                  </p>
                </div>
              );
            })}
          </div>

          {semTetoTodas.length > 0 && (
            <div className="panel mt-4 !p-0">
              <div className="flex flex-wrap items-center justify-between gap-2 p-4 pb-2">
                <h2 className="font-semibold">Sem teto</h2>
                {zeradas > 0 && (
                  <label className="flex items-center gap-2 text-xs text-muted">
                    <input type="checkbox" checked={mostrarZeradas} onChange={(event) => setMostrarZeradas(event.target.checked)} />
                    Mostrar zeradas no mês ({zeradas})
                  </label>
                )}
              </div>
              <table className="w-full border-collapse text-sm">
                <thead className="bg-black/20">
                  <tr>
                    <th className="table-cell">Categoria</th>
                    <th className="table-cell !text-right">Neste mês</th>
                    <th className="table-cell !text-right max-md:hidden">Média 3 meses</th>
                    <th className="table-cell !text-right"></th>
                  </tr>
                </thead>
                <tbody>
                  {semTeto.map((l) => (
                    <tr key={l.id}>
                      <td className="table-cell">{l.nome}</td>
                      <td className="table-cell !text-right">
                        {money(l.pago + l.pendente)}
                        {textoPartes(l.partes, l.nome, l.pendente) && (
                          <p className="text-[11px] font-normal text-muted">{textoPartes(l.partes, l.nome, l.pendente)}</p>
                        )}
                      </td>
                      <td className="table-cell !text-right text-muted max-md:hidden">{money(l.media)}</td>
                      <td className="table-cell">
                        <div className="flex justify-end">
                          {editando === l.id ? (
                            editor(l)
                          ) : (
                            <button className="btn-secondary !h-8 text-xs" type="button" onClick={() => abrirEdicao(l)}>
                              Definir teto
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function Resumo({ label, value, tone }) {
  return (
    <div className="panel">
      <p className="text-[11px] font-semibold tracking-wider text-muted">{label}</p>
      <strong className={`mt-2 block text-2xl font-bold tracking-tight ${tone}`}>{money(value)}</strong>
    </div>
  );
}
