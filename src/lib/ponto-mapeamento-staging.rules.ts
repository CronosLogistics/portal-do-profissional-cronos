/**
 * Regras puras do staging de importação de ponto (sem I/O de banco).
 * Relatório/respostas ao cliente nunca incluem valores de tangerino_id.
 */
import { createHash } from "node:crypto";
import type { LinhaPreviewImportacaoPonto, PreviewImportacaoPonto } from "./ponto-mapeamento-importacao.rules";
import type { ModoCargaPonto, RelatorioDryRunPonto, StatusCargaPonto } from "./ponto-mapeamento.rules";

export const CAMPO_MODO_FORMDATA_PONTO = "modo";

export type LinhaRpcStagingPonto = {
  linha_numero: number;
  email_corporativo: string;
  sharepoint_item_id: string | null;
  nome: string | null;
  departamento: string | null;
  regime: string | null;
  nivel_hierarquico: string | null;
  gestor_direto_email: string | null;
  participa_controle: boolean;
  /** Persistido só no banco via RPC; nunca devolver ao cliente. */
  tangerino_id: string | null;
  situacao_cadastro: string | null;
  resultado: "ok" | "aviso" | "erro";
  mensagens: string[];
};

export type ResumoCargaPonto = {
  cargaId: string;
  status: StatusCargaPonto;
  modo: ModoCargaPonto;
  arquivoNome: string;
  criadoEm: string;
  criadoPor: string | null;
  totalLinhas: number;
  ok: number;
  avisos: number;
  erros: number;
  temErros: boolean;
  participantes: number;
  naoParticipantes: number;
  participantesComId: number;
};

export type LinhaConsultaStagingPonto = {
  linhaNumero: number;
  email: string;
  sharepointItemId: string | null;
  nome: string | null;
  departamento: string | null;
  regime: string | null;
  nivelHierarquico: string | null;
  gestorDiretoEmail: string | null;
  participaControle: boolean;
  possuiTangerinoId: boolean;
  situacaoCadastro: string | null;
  resultado: "ok" | "aviso" | "erro";
  mensagens: string[];
};

export type DetalheCargaPonto = ResumoCargaPonto & {
  relatorio: PreviewImportacaoPonto | null;
  linhas: LinhaConsultaStagingPonto[];
};

export type ResultadoGravacaoStagingPonto = {
  cargaId: string;
  status: "dry_run";
  totalLinhas: number;
  temErros: boolean;
  preview: PreviewImportacaoPonto;
};

/** SHA-256 hex (64 chars) dos bytes reais — cálculo exclusivo do servidor. */
export function calcularHashSha256Planilha(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/**
 * Nome-base seguro para persistir/devolver: sem caminhos, sem controles, máx. 255.
 */
export function sanitizarNomeArquivoPlanilha(nome: unknown): string {
  const bruto = typeof nome === "string" ? nome : "";
  const unificado = bruto.replace(/\\/g, "/");
  const segmentos = unificado.split("/");
  let base = (segmentos[segmentos.length - 1] ?? "").replace(/[\u0000-\u001F\u007F\u0080-\u009F]/g, "").trim();
  if (!base) base = "planilha.xlsx";
  if (base.length > 255) base = base.slice(0, 255);
  return base;
}

export function extrairModoFormDataPonto(data: FormData): ModoCargaPonto {
  const bruto = String(data.get(CAMPO_MODO_FORMDATA_PONTO) ?? "substituicao_total").trim();
  if (bruto === "incremental" || bruto === "substituicao_total") return bruto;
  throw new Error("Modo de importação inválido.");
}

export function coletarIdsTangerinoRelatorio(relatorio: RelatorioDryRunPonto): string[] {
  const ids = new Set<string>();
  for (const l of relatorio.linhas) {
    const id = l.tangerinoId?.trim();
    if (id) ids.add(id);
  }
  for (const id of relatorio.tangerinoDuplicados) {
    const t = id?.trim();
    if (t) ids.add(t);
  }
  return [...ids];
}

/** Remove valores proibidos das mensagens (ex.: IDs Tangerino). */
export function sanitizarMensagensStaging(mensagens: unknown, idsProibidos: readonly string[] = []): string[] {
  if (!Array.isArray(mensagens)) return [];
  const ids = idsProibidos
    .map((id) => id.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  return mensagens
    .filter((m): m is string => typeof m === "string")
    .map((m) => {
      let out = m;
      for (const id of ids) {
        if (out.includes(id)) out = out.split(id).join("[oculto]");
      }
      return out;
    });
}

function numeroNaoNegativo(v: unknown, fallback = 0): number {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback;
}

function textoOuVazio(v: unknown): string {
  return typeof v === "string" ? v : "";
}

function textoOuNulo(v: unknown): string | null {
  return typeof v === "string" ? v : v == null ? null : null;
}

function resultadoLinha(v: unknown): "ok" | "aviso" | "erro" {
  return v === "ok" || v === "aviso" || v === "erro" ? v : "erro";
}

function sanitizarLinhaPreview(
  bruto: unknown,
  idsProibidos: readonly string[],
): LinhaPreviewImportacaoPonto | null {
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return null;
  const l = bruto as Record<string, unknown>;
  const linhaNumero = numeroNaoNegativo(l["linhaNumero"], -1);
  if (linhaNumero < 1) return null;
  return {
    linhaNumero,
    email: textoOuVazio(l["email"]),
    sharepointItemId: textoOuVazio(l["sharepointItemId"]),
    nome: textoOuNulo(l["nome"]),
    departamento: textoOuNulo(l["departamento"]),
    regime: textoOuNulo(l["regime"]),
    participaControle: l["participaControle"] === true,
    possuiTangerinoId: l["possuiTangerinoId"] === true,
    resultado: resultadoLinha(l["resultado"]),
    mensagens: sanitizarMensagensStaging(l["mensagens"], idsProibidos),
  };
}

/**
 * Constrói o relatório jsonb explicitamente (sem spread).
 * Campos inesperados — inclusive tangerino* — são descartados.
 */
export function montarRelatorioRpcStaging(
  preview: PreviewImportacaoPonto,
  idsProibidos: readonly string[] = [],
): PreviewImportacaoPonto {
  const linhas = (Array.isArray(preview.linhas) ? preview.linhas : [])
    .map((l) => sanitizarLinhaPreview(l, idsProibidos))
    .filter((l): l is LinhaPreviewImportacaoPonto => l != null);

  return {
    podeAplicar: preview.podeAplicar === true,
    total: numeroNaoNegativo(preview.total),
    ok: numeroNaoNegativo(preview.ok),
    avisos: numeroNaoNegativo(preview.avisos),
    erros: numeroNaoNegativo(preview.erros),
    participantes: numeroNaoNegativo(preview.participantes),
    naoParticipantes: numeroNaoNegativo(preview.naoParticipantes),
    participantesComId: numeroNaoNegativo(preview.participantesComId),
    emailsAusentesNasRelacoes: Array.isArray(preview.emailsAusentesNasRelacoes)
      ? preview.emailsAusentesNasRelacoes.filter((e): e is string => typeof e === "string")
      : [],
    emailsSemCorrespondenciaSharePoint: Array.isArray(preview.emailsSemCorrespondenciaSharePoint)
      ? preview.emailsSemCorrespondenciaSharePoint.filter((e): e is string => typeof e === "string")
      : [],
    emailsValidosSemRelacoesHierarquicas: Array.isArray(preview.emailsValidosSemRelacoesHierarquicas)
      ? preview.emailsValidosSemRelacoesHierarquicas.filter((e): e is string => typeof e === "string")
      : [],
    linhas,
  };
}

/** Payload de linhas para a RPC (inclui tangerino_id só para persistência). */
export function montarLinhasRpcStaging(relatorio: RelatorioDryRunPonto): LinhaRpcStagingPonto[] {
  const ids = coletarIdsTangerinoRelatorio(relatorio);
  return relatorio.linhas.map((l) => ({
    linha_numero: l.linhaNumero,
    email_corporativo: l.email,
    sharepoint_item_id: l.sharepointItemId || null,
    nome: l.nome,
    departamento: l.departamento,
    regime: l.regime,
    nivel_hierarquico: l.nivelHierarquico,
    gestor_direto_email: l.gestorDiretoEmail,
    participa_controle: l.participaControle,
    tangerino_id: l.participaControle ? l.tangerinoId : null,
    situacao_cadastro: l.situacao,
    resultado: l.resultado,
    mensagens: sanitizarMensagensStaging(l.mensagens, ids),
  }));
}

export function sanitizarLinhaConsultaStaging(
  row: {
    linha_numero: number;
    email_corporativo: string;
    sharepoint_item_id: string | null;
    nome: string | null;
    departamento: string | null;
    regime: string | null;
    nivel_hierarquico: string | null;
    gestor_direto_email: string | null;
    participa_controle: boolean;
    tangerino_id?: string | null;
    situacao_cadastro: string | null;
    resultado: string;
    mensagens: string[] | null;
  },
  idsProibidos: readonly string[] = [],
): LinhaConsultaStagingPonto {
  const idLinha = row.tangerino_id?.trim() || "";
  const ids = idLinha ? [...idsProibidos, idLinha] : [...idsProibidos];
  return {
    linhaNumero: row.linha_numero,
    email: row.email_corporativo,
    sharepointItemId: row.sharepoint_item_id,
    nome: row.nome,
    departamento: row.departamento,
    regime: row.regime,
    nivelHierarquico: row.nivel_hierarquico,
    gestorDiretoEmail: row.gestor_direto_email,
    participaControle: row.participa_controle,
    possuiTangerinoId: Boolean(idLinha),
    situacaoCadastro: row.situacao_cadastro,
    resultado: resultadoLinha(row.resultado),
    mensagens: sanitizarMensagensStaging(row.mensagens, ids),
  };
}

export function parseRelatorioSalvo(valor: unknown, idsProibidos: readonly string[] = []): PreviewImportacaoPonto | null {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return null;
  const o = valor as Record<string, unknown>;
  if (!Array.isArray(o["linhas"])) return null;

  // Constrói só com campos permitidos — ignora tangerino_id, tangerinoDuplicados, etc.
  return montarRelatorioRpcStaging(
    {
      podeAplicar: o["podeAplicar"] === true,
      total: numeroNaoNegativo(o["total"]),
      ok: numeroNaoNegativo(o["ok"]),
      avisos: numeroNaoNegativo(o["avisos"]),
      erros: numeroNaoNegativo(o["erros"]),
      participantes: numeroNaoNegativo(o["participantes"]),
      naoParticipantes: numeroNaoNegativo(o["naoParticipantes"]),
      participantesComId: numeroNaoNegativo(o["participantesComId"]),
      emailsAusentesNasRelacoes: Array.isArray(o["emailsAusentesNasRelacoes"])
        ? o["emailsAusentesNasRelacoes"].filter((e): e is string => typeof e === "string")
        : [],
      emailsSemCorrespondenciaSharePoint: Array.isArray(o["emailsSemCorrespondenciaSharePoint"])
        ? o["emailsSemCorrespondenciaSharePoint"].filter((e): e is string => typeof e === "string")
        : [],
      emailsValidosSemRelacoesHierarquicas: Array.isArray(o["emailsValidosSemRelacoesHierarquicas"])
        ? o["emailsValidosSemRelacoesHierarquicas"].filter((e): e is string => typeof e === "string")
        : [],
      linhas: o["linhas"] as LinhaPreviewImportacaoPonto[],
    },
    idsProibidos,
  );
}

export function montarResumoCargaPonto(args: {
  id: string;
  status: string;
  modo: string;
  arquivo_nome: string;
  criado_em: string;
  criado_por: string | null;
  relatorio: unknown;
  totalLinhas: number;
  idsProibidos?: readonly string[];
}): ResumoCargaPonto {
  const preview = parseRelatorioSalvo(args.relatorio, args.idsProibidos ?? []);
  return {
    cargaId: args.id,
    status: args.status as StatusCargaPonto,
    modo: args.modo as ModoCargaPonto,
    arquivoNome: sanitizarNomeArquivoPlanilha(args.arquivo_nome),
    criadoEm: args.criado_em,
    criadoPor: args.criado_por,
    totalLinhas: args.totalLinhas,
    ok: preview?.ok ?? 0,
    avisos: preview?.avisos ?? 0,
    erros: preview?.erros ?? 0,
    temErros: (preview?.erros ?? 0) > 0,
    participantes: preview?.participantes ?? 0,
    naoParticipantes: preview?.naoParticipantes ?? 0,
    participantesComId: preview?.participantesComId ?? 0,
  };
}

/** Converte erros Postgres/RPC em mensagem amigável sem repassar detalhes nem IDs. */
export function erroAmigavelPontoStaging(erro: unknown): Error {
  const bruto =
    erro && typeof erro === "object" && "message" in erro
      ? String((erro as { message: unknown }).message)
      : erro instanceof Error
        ? erro.message
        : "";
  const m = bruto.toLowerCase();

  if (m.includes("carga aberta")) {
    return new Error("Já existe uma carga aberta para este arquivo. Cancele a anterior antes de reenviar.");
  }
  if (m.includes("hash do arquivo inválido")) {
    return new Error("Não foi possível validar o arquivo. Tente novamente.");
  }
  if (m.includes("resultado=erro") || m.includes("com resultado")) {
    return new Error("A carga possui linhas com erro e não pode ser marcada como pronta.");
  }
  if (m.includes("transição") || m.includes("status=")) {
    return new Error("Esta operação não é permitida para o status atual da carga.");
  }
  if (m.includes("não encontrada") || m.includes("nao encontrada")) {
    return new Error("Carga não encontrada.");
  }
  if (m.includes("quantidade de linhas inconsistente") || m.includes("linhas do staging")) {
    return new Error("Não foi possível gravar o staging da planilha. Tente novamente.");
  }
  console.error("[ponto-staging] falha operacional");
  return new Error("Não foi possível concluir a operação de staging. Tente novamente.");
}

/**
 * Detecta propriedades JSON/objeto `tangerino_id` ou `tangerinoId` em qualquer profundidade.
 * Usa inspeção estrutural (não substring frágil) + confirmação no JSON serializado.
 */
export function respostaContemCampoTangerino(valor: unknown): boolean {
  const chaveProibida = (k: string) => k === "tangerino_id" || k === "tangerinoId";

  const visitar = (v: unknown): boolean => {
    if (v == null) return false;
    if (Array.isArray(v)) return v.some(visitar);
    if (typeof v === "object") {
      for (const [k, filho] of Object.entries(v as Record<string, unknown>)) {
        if (chaveProibida(k)) return true;
        if (visitar(filho)) return true;
      }
    }
    return false;
  };

  if (visitar(valor)) return true;

  // Reforço sobre o payload serializado / strings JSON.
  // Padrões exatos: /"tangerino_id"\s*:/ e /"tangerinoId"\s*:/
  const json = typeof valor === "string" ? valor : JSON.stringify(valor);
  if (typeof json !== "string") return false;
  const reTangerinoSnake = /"tangerino_id"\s*:/;
  const reTangerinoCamel = /"tangerinoId"\s*:/;
  return reTangerinoSnake.test(json) || reTangerinoCamel.test(json);
}

/**
 * Detecta valores de IDs Tangerino proibidos em qualquer profundidade da resposta
 * (objetos, arrays e strings JSON), sem depender só de JSON.stringify no valor bruto.
 */
export function respostaContemIdsTangerino(valor: unknown, idsProibidos: readonly string[]): boolean {
  const ids = idsProibidos.map((id) => id.trim()).filter(Boolean);
  if (!ids.length || valor == null) return false;

  const contemId = (texto: string) => ids.some((id) => texto.includes(id));

  const visitar = (v: unknown): boolean => {
    if (v == null) return false;
    if (typeof v === "string") return contemId(v);
    if (typeof v === "number" || typeof v === "boolean") return false;
    if (Array.isArray(v)) return v.some(visitar);
    if (typeof v === "object") {
      return Object.values(v as Record<string, unknown>).some(visitar);
    }
    return false;
  };

  if (visitar(valor)) return true;

  const json = typeof valor === "string" ? valor : JSON.stringify(valor);
  return typeof json === "string" && contemId(json);
}
