/**
 * Parser puro da planilha de mapeamento de ponto (aba Mapeamento).
 * Não valida elegibilidade nem chama APIs — só normaliza e mapeia para LinhaPlanilhaPonto.
 */
import * as XLSX from "xlsx";
import { normalizarEmail } from "./departamentos.rules";
import {
  parseParticipaControle,
  validarCargaPonto,
  type ContextoValidacaoPonto,
  type LinhaPlanilhaPonto,
  type RelatorioDryRunPonto,
} from "./ponto-mapeamento.rules";

export const ABA_MAPEAMENTO_PONTO = "Mapeamento";

/** Campos obrigatórios no cabeçalho (após normalização de nome). */
export const CAMPOS_OBRIGATORIOS_PLANILHA = [
  "email_corporativo",
  "sharepoint_item_id",
  "participa_controle_ponto",
] as const;

type CampoPlanilha =
  | "email_corporativo"
  | "sharepoint_item_id"
  | "nome"
  | "departamento"
  | "regime"
  | "nivel_hierarquico"
  | "gestor_direto_email"
  | "participa_controle_ponto"
  | "tangerino_id"
  | "situacao_cadastro";

/** Sinônimos de cabeçalho → campo interno (chave já normalizada). */
const ALIASES: Record<string, CampoPlanilha> = {
  "e-mail corporativo (sharepoint/portal)": "email_corporativo",
  "email corporativo (sharepoint/portal)": "email_corporativo",
  "e-mail corporativo": "email_corporativo",
  "email corporativo": "email_corporativo",
  email_corporativo: "email_corporativo",
  email: "email_corporativo",
  "id interno (sharepoint)": "sharepoint_item_id",
  "id interno sharepoint": "sharepoint_item_id",
  sharepoint_item_id: "sharepoint_item_id",
  "id sharepoint": "sharepoint_item_id",
  colaborador: "nome",
  nome: "nome",
  departamento: "departamento",
  regime: "regime",
  "papel na hierarquia": "nivel_hierarquico",
  nivel_hierarquico: "nivel_hierarquico",
  "e-mail corporativo gestor direto": "gestor_direto_email",
  "email corporativo gestor direto": "gestor_direto_email",
  gestor_direto_email: "gestor_direto_email",
  "participa do controle de ponto?": "participa_controle_ponto",
  "participa do controle de ponto": "participa_controle_ponto",
  participa_controle_ponto: "participa_controle_ponto",
  "id tangerino": "tangerino_id",
  tangerino_id: "tangerino_id",
  "situacao cruzamento api": "situacao_cadastro",
  "situação cruzamento api": "situacao_cadastro",
  situacao_cadastro: "situacao_cadastro",
  situação_cadastro: "situacao_cadastro",
};

export type ParsePlanilhaPontoOk = {
  ok: true;
  origem: "xlsx" | "csv" | "objetos";
  aba: string | null;
  linhas: LinhaPlanilhaPonto[];
};

export type ParsePlanilhaPontoErro = {
  ok: false;
  erro: string;
};

export type ParsePlanilhaPontoResultado = ParsePlanilhaPontoOk | ParsePlanilhaPontoErro;

export type ResumoParticipacaoPlanilha = {
  total: number;
  participantes: number;
  naoParticipantes: number;
  participacaoIndefinida: number;
};

export function normalizarCabecalhoPlanilha(cabecalho: string): string {
  return cabecalho
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\u00a0/g, " ")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function textoCelula(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string") return v.replace(/\u00a0/g, " ").trim();
  if (typeof v === "number" || typeof v === "boolean") return String(v).trim();
  return String(v).replace(/\u00a0/g, " ").trim();
}

function linhaVazia(valores: Record<CampoPlanilha, string>): boolean {
  return !(
    valores.email_corporativo ||
    valores.sharepoint_item_id ||
    valores.nome ||
    valores.participa_controle_ponto ||
    valores.tangerino_id
  );
}

/** Resolve o mapa cabeçalho-original → campo interno; falha se faltar obrigatório. */
export function resolverMapaCabecalhos(cabecalhos: string[]): { ok: true; mapa: Map<string, CampoPlanilha> } | { ok: false; erro: string } {
  const mapa = new Map<string, CampoPlanilha>();
  const usados = new Set<CampoPlanilha>();
  for (const bruto of cabecalhos) {
    if (!bruto?.trim()) continue;
    const chave = normalizarCabecalhoPlanilha(bruto);
    const campo = ALIASES[chave];
    if (!campo) continue;
    if (usados.has(campo)) {
      return { ok: false, erro: `Cabeçalho duplicado para o campo ${campo}.` };
    }
    usados.add(campo);
    mapa.set(bruto, campo);
  }
  const faltando = CAMPOS_OBRIGATORIOS_PLANILHA.filter((c) => !usados.has(c));
  if (faltando.length) {
    return {
      ok: false,
      erro: `Colunas obrigatórias ausentes: ${faltando.join(", ")}.`,
    };
  }
  return { ok: true, mapa };
}

function valoresDaLinha(row: Record<string, unknown>, mapa: Map<string, CampoPlanilha>): Record<CampoPlanilha, string> {
  const out = {
    email_corporativo: "",
    sharepoint_item_id: "",
    nome: "",
    departamento: "",
    regime: "",
    nivel_hierarquico: "",
    gestor_direto_email: "",
    participa_controle_ponto: "",
    tangerino_id: "",
    situacao_cadastro: "",
  } satisfies Record<CampoPlanilha, string>;
  for (const [cabecalho, campo] of mapa) {
    if (cabecalho in row) out[campo] = textoCelula(row[cabecalho]);
  }
  return out;
}

/**
 * Converte uma linha de objeto (chaves = cabeçalhos da planilha) em LinhaPlanilhaPonto.
 * Retorna null se a linha for considerada vazia.
 */
export function mapearLinhaPlanilhaPonto(
  row: Record<string, unknown>,
  mapa: Map<string, CampoPlanilha>,
): LinhaPlanilhaPonto | null {
  const v = valoresDaLinha(row, mapa);
  if (linhaVazia(v)) return null;

  const participaBruto = v.participa_controle_ponto;
  const participaParse = parseParticipaControle(participaBruto);
  const participa_controle_ponto: string | boolean =
    participaParse === true ? "sim" : participaParse === false ? "nao" : participaBruto;

  return {
    email_corporativo: v.email_corporativo ? normalizarEmail(v.email_corporativo) : "",
    sharepoint_item_id: v.sharepoint_item_id,
    nome: v.nome || null,
    departamento: v.departamento || null,
    regime: v.regime || null,
    nivel_hierarquico: v.nivel_hierarquico || null,
    gestor_direto_email: v.gestor_direto_email ? normalizarEmail(v.gestor_direto_email) : null,
    participa_controle_ponto,
    tangerino_id: v.tangerino_id || null,
    situacao_cadastro: v.situacao_cadastro || null,
  };
}

export function parseObjetosPlanilhaPonto(rows: Record<string, unknown>[]): ParsePlanilhaPontoResultado {
  if (!rows.length) return { ok: false, erro: "Planilha sem linhas de dados." };
  const cabecalhos = Object.keys(rows[0] ?? {});
  const resolvido = resolverMapaCabecalhos(cabecalhos);
  if (!resolvido.ok) return resolvido;

  const linhas: LinhaPlanilhaPonto[] = [];
  for (const row of rows) {
    const mapped = mapearLinhaPlanilhaPonto(row, resolvido.mapa);
    if (mapped) linhas.push(mapped);
  }
  if (!linhas.length) return { ok: false, erro: "Nenhuma linha de dados válida encontrada." };
  return { ok: true, origem: "objetos", aba: null, linhas };
}

/** Contagens de participação sem expor IDs Tangerino. */
export function resumirParticipacaoPlanilha(linhas: LinhaPlanilhaPonto[]): ResumoParticipacaoPlanilha {
  let participantes = 0;
  let naoParticipantes = 0;
  let participacaoIndefinida = 0;
  for (const l of linhas) {
    const p = parseParticipaControle(l.participa_controle_ponto);
    if (p === true) participantes++;
    else if (p === false) naoParticipantes++;
    else participacaoIndefinida++;
  }
  return { total: linhas.length, participantes, naoParticipantes, participacaoIndefinida };
}

/** Encaminha às regras de dry-run já existentes (sem revalidar no parser). */
export function dryRunAPartirDaPlanilha(
  linhas: LinhaPlanilhaPonto[],
  ctx: ContextoValidacaoPonto,
): RelatorioDryRunPonto {
  return validarCargaPonto(linhas, ctx);
}

function planilhaParaObjetos(sheet: XLSX.WorkSheet): Record<string, unknown>[] {
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: null,
    raw: false,
    blankrows: false,
  });
}

export function parseXlsxPonto(dados: ArrayBuffer | Uint8Array | Buffer): ParsePlanilhaPontoResultado {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(dados, { type: "buffer", cellDates: false });
  } catch {
    return { ok: false, erro: "Arquivo XLSX inválido ou corrompido." };
  }
  if (!wb.SheetNames.length) return { ok: false, erro: "Arquivo XLSX sem abas." };

  const nomeAba = wb.SheetNames.find((n) => normalizarCabecalhoPlanilha(n) === normalizarCabecalhoPlanilha(ABA_MAPEAMENTO_PONTO));
  if (!nomeAba) {
    return { ok: false, erro: `Aba "${ABA_MAPEAMENTO_PONTO}" não encontrada no arquivo.` };
  }
  const sheet = wb.Sheets[nomeAba];
  if (!sheet) return { ok: false, erro: `Aba "${ABA_MAPEAMENTO_PONTO}" vazia ou ilegível.` };

  const rows = planilhaParaObjetos(sheet);
  if (!rows.length) return { ok: false, erro: "Aba Mapeamento sem linhas de dados." };

  const parsed = parseObjetosPlanilhaPonto(rows);
  if (!parsed.ok) return parsed;
  return { ...parsed, origem: "xlsx", aba: nomeAba };
}

export function parseCsvPonto(csv: string): ParsePlanilhaPontoResultado {
  const texto = csv.replace(/^\uFEFF/, "").trim();
  if (!texto) return { ok: false, erro: "Arquivo CSV vazio." };
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(texto, { type: "string" });
  } catch {
    return { ok: false, erro: "Arquivo CSV inválido." };
  }
  const nome = wb.SheetNames[0];
  if (!nome) return { ok: false, erro: "Arquivo CSV sem dados." };
  const sheet = wb.Sheets[nome];
  if (!sheet) return { ok: false, erro: "Arquivo CSV sem dados." };
  const rows = planilhaParaObjetos(sheet);
  if (!rows.length) return { ok: false, erro: "Arquivo CSV sem linhas de dados." };
  const parsed = parseObjetosPlanilhaPonto(rows);
  if (!parsed.ok) return parsed;
  return { ...parsed, origem: "csv", aba: null };
}
