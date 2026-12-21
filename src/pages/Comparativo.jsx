import { useEffect, useMemo, useState } from "react";
import { api, money } from "../api.js";
import Notice from "../components/Notice.jsx";
import { consumoPorCategoria, itensDoOrcamento } from "../components/Orcamento.jsx";
import PageTitle from "../components/PageTitle.jsx";

const monthNames = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const curto = (ano, mes) => `${monthNames[mes - 1].slice(0, 3)}/${String(ano).slice(2)}`;
// Padrao: o mes escolhido + os 3 anteriores; "Ano completo": de janeiro ate o mes escolhido.
const QTD_MESES = 4;
const chave = (p) => `${p.ano}-${p.mes}`;
// n meses que terminam no mes escolhido (mais antigo primeiro).
const mesesAte = (ano, mes, n) =>
  Array.from({ length: n }, (_, k) => {
    const d = new Date(Number(ano), Number(mes) - n + k, 1);
    return { ano: d.getFullYear(), mes: d.getMonth() + 1 };
  });

// "Saldo inicial do mes" e sobra do mes anterior, nao renda nova.
const ehSaldoInicial = (descricao) => /SALDO\s+INICIAL/i.test(descricao || "");

function totaisDoMes(itens = []) {
  const pagos = itens.filter((i) => i.status === "PAGO" && i.contabiliza !== false);
  const soma = (lista) => lista.reduce((s, i) => s + Number(i.valor), 0);
  const renda = soma(pagos.filter((i) => i.tipo === "RECEITA" && !ehSaldoInicial(i.descricao)));
  const despesas = soma(pagos.filter((i) => i.tipo === "DESPESA" && !i.guardado));
  const guardado = soma(pagos.filter((i) => i.guardado));
  return { renda, despesas, guardado, sobra: renda - despesas };
}

const pct = (v) => `${v > 0 ? "+" : ""}${Math.round(v * 100)}%`;

export default function Comparativo({ ano, setAno }) {
  const [modo, setModo] = useState("mes");
  const [mes, setMes] = useState(new Date().getMonth() + 1);
  const [itensPorMes, setItensPorMes] = useState(new Map());
  const [categorias, setCategorias] = useState([]);
  const [previsao, setPrevisao] = useState(null);
  const [comExtras, setComExtras] = useState(false);
  const [anoCompleto, setAnoCompleto] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  // Colunas mostradas. A media precisa dos 3 meses antes do ultimo: busca sempre ao menos 4.
  const periodo = useMemo(() => mesesAte(ano, mes, anoCompleto ? Number(mes) : QTD_MESES), [ano, mes, anoCompleto]);
  const busca = useMemo(() => mesesAte(ano, mes, Math.max(periodo.length, 4)), [ano, mes, periodo]);

  useEffect(() => {
    if (modo !== "mes") return;
    setLoading(true);
    setError("");
    const anos = [...new Set(busca.map((p) => p.ano))];
    Promise.all([api.categorias.listar(), ...anos.map((a) => api.resumo(a))])
      .then(([cats, ...resumos]) => {
        const mapa = new Map();
        // Guarda o mes inteiro: categorias pelo orcamento (cartao pela fatura), totais pelo saldo.
        resumos.forEach((r) => r.meses.forEach((m) => mapa.set(`${r.ano}-${m.mes}`, m)));
        setCategorias(cats);
        setItensPorMes(mapa);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [modo, busca]);

  useEffect(() => {
    if (modo !== "previsao" || previsao) return;
    setLoading(true);
    setError("");
    api
      .previsao(3)
      .then(setPrevisao)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [modo]);

  const tabela = useMemo(() => {
    const consumo = new Map(busca.map((p) => [chave(p), consumoPorCategoria(itensDoOrcamento(itensPorMes.get(chave(p))))]));
    const pago = (p, catId) => consumo.get(chave(p))?.get(catId)?.pago || 0;
    const totais = periodo.map((p) => totaisDoMes(itensPorMes.get(chave(p))?.itens));
    const ultimo = periodo.length - 1;
    const antes = busca.slice(-4, -1); // os 3 meses antes do ultimo
    const linhas = categorias
      .filter((cat) => cat.tipo === "DESPESA" && !cat.guardaDinheiro)
      .map((cat) => {
        const valores = periodo.map((p) => pago(p, cat.id));
        const atual = valores[ultimo];
        const anterior = pago(antes[2], cat.id);
        // Media so dos meses com valor informado e pago (mes sem gasto ou zerado nao puxa a media para baixo).
        const comValor = antes.map((p) => pago(p, cat.id)).filter((v) => v > 0);
        const media = comValor.length ? comValor.reduce((s, v) => s + v, 0) / comValor.length : 0;
        return {
          id: cat.id,
          nome: cat.nome,
          valores,
          variacao: anterior > 0 ? atual / anterior - 1 : null,
          media,
          daRenda: totais[ultimo].renda > 0 ? atual / totais[ultimo].renda : null
        };
      })
      .filter((l) => l.valores.some((v) => v > 0) || l.media > 0)
      .sort((a, b) => b.valores[ultimo] - a.valores[ultimo] || b.media - a.media);
    return { linhas, totais };
  }, [categorias, itensPorMes, periodo, busca]);

  return (
    <section>
      <PageTitle
        title="Comparativo"
        actions={
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <select className="field w-full sm:w-52" value={modo} onChange={(event) => setModo(event.target.value)}>
              <option value="mes">Mês a mês</option>
              <option value="previsao">Próximos 3 meses</option>
            </select>
            {modo === "mes" && (
              <select className="field w-full sm:w-40" value={mes} onChange={(event) => setMes(Number(event.target.value))}>
                {monthNames.map((name, index) => (
                  <option key={name} value={index + 1}>
                    {name}
                  </option>
                ))}
              </select>
            )}
            {modo === "mes" && <input className="field w-full sm:w-28" type="number" value={ano} onChange={(event) => setAno(Number(event.target.value))} />}
            {modo === "mes" && (
              <label className="col-span-2 flex items-center gap-2 whitespace-nowrap text-sm sm:col-span-1">
                <input type="checkbox" checked={anoCompleto} onChange={(event) => setAnoCompleto(event.target.checked)} />
                Ano completo
              </label>
            )}
          </div>
        }
      />
      <Notice error={error} />

      {loading && <div className="panel mt-4 text-sm text-muted">Carregando...</div>}

      {!loading && modo === "mes" && <TabelaComparativo tabela={tabela} periodo={periodo} />}
      {!loading && modo === "previsao" && previsao && <Previsao previsao={previsao} comExtras={comExtras} setComExtras={setComExtras} />}
    </section>
  );
}

function TabelaComparativo({ tabela, periodo }) {
  const ultimo = periodo.length - 1;
  const { linhas, totais } = tabela;
  const linhaTotal = (rotulo, campo, cor) => (
    <tr className="bg-black/20 font-semibold">
      <td className="table-cell">{rotulo}</td>
      {totais.map((t, k) => (
        <td key={k} className={`table-cell !text-right ${k < ultimo - 2 ? "max-lg:hidden" : ""} ${cor(t[campo])}`}>
          {money(t[campo])}
        </td>
      ))}
      <td className="table-cell max-md:hidden" colSpan={3}></td>
    </tr>
  );

  return (
    <>
      <p className="mt-2 text-xs text-muted">
        Só o que já foi pago. Nas categorias entra também o que foi comprado no cartão (ex.: mercado no Nubank); a linha Despesas soma só o que saiu do saldo, por isso não bate com a soma das categorias. Guardar dinheiro fica de fora das despesas. Renda sem o "saldo inicial do mês". Variação: vermelho = subiu em relação ao mês anterior, verde = caiu. Média 3m só com os meses com valor pago.
      </p>
      <div className="panel mt-4 overflow-x-auto !p-0">
        <table className="w-full border-collapse text-sm">
          <thead className="bg-black/20">
            <tr>
              <th className="table-cell">Categoria</th>
              {periodo.map((p, k) => (
                <th key={k} className={`table-cell !text-right ${k < ultimo - 2 ? "max-lg:hidden" : ""}`}>
                  {curto(p.ano, p.mes)}
                </th>
              ))}
              <th className="table-cell !text-right max-md:hidden" title="Último mês contra o anterior">Variação</th>
              <th className="table-cell !text-right max-md:hidden" title="Média dos 3 meses antes do último, só os meses com valor pago">Média 3m</th>
              <th className="table-cell !text-right max-md:hidden" title="Quanto da renda do último mês">% renda</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.id}>
                <td className="table-cell">{l.nome}</td>
                {l.valores.map((v, k) => (
                  <td
                    key={k}
                    className={`table-cell !text-right ${k < ultimo - 2 ? "max-lg:hidden" : ""} ${k === ultimo ? "font-semibold" : "text-muted"}`}
                  >
                    {v > 0 ? money(v) : "-"}
                  </td>
                ))}
                <td className={`table-cell !text-right max-md:hidden ${l.variacao > 0 ? "text-danger" : l.variacao < 0 ? "text-ok" : "text-muted"}`}>
                  {l.variacao === null ? "-" : pct(l.variacao)}
                </td>
                <td className="table-cell !text-right text-muted max-md:hidden">{money(l.media)}</td>
                <td className="table-cell !text-right text-muted max-md:hidden">{l.daRenda === null ? "-" : `${Math.round(l.daRenda * 100)}%`}</td>
              </tr>
            ))}
            {linhaTotal("Renda", "renda", () => "text-ok")}
            {linhaTotal("Despesas", "despesas", () => "text-danger")}
            {linhaTotal("Guardado", "guardado", () => "text-sky-400")}
            {linhaTotal("Sobrou", "sobra", (v) => (v < 0 ? "text-danger" : "text-ok"))}
          </tbody>
        </table>
      </div>
    </>
  );
}

const GRUPOS = [
  { id: "RECEITA", titulo: "Entra", cor: "text-ok" },
  { id: "FIXA", titulo: "Contas fixas (recorrentes)", cor: "text-danger" },
  { id: "LANCADA", titulo: "Já lançado para o mês", cor: "text-danger" },
  { id: "VARIAVEL", titulo: "Gastos variáveis (média 3 meses)", cor: "text-danger" },
  { id: "GUARDADO", titulo: "Guardar dinheiro", cor: "text-sky-400" }
];

function Previsao({ previsao, comExtras, setComExtras }) {
  const extras = comExtras ? previsao.extrasMedia : 0;
  return (
    <>
      <p className="mt-2 text-xs text-muted">
        Recorrentes pelo valor cadastrado ou, se zerado, pelo estimado (média dos 3 últimos pagos). Gastos variáveis pela média dos 3 meses fechados,
        descontando o que já foi lançado para o mês. "Saldo inicial do mês" fica de fora.
      </p>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={comExtras} onChange={(event) => setComExtras(event.target.checked)} />
        Contar receitas extras (Cartola, vendas, cashback...): média de {money(previsao.extrasMedia)} por mês, sem empréstimo
      </label>
      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        {previsao.meses.map((m) => {
          const receitas = m.receitas + extras;
          const sobra = receitas - m.despesas;
          const depois = sobra - m.guardado;
          return (
            <div key={`${m.ano}-${m.mes}`} className="panel space-y-3">
              <h2 className="font-semibold">
                {monthNames[m.mes - 1]} {m.ano}
              </h2>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <span className="text-muted">Entra</span>
                <span className="text-right text-ok">{money(receitas)}</span>
                <span className="text-muted">Sai</span>
                <span className="text-right text-danger">{money(m.despesas)}</span>
                <span className="text-muted">Sobra</span>
                <span className={`text-right font-semibold ${sobra < 0 ? "text-danger" : "text-ok"}`}>{money(sobra)}</span>
                <span className="text-muted">Guardar</span>
                <span className="text-right text-sky-400">{money(m.guardado)}</span>
                <span className="text-muted">Depois de guardar</span>
                <span className={`text-right font-semibold ${depois < 0 ? "text-danger" : "text-ok"}`}>{money(depois)}</span>
              </div>
              {GRUPOS.map((g) => {
                const itens = m.itens.filter((i) => i.grupo === g.id);
                if (g.id === "RECEITA" && extras > 0) itens.push({ descricao: "RECEITAS EXTRAS", valor: extras, fonte: "média 3 meses" });
                if (!itens.length) return null;
                const total = itens.reduce((s, i) => s + i.valor, 0);
                return (
                  <div key={g.id} className="border-t border-white/10 pt-2">
                    <div className="mb-1 flex justify-between text-xs font-semibold uppercase text-muted">
                      <span>{g.titulo}</span>
                      <span className={g.cor}>{money(total)}</span>
                    </div>
                    {itens.map((i, k) => (
                      <div key={k} className="flex justify-between gap-2 text-xs">
                        <span className="truncate">
                          {i.descricao}
                          {i.fonte !== "recorrente" && i.fonte !== "já lançado" && i.fonte !== "média 3 meses" && (
                            <span className={i.fonte === "sem histórico" ? "text-warn ml-1" : "ml-1 text-muted"}>({i.fonte})</span>
                          )}
                        </span>
                        <span className="shrink-0">{money(i.valor)}</span>
                      </div>
                    ))}
                  </div>
                );
              })}
              {m.foraDaConta.length > 0 && (
                <p className="border-t border-white/10 pt-2 text-[11px] text-muted">
                  Fora da conta: {m.foraDaConta.map((i) => `${i.descricao} ${money(i.valor)}`).join(", ")}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
