import { FileDown, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api, dateBR, dateInput, lerValor, money, valorDigitado } from "../api.js";
import Notice from "../components/Notice.jsx";
import PageTitle from "../components/PageTitle.jsx";
import ContaRealAtivos from "./ContaRealAtivos.jsx";

const TODOS = "TODOS";

const formVazio = () => ({
  data: dateInput(new Date()),
  ativo: "",
  quantidade: "",
  valorCompra: "",
  valorVenda: "",
  tipo: "FII",
  observacao: ""
});

const formDaVenda = (venda) => ({
  data: dateInput(venda.data),
  ativo: venda.ativo,
  quantidade: String(Number(venda.quantidade)),
  valorCompra: String(Number(venda.valorCompra)),
  valorVenda: String(Number(venda.valorVenda)),
  tipo: venda.tipo,
  observacao: venda.observacao || ""
});

// Totais e lucro nao sao gravados: sempre quantidade x preco.
const calcular = (venda) => {
  const quantidade = Number(venda.quantidade) || 0;
  const totalCompra = quantidade * (Number(venda.valorCompra) || 0);
  const totalVenda = quantidade * (Number(venda.valorVenda) || 0);
  return { totalCompra, totalVenda, resultado: totalVenda - totalCompra };
};

// Lucro/prejuizo em % sobre o valor de compra: "+3,70%" / "-1,25%".
const percentual = (resultado, compra) => {
  if (!compra) return "";
  const pct = (resultado / compra) * 100;
  const texto = Math.abs(pct).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${pct > 0 ? "+" : pct < 0 ? "-" : ""}${texto}%`;
};

const normalizar = (texto) =>
  String(texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toUpperCase();

// Decimal do Prisma chega como string.
const numero = (valor) => Number(valor || 0);

const tonResultado = (valor) => (valor > 0 ? "text-ok" : valor < 0 ? "text-danger" : "text-muted");

export default function VendasAtivos({ ano }) {
  const [vendas, setVendas] = useState([]);
  const [anoFiltro, setAnoFiltro] = useState(TODOS);
  const [tipo, setTipo] = useState("");
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState("");
  const [editando, setEditando] = useState(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [ocupado, setOcupado] = useState(false);
  // "vendas" = lista de vendas; "conta" = conta real (somatório por ativo + dividendos).
  const [aba, setAba] = useState("vendas");
  const [linhasConta, setLinhasConta] = useState([]);

  const carregar = async () => setVendas(await api.vendasAtivos.listar());

  useEffect(() => {
    carregar().catch((err) => setError(err.message));
  }, []);

  const anos = useMemo(() => {
    const lista = new Set(vendas.map((v) => new Date(v.data).getUTCFullYear()));
    lista.add(Number(ano));
    return [...lista].sort((a, b) => b - a);
  }, [vendas, ano]);

  const tipos = useMemo(() => [...new Set(vendas.map((v) => v.tipo))].sort(), [vendas]);
  // Ativos ja usados (autocomplete da venda), com o tipo da venda mais recente de cada um.
  const ativosUsados = useMemo(() => {
    const mapa = new Map();
    for (const v of [...vendas].sort((a, b) => new Date(b.data) - new Date(a.data))) {
      const nome = normalizar(v.ativo);
      if (nome && !mapa.has(nome)) mapa.set(nome, { ativo: nome, tipo: v.tipo, vendas: 0 });
      if (nome) mapa.get(nome).vendas += 1;
    }
    return [...mapa.values()].sort((a, b) => a.ativo.localeCompare(b.ativo, "pt-BR"));
  }, [vendas]);

  const filtradas = useMemo(() => {
    const termo = normalizar(busca);
    return vendas.filter(
      (v) =>
        (anoFiltro === TODOS || new Date(v.data).getUTCFullYear() === Number(anoFiltro)) &&
        (!tipo || v.tipo === tipo) &&
        (!termo || normalizar(v.ativo).includes(termo))
    );
  }, [vendas, anoFiltro, tipo, busca]);

  // Ordena so a exibicao da tabela; os totais continuam sobre "filtradas".
  const exibidas = useMemo(() => {
    if (!ordem) return filtradas;
    const sinal = ordem === "ganho" ? -1 : 1;
    return [...filtradas].sort((a, b) => sinal * (calcular(a).resultado - calcular(b).resultado));
  }, [filtradas, ordem]);

  const totais = useMemo(
    () =>
      filtradas.reduce(
        (acc, v) => {
          const { totalCompra, totalVenda, resultado } = calcular(v);
          acc.compra += totalCompra;
          acc.venda += totalVenda;
          acc.resultado += resultado;
          if (resultado > 0) acc.lucros += resultado;
          if (resultado < 0) acc.prejuizos += resultado;
          return acc;
        },
        { compra: 0, venda: 0, resultado: 0, lucros: 0, prejuizos: 0 }
      ),
    [filtradas]
  );

  const avisar = (fn) => async (...args) => {
    setError("");
    setSuccess("");
    try {
      return await fn(...args);
    } catch (err) {
      setError(err.message);
      return false;
    }
  };

  const salvar = avisar(async (dados) => {
    const payload = {
      ...dados,
      quantidade: lerValor(dados.quantidade),
      valorCompra: lerValor(dados.valorCompra),
      valorVenda: lerValor(dados.valorVenda)
    };
    if (editando.id) await api.vendasAtivos.atualizar(editando.id, payload);
    else await api.vendasAtivos.criar(payload);
    await carregar();
    setSuccess(editando.id ? "Venda atualizada." : "Venda cadastrada.");
    return true;
  });

  const remover = avisar(async (venda) => {
    if (!window.confirm(`Excluir a venda de ${venda.ativo} em ${dateBR(venda.data)}?`)) return;
    await api.vendasAtivos.remover(venda.id);
    await carregar();
    setSuccess("Venda excluída.");
  });

  const exportar = avisar(async () => {
    setOcupado(true);
    try {
      const XLSX = await import("xlsx");
      if (aba === "conta") {
        exportarConta(XLSX, linhasConta);
        return;
      }
      const cabecalho = ["DATA", "ATIVO", "QTD", "VALOR COMPRA", "VALOR VENDA", "TOTAL COMPRA", "TOTAL VENDA", "TIPO", "LUCRO/PREJUIZO", "OBS"];
      const linhas = filtradas.map((v) => {
        const { totalCompra, totalVenda, resultado } = calcular(v);
        const d = new Date(v.data);
        return [
          new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
          v.ativo,
          numero(v.quantidade),
          numero(v.valorCompra),
          numero(v.valorVenda),
          totalCompra,
          totalVenda,
          v.tipo,
          resultado,
          v.observacao || ""
        ];
      });
      linhas.push([null, "TOTAL", null, null, null, totais.compra, totais.venda, null, totais.resultado, null]);
      const ws = XLSX.utils.aoa_to_sheet([cabecalho, ...linhas], { cellDates: true, dateNF: "dd/mm/yyyy" });
      ws["!cols"] = [12, 12, 8, 14, 14, 14, 14, 10, 16, 24].map((wch) => ({ wch }));
      const range = XLSX.utils.decode_range(ws["!ref"]);
      for (let r = 1; r <= range.e.r; r += 1) {
        for (const c of [3, 4, 5, 6, 8]) {
          const cell = ws[XLSX.utils.encode_cell({ r, c })];
          if (cell && cell.t === "n") cell.z = "#,##0.00";
        }
      }
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, anoFiltro === TODOS ? "VENDAS" : anoFiltro);
      XLSX.writeFile(wb, `VENDAS ATIVOS ${anoFiltro}.xlsx`);
    } finally {
      setOcupado(false);
    }
  });

  return (
    <section className="space-y-5">
      <PageTitle
        title="Vendas de ativos"
        actions={
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <button
              className="btn-secondary"
              type="button"
              disabled={ocupado || (aba === "conta" ? !linhasConta.length : !filtradas.length)}
              onClick={exportar}
            >
              <FileDown size={16} />
              Exportar<span className="hidden sm:inline"> Excel</span>
            </button>
            <button className="btn" type="button" onClick={() => setEditando({})}>
              <Plus size={16} />
              Nova<span className="hidden sm:inline"> venda</span>
            </button>
          </div>
        }
      />

      <div className="sem-scrollbar flex gap-1 overflow-x-auto rounded-2xl border border-white/[0.08] bg-white/[0.03] p-1 sm:w-fit">
        {[
          ["vendas", "Vendas"],
          ["agrupado", "Agrupado"],
          ["conta", "Conta real"]
        ].map(([valor, rotulo]) => (
          <button
            key={valor}
            type="button"
            onClick={() => setAba(valor)}
            className={`h-9 flex-1 shrink-0 rounded-xl px-5 text-xs font-semibold transition sm:flex-none ${
              aba === valor ? "bg-white text-zinc-950" : "text-muted hover:bg-white/[0.06] hover:text-ink"
            }`}
          >
            {rotulo}
          </button>
        ))}
      </div>

      {aba === "conta" ? (
        <>
          <Notice error={error} success={success} />
          <ContaRealAtivos vendas={vendas} tipos={tipos} onErro={setError} onLinhas={setLinhasConta} />
        </>
      ) : (
      <>
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="sem-scrollbar flex gap-1 overflow-x-auto rounded-2xl border border-white/[0.08] bg-white/[0.03] p-1">
          {[TODOS, ...anos.map(String)].map((opcao) => (
            <button
              key={opcao}
              type="button"
              onClick={() => setAnoFiltro(opcao)}
              className={`h-8 shrink-0 rounded-xl px-3.5 text-xs font-semibold transition ${
                anoFiltro === opcao ? "bg-white text-zinc-950" : "text-muted hover:bg-white/[0.06] hover:text-ink"
              }`}
            >
              {opcao}
            </button>
          ))}
        </div>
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
            ["perda", "Maior perda", "accent-red-400"],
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

      <Notice error={error} success={success} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Cartao label="Total comprado" valor={totais.compra} />
        <Cartao label="Total vendido" valor={totais.venda} />
        <Cartao label="Lucros" valor={totais.lucros} tom="text-ok" />
        <Cartao label="Prejuízos" valor={totais.prejuizos} tom="text-danger" />
      </div>

      <div className="panel relative overflow-hidden">
        <div className={`pointer-events-none absolute inset-x-0 top-0 h-px ${totais.resultado >= 0 ? "bg-emerald-400/60" : "bg-red-400/60"}`} />
        <p className="text-[11px] font-semibold tracking-wider text-muted">
          Resultado líquido {anoFiltro === TODOS ? "(todos os anos)" : anoFiltro} · {filtradas.length} venda(s)
        </p>
        <strong className={`mt-2 block text-4xl font-extrabold tracking-tight ${tonResultado(totais.resultado)}`}>{money(totais.resultado)}
          <span className="ml-3 text-xl font-bold">{percentual(totais.resultado, totais.compra)}</span>
        </strong>
      </div>

      {aba === "agrupado" ? (
        <VendasAgrupadas vendas={filtradas} />
      ) : (
      <div className="panel overflow-x-auto p-0">
        <table className="w-full min-w-[620px] border-collapse md:min-w-[980px]">
          <thead>
            <tr>
              <th className="table-cell">Data</th>
              <th className="table-cell">Ativo</th>
              <th className="table-cell text-right">Qtd</th>
              <th className="table-cell text-right">Valor compra</th>
              <th className="table-cell text-right">Valor venda</th>
              <th className="table-cell text-right max-md:hidden">Total compra</th>
              <th className="table-cell text-right max-md:hidden">Total venda</th>
              <th className="table-cell max-md:hidden">Tipo</th>
              <th className="table-cell text-right">Lucro/Prejuízo</th>
              <th className="table-cell max-md:hidden">Obs</th>
              <th className="table-cell w-24" aria-label="Ações" />
            </tr>
          </thead>
          <tbody>
            {exibidas.map((v) => {
              const { totalCompra, totalVenda, resultado } = calcular(v);
              return (
                <tr key={v.id}>
                  <td className="table-cell text-muted">{dateBR(v.data)}</td>
                  <td className="table-cell font-semibold">{v.ativo}</td>
                  <td className="table-cell text-right">{numero(v.quantidade).toLocaleString("pt-BR")}</td>
                  <td className="table-cell text-right">{money(v.valorCompra)}</td>
                  <td className="table-cell text-right">{money(v.valorVenda)}</td>
                  <td className="table-cell text-right text-muted max-md:hidden">{money(totalCompra)}</td>
                  <td className="table-cell text-right text-muted max-md:hidden">{money(totalVenda)}</td>
                  <td className="table-cell max-md:hidden">
                    <span className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[11px] font-semibold">{v.tipo}</span>
                  </td>
                  <td className={`table-cell text-right font-semibold ${tonResultado(resultado)}`}>
                    {money(resultado)} <span className="ml-1 text-xs font-medium">{percentual(resultado, totalCompra)}</span>
                  </td>
                  <td className="table-cell text-muted max-md:hidden">{v.observacao || "-"}</td>
                  <td className="table-cell">
                    <div className="flex justify-end gap-1">
                      <button className="btn-secondary h-8 w-8 p-0" type="button" onClick={() => setEditando(v)} title="Editar venda" aria-label="Editar venda">
                        <Pencil size={14} />
                      </button>
                      <button className="btn-danger h-8 w-8 p-0" type="button" onClick={() => remover(v)} title="Excluir venda" aria-label="Excluir venda">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {!filtradas.length && (
              <tr>
                <td className="table-cell py-10 text-center text-muted" colSpan={11}>
                  Nenhuma venda no filtro. Use "Nova venda".
                </td>
              </tr>
            )}
          </tbody>
          {filtradas.length > 0 && (
            <tfoot>
              <tr className="font-semibold">
                <td className="table-cell" colSpan={5}>
                  Total
                </td>
                <td className="table-cell text-right max-md:hidden">{money(totais.compra)}</td>
                <td className="table-cell text-right max-md:hidden">{money(totais.venda)}</td>
                <td className="table-cell max-md:hidden" />
                <td className={`table-cell text-right ${tonResultado(totais.resultado)}`}>
                  {money(totais.resultado)} <span className="ml-1 text-xs font-medium">{percentual(totais.resultado, totais.compra)}</span>
                </td>
                <td className="table-cell max-md:hidden" />
                <td className="table-cell" />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      )}
      </>
      )}

      {editando && <VendaModal venda={editando} tipos={tipos} ativos={ativosUsados} onSalvar={salvar} onFechar={() => setEditando(null)} />}
    </section>
  );
}

// Nome do grupo por tipo: AÇÃO -> Ações, FII -> FIIs, ETF -> ETFs.
// Preco medio = total / quantidade (todas as vendas do ativo no filtro).
const precoMedio = (total, quantidade) => (quantidade ? total / quantidade : 0);
const ORDEM_TIPOS = ["AÇÃO", "FII", "ETF"];
const nomeDoTipo = (tipo) => ({ "AÇÃO": "Ações", ACAO: "Ações", FII: "FIIs", ETF: "ETFs" })[tipo] || tipo;

// Aba "Agrupado": um bloco por tipo de ativo e, dentro, uma linha por ativo com os totais (respeita os filtros).
function VendasAgrupadas({ vendas }) {
  const grupos = useMemo(() => {
    const porTipo = new Map();
    for (const v of vendas) {
      const { totalCompra, totalVenda, resultado } = calcular(v);
      const tipo = v.tipo || "OUTROS";
      const g = porTipo.get(tipo) || { tipo, ativos: new Map(), compra: 0, venda: 0, resultado: 0 };
      const ativo = normalizar(v.ativo);
      const a = g.ativos.get(ativo) || { ativo, vendas: 0, quantidade: 0, compra: 0, venda: 0, resultado: 0 };
      a.vendas += 1;
      a.quantidade += numero(v.quantidade);
      a.compra += totalCompra;
      a.venda += totalVenda;
      a.resultado += resultado;
      g.ativos.set(ativo, a);
      g.compra += totalCompra;
      g.venda += totalVenda;
      g.resultado += resultado;
      porTipo.set(tipo, g);
    }
    const posicao = (t) => (ORDEM_TIPOS.indexOf(t) === -1 ? 99 : ORDEM_TIPOS.indexOf(t));
    return [...porTipo.values()]
      .sort((a, b) => posicao(a.tipo) - posicao(b.tipo) || a.tipo.localeCompare(b.tipo, "pt-BR"))
      .map((g) => ({ ...g, ativos: [...g.ativos.values()].sort((a, b) => a.ativo.localeCompare(b.ativo, "pt-BR")) }));
  }, [vendas]);

  if (!grupos.length) return <div className="panel text-sm text-muted">Nenhuma venda encontrada.</div>;

  return (
    <div className="space-y-6">
      {grupos.map((g) => (
        <div key={g.tipo} className="panel overflow-hidden p-0">
          {/* Cabecalho do grupo em destaque: faixa colorida pelo resultado do tipo. */}
          <div
            className={`flex flex-wrap items-center justify-between gap-3 border-b border-l-4 px-4 py-4 sm:px-5 ${
              g.resultado >= 0 ? "border-b-emerald-400/30 border-l-emerald-400 bg-emerald-400/[0.08]" : "border-b-red-400/30 border-l-red-400 bg-red-400/[0.08]"
            }`}
          >
            <div>
              <h2 className="text-xl font-extrabold tracking-tight sm:text-2xl">{nomeDoTipo(g.tipo)}</h2>
              <p className="text-xs font-medium text-muted">
                {g.ativos.length} ativo(s) · {money(g.compra)} → {money(g.venda)}
              </p>
            </div>
            <strong className={`text-right text-xl font-extrabold tracking-tight sm:text-2xl ${tonResultado(g.resultado)}`}>
              {money(g.resultado)} <span className="ml-1 text-sm font-bold">{percentual(g.resultado, g.compra)}</span>
            </strong>
          </div>
          {/* Celular enxuto: so ticker, preco medio (compra -> venda) e total lucro/prejuizo. */}
          <div className="md:hidden">
            <div className="grid grid-cols-[1fr_auto_auto] gap-x-3 border-b border-white/[0.06] px-4 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted">
              <span>Ativo</span>
              <span className="text-right">Preço médio</span>
              <span className="min-w-[96px] text-right">Lucro/prejuízo</span>
            </div>
            <ul className="divide-y divide-white/[0.06]">
              {g.ativos.map((a) => (
                <li key={a.ativo} className="grid grid-cols-[1fr_auto_auto] items-center gap-x-3 px-4 py-2.5 text-sm">
                  <span className="font-semibold">{a.ativo}</span>
                  <span className="text-right text-xs text-muted">
                    {money(precoMedio(a.compra, a.quantidade))}
                    <br />→ {money(precoMedio(a.venda, a.quantidade))}
                  </span>
                  <span className={`min-w-[96px] text-right font-semibold ${tonResultado(a.resultado)}`}>
                    {money(a.resultado)}
                    <span className="block text-[11px] font-medium">{percentual(a.resultado, a.compra)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <table className="hidden w-full border-collapse md:table">
            <thead>
              <tr>
                <th className="table-cell">Ativo</th>
                <th className="table-cell text-right">Vendas</th>
                <th className="table-cell text-right">Qtd</th>
                <th className="table-cell text-right" title="Total compra ÷ quantidade">Preço médio compra</th>
                <th className="table-cell text-right" title="Total venda ÷ quantidade">Preço médio venda</th>
                <th className="table-cell text-right">Total compra</th>
                <th className="table-cell text-right">Total venda</th>
                <th className="table-cell text-right">Total lucro/prejuízo</th>
              </tr>
            </thead>
            <tbody>
              {g.ativos.map((a) => (
                <tr key={a.ativo}>
                  <td className="table-cell font-semibold">{a.ativo}</td>
                  <td className="table-cell text-right text-muted">{a.vendas}</td>
                  <td className="table-cell text-right text-muted">{a.quantidade.toLocaleString("pt-BR")}</td>
                  <td className="table-cell text-right">{money(precoMedio(a.compra, a.quantidade))}</td>
                  <td className="table-cell text-right">{money(precoMedio(a.venda, a.quantidade))}</td>
                  <td className="table-cell text-right text-muted">{money(a.compra)}</td>
                  <td className="table-cell text-right text-muted">{money(a.venda)}</td>
                  <td className={`table-cell text-right font-semibold ${tonResultado(a.resultado)}`}>
                    {money(a.resultado)} <span className="ml-1 text-xs font-medium">{percentual(a.resultado, a.compra)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td className="table-cell" colSpan={5}>
                  Total {nomeDoTipo(g.tipo)}
                </td>
                <td className="table-cell text-right">{money(g.compra)}</td>
                <td className="table-cell text-right">{money(g.venda)}</td>
                <td className={`table-cell text-right ${tonResultado(g.resultado)}`}>
                  {money(g.resultado)} <span className="ml-1 text-xs font-medium">{percentual(g.resultado, g.compra)}</span>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      ))}
    </div>
  );
}

function Cartao({ label, valor, tom = "text-ink" }) {
  return (
    <div className="panel">
      <p className="text-[11px] font-semibold tracking-wider text-muted">{label}</p>
      <strong className={`mt-2 block text-xl font-bold tracking-tight ${tom}`}>{money(valor)}</strong>
    </div>
  );
}

// Ativo com autocomplete: digita "HG" e aparecem os ja usados (escolher preenche o tipo).
// Ativo novo: e so digitar; ele passa a existir ao salvar a venda. Sempre em maiusculas, sem espacos.
function CampoAtivo({ valor, ativos, onChange, onEscolher }) {
  const [aberto, setAberto] = useState(false);
  const [marcado, setMarcado] = useState(0);
  const busca = normalizar(valor);
  const opcoes = busca
    ? ativos
        .filter((a) => a.ativo.includes(busca) && a.ativo !== busca)
        .sort((a, b) => Number(b.ativo.startsWith(busca)) - Number(a.ativo.startsWith(busca)))
        .slice(0, 6)
    : [];
  const existe = ativos.some((a) => a.ativo === busca);
  const mostrar = aberto && opcoes.length > 0;
  const escolher = (a) => {
    onEscolher(a);
    setAberto(false);
  };
  return (
    <div className="relative">
      <input
        className="field"
        placeholder="Ativo (ex. HGLG11)"
        value={valor}
        autoComplete="off"
        required
        onChange={(event) => {
          onChange(event.target.value.toUpperCase().replace(/\s+/g, ""));
          setAberto(true);
          setMarcado(0);
        }}
        onFocus={() => setAberto(true)}
        onBlur={() => setTimeout(() => setAberto(false), 150)}
        onKeyDown={(event) => {
          if (!mostrar) return;
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setMarcado((m) => Math.min(m + 1, opcoes.length - 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setMarcado((m) => Math.max(m - 1, 0));
          } else if (event.key === "Enter") {
            event.preventDefault();
            escolher(opcoes[marcado]);
          } else if (event.key === "Escape") setAberto(false);
        }}
      />
      {mostrar && (
        <ul className="absolute left-0 right-0 z-30 mt-1 max-h-56 overflow-y-auto rounded-lg border border-line bg-panel shadow-lg">
          {opcoes.map((a, i) => (
            <li key={a.ativo}>
              <button
                type="button"
                className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm ${i === marcado ? "bg-white/10" : "hover:bg-white/5"}`}
                onMouseDown={(event) => {
                  event.preventDefault();
                  escolher(a);
                }}
              >
                <span className="font-semibold">{a.ativo}</span>
                <span className="text-xs text-muted">
                  {a.tipo} · {a.vendas} venda(s)
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {busca && !mostrar && (
        <p className="mt-1 text-[11px] text-muted">{existe ? "Ativo já cadastrado." : "Ativo novo: entra na lista ao salvar."}</p>
      )}
    </div>
  );
}

function VendaModal({ venda, tipos, ativos = [], onSalvar, onFechar }) {
  const [valores, setValores] = useState(() => (venda.id ? formDaVenda(venda) : formVazio()));
  const set = (campo) => (event) => setValores({ ...valores, [campo]: event.target.value });
  const setNumero = (campo) => (event) => setValores({ ...valores, [campo]: valorDigitado(event.target.value) });
  // null = mostra o select; string = digitando um tipo novo.
  const [novoTipo, setNovoTipo] = useState(null);
  const confirmarNovoTipo = () => {
    const tipoLimpo = String(novoTipo || "").trim().toUpperCase();
    if (tipoLimpo) setValores({ ...valores, tipo: tipoLimpo });
    setNovoTipo(null);
  };
  const previa = calcular({
    quantidade: lerValor(valores.quantidade),
    valorCompra: lerValor(valores.valorCompra),
    valorVenda: lerValor(valores.valorVenda)
  });

  const submit = async (event) => {
    event.preventDefault();
    if (await onSalvar({ ...valores, ativo: normalizar(valores.ativo).replace(/\s+/g, "") })) onFechar();
  };

  return (
    <div className="overlay" onClick={onFechar}>
      <form className="panel max-h-full w-full max-w-lg space-y-3 overflow-y-auto" onSubmit={submit} onClick={(event) => event.stopPropagation()}>
        <div className="flex items-start justify-between gap-4">
          <h2 className="text-lg font-semibold">{venda.id ? "Editar venda" : "Nova venda"}</h2>
          <button className="btn-secondary h-8 w-8 shrink-0 p-0" type="button" onClick={onFechar} title="Fechar" aria-label="Fechar">
            <X size={16} />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <input className="field" type="date" value={valores.data} onChange={set("data")} required />
          <CampoAtivo
            valor={valores.ativo}
            ativos={ativos}
            onChange={(texto) => setValores({ ...valores, ativo: texto })}
            onEscolher={(a) => setValores({ ...valores, ativo: a.ativo, tipo: a.tipo || valores.tipo })}
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          {novoTipo === null ? (
            <div className="flex gap-2">
              <select className="field min-w-0 flex-1" value={valores.tipo} onChange={set("tipo")} required>
                {[...new Set(["FII", "AÇÃO", "ETF", ...tipos, valores.tipo])].map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <button className="btn-secondary h-10 w-10 shrink-0 p-0" type="button" onClick={() => setNovoTipo("")} title="Adicionar novo tipo" aria-label="Adicionar novo tipo">
                <Plus size={16} />
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <input
                className="field min-w-0 flex-1"
                placeholder="Novo tipo (ex. BDR)"
                value={novoTipo}
                onChange={(event) => setNovoTipo(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    confirmarNovoTipo();
                  } else if (event.key === "Escape") {
                    event.stopPropagation();
                    setNovoTipo(null);
                  }
                }}
                autoFocus
              />
              <button className="btn-secondary h-10 w-10 shrink-0 p-0" type="button" onClick={confirmarNovoTipo} title="Usar este tipo" aria-label="Usar este tipo">
                <Save size={16} />
              </button>
              <button className="btn-secondary h-10 w-10 shrink-0 p-0" type="button" onClick={() => setNovoTipo(null)} title="Cancelar" aria-label="Cancelar">
                <X size={16} />
              </button>
            </div>
          )}
          <input className="field" inputMode="decimal" placeholder="Quantidade" value={valores.quantidade} onChange={setNumero("quantidade")} required />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <input className="field" inputMode="decimal" placeholder="Valor compra (unit.)" value={valores.valorCompra} onChange={setNumero("valorCompra")} required />
          <input className="field" inputMode="decimal" placeholder="Valor venda (unit.)" value={valores.valorVenda} onChange={setNumero("valorVenda")} required />
        </div>
        <input className="field" placeholder="Observação" value={valores.observacao} onChange={set("observacao")} />
        <div className="grid grid-cols-3 gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3 text-sm">
          <div>
            <p className="text-[11px] text-muted">Total compra</p>
            <strong>{money(previa.totalCompra)}</strong>
          </div>
          <div>
            <p className="text-[11px] text-muted">Total venda</p>
            <strong>{money(previa.totalVenda)}</strong>
          </div>
          <div>
            <p className="text-[11px] text-muted">Resultado</p>
            <strong className={tonResultado(previa.resultado)}>
              {money(previa.resultado)} <span className="text-xs font-medium">{percentual(previa.resultado, previa.totalCompra)}</span>
            </strong>
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" type="button" onClick={onFechar}>
            Cancelar
          </button>
          <button className="btn" type="submit">
            <Save size={16} />
            Salvar
          </button>
        </div>
      </form>
    </div>
  );
}

// Conta real: uma linha por ativo, com dividendos e total real.
function exportarConta(XLSX, linhas) {
  const cabecalho = ["ATIVO", "TIPO", "VENDAS", "TOTAL COMPRA", "TOTAL VENDA", "PERDA/GANHO", "DIVIDENDOS", "TOTAL REAL"];
  const corpo = linhas.map((l) => [l.ativo, l.tipo, l.vendas, l.compra, l.venda, l.resultado, l.dividendo, l.real]);
  const soma = (campo) => linhas.reduce((t, l) => t + l[campo], 0);
  corpo.push(["TOTAL", null, null, soma("compra"), soma("venda"), soma("resultado"), soma("dividendo"), soma("real")]);
  const ws = XLSX.utils.aoa_to_sheet([cabecalho, ...corpo]);
  ws["!cols"] = [12, 10, 8, 14, 14, 14, 14, 14].map((wch) => ({ wch }));
  const range = XLSX.utils.decode_range(ws["!ref"]);
  for (let r = 1; r <= range.e.r; r += 1) {
    for (let c = 3; c <= 7; c += 1) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (cell && cell.t === "n") cell.z = "#,##0.00";
    }
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "CONTA REAL");
  XLSX.writeFile(wb, "CONTA REAL ATIVOS.xlsx");
}
