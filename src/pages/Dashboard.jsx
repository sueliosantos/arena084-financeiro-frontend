import { useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, money } from "../api.js";
import Notice from "../components/Notice.jsx";
import PageTitle from "../components/PageTitle.jsx";

const monthNames = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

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
    api
      .categorias.listar()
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

  // Cada mes recalculado so com os itens da categoria escolhida (ou todos).
  const mesesFiltrados = useMemo(
    () =>
      meses.map((item) => {
        const itens = categoriaId ? item.itens.filter((i) => String(i.categoriaId) === String(categoriaId)) : item.itens;
        return { mes: item.mes, nome: monthNames[item.mes - 1], itens, ...totaisDosItens(itens) };
      }),
    [meses, categoriaId]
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

  const itensTabela = useMemo(() => mesesFiltrados.flatMap((m) => m.itens.map((item) => ({ ...item, mesNome: m.nome }))), [mesesFiltrados]);
  const categoriaNome = categorias.find((cat) => String(cat.id) === String(categoriaId))?.nome;
  const periodo = Number(mesInicio) === Number(mesFim) ? monthNames[mesInicio - 1] : `${monthNames[mesInicio - 1]} a ${monthNames[mesFim - 1]}`;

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

      <div className="grid gap-3 md:grid-cols-4">
        <Metric label="Receitas" value={totals.receitas} tone="text-ok" />
        <Metric label="Despesas" value={totals.despesas} tone="text-danger" />
        <Metric label="Pendente" value={totals.pendente} tone="text-warn" />
        <Metric label="Saldo" value={totals.saldo} tone={totals.saldo >= 0 ? "text-ok" : "text-danger"} />
      </div>

      <div className="panel mt-4 h-[430px]">
        {loading ? (
          <div className="flex h-full items-center justify-center text-sm text-muted">Carregando...</div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={mesesFiltrados} margin={{ top: 12, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
              <XAxis dataKey="nome" stroke="#71717a" />
              <YAxis tickFormatter={(value) => `R$ ${value}`} width={80} stroke="#71717a" />
              <Tooltip formatter={(value) => money(value)} cursor={{ fill: "rgba(255,255,255,0.04)" }} contentStyle={{ background: "#111113", border: "1px solid #27272a", borderRadius: 12, color: "#fafafa" }} />
              <Legend />
              <Bar dataKey="receitas" name="Receitas" fill="#34d399" radius={[8, 8, 0, 0]} />
              <Bar dataKey="despesas" name="Despesas" fill="#f87171" radius={[8, 8, 0, 0]} />
              <Bar dataKey="pendente" name="Pendente" fill="#fbbf24" radius={[8, 8, 0, 0]} />
              <Bar dataKey="saldo" name="Saldo" fill="#e4e4e7" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
      <div className="panel mt-4 overflow-x-auto p-0">
        <div className="border-b border-line p-3">
          <h3 className="font-semibold">
            Cadastrados — {periodo}
            {categoriaNome ? ` · ${categoriaNome}` : ""}
          </h3>
        </div>
        <table className="w-full min-w-[820px] border-collapse">
          <thead className="bg-black/20">
            <tr>
              <th className="table-cell">Mês</th>
              <th className="table-cell">Descrição</th>
              <th className="table-cell">Categoria</th>
              <th className="table-cell">Tipo</th>
              <th className="table-cell">Status</th>
              <th className="table-cell">Origem</th>
              <th className="table-cell text-right">Valor</th>
            </tr>
          </thead>
          <tbody>
            {itensTabela.map((item) => (
              <tr key={`${item.mesNome}-${item.origem}-${item.id}-${item.descricao}`}>
                <td className="table-cell">{item.mesNome}</td>
                <td className="table-cell">{item.descricao}</td>
                <td className="table-cell">
                  {item.categoria || "-"}
                  {item.subcategoria && <span className="block text-xs text-muted">{item.subcategoria}</span>}
                </td>
                <td className="table-cell">{item.tipo}</td>
                <td className="table-cell">{item.status}</td>
                <td className="table-cell">{item.origem}</td>
                <td className={`table-cell text-right font-semibold ${item.tipo === "RECEITA" ? "text-ok" : "text-danger"}`}>{money(item.valor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Metric({ label, value, tone }) {
  return (
    <div className="panel">
      <p className="text-[11px] font-semibold tracking-wider text-muted">{label}</p>
      <strong className={`mt-2 block text-2xl font-bold tracking-tight ${tone}`}>{money(value)}</strong>
    </div>
  );
}
