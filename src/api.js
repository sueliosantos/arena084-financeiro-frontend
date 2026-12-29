const API_URL = import.meta.env.VITE_API_URL || "http://localhost:3000";

async function request(path, { headers, ...options } = {}) {
  const token = localStorage.getItem("financeiro_token");
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers || {})
    }
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    if (response.status === 401) {
      localStorage.removeItem("financeiro_token");
      localStorage.removeItem("financeiro_user");
      window.dispatchEvent(new Event("financeiro:logout"));
    }
    throw new Error(error.error || error.erro || "Erro na requisição");
  }

  if (response.status === 204) return null;
  return response.json();
}

// Textos livres sempre gravados em caixa alta.
const CAMPOS_MAIUSCULOS = ["descricao", "observacao", "nome", "subcategoria"];
const corpo = (data) => {
  const copia = { ...data };
  for (const campo of CAMPOS_MAIUSCULOS) {
    if (typeof copia[campo] === "string") copia[campo] = copia[campo].toLocaleUpperCase("pt-BR");
  }
  return JSON.stringify(copia);
};

export const api = {
  auth: {
    login: (data) => request("/api/session", { method: "POST", body: JSON.stringify(data) }),
    cadastro: (data) => request("/api/users", { method: "POST", body: JSON.stringify(data) }),
    me: () => request("/api/me")
  },
  categorias: {
    listar: () => request("/api/categorias"),
    metas: (ano) => request(`/api/categorias/metas${ano ? `?ano=${ano}` : ""}`),
    criar: (data) => request("/api/categorias", { method: "POST", body: corpo(data) }),
    atualizar: (id, data) => request(`/api/categorias/${id}`, { method: "PUT", body: corpo(data) }),
    remover: (id) => request(`/api/categorias/${id}`, { method: "DELETE" })
  },
  subcategorias: {
    listar: () => request("/api/subcategorias"),
    criar: (data) => request("/api/subcategorias", { method: "POST", body: corpo(data) }).then(avisarSubcategorias),
    atualizar: (id, data) => request(`/api/subcategorias/${id}`, { method: "PUT", body: corpo(data) }).then(avisarSubcategorias),
    remover: (id) => request(`/api/subcategorias/${id}`, { method: "DELETE" }).then(avisarSubcategorias)
  },
  lancamentos: {
    listar: (mes, ano, filtros = {}) => {
      const params = new URLSearchParams({ mes, ano });
      if (filtros.tipo) params.set("tipo", filtros.tipo);
      if (filtros.status) params.set("status", filtros.status);
      // desde: "inicio" -> do primeiro lancamento ate mes/ano.
      if (filtros.desde) params.set("desde", filtros.desde);
      return request(`/api/lancamentos?${params.toString()}`);
    },
    sugestoes: () => request("/api/lancamentos/sugestoes"),
    criar: (data) => request("/api/lancamentos", { method: "POST", body: corpo(data) }).then(avisarSubcategorias),
    interpretarVoz: (audio) => request("/api/lancamentos/voz", { method: "POST", body: audio, headers: { "Content-Type": audio.type || "audio/webm" } }),
    materializarRecorrente: (data) => request("/api/lancamentos/recorrente-mensal", { method: "POST", body: corpo(data) }).then(avisarSubcategorias),
    atualizar: (id, data) => request(`/api/lancamentos/${id}`, { method: "PUT", body: corpo(data) }).then(avisarSubcategorias),
    remover: (id) => request(`/api/lancamentos/${id}`, { method: "DELETE" })
  },
  recorrentes: {
    listar: () => request("/api/recorrentes"),
    criar: (data) => request("/api/recorrentes", { method: "POST", body: corpo(data) }),
    atualizar: (id, data) => request(`/api/recorrentes/${id}`, { method: "PUT", body: corpo(data) }),
    remover: (id) => request(`/api/recorrentes/${id}`, { method: "DELETE" })
  },
  listaCompras: {
    listar: () => request("/api/lista-compras"),
    criar: (data) => request("/api/lista-compras", { method: "POST", body: corpo(data) }),
    atualizar: (id, data) => request(`/api/lista-compras/${id}`, { method: "PUT", body: corpo(data) }),
    remover: (id) => request(`/api/lista-compras/${id}`, { method: "DELETE" }),
    realizar: () => request("/api/lista-compras/realizado", { method: "DELETE" })
  },
  datasImportantes: {
    listar: () => request("/api/datas-importantes"),
    criar: (data) => request("/api/datas-importantes", { method: "POST", body: corpo(data) }),
    atualizar: (id, data) => request(`/api/datas-importantes/${id}`, { method: "PUT", body: corpo(data) }),
    remover: (id) => request(`/api/datas-importantes/${id}`, { method: "DELETE" })
  },
  vendasAtivos: {
    listar: () => request("/api/vendas-ativos"),
    criar: (data) => request("/api/vendas-ativos", { method: "POST", body: corpo(data) }),
    atualizar: (id, data) => request(`/api/vendas-ativos/${id}`, { method: "PUT", body: corpo(data) }),
    remover: (id) => request(`/api/vendas-ativos/${id}`, { method: "DELETE" }),
    dividendos: () => request("/api/vendas-ativos/dividendos"),
    salvarDividendo: (ativo, valor) =>
      request(`/api/vendas-ativos/dividendos/${encodeURIComponent(ativo)}`, { method: "PUT", body: JSON.stringify({ valor }) })
  },
  resumo: (ano, mes) => request(`/api/resumo?ano=${ano}${mes ? `&mes=${mes}` : ""}`),
  previsao: (meses = 3) => request(`/api/previsao?meses=${meses}`)
};

// Um lancamento pode criar subcategoria nova (pelo nome): avisa quem mostra a lista de sugestoes.
function avisarSubcategorias(resposta) {
  window.dispatchEvent(new Event("financeiro:subcategorias"));
  return resposta;
}

export const money = (value) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value || 0));

// Campo de valor: so aceita digitos e um separador decimal (virgula ou ponto), com ate 2 casas.
export const valorDigitado = (texto) => {
  const limpo = String(texto ?? "").replace(/[^\d.,]/g, "");
  const ultimo = Math.max(limpo.lastIndexOf(","), limpo.lastIndexOf("."));
  if (ultimo < 0) return limpo;
  const inteiro = limpo.slice(0, ultimo).replace(/[.,]/g, "");
  return `${inteiro}${limpo[ultimo]}${limpo.slice(ultimo + 1).slice(0, 2)}`;
};

export const lerValor = (texto) => Number(valorDigitado(texto).replace(",", "."));

export const dateInput = (value) => new Date(value).toISOString().slice(0, 10);

export const dateBR = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" }).format(date);
};
