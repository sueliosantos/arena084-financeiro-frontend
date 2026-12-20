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
  subcategoria: ""
};

export const formDoLancamento = (item) => ({
  tipo: item.tipo,
  valor: String(item.valor ?? ""),
  descricao: item.descricao || "",
  observacao: item.observacao || "",
  data: dateInput(item.data),
  status: item.status,
  categoriaId: item.categoriaId ? String(item.categoriaId) : "",
  subcategoria: item.subcategoria?.nome || ""
});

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
        <CamposLancamento valores={valores} onChange={setValores} categorias={categorias} foraDoSaldo={foraDoSaldo} />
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

export function CamposLancamento({ valores, onChange, categorias, foraDoSaldo = false }) {
  const set = (campo, valor) => onChange({ ...valores, [campo]: valor });
  const filtradas = categorias.filter((cat) => cat.tipo === valores.tipo);

  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <select className="field" value={valores.tipo} onChange={(event) => onChange({ ...valores, tipo: event.target.value, categoriaId: "" })}>
          <option value="DESPESA">Despesa</option>
          <option value="RECEITA">Receita</option>
        </select>
        <select className="field" value={valores.status} onChange={(event) => set("status", event.target.value)}>
          <option value="PENDENTE">Pendente</option>
          <option value="PAGO">Pago</option>
        </select>
      </div>
      <input className="field" placeholder="Descrição" value={valores.descricao} onChange={(event) => set("descricao", event.target.value)} />
      <input className="field" placeholder="Observação" value={valores.observacao} onChange={(event) => set("observacao", event.target.value)} />
      <div className="grid grid-cols-2 gap-2">
        <input className="field" type="text" inputMode="decimal" placeholder="Valor" value={valores.valor} onChange={(event) => set("valor", valorDigitado(event.target.value))} />
        <input className="field" type="date" value={valores.data} onChange={(event) => set("data", event.target.value)} />
      </div>
      <select className="field" value={valores.categoriaId} onChange={(event) => set("categoriaId", event.target.value)}>
        <option value="">Categoria</option>
        {filtradas.map((cat) => (
          <option key={cat.id} value={cat.id}>
            {cat.nome}
          </option>
        ))}
      </select>
      <CampoSubcategoria
        valor={valores.subcategoria ?? ""}
        onChange={(nome) => set("subcategoria", nome)}
        despesa={valores.tipo === "DESPESA"}
        foraDoSaldo={foraDoSaldo}
      />
    </>
  );
}

const NOVA = "__nova__";

// Subcategoria opcional: lista das cadastradas + "Incluir nova", que salva na hora (sempre em maiusculas).
// Na despesa, e ela que diz se o valor sai do saldo do mes.
function CampoSubcategoria({ valor, onChange, despesa, foraDoSaldo }) {
  const subcategorias = useSubcategorias();
  const [criando, setCriando] = useState(false);
  const [nome, setNome] = useState("");
  const [desconta, setDesconta] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  // Nome antigo que nao esta na lista (ex.: removida) continua aparecendo.
  const escolhida = subcategorias.find((sub) => sub.nome === valor);
  const existe = !valor || Boolean(escolhida);
  const descontaDoSaldo = valor ? escolhida?.descontaSaldo === true : !foraDoSaldo;

  const salvar = async () => {
    const limpo = nome.trim().toLocaleUpperCase("pt-BR");
    if (!limpo) return;
    setSalvando(true);
    setErro("");
    try {
      const jaTem = subcategorias.find((sub) => sub.nome === limpo);
      if (!jaTem) await api.subcategorias.criar({ nome: limpo, descontaSaldo: desconta });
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
        {!existe && <option value={valor}>{valor}</option>}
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
