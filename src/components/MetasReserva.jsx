import { Check, Pencil, PiggyBank, X } from "lucide-react";
import { useEffect, useState } from "react";
import { api, lerValor, money, valorDigitado } from "../api.js";

const paraCampo = (v) => (v == null ? "" : String(v).replace(".", ","));
const meses = (n) => (n === 1 ? "1 mês" : `${n} meses`);

// Metas das categorias de "guardar dinheiro" (reserva, poupanca, investimento).
// Progresso = o que ja foi guardado; com "saldo hoje" informado, parte dele e soma o que for guardado depois.
export default function MetasReserva() {
  const [metas, setMetas] = useState([]);
  const [editando, setEditando] = useState(null);
  const [form, setForm] = useState({ meta: "", saldo: "" });
  const [erro, setErro] = useState("");

  const carregar = () => api.categorias.metas().then(setMetas).catch((err) => setErro(err.message));
  useEffect(() => {
    carregar();
  }, []);

  const abrir = (m) => {
    setErro("");
    setEditando(m.id);
    setForm({ meta: paraCampo(m.meta), saldo: paraCampo(m.saldoInformado) });
  };

  const salvar = async (m) => {
    setErro("");
    const meta = form.meta.trim() ? lerValor(form.meta) : null;
    const saldo = form.saldo.trim() ? lerValor(form.saldo) : null;
    if (meta !== null && (!Number.isFinite(meta) || meta <= 0)) return setErro("Informe uma meta maior que zero.");
    if (saldo !== null && (!Number.isFinite(saldo) || saldo < 0)) return setErro("Informe um saldo válido.");
    try {
      const dados = { metaValor: meta };
      // So manda o saldo se mudou: reenviar reinicia a data a partir da qual o guardado soma.
      if (saldo !== m.saldoInformado) dados.saldoInformado = saldo;
      await api.categorias.atualizar(m.id, dados);
      setEditando(null);
      await carregar();
    } catch (err) {
      setErro(err.message);
    }
  };

  if (!metas.length) return null;

  return (
    <div className="panel mt-4 space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="flex items-center gap-2 font-semibold">
          <PiggyBank size={16} className="text-sky-400" /> Metas de reserva
        </h2>
        <span className="text-xs text-muted">Ritmo = média guardada nos 3 últimos meses</span>
      </div>
      {erro && <p className="text-xs text-danger">{erro}</p>}
      <div className="grid gap-3 md:grid-cols-3">
        {metas.map((m) => {
          const pct = m.meta ? Math.min(m.atual / m.meta, 1) : 0;
          return (
            <div key={m.id} className="space-y-1.5 rounded-lg border border-white/10 p-3">
              <div className="flex items-start justify-between gap-2">
                <span className="text-sm font-medium">{m.nome}</span>
                {editando !== m.id && (
                  <button className="btn-secondary !h-7 !w-7 !p-0" type="button" onClick={() => abrir(m)} title="Definir meta e saldo" aria-label={`Meta de ${m.nome}`}>
                    <Pencil size={12} />
                  </button>
                )}
              </div>

              {editando === m.id ? (
                <form
                  className="space-y-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    salvar(m);
                  }}
                >
                  <label className="block space-y-1 text-xs text-muted">
                    Meta (vazio = sem meta)
                    <input className="field !h-8 text-sm" inputMode="decimal" autoFocus value={form.meta} onChange={(e) => setForm({ ...form, meta: valorDigitado(e.target.value) })} />
                  </label>
                  <label className="block space-y-1 text-xs text-muted">
                    Saldo hoje (opcional, ex.: depois de um resgate)
                    <input className="field !h-8 text-sm" inputMode="decimal" placeholder={`Soma do guardado: ${money(m.atual)}`} value={form.saldo} onChange={(e) => setForm({ ...form, saldo: valorDigitado(e.target.value) })} />
                  </label>
                  <div className="flex justify-end gap-2">
                    <button className="btn-secondary !h-8 !w-8 !p-0" type="button" onClick={() => setEditando(null)} title="Cancelar" aria-label="Cancelar">
                      <X size={14} />
                    </button>
                    <button className="btn-secondary !h-8 !w-8 !p-0" type="submit" title="Salvar" aria-label="Salvar">
                      <Check size={14} />
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <p className="text-xs text-muted">
                    <strong className="text-base text-sky-400">{money(m.atual)}</strong>
                    {m.meta ? ` de ${money(m.meta)} (${Math.round((m.atual / m.meta) * 100)}%)` : " guardado · sem meta"}
                  </p>
                  {m.meta && (
                    <div className="h-2 overflow-hidden rounded-full bg-white/10">
                      <div className={`h-full rounded-full ${pct >= 1 ? "bg-emerald-400" : "bg-sky-400"}`} style={{ width: `${pct * 100}%` }} />
                    </div>
                  )}
                  <p className="text-[11px] text-muted">
                    {m.meta && m.falta === 0
                      ? "Meta batida!"
                      : m.meta && m.mesesParaMeta
                        ? `Faltam ${money(m.falta)} · ~${meses(m.mesesParaMeta)} no ritmo de ${money(m.porMes)}/mês`
                        : m.meta
                          ? `Faltam ${money(m.falta)} · nada guardado nos últimos 3 meses`
                          : `Ritmo: ${money(m.porMes)}/mês`}
                  </p>
                  {m.saldoInformadoEm && (
                    <p className="text-[11px] text-muted">
                      Saldo de {money(m.saldoInformado)} informado em {new Date(m.saldoInformadoEm).toLocaleDateString("pt-BR")} + o guardado depois
                    </p>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
