import { ArrowDownCircle, ArrowUpCircle, CheckCircle2, Clock3, Pencil } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api, dateInput, lerValor, money } from "../api.js";
import EditarLancamentoModal, { textoFatura } from "../components/EditarLancamentoModal.jsx";
import Notice from "../components/Notice.jsx";
import PageTitle from "../components/PageTitle.jsx";
import { ThOrdenar, useCelular, useOrdenacao, valorCurto } from "../components/Tabela.jsx";

const monthNames = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

const COLUNAS = {
  data: (item) => new Date(item.data).getTime(),
  descricao: (item) => item.descricao,
  categoria: (item) => item.categoria?.nome,
  origem: (item) => item.origem,
  status: (item) => item.status,
  saldo: (item) => (item.contabiliza !== false ? 0 : 1),
  observacao: (item) => item.observacao,
  valor: (item) => Number(item.valor)
};

const GRUPOS = [
  { tipo: "RECEITA", titulo: "Entradas", icone: ArrowUpCircle, cor: "text-ok", fundo: "bg-emerald-500/10", pago: "Recebido", pendente: "A receber" },
  { tipo: "DESPESA", titulo: "Saídas", icone: ArrowDownCircle, cor: "text-danger", fundo: "bg-red-500/10", pago: "Pago", pendente: "A pagar" }
];

function opcoesAno(anoSelecionado) {
  const atual = new Date().getFullYear();
  const anos = new Set([Number(anoSelecionado)]);
  for (let a = atual - 3; a <= atual + 1; a += 1) anos.add(a);
  return [...anos].sort((a, b) => b - a);
}

export default function MovimentacaoMes({ ano, setAno }) {
  const [mes, setMes] = useState(new Date().getMonth() + 1);
  const [categorias, setCategorias] = useState([]);
  const [items, setItems] = useState([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [updatingId, setUpdatingId] = useState(null);
  const [editingItem, setEditingItem] = useState(null);
  const [statusFiltro, setStatusFiltro] = useState("");
  const celular = useCelular();

  const carregar = async () => {
    setError("");
    const [cats, lancamentos] = await Promise.all([api.categorias.listar(), api.lancamentos.listar(mes, ano)]);
    setCategorias(cats);
    setItems(lancamentos);
  };

  useEffect(() => {
    setSuccess("");
    carregar().catch((err) => setError(err.message));
  }, [mes, ano]);

  const toggleStatus = async (item) => {
    const status = item.status === "PAGO" ? "PENDENTE" : "PAGO";
    setError("");
    setSuccess("");
    setUpdatingId(item.id);

    try {
      if (item.simulado) {
        await api.lancamentos.materializarRecorrente({ recorrenteId: item.recorrenteId, mes, ano, status, observacao: item.observacao });
      } else {
        await api.lancamentos.atualizar(item.id, { status });
      }

      await carregar();
      setSuccess(status === "PAGO" ? "Lançamento marcado como pago." : "Lançamento marcado como pendente.");
    } catch (err) {
      setError(err.message);
    } finally {
      setUpdatingId(null);
    }
  };

  const abrirEdicao = (item) => {
    setError("");
    setSuccess("");
    setEditingItem(item);
  };

  const salvarEdicao = async (dados) => {
    setError("");
    setSuccess("");
    if (!dados.categoriaId) {
      setError("Escolha uma categoria antes de salvar o lançamento.");
      return false;
    }
    if (!String(dados.descricao ?? "").trim()) {
      setError("Informe a descrição do lançamento.");
      return false;
    }
    const valor = lerValor(dados.valor);
    if (!dados.valor || !Number.isFinite(valor) || valor <= 0) {
      setError("Informe um valor maior que zero.");
      return false;
    }
    try {
      const payload = { ...dados, categoriaId: Number(dados.categoriaId), valor };
      if (editingItem.simulado) {
        await api.lancamentos.materializarRecorrente({ recorrenteId: editingItem.recorrenteId, mes, ano, ...payload });
      } else {
        await api.lancamentos.atualizar(editingItem.id, payload);
      }
      await carregar();
      setSuccess("Lançamento atualizado.");
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    }
  };

  const totals = useMemo(
    () =>
      items.reduce(
        (acc, item) => {
          if (item.contabiliza === false) return acc;
          if (item.status === "PAGO" && item.tipo === "RECEITA") acc.receitas += Number(item.valor);
          // Guardar dinheiro (categoria marcada) nao e gasto: vai para "guardado".
          if (item.status === "PAGO" && item.tipo === "DESPESA" && item.guardado) acc.guardado += Number(item.valor);
          if (item.status === "PAGO" && item.tipo === "DESPESA" && !item.guardado) acc.despesas += Number(item.valor);
          if (item.status !== "PAGO" && item.tipo === "DESPESA") acc.pendente += Number(item.valor);
          acc.saldo = acc.receitas - acc.despesas;
          return acc;
        },
        { receitas: 0, despesas: 0, guardado: 0, pendente: 0, saldo: 0 }
      ),
    [items]
  );

  const sortedItems = useMemo(
    () =>
      items
        .filter((item) => !statusFiltro || (statusFiltro === "PAGO" ? item.status === "PAGO" : item.status !== "PAGO"))
        .sort((a, b) => (a.status === "PAGO" ? 0 : 1) - (b.status === "PAGO" ? 0 : 1)),
    [items, statusFiltro]
  );

  const { ordenados, ordem, alternar } = useOrdenacao(sortedItems, COLUNAS);
  const totalColunas = celular ? 4 : 9;

  return (
    <section>
      <PageTitle
        title="Movimentação Mês"
        actions={
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <select className="field col-span-2 sm:col-auto sm:w-44" value={statusFiltro} onChange={(event) => setStatusFiltro(event.target.value)}>
              <option value="">Pagos e pendentes</option>
              <option value="PAGO">Pagos</option>
              <option value="PENDENTE">Pendentes</option>
            </select>
            <select className="field sm:w-40" value={mes} onChange={(event) => setMes(event.target.value)}>
              {monthNames.map((name, index) => (
                <option key={name} value={index + 1}>
                  {name}
                </option>
              ))}
            </select>
            <select className="field sm:w-28" value={Number(ano)} onChange={(event) => setAno(Number(event.target.value))}>
              {opcoesAno(ano).map((opcao) => (
                <option key={opcao} value={opcao}>
                  {opcao}
                </option>
              ))}
            </select>
          </div>
        }
      />
      <Notice error={error} success={success} />

      <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Metric label="Receitas confirmadas" value={totals.receitas} tone="text-ok" />
        <Metric label="Despesas confirmadas" value={totals.despesas} tone="text-danger" />
        <Metric label="Guardado" value={totals.guardado} tone="text-sky-400" />
        <Metric label="Pendente" value={totals.pendente} tone="text-warn" />
        <Metric label="Sobrou no mês" value={totals.saldo} tone={totals.saldo >= 0 ? "text-ok" : "text-danger"} />
      </div>

      <div className="panel mt-4 overflow-x-auto !p-0">
        <table className="tabela-celular w-full border-collapse md:min-w-[960px]">
          <thead className="bg-black/20">
            <tr>
              <ThOrdenar coluna="data" ordem={ordem} onOrdenar={alternar}>Data</ThOrdenar>
              <ThOrdenar coluna="descricao" ordem={ordem} onOrdenar={alternar}>{celular ? "Nome" : "Descrição"}</ThOrdenar>
              {!celular && (
                <>
                  <ThOrdenar coluna="categoria" ordem={ordem} onOrdenar={alternar}>Categoria</ThOrdenar>
                  <ThOrdenar coluna="origem" ordem={ordem} onOrdenar={alternar}>Origem</ThOrdenar>
                  <ThOrdenar coluna="status" ordem={ordem} onOrdenar={alternar}>Status</ThOrdenar>
                  <ThOrdenar coluna="saldo" ordem={ordem} onOrdenar={alternar}>No saldo</ThOrdenar>
                  <ThOrdenar coluna="observacao" ordem={ordem} onOrdenar={alternar}>Obs</ThOrdenar>
                </>
              )}
              <ThOrdenar coluna="valor" ordem={ordem} onOrdenar={alternar} className="!text-right">Valor</ThOrdenar>
              <th className="table-cell !text-right">Ação</th>
            </tr>
          </thead>
          {GRUPOS.map((grupo) => {
            const itens = ordenados.filter((item) => item.tipo === grupo.tipo);
            return (
              <tbody key={grupo.tipo}>
                <CabecalhoGrupo grupo={grupo} itens={itens} colunas={totalColunas} />
                {itens.map((item) => (
                  <Linha key={item.id} item={item} celular={celular} ocupado={updatingId === item.id} onEditar={abrirEdicao} onStatus={toggleStatus} />
                ))}
                {!itens.length && (
                  <tr>
                    <td className="table-cell text-muted" colSpan={totalColunas}>
                      Nenhum lançamento.
                    </td>
                  </tr>
                )}
              </tbody>
            );
          })}
        </table>
      </div>

      {editingItem && (
        <EditarLancamentoModal item={editingItem} categorias={categorias} onSalvar={salvarEdicao} onFechar={() => setEditingItem(null)} />
      )}
    </section>
  );
}

// Divisoria de Entradas/Saidas: os valores batem com os cards do topo; o que nao desconta aparece a parte.
function CabecalhoGrupo({ grupo, itens, colunas }) {
  const Icone = grupo.icone;
  const somar = (lista) => lista.reduce((total, item) => total + Number(item.valor), 0);
  const noSaldo = itens.filter((item) => item.contabiliza !== false);
  const pago = somar(noSaldo.filter((item) => item.status === "PAGO" && !item.guardado));
  const guardado = somar(noSaldo.filter((item) => item.status === "PAGO" && item.guardado));
  const pendente = somar(noSaldo.filter((item) => item.status !== "PAGO"));
  const fora = somar(itens.filter((item) => item.contabiliza === false));

  return (
    <tr className={grupo.fundo}>
      <th className="table-cell" colSpan={colunas} scope="colgroup">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <span className={`flex items-center gap-2 text-sm font-bold tracking-wider ${grupo.cor}`}>
            <Icone size={16} />
            {grupo.titulo}
            <span className="text-xs font-normal text-muted">({itens.length})</span>
          </span>
          <span className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-normal text-muted">
            <span>
              {grupo.pago} <strong className={grupo.cor}>{money(pago)}</strong>
            </span>
            {pendente > 0 && (
              <span>
                {grupo.pendente} <strong className="text-warn">{money(pendente)}</strong>
              </span>
            )}
            {guardado > 0 && (
              <span>
                Guardado <strong className="text-sky-400">{money(guardado)}</strong>
              </span>
            )}
            {fora > 0 && (
              <span>
                Não desconta <strong className="text-ink">{money(fora)}</strong>
              </span>
            )}
          </span>
        </div>
      </th>
    </tr>
  );
}

function Linha({ item, celular, ocupado, onEditar, onStatus }) {
  const pago = item.status === "PAGO";
  return (
    <tr>
      <td className="table-cell whitespace-nowrap">{celular ? formatarData(item.data).slice(0, 5) : formatarData(item.data)}</td>
      <td className="table-cell [overflow-wrap:anywhere]">{item.descricao}</td>
      {!celular && (
        <>
          <td className="table-cell">
            {item.categoria?.nome}
            {item.subcategoria && <span className="block text-xs text-muted">{item.subcategoria.nome}</span>}
            {textoFatura(item) && <span className="block text-xs text-sky-300">{textoFatura(item)}</span>}
          </td>
          <td className="table-cell">{item.origem}</td>
          <td className="table-cell !text-center">
            <span title={pago ? "Pago" : "Pendente"} aria-label={pago ? "Pago" : "Pendente"}>
              {pago ? "✅" : "⚠️"}
            </span>
          </td>
          <td className="table-cell">{item.contabiliza === false ? "Não" : "Sim"}</td>
          <td className="table-cell text-muted">{item.observacao || "-"}</td>
        </>
      )}
      <td className={`table-cell whitespace-nowrap !text-right font-semibold ${item.tipo === "RECEITA" ? "text-ok" : "text-danger"}`}>{celular ? valorCurto(item.valor) : money(item.valor)}</td>
      <td className="table-cell text-right">
        <div className="flex justify-end gap-1 md:gap-2">
          <button className="btn-secondary !h-8 !w-8 shrink-0 !p-0" type="button" onClick={() => onEditar(item)} disabled={ocupado} title="Editar lançamento" aria-label="Editar lançamento">
            <Pencil size={14} />
          </button>
          <button
            className={`${pago ? "btn-secondary" : "btn"} !h-8 shrink-0 ${celular ? "!w-8 !p-0" : "!px-2"}`}
            type="button"
            onClick={() => onStatus(item)}
            disabled={ocupado}
            title={pago ? "Marcar como pendente" : "Marcar como pago"}
            aria-label={pago ? "Marcar como pendente" : "Marcar como pago"}
          >
            {pago ? <Clock3 size={14} /> : <CheckCircle2 size={14} />}
            {!celular && (pago ? "Pendente" : "Pagar")}
          </button>
        </div>
      </td>
    </tr>
  );
}

function Metric({ label, value, tone }) {
  return (
    <div className="panel">
      <p className="text-[11px] font-semibold tracking-wider text-muted">{label}</p>
      <strong className={`mt-2 block text-xl font-bold tracking-tight ${tone}`}>{money(value)}</strong>
    </div>
  );
}

function formatarData(data) {
  const [ano, mes, dia] = dateInput(data).split("-");
  return `${dia}/${mes}/${ano}`;
}
