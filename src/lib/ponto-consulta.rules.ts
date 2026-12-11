/**
 * Escopo e consulta de ponto: hierarquia (departamento_relacoes) ∩ mapeamento + DTO de batidas.
 * tangerino_id / employeeId nunca entram no DTO devolvido ao cliente.
 */
import { normalizarEmail } from "./departamentos.rules";
import {
  elegiveisParaConsultaTangerino,
  type RegistroPontoMapeamento,
} from "./ponto-mapeamento.rules";
import {
  respostaContemCampoTangerino,
  respostaContemIdsTangerino,
} from "./ponto-mapeamento-staging.rules";
import {
  periodoConsultaParaMillis,
  type BatidaTangerino,
  type PaginaBatidasTangerino,
} from "./tangerino.rules";

export type RelacaoEmailPonto = {
  lider_email: string;
  liderado_email: string;
};

/** Profissional no escopo do gestor, sem ID Tangerino. */
export type ProfissionalEscopoPonto = {
  email: string;
  nome: string | null;
  situacao: string | null;
  /** true só se participa do controle e tem ID no mapeamento (ID não é exposto). */
  podeConsultar: boolean;
};

export type ResultadoEscopoConsultaPonto = {
  temLiderados: boolean;
  profissionais: ProfissionalEscopoPonto[];
  /** Subconjunto com podeConsultar === true. */
  consultaveis: number;
};

export function emailsLideradosDoGestorPonto(
  relacoes: readonly RelacaoEmailPonto[],
  emailGestor: string,
): string[] {
  const gestor = normalizarEmail(emailGestor);
  if (!gestor) return [];
  const set = new Set<string>();
  for (const r of relacoes) {
    if (normalizarEmail(r.lider_email) !== gestor) continue;
    const liderado = normalizarEmail(r.liderado_email);
    if (liderado && liderado !== gestor) set.add(liderado);
  }
  return [...set].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/**
 * Cruza hierarquia com mapeamento.
 * Inclui quem está no escopo e no mapeamento; `podeConsultar` exige participa + ID.
 * Nomes opcionais (ex.: profiles) entram só como rótulo.
 */
export function montarEscopoConsultaPonto(args: {
  emailGestor: string;
  relacoes: readonly RelacaoEmailPonto[];
  mapeamento: readonly RegistroPontoMapeamento[];
  nomesPorEmail?: ReadonlyMap<string, string | null>;
}): ResultadoEscopoConsultaPonto {
  const liderados = emailsLideradosDoGestorPonto(args.relacoes, args.emailGestor);
  const autorizados = new Set(liderados);
  const porEmail = new Map(
    args.mapeamento.map((r) => [normalizarEmail(r.email_corporativo), r] as const),
  );
  const elegiveis = new Set(
    elegiveisParaConsultaTangerino([...args.mapeamento], autorizados).map((r) =>
      normalizarEmail(r.email_corporativo),
    ),
  );

  const profissionais: ProfissionalEscopoPonto[] = [];
  for (const email of liderados) {
    const reg = porEmail.get(email);
    if (!reg) continue;
    const nome = args.nomesPorEmail?.get(email) ?? null;
    profissionais.push({
      email,
      nome: nome?.trim() ? nome.trim() : null,
      situacao: reg.situacao,
      podeConsultar: elegiveis.has(email),
    });
  }

  return {
    temLiderados: liderados.length > 0,
    profissionais,
    consultaveis: profissionais.filter((p) => p.podeConsultar).length,
  };
}

/** Resolve ID Tangerino só no servidor, se o alvo estiver no escopo e for consultável. */
export function resolverTangerinoIdNoEscopo(args: {
  emailGestor: string;
  emailAlvo: string;
  relacoes: readonly RelacaoEmailPonto[];
  mapeamento: readonly RegistroPontoMapeamento[];
}): string | null {
  const alvo = normalizarEmail(args.emailAlvo);
  const autorizados = new Set(emailsLideradosDoGestorPonto(args.relacoes, args.emailGestor));
  if (!autorizados.has(alvo)) return null;
  const elegivel = elegiveisParaConsultaTangerino([...args.mapeamento], autorizados).find(
    (r) => normalizarEmail(r.email_corporativo) === alvo,
  );
  return elegivel?.tangerino_id ?? null;
}

export function garantirRespostaEscopoPontoSegura<T>(valor: T): T {
  if (respostaContemCampoTangerino(valor)) {
    console.error("[ponto-consulta] resposta bloqueada: campo tangerino detectado");
    throw new Error("Não foi possível carregar o escopo de ponto. Tente novamente.");
  }
  return valor;
}

/** Batida sanitizada para o browser — sem employeeId / tangerino_id. */
export type BatidaConsultaPonto = {
  id: string | null;
  nome: string | null;
  status: string | null;
  date: string | null;
  entradaIso: string | null;
  saidaIso: string | null;
};

export type ResultadoConsultaBatidasPonto = {
  email: string;
  dataInicio: string;
  dataFim: string;
  batidas: BatidaConsultaPonto[];
  truncado: boolean;
  erro: string | null;
};

export type InputConsultaBatidasPonto = {
  email: string;
  dataInicio: string;
  dataFim: string;
};

const EMAIL_CORPORATIVO =
  /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/i;

export function validarInputConsultaBatidasPonto(input: unknown): InputConsultaBatidasPonto {
  if (!input || typeof input !== "object") {
    throw new Error("Informe um período de datas válido para consultar o ponto.");
  }
  const o = input as Record<string, unknown>;
  const email = normalizarEmail(String(o["email"] ?? ""));
  if (!email || !EMAIL_CORPORATIVO.test(email) || email.length > 320) {
    throw new Error("Não foi possível consultar o ponto deste profissional.");
  }
  const dataInicio = String(o["dataInicio"] ?? "").trim();
  const dataFim = String(o["dataFim"] ?? "").trim();
  // Reusa validação de período (formato, ordem, teto 62 dias).
  periodoConsultaParaMillis(dataInicio, dataFim);
  return { email, dataInicio, dataFim };
}

function millisParaIso(ms: number | null): string | null {
  if (ms == null || !Number.isFinite(ms)) return null;
  try {
    return new Date(ms).toISOString();
  } catch {
    return null;
  }
}

export function projetarBatidaConsultaPonto(raw: BatidaTangerino): BatidaConsultaPonto {
  return {
    id: raw.id,
    nome: raw.employeeName,
    status: raw.status,
    date: raw.date,
    entradaIso: millisParaIso(raw.dateInMillis),
    saidaIso: millisParaIso(raw.dateOutMillis),
  };
}

export function projetarPaginaBatidasConsultaPonto(
  pagina: PaginaBatidasTangerino,
  idsProibidos: readonly string[] = [],
): BatidaConsultaPonto[] {
  const batidas = pagina.content.map(projetarBatidaConsultaPonto);
  return garantirRespostaConsultaPontoSegura(batidas, idsProibidos);
}

export function garantirRespostaConsultaPontoSegura<T>(
  valor: T,
  idsProibidos: readonly string[] = [],
): T {
  if (respostaContemCampoTangerino(valor) || respostaContemIdsTangerino(valor, idsProibidos)) {
    console.error("[ponto-consulta] resposta bloqueada: vazamento Tangerino detectado");
    throw new Error("Não foi possível consultar o ponto. Tente novamente.");
  }
  return valor;
}

/** Limite duro de páginas agregadas por consulta (100 batidas/página). */
export const MAX_PAGINAS_CONSULTA_BATIDAS = 10;
