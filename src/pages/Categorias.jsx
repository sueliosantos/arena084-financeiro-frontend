import { Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../api.js";
import Notice from "../components/Notice.jsx";
import PageTitle from "../components/PageTitle.jsx";

export default function Categorias() {
  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ nome: "", tipo: "DESPESA", guardaDinheiro: false });
  const [alterando, setAlterando] = useState(null);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const carregar = async () => setItems(await api.categorias.listar());

  useEffect(() => {
    carregar().catch((err) => setError(err.message));
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setSuccess("");
    try {
      if (editing) {
        await api.categorias.atualizar(editing, form);
        setSuccess("Categoria atualizada.");
      } else {
        await api.categorias.criar(form);
        setSuccess("Categoria criada.");
      }
      setForm({ nome: "", tipo: "DESPESA", guardaDinheiro: false });
      setEditing(null);
      await carregar();
    } catch (err) {
      setError(err.message);
    }
  };

  const editar = (item) => {
    setEditing(item.id);
    setForm({ nome: item.nome, tipo: item.tipo, guardaDinheiro: item.guardaDinheiro === true });
  };

  // Liga/desliga direto na lista.
  const alternarGuarda = async (item) => {
    setError("");
    setSuccess("");
    setAlterando(item.id);
    try {
      await api.categorias.atualizar(item.id, { guardaDinheiro: !item.guardaDinheiro });
      if (editing === item.id) setForm((atual) => ({ ...atual, guardaDinheiro: !item.guardaDinheiro }));
      setSuccess(`${item.nome}: ${item.guardaDinheiro ? "volta a contar como gasto" : "passa a contar como dinheiro guardado"}.`);
      await carregar();
    } catch (err) {
      setError(err.message);
    } finally {
      setAlterando(null);
    }
  };

  const remover = async (id) => {
    setError("");
    await api.categorias.remover(id);
    await carregar();
  };

  return (
    <section>
      <PageTitle title="Categorias" />
      <Notice error={error} success={success} />

      <div className="mt-4 grid gap-4 lg:grid-cols-[360px_1fr]">
        <form className="panel space-y-3" onSubmit={submit}>
          <input className="field" placeholder="Nome" value={form.nome} onChange={(event) => setForm({ ...form, nome: event.target.value })} />
          <select className="field" value={form.tipo} onChange={(event) => setForm({ ...form, tipo: event.target.value })}>
            <option value="DESPESA">Despesa</option>
            <option value="RECEITA">Receita</option>
          </select>
          {form.tipo === "DESPESA" && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5" checked={form.guardaDinheiro} onChange={(event) => setForm({ ...form, guardaDinheiro: event.target.checked })} />
              <span>
                Guardar dinheiro
                <small className="block text-muted">Reserva, poupança, investimento de verdade: não conta como gasto, aparece como "Guardado".</small>
              </span>
            </label>
          )}
          <button className="btn w-full" type="submit">
            {editing ? <Save size={16} /> : <Plus size={16} />}
            {editing ? "Salvar" : "Adicionar"}
          </button>
        </form>

        <div className="panel overflow-x-auto p-0">
          <table className="w-full min-w-[520px] border-collapse">
            <thead className="bg-black/20">
              <tr>
                <th className="table-cell">Nome</th>
                <th className="table-cell">Tipo</th>
                <th className="table-cell !text-center">Guardar dinheiro</th>
                <th className="table-cell w-40"></th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="table-cell">{item.nome}</td>
                  <td className="table-cell">{item.tipo}</td>
                  <td className="table-cell !text-center">
                    {item.tipo === "DESPESA" ? (
                      <input
                        type="checkbox"
                        className="h-5 w-5 cursor-pointer align-middle"
                        checked={item.guardaDinheiro === true}
                        disabled={alterando === item.id}
                        onChange={() => alternarGuarda(item)}
                        aria-label={`${item.nome}: guardar dinheiro`}
                      />
                    ) : (
                      <span className="text-muted">-</span>
                    )}
                  </td>
                  <td className="table-cell">
                    <div className="flex justify-end gap-2">
                      <button className="btn-secondary h-8" type="button" onClick={() => editar(item)}>
                        Editar
                      </button>
                      <button className="btn-danger h-8 w-8 p-0" type="button" onClick={() => remover(item.id)} title="Remover">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

// Subcategorias: opcionais no lancamento; cada uma pode ter uma categoria dona (filtra a lista no lancamento).
export function Subcategorias() {
  const [items, setItems] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [nome, setNome] = useState("");
  const [descontaSaldo, setDescontaSaldo] = useState(false);
  const [alterando, setAlterando] = useState(null);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const carregar = async () => {
    const [subs, cats] = await Promise.all([api.subcategorias.listar(), api.categorias.listar()]);
    setCategorias(cats);
    // Agrupadas pela categoria (as sem categoria no fim).
    setItems([...subs].sort((a, b) => (a.categoria?.nome || "~").localeCompare(b.categoria?.nome || "~", "pt-BR") || a.nome.localeCompare(b.nome, "pt-BR")));
  };

  const trocarCategoria = async (item, categoriaId) => {
    setError("");
    setSuccess("");
    setAlterando(item.id);
    try {
      await api.subcategorias.atualizar(item.id, { categoriaId: categoriaId || null });
      setSuccess(`${item.nome}: categoria atualizada.`);
      await carregar();
    } catch (err) {
      setError(err.message);
    } finally {
      setAlterando(null);
    }
  };

  useEffect(() => {
    carregar().catch((err) => setError(err.message));
  }, []);

  const limpar = () => {
    setNome("");
    setDescontaSaldo(false);
    setEditing(null);
  };

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setSuccess("");
    try {
      if (editing) {
        await api.subcategorias.atualizar(editing, { nome, descontaSaldo });
        setSuccess("Subcategoria atualizada.");
      } else {
        await api.subcategorias.criar({ nome, descontaSaldo });
        setSuccess("Subcategoria criada.");
      }
      limpar();
      await carregar();
    } catch (err) {
      setError(err.message);
    }
  };

  // Liga/desliga direto na lista.
  const alternarSaldo = async (item) => {
    setError("");
    setSuccess("");
    setAlterando(item.id);
    try {
      await api.subcategorias.atualizar(item.id, { descontaSaldo: !item.descontaSaldo });
      await carregar();
      if (editing === item.id) setDescontaSaldo(!item.descontaSaldo);
      setSuccess(`${item.nome}: ${item.descontaSaldo ? "não desconta" : "desconta"} do saldo.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setAlterando(null);
    }
  };

  const remover = async (item) => {
    const aviso = item.lancamentos ? ` Os ${item.lancamentos} lançamento(s) dela ficam sem subcategoria.` : "";
    if (!window.confirm(`Excluir a subcategoria "${item.nome}"?${aviso}`)) return;
    setError("");
    setSuccess("");
    try {
      await api.subcategorias.remover(item.id);
      if (editing === item.id) limpar();
      await carregar();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <section>
      <PageTitle title="Subcategorias" />
      <p className="-mt-2 text-xs text-muted">Opcionais no lançamento e livres: valem para qualquer categoria. Também dá para criar na hora do lançamento.</p>
      <p className="mt-1 text-xs text-muted">
        <strong className="text-ink">Desconta do saldo:</strong> marcada, a despesa sai do saldo do mês. Desmarcada, ela só aparece nos gastos (ex.: compra no cartão, que sai do saldo
        quando você paga a fatura). Despesa sem subcategoria desconta.
      </p>
      <Notice error={error} success={success} />

      <div className="mt-4 grid gap-4 lg:grid-cols-[360px_1fr]">
        <form className="panel space-y-3 self-start" onSubmit={submit}>
          <input className="field" placeholder="Nome da subcategoria" value={nome} onChange={(event) => setNome(event.target.value)} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={descontaSaldo} onChange={(event) => setDescontaSaldo(event.target.checked)} />
            Desconta do saldo
          </label>
          <div className="flex gap-2">
            <button className="btn flex-1" type="submit">
              {editing ? <Save size={16} /> : <Plus size={16} />}
              {editing ? "Salvar" : "Adicionar"}
            </button>
            {editing && (
              <button className="btn-secondary" type="button" onClick={limpar} title="Cancelar edição">
                <X size={16} />
              </button>
            )}
          </div>
        </form>

        <div className="panel overflow-x-auto !p-0">
          <table className="tabela-celular w-full border-collapse">
            <thead className="bg-black/20">
              <tr>
                <th className="table-cell">Nome</th>
                <th className="table-cell">Categoria</th>
                <th className="table-cell !text-center">Desconta do saldo</th>
                <th className="table-cell w-32 !text-right max-md:hidden">Lançamentos</th>
                <th className="table-cell w-28"></th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="table-cell">{item.nome}</td>
                  <td className="table-cell">
                    <select
                      className="field !h-8 !py-0 text-sm"
                      value={item.categoriaId ?? ""}
                      disabled={alterando === item.id}
                      onChange={(event) => trocarCategoria(item, event.target.value)}
                      aria-label={`Categoria de ${item.nome}`}
                    >
                      <option value="">Sem categoria</option>
                      {categorias
                        .filter((cat) => cat.tipo === "DESPESA" || String(cat.id) === String(item.categoriaId))
                        .map((cat) => (
                          <option key={cat.id} value={cat.id}>
                            {cat.nome}
                          </option>
                        ))}
                    </select>
                  </td>
                  <td className="table-cell !text-center">
                    <input
                      type="checkbox"
                      className="h-5 w-5 cursor-pointer align-middle"
                      checked={item.descontaSaldo === true}
                      disabled={alterando === item.id}
                      onChange={() => alternarSaldo(item)}
                      aria-label={`${item.nome}: desconta do saldo`}
                    />
                  </td>
                  <td className="table-cell !text-right text-muted max-md:hidden">{item.lancamentos}</td>
                  <td className="table-cell">
                    <div className="flex justify-end gap-2">
                      <button
                        className="btn-secondary !h-8 !w-8 !p-0"
                        type="button"
                        onClick={() => {
                          setEditing(item.id);
                          setNome(item.nome);
                          setDescontaSaldo(item.descontaSaldo === true);
                        }}
                        title="Editar"
                        aria-label="Editar subcategoria"
                      >
                        <Pencil size={14} />
                      </button>
                      <button className="btn-danger !h-8 !w-8 !p-0" type="button" onClick={() => remover(item)} title="Remover" aria-label="Remover subcategoria">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!items.length && (
                <tr>
                  <td className="table-cell text-muted" colSpan={4}>
                    Nenhuma subcategoria ainda.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
