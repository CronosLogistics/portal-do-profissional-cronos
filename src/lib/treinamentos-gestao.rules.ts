/**
 * Painel da Gestão de Pessoas (T10): filas de aprovação, turmas para finalizar e turmas que aguardam o responsável,
 * e as ações da GP sobre cada fila. Puro: sem I/O, sem React e sem relógio implícito. A permissão é sempre conferida
 * aqui, sobre o perfil que o servidor calculou, nunca sobre dados vindos do navegador.
 */
import { normalizarEmail } from "./departamentos.rules";
import type { DadosTreinamentos } from "./treinamentos-colaborador.rules";
import { gerarTurmasEPresencas } from "./treinamentos-cadastro.rules";
import type { PedidoPresenca } from "./treinamentos-fluxos.rules";
import { dataCurta, horaBrasilia, rotuloDuracao } from "./treinamentos-formato";
import { presencaEfetiva, statusListaEfetivo, turmaSoOnline } from "./treinamentos-responsavel.rules";
import { classificacaoParaSharePoint } from "./treinamentos-sharepoint.rules";
import {
  agendamentoDeveFinalizar,
  ehInstrutorDaTurma,
  emailsInstrutoresDoCadastro,
  podeAprovarCadastroEAgendamento,
  podeFinalizarTreinamento,
  pontosPorClassificacao,
  semestreDe,
} from "./treinamentos.rules";
import type {
  AgendamentoTreinamento,
  AvisoTreinamento,
  PerfilTreinamento,
  PresencaHistorico,
  ProfissionalRef,
  PropostaTurma,
  TreinamentoCatalogo,
  TurmaPresenca,
} from "./treinamentos-types";

export const MAX_MOTIVO_GP = 500;
/** Intervalo mínimo entre dois lembretes ao mesmo responsável sobre a mesma turma. */
export const HORAS_ENTRE_LEMBRETES = 24;
/** Turmas finalizadas continuam na fila por este período, para a GP conferir o que acabou de fazer. */
export const DIAS_FINALIZADAS_NA_FILA = 7;

const ACAO_LEMBRETE = "Lembrou o responsável de enviar a lista";
const HORA_MS = 3_600_000;
const DIA_MS = 24 * HORA_MS;

const nomeDe = (dados: DadosTreinamentos, email: string) => dados.nomes[normalizarEmail(email)] ?? email;
const rotuloTurma = (turma: Pick<TurmaPresenca, "codigoTurma">) => `Turma ${turma.codigoTurma.slice(1)}`;
const dataHora = (utc: string) => `${dataCurta(utc)}, ${horaBrasilia(utc)}`;
const ehVideo = (turma: Pick<TurmaPresenca, "formato">) => turma.formato === "Vídeo aula";
const tituloDe = (treinamento: Pick<TreinamentoCatalogo, "titulo" | "formato">) =>
  treinamento.formato === "Vídeo aula" ? `${treinamento.titulo} (vídeo aula)` : treinamento.titulo;

/** "há 40 minutos", "há 5 horas", "há 1 dia", "há 3 dias". */
export function haQuantoTempo(desdeUtc: string, agoraUtc: string): string {
  const ms = Math.max(0, Date.parse(agoraUtc) - Date.parse(desdeUtc));
  if (ms < HORA_MS) {
    const minutos = Math.max(1, Math.floor(ms / 60_000));
    return `há ${minutos} ${minutos === 1 ? "minuto" : "minutos"}`;
  }
  if (ms < DIA_MS) {
    const horas = Math.floor(ms / HORA_MS);
    return `há ${horas} ${horas === 1 ? "hora" : "horas"}`;
  }
  const dias = Math.floor(ms / DIA_MS);
  return `há ${dias} ${dias === 1 ? "dia" : "dias"}`;
}

// ---------------------------------------------------------------------------
// Filas: o que a GP vê
// ---------------------------------------------------------------------------

export type FilaGestao = "cadastros" | "agendamentos" | "turmas" | "responsavel";

export type CadastroParaAprovar = {
  id: string;
  titulo: string;
  meta: string;
  linkVideoValidacao: string | null;
};

export type AgendamentoParaAprovar = {
  id: string;
  titulo: string;
  meta: string;
  /** Falso quando falta data, participante ou sala presencial: a GP só devolve. */
  podeAprovar: boolean;
  /** "Não é possível aprovar: faltam data, participantes e sala." Nulo quando o agendamento está completo. */
  impedimento: string | null;
};

export type TurmaParaFinalizar = {
  turmaId: string;
  titulo: string;
  responsavel: string;
  /** "03/12, 09h00" (início da turma) ou "Vídeo aula". */
  quando: string;
  situacao: "para-finalizar" | "finalizada";
  compareceram: number;
  faltaram: number;
  /** Presentes que assinaram no portal; nulo em turma só online e vídeo aula, que não têm assinatura. */
  assinaram: number | null;
  observacao: string | null;
  /** "Finalizada em 03/12 por Gabriela Torres", só nas finalizadas pelo portal. */
  finalizacao: string | null;
};

export type TurmaAguardandoResponsavel = {
  turmaId: string;
  titulo: string;
  /** O que falta o responsável fazer. */
  etapa: string;
  /** "há 3 dias": desde que a turma passou (marcação) ou que o prazo das assinaturas venceu (conferência). */
  desde: string;
  desdeUtc: string;
  responsavel: string;
  ultimoLembrete: string | null;
};

export type PainelGestao = {
  /** Cadastros, agendamentos, turmas para finalizar e turmas aguardando o responsável. */
  contagens: Record<FilaGestao, number>;
  cadastros: CadastroParaAprovar[];
  agendamentos: AgendamentoParaAprovar[];
  turmas: TurmaParaFinalizar[];
  aguardandoResponsavel: TurmaAguardandoResponsavel[];
};

type ContextoTurma = { turma: TurmaPresenca; agendamento: AgendamentoTreinamento; treinamento: TreinamentoCatalogo };

function contextoDaTurma(dados: DadosTreinamentos, turmaId: string): ContextoTurma | null {
  const turma = dados.turmas.find((t) => t.id === turmaId);
  const agendamento = turma && dados.agendamentos.find((a) => a.id === turma.agendamentoId);
  const treinamento = agendamento && dados.treinamentos.find((t) => t.id === agendamento.treinamentoId);
  return turma && agendamento && treinamento ? { turma, agendamento, treinamento } : null;
}

function instanteValido(utc: string | undefined): boolean {
  if (!utc) return false;
  const ms = Date.parse(utc);
  return Number.isFinite(ms) && ms > 0;
}

function datasDaProposta(agendamento: AgendamentoTreinamento): string {
  if (agendamento.formato === "Vídeo aula") {
    return agendamento.prazoVideoAulaUtc ? `Prazo ${dataCurta(agendamento.prazoVideoAulaUtc)}` : "Prazo padrão de 7 dias";
  }
  const datas = [...agendamento.turmas]
    .filter((t) => instanteValido(t.inicioUtc))
    .sort((a, b) => Date.parse(a.inicioUtc) - Date.parse(b.inicioUtc))
    .map((t) => dataCurta(t.inicioUtc));
  const unicas = [...new Set(datas)];
  if (unicas.length <= 1) return unicas[0] ?? "—";
  return `${unicas.slice(0, -1).join(", ")} e ${unicas[unicas.length - 1]}`;
}

const turmaPrecisaSala = (turma: Pick<PropostaTurma, "modalidadeTeams" | "sala">, formato: AgendamentoTreinamento["formato"]) =>
  formato !== "Online (Teams)" && formato !== "Vídeo aula" && turma.modalidadeTeams !== "online" && !turma.sala?.trim();

/**
 * O que impede a GP de aprovar o agendamento. Sem data, sem participante ou, em presencial e híbrido, sem sala,
 * o fluxo de aprovação falha; a GP só devolve ao responsável.
 */
export function faltasParaAprovarAgendamento(agendamento: AgendamentoTreinamento): string[] {
  const faltas: string[] = [];
  const video = agendamento.formato === "Vídeo aula";
  if (video) {
    const participantes = agendamento.turmas.reduce((total, turma) => total + turma.participantesEmails.length, 0);
    if (!agendamento.detalhes?.todaEmpresa && participantes === 0) faltas.push("participantes");
    return faltas;
  }
  if (agendamento.turmas.length === 0) {
    faltas.push("data", "participantes");
    if (agendamento.formato !== "Online (Teams)") faltas.push("sala");
    return faltas;
  }
  if (agendamento.turmas.some((turma) => !instanteValido(turma.inicioUtc))) faltas.push("data");
  if (agendamento.turmas.some((turma) => turma.participantesEmails.length === 0)) faltas.push("participantes");
  if (agendamento.turmas.some((turma) => turmaPrecisaSala(turma, agendamento.formato))) faltas.push("sala");
  return faltas;
}

export function textoFaltasAgendamento(faltas: readonly string[]): string | null {
  if (!faltas.length) return null;
  if (faltas.length === 1) return `Não é possível aprovar: falta ${faltas[0]}.`;
  return `Não é possível aprovar: faltam ${faltas.slice(0, -1).join(", ")} e ${faltas[faltas.length - 1]}.`;
}

function contarPresencas(
  turma: TurmaPresenca,
  presencas: readonly Pick<PresencaHistorico, "presenca" | "respostaParticipante" | "participanteEmail">[],
  instrutor: (email: string) => boolean,
) {
  const participantes = presencas.filter((p) => !instrutor(p.participanteEmail));
  const presentes = participantes.filter((p) => p.presenca === "Compareceu");
  return {
    compareceram: presentes.length,
    faltaram: participantes.filter((p) => p.presenca === "Faltou").length,
    assinaram: ehVideo(turma) || turmaSoOnline(turma) ? null : presentes.filter((p) => p.respostaParticipante === "Sim").length,
  };
}

function ultimoLembrete(turma: TurmaPresenca): string | null {
  const registros = turma.auditoria.filter((a) => a.acao === ACAO_LEMBRETE);
  return registros.length ? registros.reduce((a, b) => (Date.parse(a.dataUtc) >= Date.parse(b.dataUtc) ? a : b)).dataUtc : null;
}

/** O que a turma espera do responsável agora, e desde quando. Nulo quando não depende dele. */
function pendenciaDoResponsavel(contexto: ContextoTurma, agoraUtc: string): { etapa: string; desdeUtc: string } | null {
  const { turma, agendamento } = contexto;
  if (agendamento.statusAprovacao !== "Aprovado" || agendamento.situacao === "Cancelado") return null;
  const status = statusListaEfetivo(turma, agoraUtc);
  if (status === "Aguardando responsável") return { etapa: "Marcar quem participou", desdeUtc: turma.fimUtc };
  if (status !== "Aguardando conferência") return null;
  return { etapa: ehVideo(turma) ? "Enviar a vídeo aula à GP" : "Concluir a conferência", desdeUtc: turma.prazoConfirmacaoUtc };
}

export function montarPainelGestao(dados: DadosTreinamentos, _diretorio: readonly ProfissionalRef[], agoraUtc: string): PainelGestao {
  const agora = Date.parse(agoraUtc);

  const cadastros = dados.treinamentos
    .filter((t) => t.status === "Pendente")
    .sort((a, b) => Date.parse(a.criadoEmUtc) - Date.parse(b.criadoEmUtc))
    .map((t): CadastroParaAprovar => ({
      id: t.id,
      titulo: tituloDe(t),
      meta: `${classificacaoParaSharePoint(t.classificacao)} · ${t.formato} · ${rotuloDuracao(t.duracaoHoras)} · enviado por ${nomeDe(dados, t.responsavelEmail)} em ${dataCurta(t.criadoEmUtc)}`,
      linkVideoValidacao: t.formato === "Vídeo aula" ? t.linkVideoValidacao ?? null : null,
    }));

  const agendamentos = dados.agendamentos
    .filter((a) => a.statusAprovacao === "Aguardando aprovação GP")
    .sort((a, b) => Date.parse(a.criadoEmUtc) - Date.parse(b.criadoEmUtc))
    .flatMap((a): AgendamentoParaAprovar[] => {
      const treinamento = dados.treinamentos.find((t) => t.id === a.treinamentoId);
      if (!treinamento) return [];
      const participantes = a.turmas.reduce((total, turma) => total + turma.participantesEmails.length, 0);
      const salas = [...new Set(a.turmas.map((t) => t.sala).filter((s): s is string => Boolean(s)))];
      const partes = [
        datasDaProposta(a),
        a.formato === "Vídeo aula" ? "Vídeo aula" : salas.length === 1 ? salas[0]! : a.formato === "Online (Teams)" ? "Online (Teams)" : salas.length > 1 ? "Várias salas" : "Local a definir",
        `${participantes} ${participantes === 1 ? "participante" : "participantes"}`,
        nomeDe(dados, a.responsavelEmail),
      ];
      const faltas = faltasParaAprovarAgendamento(a);
      return [{ id: a.id, titulo: tituloDe(treinamento), meta: partes.join(" · "), podeAprovar: faltas.length === 0, impedimento: textoFaltasAgendamento(faltas) }];
    });

  const turmas: TurmaParaFinalizar[] = [];
  const aguardandoResponsavel: TurmaAguardandoResponsavel[] = [];
  for (const turma of dados.turmas) {
    const contexto = contextoDaTurma(dados, turma.id);
    if (!contexto) continue;
    const { agendamento, treinamento } = contexto;
    const titulo = ehVideo(turma) ? tituloDe(treinamento) : `${treinamento.titulo} · ${rotuloTurma(turma)}`;
    const responsavel = nomeDe(dados, agendamento.responsavelEmail);

    const finalizadaRecente = turma.statusLista === "Finalizado" && turma.finalizadoEmUtc && agora - Date.parse(turma.finalizadoEmUtc) <= DIAS_FINALIZADAS_NA_FILA * DIA_MS;
    if (turma.statusLista === "Aguardando GP" || finalizadaRecente) {
      const finalizada = turma.statusLista === "Finalizado";
      turmas.push({
        turmaId: turma.id,
        titulo,
        responsavel,
        quando: ehVideo(turma) ? "Vídeo aula" : dataHora(turma.inicioUtc),
        situacao: finalizada ? "finalizada" : "para-finalizar",
        ...contarPresencas(
          turma,
          dados.presencas.filter((p) => p.turmaId === turma.id),
          (email) => ehInstrutorDaTurma(email, treinamento, agendamento),
        ),
        observacao: turma.observacaoResponsavel ?? null,
        finalizacao: finalizada && turma.finalizadoEmUtc ? `Finalizada em ${dataCurta(turma.finalizadoEmUtc)} por ${nomeDe(dados, turma.finalizadoPorEmail ?? "")}` : null,
      });
      continue;
    }

    const pendencia = pendenciaDoResponsavel(contexto, agoraUtc);
    if (pendencia) {
      const lembrete = ultimoLembrete(turma);
      aguardandoResponsavel.push({
        turmaId: turma.id,
        titulo,
        etapa: pendencia.etapa,
        desde: haQuantoTempo(pendencia.desdeUtc, agoraUtc),
        desdeUtc: pendencia.desdeUtc,
        responsavel,
        ultimoLembrete: lembrete ? `Lembrado em ${dataHora(lembrete)}` : null,
      });
    }
  }
  turmas.sort((a, b) => Number(a.situacao === "finalizada") - Number(b.situacao === "finalizada") || a.titulo.localeCompare(b.titulo, "pt-BR"));
  aguardandoResponsavel.sort((a, b) => Date.parse(a.desdeUtc) - Date.parse(b.desdeUtc));

  return {
    contagens: {
      cadastros: cadastros.length,
      agendamentos: agendamentos.length,
      turmas: turmas.filter((t) => t.situacao === "para-finalizar").length,
      responsavel: aguardandoResponsavel.length,
    },
    cadastros,
    agendamentos,
    turmas,
    aguardandoResponsavel,
  };
}

// ---------------------------------------------------------------------------
// Ações da GP
// ---------------------------------------------------------------------------

function motivoValido(motivo: string): { motivo: string } | { erro: string } {
  const texto = motivo.trim();
  if (!texto) return { erro: "Explique o motivo para o responsável saber o que ajustar." };
  if (texto.length > MAX_MOTIVO_GP) return { erro: `O motivo aceita até ${MAX_MOTIVO_GP} caracteres.` };
  return { motivo: texto };
}

export type ResultadoCadastro = { treinamento: TreinamentoCatalogo } | { erro: string };

/** Aprova (ou reprova, com motivo) um cadastro pendente. */
export function decidirCadastro(
  dados: DadosTreinamentos,
  perfil: PerfilTreinamento,
  treinamentoId: string,
  decisao: { tipo: "aprovar" } | { tipo: "reprovar"; motivo: string },
): ResultadoCadastro {
  if (!podeAprovarCadastroEAgendamento(perfil)) return { erro: "Só a Gestão de Pessoas ou administradores aprovam cadastros." };
  const treinamento = dados.treinamentos.find((t) => t.id === treinamentoId);
  if (!treinamento) return { erro: "Treinamento não encontrado." };
  if (treinamento.status !== "Pendente") return { erro: "Este cadastro já foi analisado." };
  if (decisao.tipo === "aprovar") {
    const { motivoReprovacao: _descartado, ...semMotivo } = treinamento;
    return { treinamento: { ...semMotivo, status: "Aprovado" } };
  }
  const validado = motivoValido(decisao.motivo);
  if ("erro" in validado) return validado;
  return { treinamento: { ...treinamento, status: "Reprovado", motivoReprovacao: validado.motivo } };
}

export type ResultadoAgendamento =
  | { agendamento: AgendamentoTreinamento; geradas?: { turmas: TurmaPresenca[]; presencas: PresencaHistorico[] } }
  | { erro: string };

/**
 * Aprova o agendamento: ele vira Agendado e as turmas e presenças nascem agora. Em vídeo aula o prazo conta a
 * partir da aprovação, então a "turma" passa a valer a partir deste momento.
 */
export function aprovarAgendamento(
  dados: DadosTreinamentos,
  perfil: PerfilTreinamento,
  diretorio: readonly ProfissionalRef[],
  agendamentoId: string,
  agoraUtc: string,
  novoId: (prefixo: string) => string,
): ResultadoAgendamento {
  if (!podeAprovarCadastroEAgendamento(perfil)) return { erro: "Só a Gestão de Pessoas ou administradores aprovam agendamentos." };
  const agendamento = dados.agendamentos.find((a) => a.id === agendamentoId);
  if (!agendamento) return { erro: "Agendamento não encontrado." };
  if (agendamento.statusAprovacao !== "Aguardando aprovação GP") return { erro: "Este agendamento não está aguardando aprovação." };
  const treinamento = dados.treinamentos.find((t) => t.id === agendamento.treinamentoId);
  if (!treinamento || treinamento.status !== "Aprovado") return { erro: "Aprove o cadastro do treinamento antes de aprovar as turmas." };
  const faltas = faltasParaAprovarAgendamento(agendamento);
  const impedimento = textoFaltasAgendamento(faltas);
  if (impedimento) return { erro: `${impedimento} Devolva ao responsável para ajustar.` };

  const video = agendamento.formato === "Vídeo aula";
  const { motivoReprovacaoOuCancelamento: _descartado, ...base } = agendamento;
  const aprovado: AgendamentoTreinamento = {
    ...base,
    statusAprovacao: "Aprovado",
    situacao: "Agendado",
    emailsInstrutor: agendamento.emailsInstrutor?.length ? agendamento.emailsInstrutor : emailsInstrutoresDoCadastro(treinamento),
    turmas: video ? agendamento.turmas.map((t) => ({ ...t, inicioUtc: agoraUtc, fimUtc: agoraUtc })) : agendamento.turmas,
  };
  const geradas = gerarTurmasEPresencas({
    agendamento: aprovado,
    turmasExistentes: dados.turmas,
    presencasExistentes: dados.presencas,
    diretorio,
    agoraUtc,
    novoId,
  });
  return { agendamento: aprovado, geradas };
}

/** Devolve o agendamento ao responsável com o motivo; ele ajusta e reenvia. */
export function devolverAgendamento(
  dados: DadosTreinamentos,
  perfil: PerfilTreinamento,
  agendamentoId: string,
  motivo: string,
): ResultadoAgendamento {
  if (!podeAprovarCadastroEAgendamento(perfil)) return { erro: "Só a Gestão de Pessoas ou administradores devolvem agendamentos." };
  const agendamento = dados.agendamentos.find((a) => a.id === agendamentoId);
  if (!agendamento) return { erro: "Agendamento não encontrado." };
  if (agendamento.statusAprovacao !== "Aguardando aprovação GP") return { erro: "Este agendamento não está aguardando aprovação." };
  const validado = motivoValido(motivo);
  if ("erro" in validado) return validado;
  return { agendamento: { ...agendamento, statusAprovacao: "Pendente", situacao: "Pendente", motivoReprovacaoOuCancelamento: validado.motivo } };
}

// ---------------------------------------------------------------------------
// Finalização da turma
// ---------------------------------------------------------------------------

export type PontoLancado = { email: string; ano: number; semestre: 1 | 2; pontos: number };

/** Presencial e Teams: o pedido "finalizar" ao fluxo de presença (valida, gera o RQ-02-16 e fecha a turma). */
export type FinalizacaoPorFluxo = {
  tipo: "fluxo";
  turma: TurmaPresenca;
  pedido: Extract<PedidoPresenca, { acao: "finalizar" }>;
  /** Quem estava como Compareceu no clique: recebe o aviso da avaliação. */
  presencas: PresencaHistorico[];
};

/** Vídeo aula (sem item em Anexos): o portal grava a validação das presenças e o fechamento da turma. */
export type FinalizacaoGravada = {
  tipo: "gravacao";
  turma: TurmaPresenca;
  presencas: PresencaHistorico[];
  /** Preenchido só quando esta era a última turma aberta do agendamento. */
  agendamento: AgendamentoTreinamento | null;
  pontos: PontoLancado[];
};

export type ResultadoFinalizacao = FinalizacaoPorFluxo | FinalizacaoGravada | { erro: string };

/** Finaliza a turma que está em Aguardando GP. O agendamento só fecha quando todas as turmas estão finalizadas. */
export function finalizarTurma(
  dados: DadosTreinamentos,
  perfil: PerfilTreinamento,
  autor: { email: string; nome: string },
  turmaId: string,
  agoraUtc: string,
): ResultadoFinalizacao {
  if (!podeFinalizarTreinamento(perfil)) return { erro: "Só a Gestão de Pessoas ou administradores finalizam turmas." };
  const contexto = contextoDaTurma(dados, turmaId);
  if (!contexto) return { erro: "Turma não encontrada." };
  const { turma, agendamento, treinamento } = contexto;
  if (turma.statusLista === "Finalizado") return { erro: "Esta turma já foi finalizada." };
  if (agendamento.statusAprovacao !== "Aprovado") return { erro: "O agendamento desta turma não está aprovado." };
  if (turma.statusLista !== "Aguardando GP") return { erro: "A lista desta turma ainda não chegou à Gestão de Pessoas." };
  const autorEmail = normalizarEmail(autor.email);
  const presencasDaTurma = dados.presencas.filter((p) => p.turmaId === turma.id);

  if (!ehVideo(turma)) {
    if (!turma.anexoId) return { erro: "A lista de presença desta turma não está no SharePoint (Anexos - Treinamento)." };
    return { tipo: "fluxo", turma, pedido: { acao: "finalizar", anexoId: turma.anexoId, email: autorEmail }, presencas: presencasDaTurma };
  }

  const base: TurmaPresenca = { ...turma, statusLista: "Aguardando conferência" };
  const presencas = presencasDaTurma.map((p): PresencaHistorico => {
    if (ehInstrutorDaTurma(p.participanteEmail, treinamento, agendamento)) return p;
    const final = p.presenca === "Pendente" ? presencaEfetiva(base, p, agoraUtc) : p.presenca;
    return { ...p, presenca: final === "Pendente" ? "Faltou" : final, validadoPelaGp: true };
  });
  const finalizada: TurmaPresenca = {
    ...turma,
    statusLista: "Finalizado",
    finalizadoPorEmail: autorEmail,
    finalizadoEmUtc: agoraUtc,
    auditoria: [...turma.auditoria, { acao: "Finalizou a turma", autorEmail, autorNome: autor.nome, dataUtc: agoraUtc }],
  };
  const turmasDoAgendamento = dados.turmas.filter((t) => t.agendamentoId === agendamento.id).map((t) => (t.id === turma.id ? finalizada : t));
  const { ano, semestre } = semestreDe(turma.inicioUtc);
  const pontosDaTurma = pontosPorClassificacao(treinamento.classificacao);
  const pontos = presencas.filter((p) => p.presenca === "Compareceu" && pontosDaTurma > 0 && !ehInstrutorDaTurma(p.participanteEmail, treinamento, agendamento)).map((p): PontoLancado => ({ email: normalizarEmail(p.participanteEmail), ano, semestre, pontos: pontosDaTurma }));
  return {
    tipo: "gravacao",
    turma: finalizada,
    presencas,
    agendamento: agendamentoDeveFinalizar(turmasDoAgendamento) ? { ...agendamento, situacao: "Finalizado" } : null,
    pontos,
  };
}

// ---------------------------------------------------------------------------
// Lembrete ao responsável (só no portal; os fluxos mandam apenas e-mails de resultado)
// ---------------------------------------------------------------------------

export type ResultadoLembrete = { turma: TurmaPresenca; aviso: AvisoTreinamento } | { erro: string };

/** GP e administradores lembram o responsável de uma turma que aguarda por ele; no máximo um lembrete a cada 24 horas. */
export function lembrarResponsavel(
  dados: DadosTreinamentos,
  perfil: PerfilTreinamento,
  autor: { email: string; nome: string },
  turmaId: string,
  agoraUtc: string,
  novoId: (prefixo: string) => string,
): ResultadoLembrete {
  if (!perfil.gestaoPessoas && !perfil.admin) return { erro: "Só administradores e Gestão de Pessoas lembram responsáveis." };
  const contexto = contextoDaTurma(dados, turmaId);
  if (!contexto) return { erro: "Turma não encontrada." };
  const pendencia = pendenciaDoResponsavel(contexto, agoraUtc);
  if (!pendencia) return { erro: "Esta turma não aguarda o responsável." };

  const anterior = ultimoLembrete(contexto.turma);
  if (anterior && Date.parse(agoraUtc) - Date.parse(anterior) < HORAS_ENTRE_LEMBRETES * HORA_MS) {
    return { erro: `O responsável já foi lembrado em ${dataHora(anterior)}. Aguarde 24 horas para lembrar de novo.` };
  }

  const { turma, agendamento, treinamento } = contexto;
  const turmaAtualizada: TurmaPresenca = {
    ...turma,
    auditoria: [...turma.auditoria, { acao: ACAO_LEMBRETE, autorEmail: normalizarEmail(autor.email), autorNome: autor.nome, dataUtc: agoraUtc }],
  };
  const aviso: AvisoTreinamento = {
    id: novoId("av"),
    destinatarioEmail: normalizarEmail(agendamento.responsavelEmail),
    tipo: "RESPONSAVEL",
    titulo: `${pendencia.etapa}: ${treinamento.titulo} · ${rotuloTurma(turma)}`,
    texto: `A Gestão de Pessoas aguarda você: ${pendencia.etapa.toLowerCase()} desta turma.`,
    linkPortal: `/treinamentos/gerenciar/lista/${turma.id}`,
    lido: false,
    enviarEmail: false,
    criadoEmUtc: agoraUtc,
  };
  return { turma: turmaAtualizada, aviso };
}
