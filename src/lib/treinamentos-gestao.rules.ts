/**
 * Painel da Gestão de Pessoas (T10): filas de aprovação e finalização, e as ações da GP sobre cada fila.
 * Puro: sem I/O, sem React e sem relógio implícito. A permissão é sempre conferida aqui, sobre o perfil que o
 * servidor calculou, nunca sobre dados vindos do navegador.
 */
import { normalizarEmail } from "./departamentos.rules";
import type { DadosTreinamentos } from "./treinamentos-colaborador.rules";
import { gerarTurmasEPresencas } from "./treinamentos-cadastro.rules";
import { dataCurta, horaBrasilia, rotuloDuracao } from "./treinamentos-formato";
import { presencaEfetiva, statusListaEfetivo } from "./treinamentos-responsavel.rules";
import {
  agendamentoDeveFinalizar,
  listaAtrasada,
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
  TreinamentoCatalogo,
  TurmaPresenca,
} from "./treinamentos-types";

export const MAX_MOTIVO_GP = 500;
/** Intervalo mínimo entre dois lembretes ao mesmo responsável sobre a mesma turma. */
export const HORAS_ENTRE_LEMBRETES = 24;
/** Listas finalizadas continuam na fila por este período, para a GP conferir o que acabou de fazer. */
export const DIAS_FINALIZADAS_NA_FILA = 7;

const ACAO_LEMBRETE = "Lembrou o responsável de enviar a lista";
const DIA_MS = 24 * 3_600_000;

const mesmoEmail = (a: string, b: string) => normalizarEmail(a) === normalizarEmail(b);
const nomeDe = (dados: DadosTreinamentos, email: string) => dados.nomes[normalizarEmail(email)] ?? email;
const rotuloTurma = (turma: Pick<TurmaPresenca, "codigoTurma">) => `Turma ${turma.codigoTurma.slice(1)}`;
const dataHora = (utc: string) => `${dataCurta(utc)}, ${horaBrasilia(utc)}`;
const tituloDe = (treinamento: Pick<TreinamentoCatalogo, "titulo" | "formato">) =>
  treinamento.formato === "Vídeo aula" ? `${treinamento.titulo} (vídeo aula)` : treinamento.titulo;

// ---------------------------------------------------------------------------
// Fila: o que a GP vê
// ---------------------------------------------------------------------------

export type FilaGestao = "cadastros" | "agendamentos" | "listas" | "atrasadas";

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
};

export type ListaParaFinalizar = {
  turmaId: string;
  titulo: string;
  responsavel: string;
  enviadaEm: string;
  situacao: "para-finalizar" | "finalizada";
  compareceram: number;
  faltaram: number;
  observacao: string | null;
  /** "Finalizada em 03/12 por Gabriela Torres", só nas já finalizadas. */
  finalizacao: string | null;
};

export type ListaAtrasada = {
  turmaId: string;
  titulo: string;
  texto: string;
  responsavel: string;
  podeFinalizarDireto: boolean;
  /** Por que não dá para finalizar direto (ex.: o responsável nem marcou a lista). */
  motivoBloqueio: string | null;
  ultimoLembrete: string | null;
};

export type PainelGestao = {
  contagens: Record<FilaGestao, number>;
  cadastros: CadastroParaAprovar[];
  agendamentos: AgendamentoParaAprovar[];
  listas: ListaParaFinalizar[];
  atrasadas: ListaAtrasada[];
};

type ContextoTurma = { turma: TurmaPresenca; agendamento: AgendamentoTreinamento; treinamento: TreinamentoCatalogo };

function contextoDaTurma(dados: DadosTreinamentos, turmaId: string): ContextoTurma | null {
  const turma = dados.turmas.find((t) => t.id === turmaId);
  const agendamento = turma && dados.agendamentos.find((a) => a.id === turma.agendamentoId);
  const treinamento = agendamento && dados.treinamentos.find((t) => t.id === agendamento.treinamentoId);
  return turma && agendamento && treinamento ? { turma, agendamento, treinamento } : null;
}

function datasDaProposta(agendamento: AgendamentoTreinamento): string {
  if (agendamento.formato === "Vídeo aula") {
    return agendamento.prazoVideoAulaUtc ? `Prazo ${dataCurta(agendamento.prazoVideoAulaUtc)}` : "Prazo padrão de 7 dias";
  }
  const datas = [...agendamento.turmas].sort((a, b) => Date.parse(a.inicioUtc) - Date.parse(b.inicioUtc)).map((t) => dataCurta(t.inicioUtc));
  const unicas = [...new Set(datas)];
  if (unicas.length <= 1) return unicas[0] ?? "—";
  return `${unicas.slice(0, -1).join(", ")} e ${unicas[unicas.length - 1]}`;
}

function contarPresencas(presencas: readonly Pick<PresencaHistorico, "presenca">[]) {
  return {
    compareceram: presencas.filter((p) => p.presenca === "Compareceu").length,
    faltaram: presencas.filter((p) => p.presenca === "Faltou").length,
  };
}

function ultimoLembrete(turma: TurmaPresenca): string | null {
  const registros = turma.auditoria.filter((a) => a.acao === ACAO_LEMBRETE);
  return registros.length ? registros.reduce((a, b) => (Date.parse(a.dataUtc) >= Date.parse(b.dataUtc) ? a : b)).dataUtc : null;
}

/** Turma cuja lista deveria ter chegado à GP: prazo dos participantes venceu e o responsável não enviou há 3 dias úteis. */
function turmaAtrasada(dados: DadosTreinamentos, diretorio: readonly ProfissionalRef[], contexto: ContextoTurma, agoraUtc: string): boolean {
  const { turma, agendamento } = contexto;
  if (agendamento.statusAprovacao !== "Aprovado" || agendamento.situacao === "Cancelado" || agendamento.situacao === "Finalizado") return false;
  if (turma.statusLista === "Com a GP" || turma.statusLista === "Finalizada") return false;
  const responsavel = diretorio.find((p) => mesmoEmail(p.email, agendamento.responsavelEmail));
  return listaAtrasada({ prazoUtc: turma.prazoConfirmacaoUtc, agoraUtc, enviadaGp: false, escritorio: responsavel?.escritorio ?? null });
}

export function montarPainelGestao(dados: DadosTreinamentos, diretorio: readonly ProfissionalRef[], agoraUtc: string): PainelGestao {
  const agora = Date.parse(agoraUtc);

  const cadastros = dados.treinamentos
    .filter((t) => t.status === "Pendente")
    .sort((a, b) => Date.parse(a.criadoEmUtc) - Date.parse(b.criadoEmUtc))
    .map((t): CadastroParaAprovar => ({
      id: t.id,
      titulo: tituloDe(t),
      meta: `${t.classificacao} · ${t.formato} · ${rotuloDuracao(t.duracaoHoras)} · enviado por ${nomeDe(dados, t.responsavelEmail)} em ${dataCurta(t.criadoEmUtc)}`,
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
      return [{ id: a.id, titulo: tituloDe(treinamento), meta: partes.join(" · ") }];
    });

  const listas: ListaParaFinalizar[] = [];
  const atrasadas: ListaAtrasada[] = [];
  for (const turma of dados.turmas) {
    const contexto = contextoDaTurma(dados, turma.id);
    if (!contexto) continue;
    const { agendamento, treinamento } = contexto;
    const titulo = `${treinamento.titulo} · ${rotuloTurma(turma)}`;
    const responsavel = nomeDe(dados, agendamento.responsavelEmail);

    if (turma.statusLista === "Com a GP" || (turma.statusLista === "Finalizada" && turma.finalizadoEmUtc && agora - Date.parse(turma.finalizadoEmUtc) <= DIAS_FINALIZADAS_NA_FILA * DIA_MS)) {
      if (!turma.enviadoGpEmUtc) continue;
      const finalizada = turma.statusLista === "Finalizada";
      listas.push({
        turmaId: turma.id,
        titulo,
        responsavel,
        enviadaEm: dataHora(turma.enviadoGpEmUtc),
        situacao: finalizada ? "finalizada" : "para-finalizar",
        ...contarPresencas(dados.presencas.filter((p) => p.turmaId === turma.id)),
        observacao: turma.observacaoResponsavel ?? null,
        finalizacao: finalizada && turma.finalizadoEmUtc ? `Finalizada em ${dataCurta(turma.finalizadoEmUtc)} por ${nomeDe(dados, turma.finalizadoPorEmail ?? "")}` : null,
      });
      continue;
    }

    if (turmaAtrasada(dados, diretorio, contexto, agoraUtc)) {
      const status = statusListaEfetivo(turma, agoraUtc);
      const confirmada = status === "Aguardando envio";
      const lembrete = ultimoLembrete(turma);
      atrasadas.push({
        turmaId: turma.id,
        titulo,
        texto: confirmada
          ? `O prazo dos participantes venceu em ${dataCurta(turma.prazoConfirmacaoUtc)} e o responsável ainda não enviou a lista.`
          : `A turma terminou em ${dataCurta(turma.fimUtc)} e o responsável ainda não marcou quem participou.`,
        responsavel,
        podeFinalizarDireto: confirmada,
        motivoBloqueio: confirmada ? null : "O responsável ainda não marcou a lista: lembre-o antes de finalizar.",
        ultimoLembrete: lembrete ? `Lembrado em ${dataHora(lembrete)}` : null,
      });
    }
  }
  listas.sort((a, b) => Number(a.situacao === "finalizada") - Number(b.situacao === "finalizada") || a.titulo.localeCompare(b.titulo, "pt-BR"));

  const abertas = listas.filter((l) => l.situacao === "para-finalizar").length;
  return {
    contagens: { cadastros: cadastros.length, agendamentos: agendamentos.length, listas: abertas, atrasadas: atrasadas.length },
    cadastros,
    agendamentos,
    listas,
    atrasadas,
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
  if (!podeAprovarCadastroEAgendamento(perfil)) return { erro: "Só a Gestão de Pessoas aprova cadastros." };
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
  if (!podeAprovarCadastroEAgendamento(perfil)) return { erro: "Só a Gestão de Pessoas aprova agendamentos." };
  const agendamento = dados.agendamentos.find((a) => a.id === agendamentoId);
  if (!agendamento) return { erro: "Agendamento não encontrado." };
  if (agendamento.statusAprovacao !== "Aguardando aprovação GP") return { erro: "Este agendamento não está aguardando aprovação." };
  const treinamento = dados.treinamentos.find((t) => t.id === agendamento.treinamentoId);
  if (!treinamento || treinamento.status !== "Aprovado") return { erro: "Aprove o cadastro do treinamento antes de aprovar as turmas." };

  const video = agendamento.formato === "Vídeo aula";
  const { motivoReprovacaoOuCancelamento: _descartado, ...base } = agendamento;
  const aprovado: AgendamentoTreinamento = {
    ...base,
    statusAprovacao: "Aprovado",
    situacao: "Agendado",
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
  if (!podeAprovarCadastroEAgendamento(perfil)) return { erro: "Só a Gestão de Pessoas devolve agendamentos." };
  const agendamento = dados.agendamentos.find((a) => a.id === agendamentoId);
  if (!agendamento) return { erro: "Agendamento não encontrado." };
  if (agendamento.statusAprovacao !== "Aguardando aprovação GP") return { erro: "Este agendamento não está aguardando aprovação." };
  const validado = motivoValido(motivo);
  if ("erro" in validado) return validado;
  return { agendamento: { ...agendamento, statusAprovacao: "Pendente", situacao: "Pendente", motivoReprovacaoOuCancelamento: validado.motivo } };
}

// ---------------------------------------------------------------------------
// Finalização
// ---------------------------------------------------------------------------

export type PontoLancado = { email: string; ano: number; semestre: 1 | 2; pontos: number };

export type ResultadoFinalizacao =
  | {
      turma: TurmaPresenca;
      presencas: PresencaHistorico[];
      /** Preenchido só quando esta era a última turma aberta do agendamento. */
      agendamento: AgendamentoTreinamento | null;
      pontos: PontoLancado[];
    }
  | { erro: string };

/**
 * Finaliza a turma: presenças ficam validadas, quem compareceu pontua e o agendamento fecha com a última turma.
 * `direto` finaliza sem o envio do responsável, só quando a lista já foi confirmada e está atrasada.
 */
export function finalizarTurma(
  dados: DadosTreinamentos,
  perfil: PerfilTreinamento,
  diretorio: readonly ProfissionalRef[],
  autor: { email: string; nome: string },
  turmaId: string,
  agoraUtc: string,
  direto: boolean,
): ResultadoFinalizacao {
  if (!podeFinalizarTreinamento(perfil)) return { erro: "Só a Gestão de Pessoas finaliza treinamentos." };
  const contexto = contextoDaTurma(dados, turmaId);
  if (!contexto) return { erro: "Turma não encontrada." };
  const { turma, agendamento, treinamento } = contexto;
  if (turma.statusLista === "Finalizada") return { erro: "Este treinamento já foi finalizado." };
  if (agendamento.statusAprovacao !== "Aprovado") return { erro: "O agendamento desta turma não está aprovado." };

  if (direto) {
    if (!turmaAtrasada(dados, diretorio, contexto, agoraUtc)) return { erro: "A lista ainda está dentro do prazo do responsável." };
    if (statusListaEfetivo(turma, agoraUtc) !== "Aguardando envio") return { erro: "O responsável ainda não marcou a lista: lembre-o antes de finalizar." };
  } else if (turma.statusLista !== "Com a GP") {
    return { erro: "A lista ainda não foi enviada pelo responsável." };
  }

  const autorEmail = normalizarEmail(autor.email);
  const base: TurmaPresenca = { ...turma, statusLista: "Aguardando envio" };
  const presencas = dados.presencas
    .filter((p) => p.turmaId === turma.id)
    .map((p): PresencaHistorico => {
      const final = p.presenca === "Pendente" ? presencaEfetiva(base, p, agoraUtc) : p.presenca;
      return { ...p, presenca: final === "Pendente" ? "Faltou" : final, validadoPelaGp: true };
    });

  const finalizada: TurmaPresenca = {
    ...turma,
    statusLista: "Finalizada",
    finalizadoPorEmail: autorEmail,
    finalizadoEmUtc: agoraUtc,
    auditoria: [
      ...turma.auditoria,
      { acao: direto ? "Finalizou direto, sem o envio do responsável" : "Finalizou o treinamento", autorEmail, autorNome: autor.nome, dataUtc: agoraUtc },
    ],
  };

  const turmasDoAgendamento = dados.turmas.filter((t) => t.agendamentoId === agendamento.id).map((t) => (t.id === turma.id ? finalizada : t));
  const { ano, semestre } = semestreDe(turma.inicioUtc);
  const pontosDaTurma = pontosPorClassificacao(treinamento.classificacao);
  const pontos = presencas.filter((p) => p.presenca === "Compareceu" && pontosDaTurma > 0).map((p): PontoLancado => ({ email: normalizarEmail(p.participanteEmail), ano, semestre, pontos: pontosDaTurma }));

  return {
    turma: finalizada,
    presencas,
    agendamento: agendamentoDeveFinalizar(turmasDoAgendamento) ? { ...agendamento, situacao: "Finalizado" } : null,
    pontos,
  };
}

// ---------------------------------------------------------------------------
// Lembrete ao responsável
// ---------------------------------------------------------------------------

export type ResultadoLembrete = { turma: TurmaPresenca; aviso: AvisoTreinamento } | { erro: string };

/** GP e administradores lembram o responsável de uma lista atrasada; no máximo um lembrete por turma a cada 24 horas. */
export function lembrarResponsavel(
  dados: DadosTreinamentos,
  perfil: PerfilTreinamento,
  diretorio: readonly ProfissionalRef[],
  autor: { email: string; nome: string },
  turmaId: string,
  agoraUtc: string,
  novoId: (prefixo: string) => string,
): ResultadoLembrete {
  if (!perfil.gestaoPessoas && !perfil.admin) return { erro: "Só administradores e Gestão de Pessoas lembram responsáveis." };
  const contexto = contextoDaTurma(dados, turmaId);
  if (!contexto) return { erro: "Turma não encontrada." };
  if (!turmaAtrasada(dados, diretorio, contexto, agoraUtc)) return { erro: "Esta lista não está atrasada." };

  const anterior = ultimoLembrete(contexto.turma);
  if (anterior && Date.parse(agoraUtc) - Date.parse(anterior) < HORAS_ENTRE_LEMBRETES * 3_600_000) {
    return { erro: `O responsável já foi lembrado em ${dataHora(anterior)}. Aguarde 24 horas para lembrar de novo.` };
  }

  const { turma, agendamento, treinamento } = contexto;
  const confirmada = statusListaEfetivo(turma, agoraUtc) === "Aguardando envio";
  const turmaAtualizada: TurmaPresenca = {
    ...turma,
    auditoria: [...turma.auditoria, { acao: ACAO_LEMBRETE, autorEmail: normalizarEmail(autor.email), autorNome: autor.nome, dataUtc: agoraUtc }],
  };
  const aviso: AvisoTreinamento = {
    id: novoId("av"),
    destinatarioEmail: normalizarEmail(agendamento.responsavelEmail),
    tipo: "RESPONSAVEL",
    titulo: `${confirmada ? "Envie a lista" : "Marque quem participou"}: ${treinamento.titulo} · ${rotuloTurma(turma)}`,
    texto: confirmada
      ? "A Gestão de Pessoas aguarda o envio da lista desta turma. O prazo dos participantes já terminou."
      : "A Gestão de Pessoas aguarda você marcar quem participou desta turma.",
    linkPortal: `/treinamentos/gerenciar/lista/${turma.id}`,
    lido: false,
    enviarEmail: true,
    criadoEmUtc: agoraUtc,
  };
  return { turma: turmaAtualizada, aviso };
}
