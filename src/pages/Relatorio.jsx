import { Check, ChevronDown, FileDown, Pencil, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, dateBR, lerValor, money } from "../api.js";
import EditarLancamentoModal from "../components/EditarLancamentoModal.jsx";
import Notice from "../components/Notice.jsx";
import { ThOrdenar, useCelular, useOrdenacao, valorCurto } from "../components/Tabela.jsx";

const monthNames = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

const SUPERMERCADO_CATEGORIA_ID = 3;

const COLUNAS = {
  data: (item) => new Date(item.data).getTime(),
  descricao: (item) => item.descricao,
  categoria: (item) => item.categoria?.nome,
  subcategoria: (item) => item.subcategoria?.nome,
  status: (item) => item.status,
  observacao: (item) => item.observacao,
  saldo: (item) => (item.contabiliza !== false ? 0 : 1),
  valor: (item) => Number(item.valor),
};

const normalizar = (texto) =>
  String(texto ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

const escapar = (texto) =>
  String(texto ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Abre o relatorio agrupado por categoria numa janela propria, em fundo branco,
// e chama a impressao (o usuario escolhe "Salvar como PDF").
function imprimirPorCategoria({ itens, periodo, filtros, receitas, despesas, total, totalReal }) {
  const grupos = new Map();
  for (const item of itens) {
    const nome = item.categoria?.nome || "Sem categoria";
    if (!grupos.has(nome)) grupos.set(nome, []);
    grupos.get(nome).push(item);
  }
  const secoes = [...grupos.entries()]
    .map(([nome, lista]) => {
      const rec = lista.filter((i) => i.tipo === "RECEITA").reduce((s, i) => s + Number(i.valor), 0);
      const desp = lista.filter((i) => i.tipo === "DESPESA").reduce((s, i) => s + Number(i.valor), 0);
      return { nome, lista, liquido: rec - desp };
    })
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" }));
  const base = secoes.reduce((s, g) => s + Math.abs(g.liquido), 0) || 1;
  const classe = (v) => (v >= 0 ? "rec" : "desp");

  const resumo = secoes
    .map(
      (g) => `<tr><td>${escapar(g.nome)}</td><td class="num">${g.lista.length}</td>
        <td class="num ${classe(g.liquido)}">${money(Math.abs(g.liquido))}</td>
        <td class="num">${((Math.abs(g.liquido) / base) * 100).toFixed(1).replace(".", ",")}%</td></tr>`,
    )
    .join("");
  const colunas = `<colgroup><col style="width:13%"><col style="width:37%"><col style="width:13%"><col style="width:22%"><col style="width:15%"></colgroup>`;
  const detalhes = secoes
    .map(
      (g) => `<section class="cat">
      <div class="cat-topo"><strong>${escapar(g.nome)}</strong><span>${g.lista.length} lançamento(s)</span>
        <b class="${classe(g.liquido)}">${money(Math.abs(g.liquido))}</b></div>
      <table>${colunas}<thead><tr><th>Data</th><th>Descrição</th><th>Status</th><th>Obs</th><th class="num">Valor</th></tr></thead><tbody>
      ${g.lista
        .map(
          (i) => `<tr class="${i.contabiliza === false ? "nc" : ""}"><td>${dateBR(i.data)}</td><td>${escapar(i.descricao)}${i.subcategoria ? `<br><small class="sub">${escapar(i.subcategoria.nome)}</small>` : ""}</td>
            <td><span class="st ${i.status === "PAGO" ? "pago" : "pend"}">${i.status === "PAGO" ? "Pago" : "Pendente"}</span></td>
            <td>${escapar(i.observacao || "")}</td>
            <td class="num ${i.tipo === "RECEITA" ? "rec" : "desp"}">${money(i.valor)}</td></tr>`,
        )
        .join("")}
      </tbody></table></section>`,
    )
    .join("");

  const corpo = `<h2>Resumo</h2>
  <div class="resumo"><table><colgroup><col style="width:55%"><col style="width:10%"><col style="width:20%"><col style="width:15%"></colgroup>
  <thead><tr><th>Categoria</th><th class="num">Qtd</th><th class="num">Total</th><th class="num">%</th></tr></thead><tbody>${resumo}</tbody></table></div>
  <h2>Lançamentos por categoria</h2>
  ${detalhes || "<p>Nenhum lançamento no filtro.</p>"}`;
  return abrirImpressao({ titulo: "Relatório por categoria", periodo, filtros, corpo, receitas, despesas, total, totalReal });
}

const colunasLancamentos = `<colgroup><col style="width:12%"><col style="width:30%"><col style="width:17%"><col style="width:11%"><col style="width:16%"><col style="width:14%"></colgroup>`;

// Relatorio mes a mes: sintetico (so o somatorio de cada mes) ou analitico (lancamentos agrupados por mes).
function imprimirPorMes({ meses, sintetico, periodo, filtros, receitas, despesas, total, totalReal }) {
  const classe = (v) => (v >= 0 ? "rec" : "desp");
  const qtd = meses.reduce((s, g) => s + g.itens.length, 0);
  const resumo = `<div class="resumo"><table><colgroup><col style="width:28%"><col style="width:12%"><col style="width:20%"><col style="width:20%"><col style="width:20%"></colgroup>
  <thead><tr><th>Mês</th><th class="num">Qtd</th><th class="num">Receitas</th><th class="num">Despesas</th><th class="num">Saldo</th></tr></thead><tbody>
  ${meses
    .map(
      (g) => `<tr><td>${escapar(g.nome)}</td><td class="num">${g.itens.length}</td>
      <td class="num rec">${money(g.receitas)}</td><td class="num desp">${money(g.despesas)}</td>
      <td class="num ${classe(g.total)}"><b>${money(g.total)}</b></td></tr>`,
    )
    .join("")}
  <tr class="soma"><td>Total</td><td class="num">${qtd}</td><td class="num">${money(receitas)}</td><td class="num">${money(despesas)}</td><td class="num">${money(total)}</td></tr>
  </tbody></table></div>`;

  const detalhes = sintetico
    ? ""
    : `<h2>Lançamentos por mês</h2>` +
      meses
        .map(
          (g) => `<section class="cat">
      <div class="cat-topo"><strong>${escapar(g.nome)}</strong><span>${g.itens.length} lançamento(s) · receitas ${money(g.receitas)} · despesas ${money(g.despesas)}</span>
        <b class="${classe(g.total)}">${money(g.total)}</b></div>
      <table>${colunasLancamentos}<thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Status</th><th>Obs</th><th class="num">Valor</th></tr></thead><tbody>
      ${g.itens
        .map(
          (i) => `<tr class="${i.contabiliza === false ? "nc" : ""}"><td>${dateBR(i.data)}</td><td>${escapar(i.descricao)}</td>
            <td>${escapar(i.categoria?.nome || "")}${i.subcategoria ? `<br><small class="sub">${escapar(i.subcategoria.nome)}</small>` : ""}</td>
            <td><span class="st ${i.status === "PAGO" ? "pago" : "pend"}">${i.status === "PAGO" ? "Pago" : "Pendente"}</span></td>
            <td>${escapar(i.observacao || "")}</td>
            <td class="num ${i.tipo === "RECEITA" ? "rec" : "desp"}">${money(i.valor)}</td></tr>`,
        )
        .join("")}
      </tbody></table></section>`,
        )
        .join("");

  const corpo = `<h2>Somatório mês a mês</h2>${meses.length ? resumo : "<p>Nenhum lançamento no filtro.</p>"}${detalhes}`;
  return abrirImpressao({
    titulo: sintetico ? "Relatório mês a mês (sintético)" : "Relatório mês a mês (analítico)",
    periodo,
    filtros,
    corpo,
    receitas,
    despesas,
    total,
    totalReal,
  });
}

// Abre o relatorio numa janela propria, em fundo branco, e chama a impressao (o usuario escolhe "Salvar como PDF").
function abrirImpressao({ titulo, periodo, filtros, corpo, receitas, despesas, total, totalReal }) {
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${escapar(titulo)} - ${escapar(periodo)}</title>
  <style>
    *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    body{font-family:Arial,Helvetica,sans-serif;color:#1f2937;margin:24px;font-size:11.5px;text-transform:uppercase}
    .capa{text-align:center;background:linear-gradient(135deg,#09090b,#3f3f46);color:#fff;border-radius:10px;padding:18px 12px;margin-bottom:18px}
    .capa h1{font-size:22px;margin:0;letter-spacing:.04em} .capa p{margin:6px 0 0;font-size:13px;opacity:.9}
    h2{font-size:13px;margin:22px 0 8px;color:#18181b;letter-spacing:.06em}
    table{width:100%;border-collapse:collapse;table-layout:fixed}
    th,td{padding:5px 8px;text-align:left;vertical-align:top;overflow-wrap:anywhere}
    th{font-size:10px;color:#475569;background:#e2e8f0;letter-spacing:.05em}
    tbody tr:nth-child(even) td{background:#f8fafc}
    .num{text-align:right;white-space:nowrap}
    .rec{color:#047857} .desp{color:#b91c1c}
    tr.nc td{color:#94a3b8}
    .resumo{border:1px solid #e2e8f0;border-radius:8px;overflow:hidden}
    .cat{margin-top:14px;border:1px solid #e4e4e7;border-radius:8px;overflow:hidden;break-inside:avoid-page}
    .cat-topo{display:flex;align-items:baseline;gap:10px;padding:8px 12px;background:#f4f4f5;border-left:5px solid #18181b}
    .cat-topo strong{font-size:13px;color:#18181b} .cat-topo span{color:#64748b;font-size:10px;flex:1} .cat-topo b{font-size:13px}
    .st{display:inline-block;padding:1px 7px;border-radius:999px;font-size:9.5px;font-weight:bold}
    .st.pago{background:#dcfce7;color:#166534} .st.pend{background:#fef3c7;color:#92400e}
    .totais{margin:22px 0 0 auto;max-width:340px;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden}
    .totais td{font-size:13px;padding:7px 12px} .totais tr.tot td{font-weight:bold;background:#18181b;color:#fff} .totais tr.real td{font-weight:bold;background:#1d4ed8;color:#fff}
    .nota{color:#64748b;font-size:9.5px;margin-top:6px;text-align:right;text-transform:none}
    .resumo tr.soma td{font-weight:bold;background:#18181b;color:#fff}
    small.sub{color:#64748b;font-size:9.5px}
    thead{display:table-header-group}
    @page{margin:12mm}
  </style></head><body>
  <header class="capa"><h1>${escapar(titulo)}</h1><p>${escapar(periodo)}${filtros ? " · " + escapar(filtros) : ""}</p></header>
  ${corpo}
  <table class="totais"><tbody>
    <tr><td>Receitas</td><td class="num rec">${money(receitas)}</td></tr>
    <tr><td>Despesas</td><td class="num desp">${money(despesas)}</td></tr>
    <tr class="tot"><td>Total</td><td class="num">${money(total)}</td></tr>
    <tr class="real"><td>Total real</td><td class="num">${money(totalReal)}</td></tr>
  </tbody></table>
  <p class="nota">Total: só lançamentos pagos que entram no saldo (em cinza: não desconta do saldo). Total real: todos os pagos, inclusive os que não descontam.</p>
  <script>window.onload=function(){window.print()}</script>
  </body></html>`;

  const janela = window.open("", "_blank");
  if (!janela) return false;
  janela.document.open();
  janela.document.write(html);
  janela.document.close();
  return true;
}

// Celular: 05/12; com o ano (05/12/26) so no "Desde o inicio", que junta varios anos.
const dataCurta = (data, comAno) => dateBR(data).replace(/\/\d{2}(\d{2})$/, comAno ? "/$1" : "");

function dentroDoIntervalo(item, mesInicio, mesFim, ano) {
  const date = new Date(item.data);
  if (Number.isNaN(date.getTime())) return false;
  // "Desde o inicio" (mesInicio 0): ignora meses e ano.
  if (Number(mesInicio) === 0) return true;

  const itemAno = date.getUTCFullYear();
  const itemMes = date.getUTCMonth() + 1;

  return itemAno === Number(ano) && itemMes >= Number(mesInicio) && itemMes <= Number(mesFim);
}

export default function Relatorio() {
  const today = new Date();
  const [mesInicio, setMesInicio] = useState(today.getMonth() + 1);
  const [mesFim, setMesFim] = useState(today.getMonth() + 1);
  const [ano, setAno] = useState(today.getFullYear());
  const [categoriaIds, setCategoriaIds] = useState([]);
  const [categoriaAberto, setCategoriaAberto] = useState(false);
  // Subcategoria: "0" = lancamentos sem subcategoria.
  const [subcategoriaIds, setSubcategoriaIds] = useState([]);
  const [subcategoriaAberto, setSubcategoriaAberto] = useState(false);
  const [subcategorias, setSubcategorias] = useState([]);
  const subcategoriaRef = useRef(null);
  const [tipo, setTipo] = useState("");
  const [status, setStatus] = useState("");
  const [busca, setBusca] = useState("");
  const [pdfAberto, setPdfAberto] = useState(false);
  const pdfRef = useRef(null);
  const [editando, setEditando] = useState(null);
  const [recarga, setRecarga] = useState(0);
  const [success, setSuccess] = useState("");
  const [categorias, setCategorias] = useState([]);
  const [lancamentos, setLancamentos] = useState([]);
  const [error, setError] = useState("");
  const categoriaRef = useRef(null);

  useEffect(() => {
    api.subcategorias
      .listar()
      .then(setSubcategorias)
      .catch(() => {});
  }, [recarga]);

  useEffect(() => {
    let ativo = true;
    setError("");
    const inicio = Number(mesInicio);
    const fim = Number(mesFim);
    const hoje = new Date();

    // Desde o inicio: do primeiro lancamento ate o mes atual, numa chamada so.
    if (inicio === 0) {
      Promise.all([
        api.categorias.listar(),
        api.lancamentos.listar(hoje.getMonth() + 1, hoje.getFullYear(), { tipo, status, desde: "inicio" }),
      ])
        .then(([cats, itens]) => {
          if (!ativo) return;
          setCategorias(cats);
          setLancamentos(itens);
        })
        .catch((err) => {
          if (ativo) setError(err.message);
        });
      return () => {
        ativo = false;
      };
    }

    if (inicio > fim) {
      setLancamentos([]);
      setError("O mês inicial precisa ser menor ou igual ao mês final.");
      return;
    }

    const meses = Array.from({ length: fim - inicio + 1 }, (_, index) => inicio + index);

    Promise.all([
      api.categorias.listar(),
      Promise.all(meses.map((mes) => api.lancamentos.listar(mes, ano, { tipo, status }))),
    ])
      .then(([cats, itensPorMes]) => {
        if (!ativo) return;
        setCategorias(cats);
        setLancamentos(itensPorMes.flat());
      })
      .catch((err) => {
        if (ativo) setError(err.message);
      });

    return () => {
      ativo = false;
    };
  }, [mesInicio, mesFim, ano, tipo, status, recarga]);

  useEffect(() => {
    const fecharClique = (event) => {
      if (categoriaRef.current && !categoriaRef.current.contains(event.target)) {
        setCategoriaAberto(false);
      }
      if (pdfRef.current && !pdfRef.current.contains(event.target)) setPdfAberto(false);
      if (subcategoriaRef.current && !subcategoriaRef.current.contains(event.target)) setSubcategoriaAberto(false);
    };

    const fecharTecla = (event) => {
      if (event.key === "Escape") {
        setCategoriaAberto(false);
        setPdfAberto(false);
        setSubcategoriaAberto(false);
      }
    };

    document.addEventListener("mousedown", fecharClique);
    document.addEventListener("keydown", fecharTecla);
    return () => {
      document.removeEventListener("mousedown", fecharClique);
      document.removeEventListener("keydown", fecharTecla);
    };
  }, []);

  const toggleCategoria = (id) => {
    const valor = String(id);
    setCategoriaIds((atual) =>
      atual.includes(valor) ? atual.filter((item) => item !== valor) : [...atual, valor],
    );
  };

  const toggleSubcategoria = (id) => {
    const valor = String(id);
    setSubcategoriaIds((atual) => (atual.includes(valor) ? atual.filter((item) => item !== valor) : [...atual, valor]));
  };

  const subcategoriaLabel = useMemo(() => {
    if (!subcategoriaIds.length) return "Todas as subcategorias";
    if (subcategoriaIds.length === 1) {
      if (subcategoriaIds[0] === "0") return "Sem subcategoria";
      return subcategorias.find((sub) => String(sub.id) === subcategoriaIds[0])?.nome || "1 subcategoria";
    }
    return `${subcategoriaIds.length} subcategorias`;
  }, [subcategoriaIds, subcategorias]);

  const categoriaLabel = useMemo(() => {
    if (!categoriaIds.length) return "Todas as categorias";
    if (categoriaIds.length === 1) {
      return categorias.find((cat) => String(cat.id) === categoriaIds[0])?.nome || "1 categoria";
    }
    return `${categoriaIds.length} categorias`;
  }, [categoriaIds, categorias]);

  const filtered = useMemo(() => {
    const termo = normalizar(busca.trim());
    return lancamentos
      .filter(
        (item) =>
          dentroDoIntervalo(item, mesInicio, mesFim, ano) &&
          (!categoriaIds.length || categoriaIds.includes(String(item.categoriaId))) &&
          (!subcategoriaIds.length || subcategoriaIds.includes(String(item.subcategoriaId || 0))) &&
          (!tipo || item.tipo === tipo) &&
          (!status || item.status === status) &&
          (!termo || normalizar(item.descricao).includes(termo)),
      )
      .sort((a, b) => new Date(a.data).getTime() - new Date(b.data).getTime());
  }, [lancamentos, mesInicio, mesFim, ano, categoriaIds, subcategoriaIds, tipo, status, busca]);

  const somar = useMemo(() => {
    const supermercadoSelecionado =
      categoriaIds.length === 1 && String(categoriaIds[0]) === String(SUPERMERCADO_CATEGORIA_ID);
    return (lista) => {
    const validos = lista.filter(
      (item) =>
        item.status !== "PENDENTE" &&
        (item.contabiliza !== false || supermercadoSelecionado),
    );

    const receitas = validos
      .filter((item) => item.tipo === "RECEITA")
      .reduce((sum, item) => sum + Number(item.valor), 0);

    const despesas = validos
      .filter((item) => item.tipo === "DESPESA")
      .reduce((sum, item) => sum + Number(item.valor), 0);

    // Total real: todos os pagos, inclusive os que nao descontam do saldo.
    const totalReal = lista
      .filter((item) => item.status !== "PENDENTE")
      .reduce((sum, item) => sum + (item.tipo === "RECEITA" ? 1 : -1) * Number(item.valor), 0);

    return {
      receitas,
      despesas,
      total: receitas - despesas,
      totalReal,
    };
    };
  }, [categoriaIds]);

  // So a tela muda de ordem; o PDF continua por data.
  const celular = useCelular();
  const { ordenados, ordem, alternar } = useOrdenacao(filtered, COLUNAS);
  const colunasAntesDoValor = celular ? 2 : 7;

  const { receitas, despesas, total, totalReal } = useMemo(() => somar(filtered), [filtered, somar]);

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
      if (editando.simulado) {
        const data = new Date(editando.data);
        await api.lancamentos.materializarRecorrente({
          recorrenteId: editando.recorrenteId,
          mes: data.getUTCMonth() + 1,
          ano: data.getUTCFullYear(),
          ...payload,
        });
      } else {
        await api.lancamentos.atualizar(editando.id, payload);
      }
      setRecarga((n) => n + 1);
      setSuccess("Lançamento atualizado.");
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    }
  };

  const remover = async (item) => {
    if (item.simulado) return;
    if (!window.confirm(`Excluir o lançamento "${item.descricao}" de ${dateBR(item.data)} (${money(item.valor)})?`)) return;
    setError("");
    setSuccess("");
    try {
      await api.lancamentos.remover(item.id);
      setRecarga((n) => n + 1);
      setSuccess("Lançamento excluído.");
    } catch (err) {
      setError(err.message);
    }
  };

  const gerarPdf = (modelo) => {
    setPdfAberto(false);
    const desdeInicio = Number(mesInicio) === 0;
    const periodo = desdeInicio
      ? "Desde o início"
      : Number(mesInicio) === Number(mesFim)
        ? `${monthNames[mesInicio - 1]} / ${ano}`
        : `${monthNames[mesInicio - 1]} a ${monthNames[mesFim - 1]} / ${ano}`;
    const filtros = [
      tipo === "DESPESA" ? "Despesas" : tipo === "RECEITA" ? "Receitas" : "",
      status === "PAGO" ? "Pagos" : status === "PENDENTE" ? "Pendentes" : "",
      categoriaIds.length ? categoriaLabel : "",
      subcategoriaIds.length ? `Subcategoria: ${subcategoriaLabel}` : "",
      busca.trim() ? `Busca: "${busca.trim()}"` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    let ok;
    if (modelo === "categoria") {
      ok = imprimirPorCategoria({ itens: filtered, periodo, filtros, receitas, despesas, total, totalReal });
    } else {
      const grupos = new Map();
      // Chave ano*100+mes: desde o inicio junta varios anos sem misturar os meses.
      for (const item of filtered) {
        const data = new Date(item.data);
        const chave = data.getUTCFullYear() * 100 + data.getUTCMonth() + 1;
        if (!grupos.has(chave)) grupos.set(chave, []);
        grupos.get(chave).push(item);
      }
      const meses = [...grupos.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([chave, itens]) => ({
          nome: desdeInicio ? `${monthNames[(chave % 100) - 1]} / ${Math.floor(chave / 100)}` : monthNames[(chave % 100) - 1],
          itens,
          ...somar(itens),
        }));
      ok = imprimirPorMes({ meses, sintetico: modelo === "mes-sintetico", periodo, filtros, receitas, despesas, total, totalReal });
    }
    if (!ok) {
      setError("O navegador bloqueou a janela do relatório. Permita pop-ups para este site.");
    }
  };

  return (
    <section>
      {/* Sem titulo: os filtros ocupam a linha inteira. */}
      {
          <div className='grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-7'>
            <select
              className='field'
              value={mesInicio}
              onChange={(e) => setMesInicio(Number(e.target.value))}
            >
              <option value={0}>Desde o início</option>
              {monthNames.map((name, index) => (
                <option key={name} value={index + 1}>
                  De {name}
                </option>
              ))}
            </select>

            <select
              className='field'
              value={mesFim}
              onChange={(e) => setMesFim(Number(e.target.value))}
              disabled={Number(mesInicio) === 0}
              title={Number(mesInicio) === 0 ? "Desde o início ignora meses e ano" : undefined}
            >
              {monthNames.map((name, index) => (
                <option key={name} value={index + 1}>
                  Até {name}
                </option>
              ))}
            </select>

            <input
              className='field'
              type='number'
              value={ano}
              onChange={(e) => setAno(Number(e.target.value))}
              disabled={Number(mesInicio) === 0}
              title={Number(mesInicio) === 0 ? "Desde o início ignora meses e ano" : undefined}
            />

            <select
              className='field'
              value={tipo}
              onChange={(e) => setTipo(e.target.value)}
            >
              <option value=''>Receitas e despesas</option>
              <option value='DESPESA'>Despesas</option>
              <option value='RECEITA'>Receitas</option>
            </select>

            <select
              className='field'
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value=''>Pagos e pendentes</option>
              <option value='PAGO'>Pagos</option>
              <option value='PENDENTE'>Pendentes</option>
            </select>

            <div className='relative' ref={categoriaRef}>
              <button
                type='button'
                className='field flex items-center justify-between gap-2 text-left'
                onClick={() => setCategoriaAberto((aberto) => !aberto)}
                aria-expanded={categoriaAberto}
                aria-haspopup='listbox'
              >
                <span className='truncate'>{categoriaLabel}</span>
                <ChevronDown size={16} className='shrink-0 text-muted' />
              </button>

              {categoriaAberto && (
                <div className='absolute right-0 z-20 mt-1 max-h-72 w-72 overflow-y-auto rounded-xl border border-line bg-panel p-2 shadow-lg shadow-black/40'>
                  <label className='flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-black/20'>
                    <input
                      type='checkbox'
                      checked={!categoriaIds.length}
                      onChange={() => setCategoriaIds([])}
                    />
                    Todas as categorias
                  </label>

                  {categorias.map((cat) => {
                    const selecionada = categoriaIds.includes(String(cat.id));
                    return (
                      <label
                        key={cat.id}
                        className='flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-black/20'
                      >
                        <input
                          type='checkbox'
                          checked={selecionada}
                          onChange={() => toggleCategoria(cat.id)}
                        />
                        <span className='truncate'>{cat.nome}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <div className='relative' ref={subcategoriaRef}>
              <button
                type='button'
                className='field flex items-center justify-between gap-2 text-left'
                onClick={() => setSubcategoriaAberto((aberto) => !aberto)}
                aria-expanded={subcategoriaAberto}
                aria-haspopup='listbox'
              >
                <span className='truncate'>{subcategoriaLabel}</span>
                <ChevronDown size={16} className='shrink-0 text-muted' />
              </button>

              {subcategoriaAberto && (
                <div className='absolute right-0 z-20 mt-1 max-h-72 w-72 overflow-y-auto rounded-xl border border-line bg-panel p-2 shadow-lg shadow-black/40'>
                  <label className='flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-black/20'>
                    <input type='checkbox' checked={!subcategoriaIds.length} onChange={() => setSubcategoriaIds([])} />
                    Todas as subcategorias
                  </label>
                  <label className='flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm text-muted hover:bg-black/20'>
                    <input type='checkbox' checked={subcategoriaIds.includes("0")} onChange={() => toggleSubcategoria(0)} />
                    Sem subcategoria
                  </label>
                  {subcategorias.map((sub) => (
                    <label key={sub.id} className='flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-black/20'>
                      <input type='checkbox' checked={subcategoriaIds.includes(String(sub.id))} onChange={() => toggleSubcategoria(sub.id)} />
                      <span className='truncate'>{sub.nome}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>
      }

      <Notice error={error} success={success} />

      <div className='mt-4 flex flex-col gap-2 sm:flex-row sm:items-center'>
        <input
          className='field w-full sm:flex-1'
          type='search'
          placeholder='Buscar por descrição'
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
        <div className='relative' ref={pdfRef}>
          <button
            type='button'
            className='btn w-full whitespace-nowrap'
            onClick={() => setPdfAberto((aberto) => !aberto)}
            disabled={!filtered.length}
            aria-expanded={pdfAberto}
            aria-haspopup='menu'
          >
            <FileDown size={16} />
            Gerar PDF
            <ChevronDown size={16} />
          </button>
          {pdfAberto && (
            <div
              className='absolute right-0 z-20 mt-1 w-72 rounded-xl border border-line bg-panel p-1 shadow-lg shadow-black/40'
              role='menu'
            >
              {[
                ["categoria", "Por categoria", "Resumo e lançamentos de cada categoria"],
                ["mes-sintetico", "Mês a mês sintético", "Só o somatório de cada mês"],
                ["mes-analitico", "Mês a mês analítico", "Lançamentos agrupados por mês, com subtotal"],
              ].map(([modelo, titulo, descricao]) => (
                <button
                  key={modelo}
                  type='button'
                  role='menuitem'
                  className='block w-full rounded-lg px-3 py-2 text-left hover:bg-black/20'
                  onClick={() => gerarPdf(modelo)}
                >
                  <span className='block text-sm font-semibold'>{titulo}</span>
                  <span className='block text-xs text-muted'>{descricao}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className='panel mt-4 overflow-x-auto !p-0'>
        <table className='tabela-celular w-full border-collapse md:min-w-[960px]'>
          <thead className='bg-black/20'>
            <tr>
              <ThOrdenar coluna='data' ordem={ordem} onOrdenar={alternar}>Data</ThOrdenar>
              <ThOrdenar coluna='descricao' ordem={ordem} onOrdenar={alternar}>{celular ? "Nome" : "Descrição"}</ThOrdenar>
              {!celular && (
                <>
                  <ThOrdenar coluna='categoria' ordem={ordem} onOrdenar={alternar}>Categoria</ThOrdenar>
                  <ThOrdenar coluna='subcategoria' ordem={ordem} onOrdenar={alternar}>Subcategoria</ThOrdenar>
                  <ThOrdenar coluna='status' ordem={ordem} onOrdenar={alternar}>Status</ThOrdenar>
                  <ThOrdenar coluna='observacao' ordem={ordem} onOrdenar={alternar}>Obs</ThOrdenar>
                  <ThOrdenar coluna='saldo' ordem={ordem} onOrdenar={alternar} className='w-24 !text-center'>No saldo</ThOrdenar>
                </>
              )}
              <ThOrdenar coluna='valor' ordem={ordem} onOrdenar={alternar} className='!text-right'>Valor</ThOrdenar>
              <th className='table-cell md:w-24' aria-label='Ações' />
            </tr>
          </thead>

          <tbody>
            {ordenados.map((item) => (
              <tr key={item.id}>
                <td className='table-cell whitespace-nowrap'>{celular ? dataCurta(item.data, Number(mesInicio) === 0) : dateBR(item.data)}</td>
                <td className='table-cell [overflow-wrap:anywhere]'>{item.descricao}</td>
                {!celular && (
                  <>
                    <td className='table-cell'>{item.categoria?.nome}</td>
                    <td className='table-cell text-muted'>{item.subcategoria?.nome || "-"}</td>
                    <td className='table-cell'>{item.status}</td>
                    <td className='table-cell text-muted'>
                      {item.observacao || "-"}
                    </td>
                    <td className='table-cell !text-center'>
                      {item.contabiliza !== false ? (
                        <Check className='mx-auto text-green-400' size={18} aria-label='Entra no saldo' />
                      ) : (
                        <X className='mx-auto text-red-500' size={18} aria-label='Não desconta do saldo' />
                      )}
                    </td>
                  </>
                )}
                <td
                  className={`table-cell whitespace-nowrap !text-right font-semibold ${
                    item.tipo === "RECEITA" ? "text-ok" : "text-danger"
                  }`}
                >
                  {celular ? valorCurto(item.valor) : money(item.valor)}
                </td>
                <td className='table-cell text-right'>
                  <div className='flex justify-end gap-1'>
                    <button
                      className='btn-secondary !h-8 !w-8 shrink-0 !p-0'
                      type='button'
                      onClick={() => setEditando(item)}
                      title='Editar lançamento'
                      aria-label='Editar lançamento'
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      className='btn-danger !h-8 !w-8 shrink-0 !p-0 disabled:cursor-not-allowed disabled:opacity-40'
                      type='button'
                      disabled={item.simulado}
                      onClick={() => remover(item)}
                      title={item.simulado ? "Recorrente previsto: exclua em Recorrentes" : "Excluir lançamento"}
                      aria-label='Excluir lançamento'
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}

            <tr className='bg-black/20'>
              <td className='table-cell font-semibold' colSpan={colunasAntesDoValor}>
                Receitas
              </td>
              <td className='table-cell whitespace-nowrap !text-right font-semibold text-ok'>
                {money(receitas)}
              </td>
              <td className='table-cell' />
            </tr>

            <tr className='bg-black/20'>
              <td className='table-cell font-semibold' colSpan={colunasAntesDoValor}>
                Despesas
              </td>
              <td className='table-cell whitespace-nowrap !text-right font-semibold text-danger'>
                {money(despesas)}
              </td>
              <td className='table-cell' />
            </tr>

            <tr className='bg-black/30'>
              <td className='table-cell font-semibold' colSpan={colunasAntesDoValor}>
                Total
              </td>
              <td
                className={`table-cell whitespace-nowrap !text-right font-bold ${
                  total >= 0 ? "text-ok" : "text-danger"
                }`}
              >
                {money(total)}
              </td>
              <td className='table-cell' />
            </tr>

            <tr className='bg-blue-500/10'>
              <td className='table-cell font-semibold text-blue-400' colSpan={colunasAntesDoValor}>
                Total real
                <span className='ml-2 text-xs font-normal normal-case text-muted'>
                  (inclui o que não desconta do saldo)
                </span>
              </td>
              <td className='table-cell whitespace-nowrap !text-right font-bold text-blue-400'>{money(totalReal)}</td>
              <td className='table-cell' />
            </tr>
          </tbody>
        </table>
      </div>

      {editando && (
        <EditarLancamentoModal
          item={editando}
          categorias={categorias}
          onSalvar={salvarEdicao}
          onFechar={() => setEditando(null)}
        />
      )}
    </section>
  );
}
