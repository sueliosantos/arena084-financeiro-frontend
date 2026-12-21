import { money } from "../api.js";
import { mesAno } from "./EditarLancamentoModal.jsx";

// Itens do orcamento de um mes do resumo: o cartao conta pela fatura. O adiantamento (ABAT CARTAO) sai do mes
// em que foi pago e entra no mes da fatura que abate; o saldo continua pela data (m.itens).
export function itensDoOrcamento(m) {
  if (!m) return [];
  return [...(m.itens || []).filter((i) => !i.faturaCartao), ...(m.adiantamentosFatura || [])];
}

// Gasto de cada categoria num mes, a partir dos itens do resumo.
// Conta toda despesa da categoria, inclusive a compra no cartao (que nao desconta do saldo, porque sai na fatura):
// o mercado pago no cartao e gasto de mercado. Fica de fora so o "guardar dinheiro".
// pago = ja pago; pendente = lancado/recorrente ainda nao pago (previsto).
// partes = pago por subcategoria ("" = sem subcategoria). Ex.: cartao = faturas + ABAT CARTAO.
export function consumoPorCategoria(itens = []) {
  const mapa = new Map();
  for (const item of itens) {
    if (item.tipo !== "DESPESA" || item.guardado || !item.categoriaId) continue;
    // Cartao = faturas + adiantamentos (ABAT CARTAO). Compra lancada na propria categoria cartao ja esta dentro da fatura.
    const ehCartao = /CART[AÃ]O/i.test(item.categoria || "");
    if (ehCartao && item.contabiliza === false) continue;
    const atual = mapa.get(item.categoriaId) || { pago: 0, pendente: 0, partes: new Map() };
    if (item.status === "PAGO") {
      atual.pago += Number(item.valor);
      let sub = (typeof item.subcategoria === "string" ? item.subcategoria : item.subcategoria?.nome) || "";
      // Compra no cartao numa categoria comum: identifica para nao parecer dinheiro saindo duas vezes.
      if (item.contabiliza === false) sub = sub ? `${sub} (cartão)` : "No cartão";
      // Adiantamento: diz de qual cartao e fatura ("ABAT CARTAO (NUBANCK jan/2027)").
      if (item.faturaCartao) sub = `${sub || "Adiantamento"} (${item.faturaCartao} ${mesAno(item.faturaMes)})`;
      atual.partes.set(sub, (atual.partes.get(sub) || 0) + Number(item.valor));
    } else atual.pendente += Number(item.valor);
    mapa.set(item.categoriaId, atual);
  }
  return mapa;
}

// "Faturas R$ 3.400 + ABAT CARTAO R$ 1.000 = R$ 4.400": so quando ha subcategoria no meio.
// O pendente (se houver) entra como mais uma parcela, para fechar com o total mostrado.
export function textoPartes(partes, nomeCategoria = "", pendente = 0) {
  if (!partes || ![...partes.keys()].some(Boolean)) return "";
  const semSub = /CART[AÃ]O/i.test(nomeCategoria) ? "Faturas" : "Demais";
  const itens = [...partes.entries()]
    .sort(([a], [b]) => (a === "" ? -1 : b === "" ? 1 : a.localeCompare(b, "pt-BR")))
    .map(([sub, valor]) => [sub || semSub, valor]);
  if (pendente > 0) itens.push(["pendente", pendente]);
  const total = itens.reduce((s, [, v]) => s + v, 0);
  return `${itens.map(([n, v]) => `${n} ${money(v)}`).join(" + ")} = ${money(total)}`;
}

// 80% = atencao, 100% = estourou.
export function situacao(gasto, teto) {
  if (!teto) return { pct: 0, cor: "bg-zinc-500", texto: "text-muted", rotulo: "" };
  const pct = gasto / teto;
  if (pct >= 1) return { pct, cor: "bg-red-500", texto: "text-danger", rotulo: "Estourou" };
  if (pct >= 0.8) return { pct, cor: "bg-amber-400", texto: "text-warn", rotulo: "Atenção" };
  return { pct, cor: "bg-green-500", texto: "text-ok", rotulo: "" };
}

const pctTexto = (v) => `${Math.round(v * 100)}%`;

// Barra: parte cheia = pago; parte clara = pendente (previsto).
export function BarraOrcamento({ pago, pendente = 0, teto }) {
  const { cor } = situacao(pago, teto);
  const largura = (v) => `${Math.max(0, Math.min(100, (v / teto) * 100))}%`;
  const corPrevisto = situacao(pago + pendente, teto).cor;
  return (
    <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-white/10" aria-hidden="true">
      <span className={`h-full ${cor}`} style={{ width: largura(pago) }} />
      {pendente > 0 && <span className={`h-full ${corPrevisto} opacity-40`} style={{ width: largura(Math.min(pendente, Math.max(0, teto - pago))) }} />}
    </div>
  );
}

// Linha resumida (dashboard): nome, barra e "1.520 de 1.900 (80%)".
export function LinhaOrcamento({ nome, pago, pendente, teto, partes }) {
  const s = situacao(pago, teto);
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="truncate font-medium">{nome}</span>
        <span className="shrink-0 text-xs text-muted">
          <strong className={s.texto}>{money(pago)}</strong> de {money(teto)} ({pctTexto(s.pct)}){s.rotulo ? ` · ${s.rotulo}` : ""}
        </span>
      </div>
      <BarraOrcamento pago={pago} pendente={pendente} teto={teto} />
      {textoPartes(partes, nome, pendente) && <p className="text-[11px] text-muted">{textoPartes(partes, nome, pendente)}</p>}
      {pendente > 0 && <p className="text-[11px] text-muted">+ {money(pendente)} pendente → previsto {money(pago + pendente)}</p>}
    </div>
  );
}

// Quadro do dashboard: categorias com teto no mes, as mais apertadas primeiro.
export function QuadroOrcamento({ categorias, itens, titulo }) {
  const consumo = consumoPorCategoria(itens);
  const linhas = categorias
    .filter((cat) => cat.tetoMensal)
    .map((cat) => ({ ...cat, ...(consumo.get(cat.id) || { pago: 0, pendente: 0, partes: null }) }))
    .sort((a, b) => b.pago / b.tetoMensal - a.pago / a.tetoMensal);
  if (!linhas.length) return null;
  const alertas = linhas.filter((l) => l.pago / l.tetoMensal >= 0.8).length;
  return (
    <div className="panel mt-4 space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-semibold">{titulo}</h2>
        <span className={`text-xs ${alertas ? "text-warn" : "text-muted"}`}>{alertas ? `${alertas} acima de 80%` : "Tudo dentro do teto"}</span>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {linhas.map((l) => (
          <LinhaOrcamento key={l.id} nome={l.nome} pago={l.pago} pendente={l.pendente} teto={l.tetoMensal} partes={l.partes} />
        ))}
      </div>
    </div>
  );
}
