import { useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, money } from "../api.js";
import Notice from "../components/Notice.jsx";
import PageTitle from "../components/PageTitle.jsx";

const monthNames = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

// Paleta da pizza (escuro): cores bem distintas; a partir da 8a categoria junta em "Outras".
const CORES_PIZZA = ["#f97316", "#3b82f6", "#22d3ee", "#f59e0b", "#a78bfa", "#34d399", "#f472b6", "#64748b"];
const MAX_FATIAS = 7;

const tooltipStyle = { background: "#0b0b0d", border: "1px solid #27272a", borderRadius: 12, color: "#fafafa", fontSize: 12 };
const eixo = { stroke: "#52525b", fontSize: 11, tickLine: false, axisLine: false };

// Valor curto para rotulo em cima da barra: 1.234 -> "1,2 mil".
const moneyCurto = (valor) => {
  const v = Number(valor || 0);
  if (!v) return "";
  if (Math.abs(v) >= 1000) return `R$ ${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  return `R$ ${v.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`;
};

const pct = (v) => `${(v * 100).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

// Mesmas regras do resumo do backend: so conta o que contabiliza; receitas/despesas so pagas; pendente = despesas nao pagas.
function totaisDosItens(itens) {
  const validos = itens.filter((item) => item.contabiliza !== false);
  const soma = (lista) => lista.reduce((total, item) => total + Number(item.valor), 0);
  const receitas = soma(validos.filter((item) => item.status === "PAGO" && item.tipo === "RECEITA"));
  const despesas = soma(validos.filter((item) => item.status === "PAGO" && item.tipo === "DESPESA"));
  const pendente = soma(validos.filter((item) => item.status !== "PAGO" && item.tipo === "DESPESA"));
  return { receitas, despesas, pendente, saldo: receitas - despesas };
}

export default function Dashboard({ ano, setAno }) {
  const mesAtual = new Date().getMonth() + 1;
  const [mesInicio, setMesInicio] = useState(mesAtual);
  const [mesFim, setMesFim] = useState(mesAtual);
  const [categoriaId, setCategoriaId] = useState("");
  const [categorias, setCategorias] = useState([]);
  const [meses, setMeses] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.categorias
      .listar()
      .then(setCategorias)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (Number(mesInicio) > Number(mesFim)) {
      setMeses([]);
      setError("O mês inicial precisa ser menor ou igual ao mês final.");
      setLoading(false);
      return;
    }
    let ativo = true;
    setLoading(true);
    setError("");
    api
      .resumo(ano, mesFim)
      .then((resumo) => {
        if (ativo) setMeses(resumo.meses.filter((item) => Number(item.mes) >= Number(mesInicio)));
      })
      .catch((err) => ativo && setError(err.message))
      .finally(() => ativo && setLoading(false));
    return () => {
      ativo = false;
    };
  }, [ano, mesInicio, mesFim]);

  const categoria = categorias.find((cat) => String(cat.id) === String(categoriaId));
  const categoriaReceita = categoria?.tipo === "RECEITA";

  // Cada mes recalculado so com os itens da categoria escolhida (ou todos).
  const mesesFiltrados = useMemo(
    () =>
      meses.map((item) => {
        const itens = categoriaId ? item.itens.filter((i) => String(i.categoriaId) === String(categoriaId)) : item.itens;
        const totais = totaisDosItens(itens);
        return { mes: item.mes, nome: monthNames[item.mes - 1], itens, ...totais, valorCategoria: categoriaReceita ? totais.receitas : totais.despesas };
      }),
    [meses, categoriaId, categoriaReceita]
  );

  const totals = useMemo(
    () =>
      mesesFiltrados.reduce(
        (acc, item) => ({
          receitas: acc.receitas + item.receitas,
          despesas: acc.despesas + item.despesas,
          pendente: acc.pendente + item.pendente,
          saldo: acc.saldo + item.saldo
        }),
        { receitas: 0, despesas: 0, pendente: 0, saldo: 0 }
      ),
    [mesesFiltrados]
  );

  // Pizza: gastos pagos do periodo por categoria (sempre todas, destacando a escolhida).
  const fatias = useMemo(() => {
    const porCategoria = new Map();
    for (const m of meses) {
      for (const item of m.itens) {
        if (item.contabiliza === false || item.status !== "PAGO" || item.tipo !== "DESPESA") continue;
        const chave = item.categoriaId ?? item.categoria ?? "-";
        const atual = porCategoria.get(chave) || { id: item.categoriaId, nome: item.categoria || "Sem categoria", valor: 0 };
        atual.valor += Number(item.valor);
        porCategoria.set(chave, atual);
      }
    }
    const lista = [...porCategoria.values()].filter((f) => f.valor > 0).sort((a, b) => b.valor - a.valor);
    const total = lista.reduce((s, f) => s + f.valor, 0);
    let fatiasFinal = lista;
    if (lista.length > MAX_FATIAS + 1) {
      const resto = lista.slice(MAX_FATIAS);
      fatiasFinal = [...lista.slice(0, MAX_FATIAS), { id: "outras", nome: `Outras (${resto.length})`, valor: resto.reduce((s, f) => s + f.valor, 0) }];
    }
    return { total, lista: fatiasFinal.map((f, i) => ({ ...f, cor: CORES_PIZZA[i % CORES_PIZZA.length], parte: total ? f.valor / total : 0 })) };
  }, [meses]);

  const destaque = fatias.lista.find((f) => categoriaId && String(f.id) === String(categoriaId)) || fatias.lista[0];

  const periodo = Number(mesInicio) === Number(mesFim) ? monthNames[mesInicio - 1] : `${monthNames[mesInicio - 1]} a ${monthNames[mesFim - 1]}`;
  const totalCategoria = categoriaReceita ? totals.receitas : totals.despesas;
  const mesesComValor = mesesFiltrados.filter((m) => m.valorCategoria > 0).length;

  return (
    <section>
      <PageTitle
        title="Dashboard"
        actions={
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <input className="field w-full sm:w-28" type="number" value={ano} onChange={(event) => setAno(event.target.value)} />
            <select className="field w-full sm:w-32" value={mesInicio} onChange={(event) => setMesInicio(Number(event.target.value))} title="Mês inicial">
              {monthNames.map((name, index) => (
                <option key={name} value={index + 1}>
                  De {name}
                </option>
              ))}
            </select>
            <select className="field w-full sm:w-32" value={mesFim} onChange={(event) => setMesFim(Number(event.target.value))} title="Mês final">
              {monthNames.map((name, index) => (
                <option key={name} value={index + 1}>
                  Até {name}
                </option>
              ))}
            </select>
            <select className="field w-full sm:w-52" value={categoriaId} onChange={(event) => setCategoriaId(event.target.value)} title="Categoria">
              <option value="">Todas as categorias</option>
              {categorias.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.nome}
                </option>
              ))}
            </select>
          </div>
        }
      />
      <Notice error={error} />

      {categoria ? (
        <div className="grid gap-3 md:grid-cols-4">
          <Metric label={categoriaReceita ? "Recebido no período" : "Gasto no período"} value={totalCategoria} tone={categoriaReceita ? "text-ok" : "text-danger"} />
          <Metric label="Média por mês" value={mesesComValor ? totalCategoria / mesesComValor : 0} tone="text-ink" />
          <Metric label="Pendente" value={totals.pendente} tone="text-warn" />
          <Metric label="% dos gastos" texto={categoriaReceita ? "-" : pct(fatias.total ? totals.despesas / fatias.total : 0)} tone="text-ink" />
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-4">
          <Metric label="Receitas" value={totals.receitas} tone="text-ok" />
          <Metric label="Despesas" value={totals.despesas} tone="text-danger" />
          <Metric label="Pendente" value={totals.pendente} tone="text-warn" />
          <Metric label="Saldo" value={totals.saldo} tone={totals.saldo >= 0 ? "text-ok" : "text-danger"} />
        </div>
      )}

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <ChartPanel
          titulo={categoria ? `${categoriaReceita ? "Receitas" : "Gastos"} mês a mês` : "Receitas x despesas"}
          subtitulo={categoria ? categoria.nome : periodo}
          extra={categoria ? <span className={categoriaReceita ? "text-ok" : "text-orange-400"}>Total {money(totalCategoria)}</span> : null}
        >
          {loading ? (
            <Carregando />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              {categoria ? (
                <BarChart data={mesesFiltrados} margin={{ top: 28, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gradCategoria" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={categoriaReceita ? "#34d399" : "#fb923c"} />
                      <stop offset="100%" stopColor={categoriaReceita ? "#065f46" : "#9a3412"} stopOpacity={0.85} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="#1f1f23" />
                  <XAxis dataKey="nome" {...eixo} />
                  <YAxis tickFormatter={moneyCurto} width={78} {...eixo} />
                  <Tooltip formatter={(value) => money(value)} cursor={{ fill: "rgba(255,255,255,0.03)" }} contentStyle={tooltipStyle} />
                  <Bar dataKey="valorCategoria" name={categoriaReceita ? "Receitas" : "Gastos"} fill="url(#gradCategoria)" radius={[8, 8, 0, 0]} maxBarSize={56}>
                    <LabelList dataKey="valorCategoria" position="top" formatter={moneyCurto} fill="#e4e4e7" fontSize={11} fontWeight={600} />
                  </Bar>
                </BarChart>
              ) : (
                <BarChart data={mesesFiltrados} margin={{ top: 12, right: 8, left: 0, bottom: 0 }} barGap={4}>
                  <defs>
                    {[
                      ["gradRec", "#34d399", "#047857"],
                      ["gradDesp", "#f87171", "#991b1b"],
                      ["gradPend", "#fbbf24", "#a16207"],
                      ["gradSaldo", "#60a5fa", "#1d4ed8"]
                    ].map(([id, topo, base]) => (
                      <linearGradient key={id} id={id} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={topo} />
                        <stop offset="100%" stopColor={base} stopOpacity={0.85} />
                      </linearGradient>
                    ))}
                  </defs>
                  <CartesianGrid vertical={false} stroke="#1f1f23" />
                  <XAxis dataKey="nome" {...eixo} />
                  <YAxis tickFormatter={moneyCurto} width={78} {...eixo} />
                  <Tooltip formatter={(value) => money(value)} cursor={{ fill: "rgba(255,255,255,0.03)" }} contentStyle={tooltipStyle} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
                  <Bar dataKey="receitas" name="Receitas" fill="url(#gradRec)" radius={[6, 6, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="despesas" name="Despesas" fill="url(#gradDesp)" radius={[6, 6, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="pendente" name="Pendente" fill="url(#gradPend)" radius={[6, 6, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="saldo" name="Saldo" fill="url(#gradSaldo)" radius={[6, 6, 6, 6]} maxBarSize={36} />
                </BarChart>
              )}
            </ResponsiveContainer>
          )}
        </ChartPanel>

        <ChartPanel titulo="Gastos por categoria" subtitulo={periodo} extra={<span className="text-muted">Total {money(fatias.total)}</span>}>
          {loading ? (
            <Carregando />
          ) : !fatias.lista.length ? (
            <div className="flex h-full items-center justify-center text-sm text-muted">Sem gastos pagos no período.</div>
          ) : (
            <div className="flex h-full flex-col gap-4 sm:flex-row sm:items-center">
              <div className="relative h-56 shrink-0 sm:h-full sm:w-1/2">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={fatias.lista} dataKey="valor" nameKey="nome" innerRadius="62%" outerRadius="92%" paddingAngle={2} stroke="none" startAngle={90} endAngle={-270}>
                      {fatias.lista.map((f) => (
                        <Cell key={f.nome} fill={f.cor} opacity={!categoriaId || String(f.id) === String(categoriaId) ? 1 : 0.25} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value, nome) => [`${money(value)} (${pct(fatias.total ? value / fatias.total : 0)})`, nome]} contentStyle={tooltipStyle} />
                  </PieChart>
                </ResponsiveContainer>
                {destaque && (
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="text-2xl font-bold" style={{ color: destaque.cor }}>
                      {pct(destaque.parte)}
                    </span>
                    <span className="max-w-[60%] truncate text-[10px] font-semibold tracking-wider text-muted">{destaque.nome}</span>
                  </div>
                )}
              </div>
              <ul className="min-w-0 flex-1 space-y-1.5 overflow-y-auto text-xs">
                {fatias.lista.map((f) => (
                  <li
                    key={f.nome}
                    className={`flex items-center gap-2 rounded-lg px-2 py-1 ${categoriaId && String(f.id) === String(categoriaId) ? "bg-white/[0.06]" : ""}`}
                    title={money(f.valor)}
                  >
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: f.cor }} />
                    <span className="min-w-0 flex-1 truncate">{f.nome}</span>
                    <span className="font-semibold" style={{ color: f.cor }}>
                      {pct(f.parte)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </ChartPanel>
      </div>

    </section>
  );
}

function ChartPanel({ titulo, subtitulo, extra, children }) {
  return (
    <div className="panel flex h-[420px] flex-col bg-gradient-to-b from-zinc-900/90 to-zinc-950/90">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-bold tracking-wider">{titulo}</h3>
          <p className="truncate text-[11px] text-muted">{subtitulo}</p>
        </div>
        {extra && <div className="shrink-0 text-xs font-semibold">{extra}</div>}
      </div>
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  );
}

function Carregando() {
  return <div className="flex h-full items-center justify-center text-sm text-muted">Carregando...</div>;
}

function Metric({ label, value, texto, tone }) {
  return (
    <div className="panel">
      <p className="text-[11px] font-semibold tracking-wider text-muted">{label}</p>
      <strong className={`mt-2 block text-2xl font-bold tracking-tight ${tone}`}>{texto ?? money(value)}</strong>
    </div>
  );
}
