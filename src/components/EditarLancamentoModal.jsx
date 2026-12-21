import { Check, Save, X } from "lucide-react";
import { useEffect, useState } from "react";
import { api, dateInput, valorDigitado } from "../api.js";

export const formLancamentoVazio = {
  tipo: "DESPESA",
  valor: "",
  descricao: "",
  observacao: "",
  data: dateInput(new Date()),
  status: "PAGO",
  categoriaId: "",
  subcategoria: "",
  faturaCartaoId: "",
  faturaMes: ""
};

export const formDoLancamento = (item) => ({
  tipo: item.tipo,
  valor: String(item.valor ?? ""),
  descricao: item.descricao || "",
  observacao: item.observacao || "",
  data: dateInput(item.data),
  status: item.status,
  categoriaId: item.categoriaId ? String(item.categoriaId) : "",
  subcategoria: item.subcategoria?.nome || "",
  faturaCartaoId: item.faturaCartaoId ? String(item.faturaCartaoId) : "",
  faturaMes: item.faturaMes ? String(item.faturaMes).slice(0, 7) : ""
});

const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
// "2027-01" -> "jan/2027"
export const mesAno = (aaaamm) => {
  const [a, m] = String(aaaamm || "").split("-");
  return a && m ? `${MESES_CURTOS[Number(m) - 1]}/${a}` : "";
};
// "AAAA-MM" do mes da data somado de n meses.
const mesDaData = (data, n = 0) => {
  const [a, m] = String(data || "").split("-").map(Number);
  if (!a || !m) return "";
  const t = a * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
};
const ehCategoriaCartao = (nome) => /CART[AÃ]O/i.test(nome || "");

// Texto do adiantamento na lista: "NUBANCK · fatura jan/2027".
export function textoFatura(item) {
  const cartao = typeof item.faturaCartao === "string" ? item.faturaCartao : item.faturaCartao?.descricao;
  return cartao ? `${cartao} · fatura ${mesAno(String(item.faturaMes || "").slice(0, 7))}` : "";
}

// Cartoes = recorrentes ativos das categorias de cartao (a fatura de cada um).
let cartoesCache = null;
function useCartoes() {
  const [itens, setItens] = useState(cartoesCache || []);
  useEffect(() => {
    if (cartoesCache) return;
    let ativo = true;
    api.recorrentes
      .listar()
      .then((lista) => {
        cartoesCache = lista.filter((r) => r.ativo && r.tipo === "DESPESA" && ehCategoriaCartao(r.categoria?.nome));
        if (ativo) setItens(cartoesCache);
      })
      .catch(() => {});
    return () => {
      ativo = false;
    };
  }, []);
  return itens;
}

// Lista de subcategorias para sugestao; recarrega quando um lancamento cria uma nova.
export function useSubcategorias() {
  const [itens, setItens] = useState([]);
  useEffect(() => {
    let ativo = true;
    const carregar = () =>
      api.subcategorias
        .listar()
        .then((lista) => ativo && setItens(lista))
        .catch(() => {});
    carregar();
    window.addEventListener("financeiro:subcategorias", carregar);
    return () => {
      ativo = false;
      window.removeEventListener("financeiro:subcategorias", carregar);
    };
  }, []);
  return itens;
}

// Descricoes ja usadas (autocomplete), com a categoria/subcategoria que mais tiveram.
// Carrega uma vez por pagina; recarrega quando um lancamento e salvo.
let sugestoesCache = null;
export function useSugestoes() {
  const [itens, setItens] = useState(sugestoesCache || []);
  useEffect(() => {
    let ativo = true;
    const carregar = () =>
      api.lancamentos
        .sugestoes()
        .then((lista) => {
          sugestoesCache = lista;
          if (ativo) setItens(lista);
        })
        .catch(() => {});
    if (!sugestoesCache) carregar();
    const recarregar = () => {
      sugestoesCache = null;
      carregar();
    };
    window.addEventListener("financeiro:subcategorias", recarregar);
    return () => {
      ativo = false;
      window.removeEventListener("financeiro:subcategorias", recarregar);
    };
  }, []);
  return itens;
}

const semAcento = (texto) => String(texto ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();

// Descricao com autocomplete: digita "RED" e aparece "REDEMAIS". Escolher preenche a descricao
// e, no lancamento novo, tambem tipo, categoria e subcategoria (onEscolher).
function CampoDescricaoNomeada({ valor, onChange, onEscolher, nomeCategoria }) {
  const sugestoes = useSugestoes().map((s) => ({ ...s, categoria: nomeCategoria.get(String(s.categoriaId)) || "" }));
  const [aberto, setAberto] = useState(false);
  const [marcado, setMarcado] = useState(0);
  const busca = semAcento(valor).trim();
  const opcoes = busca.length < 2 ? [] : sugestoes.filter((s) => semAcento(s.descricao).includes(busca) && s.descricao !== valor).slice(0, 6);
  // As que comecam com o texto vem primeiro.
  opcoes.sort((a, b) => Number(semAcento(b.descricao).startsWith(busca)) - Number(semAcento(a.descricao).startsWith(busca)));
  const mostrar = aberto && opcoes.length > 0;

  const escolher = (sugestao) => {
    onEscolher(sugestao);
    setAberto(false);
  };

  return (
    <div className="relative">
      <input
        className="field"
        placeholder="Descrição"
        value={valor}
        autoComplete="off"
        onChange={(event) => {
          onChange(event.target.value.toLocaleUpperCase("pt-BR"));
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
          } else if (event.key === "Escape") {
            setAberto(false);
          }
        }}
      />
      {mostrar && (
        <ul className="absolute left-0 right-0 z-30 mt-1 max-h-64 overflow-y-auto rounded-lg border border-line bg-panel shadow-lg">
          {opcoes.map((s, i) => (
            <li key={s.descricao}>
              <button
                type="button"
                className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm ${i === marcado ? "bg-white/10" : "hover:bg-white/5"}`}
                onMouseDown={(event) => {
                  event.preventDefault();
                  escolher(s);
                }}
              >
                <span className="font-medium">{s.descricao}</span>
                <span className="truncate text-xs text-muted">{s.categoria}{s.subcategoria ? ` · ${s.subcategoria}` : ""}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CampoDescricaoComCategorias({ nomeCategoria, ...props }) {
  return <CampoDescricaoNomeada {...props} nomeCategoria={nomeCategoria} />;
}

// Modal de edicao usado em Lancamentos, Movimentacao Mes e Relatorio. onSalvar(dados) devolve true quando salvou.
export default function EditarLancamentoModal({ item, categorias, onSalvar, onFechar }) {
  const [valores, setValores] = useState(() => formDoLancamento(item));
  // Despesa antiga marcada (no check que saiu da tela) para nao contar no saldo.
  const foraDoSaldo = item.tipo === "DESPESA" && !item.subcategoria && item.contabiliza === false;

  const submit = async (event) => {
    event.preventDefault();
    if (await onSalvar(valores)) onFechar();
  };

  return (
    <div className="overlay" onClick={onFechar}>
      <form className="panel max-h-full w-full max-w-lg space-y-3 overflow-y-auto" onSubmit={submit} onClick={(event) => event.stopPropagation()}>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold">Editar lançamento</h2>
            <p className="truncate text-sm text-muted">{item.descricao}</p>
          </div>
          <button className="btn-secondary h-8 w-8 shrink-0 p-0" type="button" onClick={onFechar} title="Fechar" aria-label="Fechar">
            <X size={16} />
          </button>
        </div>
        <CamposLancamento valores={valores} onChange={setValores} categorias={categorias} foraDoSaldo={foraDoSaldo} preencherPelaDescricao={false} ehFatura={Boolean(item.recorrenteId || item.simulado)} />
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

// preencherPelaDescricao: no lancamento novo, escolher uma descricao do autocomplete preenche
// tipo, categoria e subcategoria; na edicao so troca a descricao.
// ehFatura: o proprio pagamento da fatura (recorrente do cartao) nao pergunta cartao/fatura.
export function CamposLancamento({ valores, onChange, categorias, foraDoSaldo = false, preencherPelaDescricao = true, ehFatura = false }) {
  const set = (campo, valor) => onChange({ ...valores, [campo]: valor });
  const filtradas = categorias.filter((cat) => cat.tipo === valores.tipo);
  const nomeCategoria = new Map(categorias.map((cat) => [String(cat.id), cat.nome]));
  const escolherSugestao = (s) => {
    if (!preencherPelaDescricao || !nomeCategoria.has(String(s.categoriaId))) {
      onChange({ ...valores, descricao: s.descricao });
      return;
    }
    onChange({ ...valores, descricao: s.descricao, tipo: s.tipo, categoriaId: String(s.categoriaId), subcategoria: s.subcategoria || "", faturaCartaoId: "", faturaMes: "" });
  };

  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <select className="field" value={valores.tipo} onChange={(event) => onChange({ ...valores, tipo: event.target.value, categoriaId: "", faturaCartaoId: "", faturaMes: "" })}>
          <option value="DESPESA">Despesa</option>
          <option value="RECEITA">Receita</option>
        </select>
        <select className="field" value={valores.status} onChange={(event) => set("status", event.target.value)}>
          <option value="PENDENTE">Pendente</option>
          <option value="PAGO">Pago</option>
        </select>
      </div>
      <CampoDescricaoComCategorias valor={valores.descricao} onChange={(texto) => set("descricao", texto)} onEscolher={escolherSugestao} nomeCategoria={nomeCategoria} />
      <input className="field" placeholder="Observação" value={valores.observacao} onChange={(event) => set("observacao", event.target.value)} />
      <div className="grid grid-cols-2 gap-2">
        <input className="field" type="text" inputMode="decimal" placeholder="Valor" value={valores.valor} onChange={(event) => set("valor", valorDigitado(event.target.value))} />
        <input className="field" type="date" value={valores.data} onChange={(event) => set("data", event.target.value)} />
      </div>
      <select className="field" value={valores.categoriaId} onChange={(event) => onChange({ ...valores, categoriaId: event.target.value, subcategoria: "", faturaCartaoId: "", faturaMes: "" })}>
        <option value="">Categoria</option>
        {filtradas.map((cat) => (
          <option key={cat.id} value={cat.id}>
            {cat.nome}
          </option>
        ))}
      </select>
      <CampoSubcategoria
        valor={valores.subcategoria ?? ""}
        categoriaId={valores.categoriaId}
        onChange={(nome) => set("subcategoria", nome)}
        despesa={valores.tipo === "DESPESA"}
        foraDoSaldo={foraDoSaldo}
      />
      {valores.tipo === "DESPESA" && !ehFatura && ehCategoriaCartao(nomeCategoria.get(String(valores.categoriaId))) && (
        <CampoFaturaCartao valores={valores} onChange={onChange} />
      )}
    </>
  );
}

// Adiantamento de cartao (ex.: ABAT CARTAO): qual cartao e qual fatura ele abate.
// Fatura vazia = a proxima (pago em dezembro abate a de janeiro), acompanhando a data.
function CampoFaturaCartao({ valores, onChange }) {
  const cartoes = useCartoes();
  const proxima = mesDaData(valores.data, 1);
  const opcoes = [0, 1, 2, 3].map((n) => mesDaData(valores.data, n)).filter(Boolean);
  if (valores.faturaMes && !opcoes.includes(valores.faturaMes)) opcoes.push(valores.faturaMes);
  const fatura = valores.faturaMes || proxima;
  const cartao = cartoes.find((c) => String(c.id) === String(valores.faturaCartaoId));
  return (
    <div className="space-y-1 rounded-lg border border-line p-2">
      <div className="grid grid-cols-2 gap-2">
        <select className="field" value={valores.faturaCartaoId} onChange={(event) => onChange({ ...valores, faturaCartaoId: event.target.value })} aria-label="Cartão">
          <option value="">Cartão (adiantamento)</option>
          {valores.faturaCartaoId && !cartao && <option value={valores.faturaCartaoId}>Cartão #{valores.faturaCartaoId}</option>}
          {cartoes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.descricao}
            </option>
          ))}
        </select>
        <select
          className="field"
          value={valores.faturaMes === proxima ? "" : valores.faturaMes}
          disabled={!valores.faturaCartaoId}
          onChange={(event) => onChange({ ...valores, faturaMes: event.target.value })}
          aria-label="Fatura"
        >
          {opcoes.map((m) => (
            <option key={m} value={m === proxima ? "" : m}>
              Fatura {mesAno(m)}{m === proxima ? " (próxima)" : ""}
            </option>
          ))}
        </select>
      </div>
      <p className="text-xs text-muted">
        {cartao
          ? `Sai do saldo em ${mesAno(mesDaData(valores.data))} e abate a fatura de ${mesAno(fatura)} do ${cartao.descricao}.`
          : "Adiantou o cartão? Escolha qual; a fatura é a próxima, se não mudar."}
      </p>
    </div>
  );
}

const NOVA = "__nova__";

// Subcategoria opcional: lista das cadastradas + "Incluir nova", que salva na hora (sempre em maiusculas).
// Na despesa, e ela que diz se o valor sai do saldo do mes.
function CampoSubcategoria({ valor, onChange, despesa, foraDoSaldo, categoriaId }) {
  const todas = useSubcategorias();
  // So as da categoria escolhida (e as que ainda nao tem categoria).
  const subcategorias = todas.filter((sub) => !sub.categoriaId || !categoriaId || String(sub.categoriaId) === String(categoriaId));
  const [criando, setCriando] = useState(false);
  const [nome, setNome] = useState("");
  const [desconta, setDesconta] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  // Nome antigo que nao esta na lista (ex.: removida) continua aparecendo.
  const escolhida = todas.find((sub) => sub.nome === valor);
  const existe = !valor || Boolean(escolhida);
  const descontaDoSaldo = valor ? escolhida?.descontaSaldo === true : !foraDoSaldo;

  const salvar = async () => {
    const limpo = nome.trim().toLocaleUpperCase("pt-BR");
    if (!limpo) return;
    setSalvando(true);
    setErro("");
    try {
      const jaTem = todas.find((sub) => sub.nome === limpo);
      if (!jaTem) await api.subcategorias.criar({ nome: limpo, descontaSaldo: desconta, categoriaId: categoriaId || null });
      onChange(limpo);
      setCriando(false);
      setNome("");
      setDesconta(false);
    } catch (err) {
      setErro(err.message);
    } finally {
      setSalvando(false);
    }
  };

  if (criando) {
    return (
      <div className="space-y-1">
        <div className="flex gap-2">
          <input
            className="field flex-1"
            autoFocus
            placeholder="Nova subcategoria"
            value={nome}
            onChange={(event) => setNome(event.target.value.toLocaleUpperCase("pt-BR"))}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                salvar();
              }
              if (event.key === "Escape") setCriando(false);
            }}
          />
          <button className="btn-secondary h-10 w-10 shrink-0 p-0" type="button" onClick={salvar} disabled={salvando || !nome.trim()} title="Salvar subcategoria" aria-label="Salvar subcategoria">
            <Check size={16} />
          </button>
          <button className="btn-secondary h-10 w-10 shrink-0 p-0" type="button" onClick={() => setCriando(false)} title="Cancelar" aria-label="Cancelar">
            <X size={16} />
          </button>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={desconta} onChange={(event) => setDesconta(event.target.checked)} />
          Desconta do saldo
        </label>
        {erro && <p className="text-xs text-danger">{erro}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <select
        className="field"
        value={valor}
        onChange={(event) => {
          if (event.target.value === NOVA) {
            setCriando(true);
            return;
          }
          onChange(event.target.value);
        }}
      >
        <option value="">Subcategoria (opcional)</option>
        {(!existe || (valor && !subcategorias.some((sub) => sub.nome === valor))) && <option value={valor}>{valor}</option>}
        {subcategorias.map((sub) => (
          <option key={sub.id} value={sub.nome}>
            {sub.nome}
          </option>
        ))}
        <option value={NOVA}>+ Incluir nova subcategoria</option>
      </select>
      {despesa && (escolhida || (!valor && foraDoSaldo)) && (
        <p className={`text-xs ${descontaDoSaldo ? "text-muted" : "text-warn"}`}>{descontaDoSaldo ? "Desconta do saldo do mês." : "Não desconta do saldo do mês."}</p>
      )}
    </div>
  );
}
