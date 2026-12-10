/** Regras puras do organograma: estrutura oficial (Diretoria COO/CEO → áreas → departamentos) e nível pelo cargo. */
export type NoOrganograma = { id: string; titulo: string; tipo: "exec" | "grupo" | "dep"; diretor?: RegExp; filhos?: NoOrganograma[] };

const dep = (id: string, titulo = id): NoOrganograma => ({ id, titulo, tipo: "dep" });
const grupo = (id: string, filhos: NoOrganograma[], titulo = id): NoOrganograma => ({ id, titulo, tipo: "grupo", filhos });

/** Hierarquia oficial validada pela Gestão de Pessoas (organograma.html). O id de cada nó é o valor salvo em "área". */
export const ESTRUTURA: NoOrganograma[] = [
  { id: "Diretoria COO", titulo: "Diretoria COO", tipo: "exec", diretor: /RENGEL/, filhos: [
    grupo("Administrativo e Gestão de Pessoas", [dep("Gestão de Pessoas"), dep("Administrativo")]),
    dep("Tecnologia"),
    dep("Financeiro"),
    dep("Controladoria"),
    dep("Qualidade"),
    grupo("Operação", [
      dep("Operação Importação Marítima", "Importação Marítima"),
      dep("Operação Exportação Marítima", "Exportação Marítima"),
      dep("Operação Importação Aérea", "Importação Aérea"),
      dep("Operação Exportação Aérea", "Exportação Aérea"),
    ]),
    grupo("Pricing", [
      grupo("Pricing Marítimo", [dep("Pricing Importação Marítima", "Importação Marítima"), dep("Pricing Exportação Marítima", "Exportação Marítima")]),
      grupo("Pricing Aéreo", [dep("Pricing Importação Aérea", "Importação Aérea"), dep("Pricing Exportação Aérea", "Exportação Aérea"), dep("Pricing Internacional")]),
    ]),
    dep("TLD"),
  ] },
  { id: "Diretoria CEO", titulo: "Diretoria CEO", tipo: "exec", diretor: /BERNARDES/, filhos: [
    grupo("Comercial SC e ES", [dep("Comercial SC"), dep("Comercial ES")]),
    grupo("Comercial RS e Caxias do Sul", [dep("Comercial RS"), dep("Adm. Caxias do Sul")]),
    dep("Comercial PR"),
    dep("Comercial SP"),
    dep("Comercial Nordeste"),
    dep("Marketing"),
  ] },
];

/** Reporte conjunto apenas na apresentação: não altera áreas, perfis ou liderança do SharePoint. */
export const SETORES_DIRETORIA = ["Gestão de Pessoas", "Tecnologia", "Qualidade"] as const;

function separarReporteConjunto(nos: NoOrganograma[]): NoOrganograma[] {
  return nos.filter((n) => !SETORES_DIRETORIA.some((id) => id === n.id)).flatMap((n) => {
    const filhos = n.filhos ? separarReporteConjunto(n.filhos) : null;
    if (n.id === "Administrativo e Gestão de Pessoas") return filhos ?? [];
    return [filhos ? { ...n, filhos } : n];
  });
}

export const ESTRUTURA_VISUAL = {
  compartilhados: SETORES_DIRETORIA.map((id) => dep(id)),
  executivos: separarReporteConjunto(ESTRUTURA),
};

function ids(nos: NoOrganograma[]): string[] {
  return nos.flatMap((n) => (n.tipo === "exec" ? ids(n.filhos ?? []) : [n.id, ...ids(n.filhos ?? [])]));
}
export const AREAS = ["Diretoria", ...ids(ESTRUTURA), "Outros"] as const;
export type Area = string;

export const NIVEIS = ["Diretoria", "Gerência", "Coordenação", "Supervisão", "Especialista", "Analista/consultor", "Sales ops/SDR", "Assistente", "Estágio", "Auxiliar", "Sem cargo"] as const;
export type Nivel = (typeof NIVEIS)[number];

/** Usa apenas datas persistidas de sincronização e edição; consultar a página não é uma atualização. */
export function ultimaAtualizacaoOrganograma(datas: (string | null | undefined)[]): string | null {
  let ultima: number | null = null;
  for (const data of datas) {
    if (!data) continue;
    const instante = Date.parse(data);
    if (Number.isFinite(instante) && (ultima === null || instante > ultima)) ultima = instante;
  }
  return ultima === null ? null : new Date(ultima).toISOString();
}

const norm = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

/** Departamentos do SharePoint → nó do organograma. Registros "guarda-chuva" ficam no grupo correspondente. */
const MAPA: Record<string, string> = {
  "GESTAO DE PESSOAS": "Gestão de Pessoas",
  "ADMINISTRATIVO": "Administrativo",
  "ADMINISTRATIVO E GESTAO DE PESSOAS": "Administrativo e Gestão de Pessoas",
  "TECNOLOGIA": "Tecnologia",
  "TI": "Tecnologia",
  "FINANCEIRO": "Financeiro",
  "CONTROLADORIA": "Controladoria",
  "FINANCEIRO E CONTROLADORIA": "Financeiro",
  "QUALIDADE": "Qualidade",
  "OPERACAO MULTIMODAL": "Operação",
  "OPERACAO IMPORTACAO MARITIMA": "Operação Importação Marítima",
  "OPERACAO EXPORTACAO MARITIMA": "Operação Exportação Marítima",
  "OPERACAO IMPORTACAO AEREA": "Operação Importação Aérea",
  "OPERACAO EXPORTACAO AEREA": "Operação Exportação Aérea",
  "PRICING IMPORTACAO E EXPORTACAO MARITIMA": "Pricing Marítimo",
  "PRICING IMPORTACAO E EXPORTACAO AEREA": "Pricing Aéreo",
  "PRICING IMPORTACAO MARITIMA": "Pricing Importação Marítima",
  "PRICING EXPORTACAO MARITIMA": "Pricing Exportação Marítima",
  "PRICING IMPORTACAO AEREA": "Pricing Importação Aérea",
  "PRICING EXPORTACAO AEREA": "Pricing Exportação Aérea",
  "PRICING INTERNACIONAL": "Pricing Internacional",
  "TLD": "TLD",
  "COMERCIAL NORDESTE": "Comercial Nordeste",
  "COMERCIAL SC": "Comercial SC",
  "COMERCIAL ES": "Comercial ES",
  "COMERCIAL RS": "Comercial RS",
  "ADMINISTRATIVO ESCRITORIO CAXIAS DO SUL": "Adm. Caxias do Sul",
  "COMERCIAL PR": "Comercial PR",
  "COMERCIAL SP": "Comercial SP",
  "MARKETING": "Marketing",
};

export function nivelDoCargo(cargo: string | null | undefined): Nivel {
  const c = norm(cargo);
  if (!c.trim()) return "Sem cargo";
  if (/\b(CEO|COO|CFO|DIRETORA?|SOCIOA?)\b/.test(c)) return "Diretoria";
  if (/GERENTE/.test(c)) return "Gerência";
  if (/COORDENADOR/.test(c)) return "Coordenação";
  if (/SUPERVISOR/.test(c)) return "Supervisão";
  if (/ESPECIALISTA/.test(c)) return "Especialista";
  if (/\bSDR\b|SALES OPS/.test(c)) return "Sales ops/SDR";
  if (/ESTAGI/.test(c)) return "Estágio";
  if (/AUXILIAR/.test(c)) return "Auxiliar";
  if (/ASSISTENTE/.test(c)) return "Assistente";
  return "Analista/consultor";
}

export function areaDoDepartamento(dep: string | null | undefined, cargo?: string | null): Area {
  if (nivelDoCargo(cargo) === "Diretoria") return "Diretoria";
  const d = norm(dep);
  const area = MAPA[d];
  if (area) return area;
  if (/DIRETORIA/.test(d)) return "Diretoria";
  return "Outros";
}

/** Área final: ajuste salvo prevalece sobre a dedução automática, desde que seja uma área válida. */
export function areaFinal(ajuste: string | null | undefined, dep: string | null, cargo: string | null): Area {
  return (AREAS as readonly string[]).includes(ajuste ?? "") ? (ajuste as Area) : areaDoDepartamento(dep, cargo);
}

/** Gestão exibida no cabeçalho, sem mover o cartão do departamento da pessoa. */
export function grupoGestaoOrganograma(pessoa: { nome: string; area: Area; nivel: Nivel }): Area | null {
  if (pessoa.area === "Administrativo e Gestão de Pessoas") return null;
  if (
    ["Comercial SC", "Comercial ES"].includes(pessoa.area) &&
    /^CAMILA\b.*\bTOPANOTTI\b/.test(norm(pessoa.nome))
  ) return "Comercial SC e ES";
  if (
    ["Comercial RS", "Adm. Caxias do Sul"].includes(pessoa.area) &&
    /^ANA\b.*\bBUENO\b/.test(norm(pessoa.nome))
  ) return "Comercial RS e Caxias do Sul";
  const grupos = idsGrupos(ESTRUTURA);
  return grupos.includes(pessoa.area) && ["Gerência", "Coordenação", "Supervisão"].includes(pessoa.nivel) ? pessoa.area : null;
}

function idsGrupos(nos: NoOrganograma[]): string[] {
  return nos.flatMap((n) => [...(n.tipo === "grupo" ? [n.id] : []), ...idsGrupos(n.filhos ?? [])]);
}

/** Projeção visual somente: mantém uma identidade e os ajustes corporativos originais. */
export function areasVisuaisOrganograma(pessoa: { nome: string; area: Area; nivel: Nivel }): Area[] {
  if (
    ["Administrativo e Gestão de Pessoas", "Administrativo", "Gestão de Pessoas"].includes(pessoa.area) &&
    pessoa.nivel === "Coordenação" && /^GABRIELLE\b.*\bROSSATO\b/.test(norm(pessoa.nome))
  ) return ["Administrativo", "Gestão de Pessoas"];
  if (
    ["Comercial SC", "Comercial ES"].includes(pessoa.area) &&
    ["Gerência", "Coordenação"].includes(pessoa.nivel) && /^CAMILA\b.*\bTOPANOTTI\b/.test(norm(pessoa.nome))
  ) return [pessoa.area, "Comercial Nordeste"];
  return [pessoa.area === "Administrativo e Gestão de Pessoas" ? "Administrativo" : pessoa.area];
}

/**
 * Líder imediato no organograma: entre os líderes sincronizados do SharePoint que estão visíveis na mesma área,
 * escolhe o de nível mais próximo acima do liderado (supervisor antes de coordenador, antes de gerência/diretoria).
 * Líderes de nível igual ou inferior são ignorados para evitar ciclos.
 */
/** O SharePoint guarda nomes em maiúsculas; no cartão seguem o padrão dos demais (partículas em minúsculas). */
export function nomeProprio(nome: string): string {
  return nome.trim().toLocaleLowerCase("pt-BR").split(/\s+/).map((p, i) => (i > 0 && /^(da|de|do|das|dos|e)$/.test(p) ? p : p.charAt(0).toLocaleUpperCase("pt-BR") + p.slice(1))).join(" ");
}

/** Prefixo dos cartões vindos só do SharePoint (sem conta Microsoft); nunca coincide com um ID de usuário. */
/** Dia civil de hoje em Brasília (AAAA-MM-DD). */
export const hojeBrasilia = (agora: Date = new Date()): string => agora.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

/** Só entra no organograma quem já foi admitido: admissão (AAAA-MM-DD) até hoje, ou sem data registrada (cadastros antigos). */
export function jaAdmitido(admissao: string | null | undefined, hoje: string): boolean {
  if (!admissao || !/^\d{4}-\d{2}-\d{2}$/.test(admissao)) return true;
  return admissao <= hoje;
}

export const PREFIXO_SEM_CONTA = "sp-";

/**
 * Quem não tem conta Microsoft não possui vínculos de liderança sincronizados: herda os líderes
 * dos colegas do mesmo departamento do SharePoint, e `liderImediato` escolhe o mais próximo.
 */
export function lideresPorDepartamento(pessoas: { departamento: string | null; lideres: string[] }[]): (departamento: string | null) => string[] {
  const m = new Map<string, Set<string>>();
  for (const p of pessoas) {
    const k = norm(p.departamento);
    if (!k) continue;
    const s = m.get(k) ?? new Set<string>();
    p.lideres.forEach((l) => s.add(l));
    m.set(k, s);
  }
  return (departamento) => [...(m.get(norm(departamento)) ?? [])];
}

export function liderImediato(
  pessoa: { nivel: Nivel; area: Area },
  lideres: { id: string; nivel: Nivel; area: Area }[],
): string | null {
  const meu = NIVEIS.indexOf(pessoa.nivel);
  let melhor: { id: string; i: number } | null = null;
  for (const l of lideres) {
    const i = NIVEIS.indexOf(l.nivel);
    if (l.area !== pessoa.area || i >= meu) continue;
    if (!melhor || i > melhor.i || (i === melhor.i && l.id < melhor.id)) melhor = { id: l.id, i };
  }
  return melhor?.id ?? null;
}
