/**
 * Validação e pré-visualização da importação de ponto (sem persistência).
 * Processa File/bytes com xlsx via parser existente; nunca devolve ID Tangerino ao cliente.
 */
import {
  dryRunAPartirDaPlanilha,
  parseCsvPonto,
  parseXlsxPonto,
  resumirParticipacaoPlanilha,
} from "./ponto-mapeamento-planilha.rules";
import type { RelatorioDryRunPonto } from "./ponto-mapeamento.rules";

export const LIMITE_BYTES_PLANILHA_PONTO = 5 * 1024 * 1024;
export const CAMPO_ARQUIVO_FORMDATA_PONTO = "arquivo";

export type LinhaPreviewImportacaoPonto = {
  linhaNumero: number;
  email: string;
  sharepointItemId: string;
  nome: string | null;
  departamento: string | null;
  regime: string | null;
  participaControle: boolean;
  /** Indica se há ID; o valor nunca é exposto. */
  possuiTangerinoId: boolean;
  resultado: "ok" | "aviso" | "erro";
  mensagens: string[];
};

export type PreviewImportacaoPonto = {
  podeAplicar: boolean;
  total: number;
  ok: number;
  avisos: number;
  erros: number;
  participantes: number;
  naoParticipantes: number;
  participantesComId: number;
  emailsAusentesNasRelacoes: string[];
  emailsSemCorrespondenciaSharePoint: string[];
  emailsValidosSemRelacoesHierarquicas: string[];
  linhas: LinhaPreviewImportacaoPonto[];
};

function erroAmigavelLeitura(): Error {
  return new Error("Não foi possível ler a planilha. Verifique se o arquivo está íntegro e no formato esperado.");
}

function nomeComExtensaoPermitida(nome: string): boolean {
  const n = nome.trim().toLowerCase();
  return n.endsWith(".xlsx") || n.endsWith(".csv");
}

function pareceZipXlsx(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

/** Extrai o File do FormData da server function (campo "arquivo"). */
export function extrairArquivoFormDataPonto(data: unknown): File {
  if (!(data instanceof FormData)) {
    throw new Error("Envie o arquivo da planilha pelo formulário.");
  }
  const valor = data.get(CAMPO_ARQUIVO_FORMDATA_PONTO);
  if (valor == null || valor === "") {
    throw new Error("Selecione um arquivo XLSX ou CSV para validar.");
  }
  if (!(valor instanceof File)) {
    throw new Error("Selecione um arquivo XLSX ou CSV para validar.");
  }
  if (!valor.size) {
    throw new Error("O arquivo enviado está vazio.");
  }
  return valor;
}

/**
 * Checagens de tamanho e extensão declarada (nome).
 * A decisão final de formato é pelo conteúdo em gerarPreviewImportacaoPonto.
 */
export function validarMetadadosArquivoPonto(file: File): void {
  if (file.size > LIMITE_BYTES_PLANILHA_PONTO) {
    throw new Error("O arquivo passa do limite de 5 MB.");
  }
  if (!nomeComExtensaoPermitida(file.name || "")) {
    throw new Error("Use um arquivo com extensão .xlsx ou .csv.");
  }
}

export function sanitizarPreviewImportacaoPonto(
  relatorio: RelatorioDryRunPonto,
  resumoParticipacao: { participantes: number; naoParticipantes: number },
): PreviewImportacaoPonto {
  return {
    podeAplicar: relatorio.podeAplicar,
    total: relatorio.total,
    ok: relatorio.ok,
    avisos: relatorio.avisos,
    erros: relatorio.erros,
    participantes: resumoParticipacao.participantes,
    naoParticipantes: resumoParticipacao.naoParticipantes,
    // Contagem por flag de presença de ID (valor nunca exposto); não reutiliza o métrico de registros válidos do dry-run.
    participantesComId: relatorio.linhas.filter((l) => l.participaControle && Boolean(l.tangerinoId)).length,
    emailsAusentesNasRelacoes: relatorio.emailsAusentesNasRelacoes,
    emailsSemCorrespondenciaSharePoint: relatorio.emailsSemCorrespondenciaSharePoint,
    emailsValidosSemRelacoesHierarquicas: relatorio.emailsValidosSemRelacoesHierarquicas,
    linhas: relatorio.linhas.map((l) => ({
      linhaNumero: l.linhaNumero,
      email: l.email,
      sharepointItemId: l.sharepointItemId,
      nome: l.nome,
      departamento: l.departamento,
      regime: l.regime,
      participaControle: l.participaControle,
      possuiTangerinoId: Boolean(l.tangerinoId),
      resultado: l.resultado,
      mensagens: l.mensagens,
    })),
  };
}

/** Garante que a prévia serializada não contenha IDs conhecidos da carga. */
export function previewContemIdTangerino(preview: PreviewImportacaoPonto, idsProibidos: readonly string[]): boolean {
  const json = JSON.stringify(preview);
  return idsProibidos.some((id) => id && json.includes(id));
}

/**
 * Lê bytes do File/Blob sem depender só de arrayBuffer (jsdom de teste não implementa).
 * No servidor Node/undici e no browser moderno usa arrayBuffer; fallback via Response.
 */
export async function lerBytesArquivoPonto(file: Blob): Promise<Uint8Array> {
  try {
    if (typeof file.arrayBuffer === "function") {
      return new Uint8Array(await file.arrayBuffer());
    }
  } catch {
    /* tenta fallback */
  }
  try {
    if (typeof Response !== "undefined") {
      return new Uint8Array(await new Response(file).arrayBuffer());
    }
  } catch {
    /* segue para erro amigável */
  }
  throw erroAmigavelLeitura();
}

export type ProcessamentoImportacaoPonto = {
  arquivoNome: string;
  bytes: Uint8Array;
  relatorio: RelatorioDryRunPonto;
  preview: PreviewImportacaoPonto;
};

/**
 * Lê e valida o arquivo; devolve bytes + dry-run bruto + prévia sanitizada.
 * Sem banco: contexto de hierarquia/SharePoint vazio (avisos informativos).
 */
export async function processarArquivoImportacaoPonto(file: File): Promise<ProcessamentoImportacaoPonto> {
  validarMetadadosArquivoPonto(file);

  const bytes = await lerBytesArquivoPonto(file);
  if (!bytes.length) throw new Error("O arquivo enviado está vazio.");
  if (bytes.length > LIMITE_BYTES_PLANILHA_PONTO) {
    throw new Error("O arquivo passa do limite de 5 MB.");
  }

  const preferCsv = (file.name || "").trim().toLowerCase().endsWith(".csv");
  let parsed = preferCsv
    ? parseCsvPonto(new TextDecoder("utf-8", { fatal: false }).decode(bytes))
    : pareceZipXlsx(bytes)
      ? parseXlsxPonto(bytes)
      : parseCsvPonto(new TextDecoder("utf-8", { fatal: false }).decode(bytes));

  if (!parsed.ok && !preferCsv && pareceZipXlsx(bytes)) {
    throw erroAmigavelLeitura();
  }
  if (!parsed.ok && preferCsv) {
    // Nome .csv mas conteúdo ZIP/XLSX: tenta XLSX pelo conteúdo.
    if (pareceZipXlsx(bytes)) parsed = parseXlsxPonto(bytes);
  }
  if (!parsed.ok && !preferCsv && !pareceZipXlsx(bytes)) {
    parsed = parseCsvPonto(new TextDecoder("utf-8", { fatal: false }).decode(bytes));
  }
  if (!parsed.ok) throw erroAmigavelLeitura();

  const relatorio = dryRunAPartirDaPlanilha(parsed.linhas, {
    emailsNasRelacoes: new Set(),
    emailsNoSharePoint: new Set(),
  });
  const resumo = resumirParticipacaoPlanilha(parsed.linhas);
  return {
    arquivoNome: (file.name || "planilha.xlsx").trim() || "planilha.xlsx",
    bytes,
    relatorio,
    preview: sanitizarPreviewImportacaoPonto(relatorio, resumo),
  };
}

/** Prévia sanitizada (sem persistência). */
export async function gerarPreviewImportacaoPonto(file: File): Promise<PreviewImportacaoPonto> {
  const r = await processarArquivoImportacaoPonto(file);
  return r.preview;
}
