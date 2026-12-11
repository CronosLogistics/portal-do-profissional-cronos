/**
 * Regras puras da importação do mapeamento de ponto.
 * Hierarquia continua em departamento_relacoes / SharePoint — este módulo só trata elegibilidade e ID Tangerino.
 */
import { normalizarEmail } from "./departamentos.rules";

export type ModoCargaPonto = "incremental" | "substituicao_total";
export type ResultadoLinhaPonto = "ok" | "aviso" | "erro";
export type StatusCargaPonto = "dry_run" | "pronta" | "aplicada" | "revertida" | "cancelada";

/** Linha bruta da planilha (campos informativos além da chave de mapeamento). */
export type LinhaPlanilhaPonto = {
  email_corporativo: string;
  sharepoint_item_id: string;
  nome?: string | null;
  departamento?: string | null;
  regime?: string | null;
  nivel_hierarquico?: string | null;
  gestor_direto_email?: string | null;
  participa_controle_ponto: string | boolean;
  tangerino_id?: string | null;
  situacao_cadastro?: string | null;
};

/** Registro persistível em ponto_mapeamento. */
export type RegistroPontoMapeamento = {
  email_corporativo: string;
  sharepoint_item_id: string;
  participa_controle: boolean;
  tangerino_id: string | null;
  situacao: string | null;
};

export type ContextoValidacaoPonto = {
  /** E-mails que aparecem em departamento_relacoes (líder ou liderado). Somente leitura. */
  emailsNasRelacoes: ReadonlySet<string>;
  /** E-mails corporativos encontrados no SharePoint (lookup de Profissionais Brasil). */
  emailsNoSharePoint: ReadonlySet<string>;
};

export type LinhaValidadaPonto = {
  linhaNumero: number;
  email: string;
  sharepointItemId: string;
  participaControle: boolean;
  tangerinoId: string | null;
  situacao: string | null;
  nome: string | null;
  departamento: string | null;
  regime: string | null;
  nivelHierarquico: string | null;
  gestorDiretoEmail: string | null;
  resultado: ResultadoLinhaPonto;
  mensagens: string[];
  registro: RegistroPontoMapeamento | null;
};

export type RelatorioDryRunPonto = {
  total: number;
  ok: number;
  avisos: number;
  erros: number;
  participantesComId: number;
  naoParticipantes: number;
  emailsAusentesNasRelacoes: string[];
  emailsSemCorrespondenciaSharePoint: string[];
  emailsValidosSemRelacoesHierarquicas: string[];
  tangerinoDuplicados: string[];
  podeAplicar: boolean;
  linhas: LinhaValidadaPonto[];
};

export type PlanoApplyPonto = {
  podeAplicar: boolean;
  motivoBloqueio: string | null;
  inserir: RegistroPontoMapeamento[];
  atualizar: RegistroPontoMapeamento[];
  remover: string[];
  estadoFinal: RegistroPontoMapeamento[];
};

const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function texto(v: unknown): string {
  return typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim();
}

/** Aceita sim/não, true/false, 1/0; qualquer outro valor é inválido. */
export function parseParticipaControle(valor: string | boolean): boolean | null {
  if (typeof valor === "boolean") return valor;
  const v = valor.trim().toLowerCase();
  if (["sim", "true", "1", "s", "yes"].includes(v)) return true;
  if (["nao", "não", "false", "0", "n", "no"].includes(v)) return false;
  return null;
}

function normalizarTangerinoId(valor: unknown): string | null {
  const id = texto(valor);
  return id ? id : null;
}

function classificacaoHierarquia(
  email: string,
  ctx: ContextoValidacaoPonto,
): { ausenteNasRelacoes: boolean; semSharePoint: boolean; validoSemRelacoes: boolean } {
  const noSp = ctx.emailsNoSharePoint.has(email);
  const nasRelacoes = ctx.emailsNasRelacoes.has(email);
  return {
    ausenteNasRelacoes: !nasRelacoes,
    semSharePoint: !noSp,
    validoSemRelacoes: noSp && !nasRelacoes,
  };
}

/**
 * Dry-run da planilha: não escreve nada.
 * Ausência em departamento_relacoes é aviso; participa sem ID Tangerino é erro bloqueante.
 */
export function validarCargaPonto(
  linhas: LinhaPlanilhaPonto[],
  ctx: ContextoValidacaoPonto,
): RelatorioDryRunPonto {
  const emailsNorm = ctx.emailsNasRelacoes;
  const spNorm = ctx.emailsNoSharePoint;

  const contagemEmail = new Map<string, number>();
  const contagemItem = new Map<string, number>();
  const contagemTangerino = new Map<string, number>();

  const pre = linhas.map((bruta, i) => {
    const email = normalizarEmail(texto(bruta.email_corporativo));
    const item = texto(bruta.sharepoint_item_id);
    const participa = parseParticipaControle(bruta.participa_controle_ponto);
    const tangerinoId = normalizarTangerinoId(bruta.tangerino_id);
    if (email) contagemEmail.set(email, (contagemEmail.get(email) ?? 0) + 1);
    if (item) contagemItem.set(item, (contagemItem.get(item) ?? 0) + 1);
    if (participa === true && tangerinoId) contagemTangerino.set(tangerinoId, (contagemTangerino.get(tangerinoId) ?? 0) + 1);
    return { bruta, email, item, participa, tangerinoId, linhaNumero: i + 1 };
  });

  const tangerinoDuplicados = [...contagemTangerino.entries()].filter(([, n]) => n > 1).map(([id]) => id).sort();
  const emailsAusentesNasRelacoes = new Set<string>();
  const emailsSemCorrespondenciaSharePoint = new Set<string>();
  const emailsValidosSemRelacoesHierarquicas = new Set<string>();

  const validadas: LinhaValidadaPonto[] = pre.map(({ bruta, email, item, participa, tangerinoId, linhaNumero }) => {
    const mensagens: string[] = [];
    let erros = 0;

    if (!email) {
      mensagens.push("E-mail corporativo obrigatório.");
      erros++;
    } else if (!EMAIL_OK.test(email)) {
      mensagens.push("E-mail corporativo inválido.");
      erros++;
    } else if ((contagemEmail.get(email) ?? 0) > 1) {
      mensagens.push("E-mail corporativo duplicado na planilha.");
      erros++;
    }

    if (!item) {
      mensagens.push("ID do item em Profissionais Brasil obrigatório.");
      erros++;
    } else if ((contagemItem.get(item) ?? 0) > 1) {
      mensagens.push("ID do item SharePoint duplicado na planilha.");
      erros++;
    }

    if (participa === null) {
      mensagens.push("Participa do controle de ponto deve ser sim ou não.");
      erros++;
    } else if (participa && !tangerinoId) {
      mensagens.push("Participante do controle de ponto exige ID Tangerino.");
      erros++;
    } else if (!participa && tangerinoId) {
      mensagens.push("Não participante não pode ter ID Tangerino; deixe o campo vazio.");
      erros++;
    } else if (participa && tangerinoId && (contagemTangerino.get(tangerinoId) ?? 0) > 1) {
      mensagens.push("ID Tangerino duplicado na planilha.");
      erros++;
    }

    if (email && EMAIL_OK.test(email)) {
      const cls = classificacaoHierarquia(email, { emailsNasRelacoes: emailsNorm, emailsNoSharePoint: spNorm });
      if (cls.semSharePoint) {
        mensagens.push("E-mail sem correspondência no SharePoint.");
        emailsSemCorrespondenciaSharePoint.add(email);
      }
      if (cls.validoSemRelacoes) {
        mensagens.push("E-mail válido no SharePoint, mas sem relações hierárquicas registradas.");
        emailsValidosSemRelacoesHierarquicas.add(email);
        emailsAusentesNasRelacoes.add(email);
      } else if (cls.ausenteNasRelacoes) {
        mensagens.push("E-mail ausente nas relações hierárquicas.");
        emailsAusentesNasRelacoes.add(email);
      }
    }

    const temAviso = mensagens.some((m) =>
      m.includes("relações hierárquicas") || m.includes("correspondência no SharePoint") || m.includes("ausente nas relações"),
    );
    const resultado: ResultadoLinhaPonto = erros > 0 ? "erro" : temAviso ? "aviso" : "ok";
    const situacao = texto(bruta.situacao_cadastro) || null;
    const registro: RegistroPontoMapeamento | null =
      erros > 0 || participa === null || !email || !item
        ? null
        : {
            email_corporativo: email,
            sharepoint_item_id: item,
            participa_controle: participa,
            tangerino_id: participa ? tangerinoId : null,
            situacao,
          };

    return {
      linhaNumero,
      email,
      sharepointItemId: item,
      participaControle: participa === true,
      tangerinoId: participa === true ? tangerinoId : null,
      situacao,
      nome: texto(bruta.nome) || null,
      departamento: texto(bruta.departamento) || null,
      regime: texto(bruta.regime) || null,
      nivelHierarquico: texto(bruta.nivel_hierarquico) || null,
      gestorDiretoEmail: bruta.gestor_direto_email ? normalizarEmail(texto(bruta.gestor_direto_email)) : null,
      resultado,
      mensagens,
      registro,
    };
  });

  const erros = validadas.filter((l) => l.resultado === "erro").length;
  const avisos = validadas.filter((l) => l.resultado === "aviso").length;
  const ok = validadas.filter((l) => l.resultado === "ok").length;
  const comRegistro = validadas.filter((l) => l.registro);
  const participantesComId = comRegistro.filter((l) => l.registro!.participa_controle).length;
  const naoParticipantes = comRegistro.filter((l) => !l.registro!.participa_controle).length;

  return {
    total: validadas.length,
    ok,
    avisos,
    erros,
    participantesComId,
    naoParticipantes,
    emailsAusentesNasRelacoes: [...emailsAusentesNasRelacoes].sort(),
    emailsSemCorrespondenciaSharePoint: [...emailsSemCorrespondenciaSharePoint].sort(),
    emailsValidosSemRelacoesHierarquicas: [...emailsValidosSemRelacoesHierarquicas].sort(),
    tangerinoDuplicados,
    podeAplicar: erros === 0 && validadas.length > 0,
    linhas: validadas,
  };
}

function mesmoRegistro(a: RegistroPontoMapeamento, b: RegistroPontoMapeamento): boolean {
  return (
    a.email_corporativo === b.email_corporativo &&
    a.sharepoint_item_id === b.sharepoint_item_id &&
    a.participa_controle === b.participa_controle &&
    a.tangerino_id === b.tangerino_id &&
    a.situacao === b.situacao
  );
}

/**
 * Mescla um registro da planilha sobre o estado atual.
 * Célula tangerino vazia com participa=sim não chega aqui (erro no dry-run).
 * Ao sair do controle de ponto, o ID é anulado.
 */
export function mesclarRegistroPonto(
  atual: RegistroPontoMapeamento | null,
  incoming: RegistroPontoMapeamento,
): RegistroPontoMapeamento {
  if (!incoming.participa_controle) {
    return { ...incoming, tangerino_id: null };
  }
  if (incoming.tangerino_id) return incoming;
  // Defesa em profundidade: nunca inventa ID; preserva o atual só se ambos participam.
  if (atual?.participa_controle && atual.tangerino_id) {
    return { ...incoming, tangerino_id: atual.tangerino_id };
  }
  return incoming;
}

/**
 * Monta o plano de escrita. substituicao_total só se a tabela estiver vazia no momento do apply.
 * Não altera departamento_relacoes.
 */
export function planejarApplyPonto(args: {
  modo: ModoCargaPonto;
  relatorio: RelatorioDryRunPonto;
  estadoAtual: RegistroPontoMapeamento[];
  tabelaVaziaNoApply: boolean;
}): PlanoApplyPonto {
  const { modo, relatorio, estadoAtual, tabelaVaziaNoApply } = args;
  if (!relatorio.podeAplicar) {
    return { podeAplicar: false, motivoBloqueio: "Dry-run com erros; apply bloqueado.", inserir: [], atualizar: [], remover: [], estadoFinal: estadoAtual };
  }

  const incoming = relatorio.linhas.map((l) => l.registro).filter((r): r is RegistroPontoMapeamento => !!r);
  const porEmail = new Map(estadoAtual.map((r) => [r.email_corporativo, r]));

  if (modo === "substituicao_total") {
    if (!tabelaVaziaNoApply) {
      return {
        podeAplicar: false,
        motivoBloqueio: "substituicao_total só é permitida com ponto_mapeamento vazia no momento do apply.",
        inserir: [],
        atualizar: [],
        remover: [],
        estadoFinal: estadoAtual,
      };
    }
    if (estadoAtual.length > 0) {
      return {
        podeAplicar: false,
        motivoBloqueio: "ponto_mapeamento não está vazia; use carga incremental.",
        inserir: [],
        atualizar: [],
        remover: [],
        estadoFinal: estadoAtual,
      };
    }
    return {
      podeAplicar: true,
      motivoBloqueio: null,
      inserir: incoming,
      atualizar: [],
      remover: [],
      estadoFinal: incoming,
    };
  }

  const inserir: RegistroPontoMapeamento[] = [];
  const atualizar: RegistroPontoMapeamento[] = [];
  const estadoFinal = new Map(porEmail);

  for (const reg of incoming) {
    const atual = porEmail.get(reg.email_corporativo) ?? null;
    const mesclado = mesclarRegistroPonto(atual, reg);
    if (!atual) {
      inserir.push(mesclado);
      estadoFinal.set(mesclado.email_corporativo, mesclado);
    } else if (!mesmoRegistro(atual, mesclado)) {
      atualizar.push(mesclado);
      estadoFinal.set(mesclado.email_corporativo, mesclado);
    }
  }

  return {
    podeAplicar: true,
    motivoBloqueio: null,
    inserir,
    atualizar,
    remover: [],
    estadoFinal: [...estadoFinal.values()].sort((a, b) => a.email_corporativo.localeCompare(b.email_corporativo)),
  };
}

/** Quem pode ser consultado no Tangerino: participa e tem ID. Escopo hierárquico é aplicado fora daqui. */
export function elegiveisParaConsultaTangerino(
  mapeamento: RegistroPontoMapeamento[],
  emailsAutorizados: ReadonlySet<string>,
): RegistroPontoMapeamento[] {
  const autorizados = new Set([...emailsAutorizados].map(normalizarEmail));
  return mapeamento.filter(
    (r) => r.participa_controle && !!r.tangerino_id && autorizados.has(normalizarEmail(r.email_corporativo)),
  );
}

/**
 * Reversão só da última carga aplicada: não sobrescreve alterações de cargas posteriores.
 * O lock/transação ficam na camada servidor; a regra só decide se a reversão é legítima.
 */
export function podeReverterCargaPonto(args: {
  status: StatusCargaPonto;
  cargaId: string;
  /** IDs de cargas aplicadas depois desta, em qualquer ordem. */
  cargasAplicadasPosteriores: readonly string[];
  temSnapshotAntes: boolean;
}): { permitido: boolean; motivo: string | null } {
  if (args.status !== "aplicada") {
    return { permitido: false, motivo: "Só é possível reverter uma carga com status aplicada." };
  }
  if (!args.temSnapshotAntes) {
    return { permitido: false, motivo: "Carga sem snapshot anterior; reversão indisponível." };
  }
  if (args.cargasAplicadasPosteriores.some((id) => id !== args.cargaId)) {
    return { permitido: false, motivo: "Existem cargas aplicadas depois desta; reverta primeiro a mais recente." };
  }
  return { permitido: true, motivo: null };
}

/** Restaura o estado a partir do snapshot (puro). */
export function estadoAposReversao(snapshotAntes: RegistroPontoMapeamento[]): RegistroPontoMapeamento[] {
  return snapshotAntes.map((r) => ({ ...r }));
}
