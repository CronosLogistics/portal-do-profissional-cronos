/**
 * Telas do responsável pelo treinamento: T6 (Meus treinamentos como responsável) e T9 (Lista de participantes),
 * mais as ações de marcar presença e enviar à GP. Puro: sem I/O, sem React e sem relógio implícito.
 * O cadastro (T7) e o agendamento (T8) ficam em `treinamentos-cadastro.rules.ts`.
 */
import { normalizarEmail } from "./departamentos.rules";
import type { DadosTreinamentos } from "./treinamentos-colaborador.rules";
import { quando } from "./treinamentos-colaborador.rules";
import { dataCurta, faixaHorario, horaBrasilia } from "./treinamentos-formato";
import {
  ehTreinamentoDeCatalogo,
  podeConfirmarParticipantes,
  podeEnviarListaGp,
  podeEnviarListaParaGp,
  podeMarcarPresenca,
  podeVerListaTurma,
  resolverPresencaFinal,
} from "./treinamentos.rules";
import type {
  AgendamentoTreinamento,
  PerfilTreinamento,
  PresencaHistorico,
  PresencaStatus,
  StatusListaTurma,
  TreinamentoCatalogo,
  TurmaPresenca,
} from "./treinamentos-types";

export type TomSelo = "neutro" | "marca" | "alerta" | "sucesso" | "erro" | "info";

const LISTA_CONFIRMADA: readonly StatusListaTurma[] = ["Aguardando participantes", "Aguardando envio", "Com a GP", "Finalizada"];
const ehVideo = (turma: Pick<TurmaPresenca, "formato">) => turma.formato === "Vídeo aula";
const rotuloTurma = (turma: Pick<TurmaPresenca, "codigoTurma">) => `Turma ${turma.codigoTurma.slice(1)}`;
const mesmoEmail = (a: string, b: string) => normalizarEmail(a) === normalizarEmail(b);

/**
 * Status da lista como as telas devem mostrar agora. O status gravado só muda com uma ação; o tempo muda o resto:
 * a turma presencial/Teams que terminou passa a aguardar o responsável e, vencido o prazo, a lista aguarda o envio.
 */
export function statusListaEfetivo(
  turma: Pick<TurmaPresenca, "statusLista" | "formato" | "fimUtc" | "prazoConfirmacaoUtc">,
  agoraUtc: string,
): StatusListaTurma {
  const agora = Date.parse(agoraUtc);
  if (turma.statusLista === "Aguardando turma" && !ehVideo(turma) && Date.parse(turma.fimUtc) <= agora) return "Aguardando responsável";
  if (turma.statusLista === "Aguardando participantes" && Date.parse(turma.prazoConfirmacaoUtc) <= agora) return "Aguardando envio";
  return turma.statusLista;
}

/** Presença com o prazo já considerado: quem não respondeu até o fim do prazo é Faltou. */
export function presencaEfetiva(
  turma: Pick<TurmaPresenca, "statusLista" | "formato" | "prazoConfirmacaoUtc">,
  presenca: Pick<PresencaHistorico, "presenca" | "marcadoPeloResponsavel" | "respostaParticipante">,
  agoraUtc: string,
): PresencaStatus {
  if (presenca.presenca === "Treinamento Cancelado") return presenca.presenca;
  return resolverPresencaFinal({
    formato: turma.formato,
    listaConfirmada: LISTA_CONFIRMADA.includes(turma.statusLista),
    marcadoPeloResponsavel: presenca.marcadoPeloResponsavel,
    resposta: presenca.respostaParticipante,
    prazoEncerrado: Date.parse(turma.prazoConfirmacaoUtc) <= Date.parse(agoraUtc),
  });
}

// ---------------------------------------------------------------------------
// T6 · Meus treinamentos como responsável
// ---------------------------------------------------------------------------

export type DestinoLinha =
  | { tipo: "lista"; turmaId: string }
  | { tipo: "agendamento"; agendamentoId: string }
  | { tipo: "cadastro"; treinamentoId: string }
  | { tipo: "agendar"; treinamentoId: string };

export type SituacaoLinha =
  | "voce"
  | "envio"
  | "part"
  | "agendado"
  | "aguardando-gp"
  | "devolvido"
  | "sem-agendamento"
  | "com-gp"
  | "finalizado"
  | "reprovado"
  | "cancelado";

const SITUACOES: Record<SituacaoLinha, { rotulo: string; tom: TomSelo; ordem: number }> = {
  voce: { rotulo: "Aguardando você marcar", tom: "alerta", ordem: 0 },
  envio: { rotulo: "Aguardando envio à GP", tom: "alerta", ordem: 1 },
  part: { rotulo: "Participantes confirmando", tom: "marca", ordem: 2 },
  "sem-agendamento": { rotulo: "Aprovado, sem turmas", tom: "info", ordem: 3 },
  agendado: { rotulo: "Agendado", tom: "info", ordem: 4 },
  "aguardando-gp": { rotulo: "Aguardando aprovação GP", tom: "neutro", ordem: 5 },
  devolvido: { rotulo: "Devolvido pela GP", tom: "alerta", ordem: 0 },
  "com-gp": { rotulo: "Com a GP", tom: "neutro", ordem: 6 },
  finalizado: { rotulo: "Finalizado", tom: "sucesso", ordem: 7 },
  reprovado: { rotulo: "Reprovado", tom: "erro", ordem: 8 },
  cancelado: { rotulo: "Cancelado", tom: "erro", ordem: 9 },
};

const SITUACAO_DA_LISTA: Record<StatusListaTurma, SituacaoLinha> = {
  "Aguardando responsável": "voce",
  "Aguardando envio": "envio",
  "Aguardando participantes": "part",
  "Aguardando turma": "agendado",
  "Com a GP": "com-gp",
  Finalizada: "finalizado",
};

export type LinhaResponsavel = {
  chave: string;
  titulo: string;
  turmas: string;
  proximaData: string;
  situacao: { chave: SituacaoLinha; rotulo: string; tom: TomSelo };
  acao: { rotulo: string; destino: DestinoLinha };
};

export type AvisoAguardandoVoce = { titulo: string; texto: string; turmaId: string };

export type VisaoResponsavel = {
  aguardandoVoce: AvisoAguardandoVoce | null;
  linhas: LinhaResponsavel[];
};

const tituloDoTreinamento = (treinamento: Pick<TreinamentoCatalogo, "titulo" | "formato">) =>
  treinamento.formato === "Vídeo aula" ? `${treinamento.titulo} (vídeo aula)` : treinamento.titulo;

const selo = (chave: SituacaoLinha) => ({ chave, rotulo: SITUACOES[chave].rotulo, tom: SITUACOES[chave].tom });

/** Antes da data: nenhuma turma do agendamento começou. Vídeo aula já aprovado não tem "data" para remarcar. */
export function agendamentoAntesDaData(
  agendamento: Pick<AgendamentoTreinamento, "turmas" | "formato" | "statusAprovacao">,
  agoraUtc: string,
): boolean {
  const aprovado = agendamento.statusAprovacao === "Aprovado";
  if (agendamento.formato === "Vídeo aula") return !aprovado;
  return agendamento.turmas.length > 0 && agendamento.turmas.every((t) => Date.parse(t.inicioUtc) > Date.parse(agoraUtc));
}

/** Aprovação pendente ou aprovado, ainda antes da data: pode editar. Reprovado, cancelado e finalizado, não. */
export function agendamentoEmAberto(agendamento: Pick<AgendamentoTreinamento, "statusAprovacao" | "situacao">): boolean {
  if (agendamento.situacao === "Finalizado" || agendamento.situacao === "Cancelado") return false;
  return agendamento.statusAprovacao === "Pendente" || agendamento.statusAprovacao === "Aguardando aprovação GP" || agendamento.statusAprovacao === "Aprovado";
}

function datasDoAgendamento(agendamento: AgendamentoTreinamento): string {
  if (agendamento.formato === "Vídeo aula") {
    const prazo = agendamento.prazoVideoAulaUtc;
    return prazo ? `Prazo: ${dataCurta(prazo)}` : "Prazo padrão de 7 dias";
  }
  const turmas = [...agendamento.turmas].sort((a, b) => Date.parse(a.inicioUtc) - Date.parse(b.inicioUtc));
  if (turmas.length === 0) return "—";
  if (turmas.length === 1) return dataCurta(turmas[0]!.inicioUtc);
  return turmas.map((t) => `${t.codigo}: ${dataCurta(t.inicioUtc)}`).join(" · ");
}

export function montarVisaoResponsavel(dados: DadosTreinamentos, email: string, agoraUtc: string): VisaoResponsavel {
  const treinamentoDe = (id: string) => dados.treinamentos.find((t) => t.id === id);
  const linhas: LinhaResponsavel[] = [];
  const esperando: { turma: TurmaPresenca; titulo: string }[] = [];

  const meusAgendamentos = dados.agendamentos.filter((a) => mesmoEmail(a.responsavelEmail, email));
  for (const agendamento of meusAgendamentos) {
    const treinamento = treinamentoDe(agendamento.treinamentoId);
    if (!treinamento) continue;
    const base = {
      chave: agendamento.id,
      titulo: tituloDoTreinamento(treinamento),
      turmas: agendamento.formato === "Vídeo aula" ? "Vídeo" : `${agendamento.turmas.length} ${agendamento.turmas.length === 1 ? "turma" : "turmas"}`,
      proximaData: datasDoAgendamento(agendamento),
    };
    const abrirAgendamento = (rotulo: string): LinhaResponsavel["acao"] => ({ rotulo, destino: { tipo: "agendamento", agendamentoId: agendamento.id } });

    if (agendamento.statusAprovacao === "Reprovado") {
      linhas.push({ ...base, situacao: selo("reprovado"), acao: abrirAgendamento("Ver agendamento") });
      continue;
    }
    if (agendamento.statusAprovacao === "Cancelado" || agendamento.situacao === "Cancelado") {
      linhas.push({ ...base, situacao: selo("cancelado"), acao: abrirAgendamento("Ver agendamento") });
      continue;
    }
    if (agendamento.statusAprovacao === "Pendente") {
      linhas.push({ ...base, situacao: selo("devolvido"), acao: abrirAgendamento("Ajustar e reenviar") });
      continue;
    }
    if (agendamento.statusAprovacao !== "Aprovado") {
      linhas.push({ ...base, situacao: selo("aguardando-gp"), acao: abrirAgendamento(agendamentoAntesDaData(agendamento, agoraUtc) ? "Editar" : "Ver agendamento") });
      continue;
    }

    const turmas = dados.turmas.filter((t) => t.agendamentoId === agendamento.id);
    for (const turma of turmas) {
      if (statusListaEfetivo(turma, agoraUtc) === "Aguardando responsável") esperando.push({ turma, titulo: treinamento.titulo });
    }
    const ranqueadas = turmas
      .map((turma) => ({ turma, situacao: SITUACAO_DA_LISTA[statusListaEfetivo(turma, agoraUtc)] }))
      .sort((a, b) => SITUACOES[a.situacao].ordem - SITUACOES[b.situacao].ordem);
    const principal = ranqueadas[0];
    if (!principal) {
      linhas.push({ ...base, situacao: selo("agendado"), acao: abrirAgendamento("Editar") });
      continue;
    }
    const listaDestino: LinhaResponsavel["acao"]["destino"] = { tipo: "lista", turmaId: principal.turma.id };
    switch (principal.situacao) {
      case "voce":
        linhas.push({ ...base, situacao: selo("voce"), acao: { rotulo: "Marcar participantes", destino: listaDestino } });
        break;
      case "envio":
        linhas.push({ ...base, situacao: selo("envio"), acao: { rotulo: "Enviar à GP", destino: listaDestino } });
        break;
      case "part":
        linhas.push({ ...base, situacao: selo("part"), acao: { rotulo: "Acompanhar", destino: listaDestino } });
        break;
      case "agendado":
        linhas.push({
          ...base,
          situacao: selo("agendado"),
          acao: agendamentoAntesDaData(agendamento, agoraUtc) ? abrirAgendamento("Editar") : { rotulo: "Ver lista", destino: listaDestino },
        });
        break;
      default:
        linhas.push({ ...base, situacao: selo(principal.situacao), acao: { rotulo: "Ver lista", destino: listaDestino } });
    }
  }

  // Treinamentos meus que ainda não têm nenhum agendamento: cadastro em análise, reprovado ou aprovado para agendar.
  const comAgendamento = new Set(dados.agendamentos.map((a) => a.treinamentoId));
  for (const treinamento of dados.treinamentos.filter((t) => mesmoEmail(t.responsavelEmail, email) && !comAgendamento.has(t.id))) {
    const base = { chave: treinamento.id, titulo: tituloDoTreinamento(treinamento), turmas: "—", proximaData: "—" };
    if (treinamento.status === "Pendente") {
      linhas.push({ ...base, situacao: selo("aguardando-gp"), acao: { rotulo: "Ver cadastro", destino: { tipo: "cadastro", treinamentoId: treinamento.id } } });
    } else if (treinamento.status === "Reprovado") {
      linhas.push({ ...base, situacao: selo("reprovado"), acao: { rotulo: "Ver cadastro", destino: { tipo: "cadastro", treinamentoId: treinamento.id } } });
    } else if (ehTreinamentoDeCatalogo(treinamento)) {
      linhas.push({ ...base, situacao: selo("sem-agendamento"), acao: { rotulo: "Agendar turmas", destino: { tipo: "agendar", treinamentoId: treinamento.id } } });
    }
  }

  linhas.sort((a, b) => SITUACOES[a.situacao.chave].ordem - SITUACOES[b.situacao.chave].ordem || a.titulo.localeCompare(b.titulo, "pt-BR"));
  esperando.sort((a, b) => Date.parse(a.turma.fimUtc) - Date.parse(b.turma.fimUtc));

  const primeira = esperando[0];
  const aguardandoVoce: AvisoAguardandoVoce | null = primeira
    ? {
        titulo: esperando.length === 1 ? "1 turma aguarda você." : `${esperando.length} turmas aguardam você.`,
        texto:
          `${primeira.titulo} · ${rotuloTurma(primeira.turma)} terminou ${quando(primeira.turma.fimUtc, agoraUtc)}: marque quem participou.` +
          (esperando.length > 1 ? ` E mais ${esperando.length - 1}.` : ""),
        turmaId: primeira.turma.id,
      }
    : null;
  return { aguardandoVoce, linhas };
}

// ---------------------------------------------------------------------------
// T9 · Lista de participantes
// ---------------------------------------------------------------------------

export type EtapaLista = { rotulo: string; estado: "feita" | "atual" | "futura" };

export type LinhaLista = {
  presencaId: string;
  nome: string;
  email: string;
  departamento: string;
  /** Na etapa 1 todos começam marcados; nas demais, o que o responsável confirmou. */
  marcado: boolean;
  resposta: { rotulo: string; tom: TomSelo };
};

export type AcaoLista = "confirmar" | "enviar" | "aguardar-prazo" | "nenhuma";

export type DetalheLista = {
  turmaId: string;
  agendamentoId: string;
  titulo: string;
  subtitulo: string;
  video: boolean;
  status: { rotulo: string; tom: TomSelo };
  etapas: EtapaLista[];
  banner: { texto: string; tom: TomSelo };
  linhas: LinhaLista[];
  acao: AcaoLista;
  /** Falso para o instrutor (só consulta) e para quem não é o responsável da turma. */
  podeAgir: boolean;
  /** "Disponível em 07/12, 11h00": quando a ação "enviar" ainda não liberou. */
  liberaEm: string | null;
  observacao: string | null;
};

const ETAPAS_PRESENCIAL = ["Marcar quem participou", "Participantes confirmam (24 h úteis)", "Enviar à Gestão de Pessoas", "Com a Gestão de Pessoas"];
const ETAPAS_VIDEO = ["Participantes assistem e confirmam", "Enviar à Gestão de Pessoas", "Com a Gestão de Pessoas"];

type ContextoLista = { turma: TurmaPresenca; agendamento: AgendamentoTreinamento; treinamento: TreinamentoCatalogo };

function contextoDaLista(dados: DadosTreinamentos, turmaId: string): ContextoLista | null {
  const turma = dados.turmas.find((t) => t.id === turmaId);
  const agendamento = turma && dados.agendamentos.find((a) => a.id === turma.agendamentoId);
  const treinamento = agendamento && dados.treinamentos.find((t) => t.id === agendamento.treinamentoId);
  return turma && agendamento && treinamento ? { turma, agendamento, treinamento } : null;
}

function permissoesDaLista(perfil: PerfilTreinamento, email: string, contexto: ContextoLista) {
  const ehResponsavelDaTurma = mesmoEmail(contexto.agendamento.responsavelEmail, email);
  const ehInstrutorDaTurma = mesmoEmail(contexto.treinamento.instrutorEmail, email);
  return { ehResponsavelDaTurma, ehInstrutorDaTurma, ver: podeVerListaTurma(perfil, { ehResponsavelDaTurma, ehInstrutorDaTurma }) };
}

function etapaDaLista(status: StatusListaTurma, video: boolean): number {
  if (status === "Aguardando turma") return 0;
  if (video) {
    if (status === "Aguardando participantes" || status === "Aguardando responsável") return 1;
    return status === "Aguardando envio" ? 2 : 3;
  }
  switch (status) {
    case "Aguardando responsável": return 1;
    case "Aguardando participantes": return 2;
    case "Aguardando envio": return 3;
    default: return 4;
  }
}

function chipDaResposta(
  turma: TurmaPresenca,
  status: StatusListaTurma,
  presenca: PresencaHistorico,
  agoraUtc: string,
): { rotulo: string; tom: TomSelo } {
  if (status === "Aguardando turma" || status === "Aguardando responsável") return { rotulo: "—", tom: "neutro" };
  if (!ehVideo(turma) && !presenca.marcadoPeloResponsavel) return { rotulo: "Faltou (desmarcado)", tom: "erro" };
  if (status === "Aguardando participantes") {
    if (presenca.respostaParticipante === "Sim") return { rotulo: "Sim", tom: "sucesso" };
    if (presenca.respostaParticipante === "Nao") return { rotulo: "Não", tom: "erro" };
    return { rotulo: "Aguardando", tom: "alerta" };
  }
  const final = status === "Aguardando envio" ? presencaEfetiva({ ...turma, statusLista: status }, presenca, agoraUtc) : presenca.presenca;
  if (final === "Compareceu") return { rotulo: "Compareceu", tom: "sucesso" };
  if (final === "Treinamento Cancelado") return { rotulo: "Treinamento cancelado", tom: "neutro" };
  return { rotulo: presenca.respostaParticipante === "Nao" ? "Faltou (respondeu não)" : "Faltou (sem resposta)", tom: "erro" };
}

export function montarListaTurma(dados: DadosTreinamentos, perfil: PerfilTreinamento, email: string, turmaId: string, agoraUtc: string): DetalheLista | null {
  const contexto = contextoDaLista(dados, turmaId);
  if (!contexto) return null;
  const permissoes = permissoesDaLista(perfil, email, contexto);
  if (!permissoes.ver) return null;
  const { turma, agendamento, treinamento } = contexto;
  const video = ehVideo(turma);
  const status = statusListaEfetivo(turma, agoraUtc);
  const presencas = dados.presencas.filter((p) => p.turmaId === turma.id).sort((a, b) => a.participanteNome.localeCompare(b.participanteNome, "pt-BR"));
  const prazo = `${dataCurta(turma.prazoConfirmacaoUtc)}, ${horaBrasilia(turma.prazoConfirmacaoUtc)}`;

  const rotulos = video ? ETAPAS_VIDEO : ETAPAS_PRESENCIAL;
  const atual = etapaDaLista(status, video);
  const etapas: EtapaLista[] = rotulos.map((rotulo, i) => {
    const n = i + 1;
    const estado = status === "Finalizada" || n < atual ? "feita" : n === atual ? "atual" : "futura";
    return { rotulo, estado };
  });

  let statusInfo: { rotulo: string; tom: TomSelo };
  let banner: { texto: string; tom: TomSelo };
  switch (status) {
    case "Aguardando turma":
      statusInfo = { rotulo: "Aguardando a turma", tom: "neutro" };
      banner = { texto: `A turma acontece ${quando(turma.inicioUtc, agoraUtc)}. Depois que terminar, você marca quem participou.`, tom: "neutro" };
      break;
    case "Aguardando responsável":
      statusInfo = { rotulo: "Aguardando você", tom: "alerta" };
      banner = {
        texto: `A turma terminou ${quando(turma.fimUtc, agoraUtc)}. Desmarque quem não participou e clique em Confirmar participantes. Só os marcados recebem o aviso para confirmar a presença.`,
        tom: "alerta",
      };
      break;
    case "Aguardando participantes":
      statusInfo = { rotulo: "Participantes confirmando", tom: "marca" };
      banner = {
        texto: video
          ? `Os convidados têm até ${prazo} para assistir ao vídeo e responder. O envio à Gestão de Pessoas libera quando o prazo vencer.`
          : `Os marcados têm até ${prazo} (24 h úteis após o fim da turma) para responder. O envio à Gestão de Pessoas libera quando o prazo vencer.`,
        tom: "marca",
      };
      break;
    case "Aguardando envio":
      statusInfo = { rotulo: "Aguardando envio", tom: "alerta" };
      banner = { texto: "Prazo encerrado. Quem não respondeu ficou como Faltou. Confira a lista e envie à Gestão de Pessoas.", tom: "alerta" };
      break;
    case "Com a GP":
      statusInfo = { rotulo: "Com a Gestão de Pessoas", tom: "sucesso" };
      banner = { texto: "Lista enviada. Quando a Gestão de Pessoas finalizar o treinamento, os pontos entram e quem compareceu recebe a avaliação.", tom: "sucesso" };
      break;
    default:
      statusInfo = { rotulo: "Finalizado", tom: "sucesso" };
      banner = { texto: "Treinamento finalizado pela Gestão de Pessoas. Os pontos foram lançados e quem compareceu recebeu a avaliação.", tom: "sucesso" };
  }

  const podeMarcar = podeMarcarPresenca(perfil, { ehResponsavelDaTurma: permissoes.ehResponsavelDaTurma });
  const confirmarLiberado = podeConfirmarParticipantes({ statusLista: status, fimUtc: turma.fimUtc, agoraUtc });
  const enviarLiberado = podeEnviarListaGp({ statusLista: status, prazoUtc: turma.prazoConfirmacaoUtc, agoraUtc });
  const responsavelEnvia = podeEnviarListaParaGp({ ehResponsavelDaTurma: permissoes.ehResponsavelDaTurma });

  let acao: AcaoLista = "nenhuma";
  if (!video && confirmarLiberado && podeMarcar) acao = "confirmar";
  else if (status === "Aguardando participantes" && responsavelEnvia) acao = "aguardar-prazo";
  else if (status === "Aguardando envio" && enviarLiberado && responsavelEnvia) acao = "enviar";

  const linhas: LinhaLista[] = presencas.map((p) => ({
    presencaId: p.id,
    nome: p.participanteNome,
    email: p.participanteEmail,
    departamento: p.departamento,
    marcado: status === "Aguardando responsável" ? true : video ? true : p.marcadoPeloResponsavel,
    resposta: chipDaResposta(turma, status, p, agoraUtc),
  }));

  const local = turma.formato === "Vídeo aula" ? "Vídeo aula" : turma.formato === "Online (Teams)" ? "Online (Teams)" : turma.sala ?? "Local a definir";
  const quantidade = `${linhas.length} ${linhas.length === 1 ? "participante" : "participantes"}`;
  const subtitulo = video
    ? `${local} · Prazo até ${dataCurta(turma.prazoConfirmacaoUtc)} · ${quantidade}`
    : `${dataCurta(turma.inicioUtc)} · ${faixaHorario(turma.inicioUtc, turma.fimUtc)} · ${local} · ${quantidade}`;

  return {
    turmaId: turma.id,
    agendamentoId: agendamento.id,
    titulo: video ? treinamento.titulo : `${treinamento.titulo} · ${rotuloTurma(turma)}`,
    subtitulo,
    video,
    status: statusInfo,
    etapas,
    banner,
    linhas,
    acao,
    podeAgir: acao === "confirmar" || acao === "enviar",
    liberaEm: acao === "aguardar-prazo" ? `O envio libera em ${prazo}.` : null,
    observacao: turma.observacaoResponsavel ?? null,
  };
}

// ---------------------------------------------------------------------------
// Ações do responsável sobre a lista
// ---------------------------------------------------------------------------

export const MAX_OBSERVACAO_GP = 1000;

export type ResultadoLista = { turma: TurmaPresenca; presencas: PresencaHistorico[] } | { erro: string };

/**
 * Responsável confirma quem participou: marcados passam a responder (Pendente); desmarcados ficam como Faltou, sem aviso,
 * e a desmarcação fica registrada na auditoria da presença.
 */
export function aplicarConfirmacaoParticipantes(
  dados: DadosTreinamentos,
  perfil: PerfilTreinamento,
  email: string,
  turmaId: string,
  marcadosIds: readonly string[],
  agoraUtc: string,
): ResultadoLista {
  const contexto = contextoDaLista(dados, turmaId);
  if (!contexto) return { erro: "Turma não encontrada." };
  const permissoes = permissoesDaLista(perfil, email, contexto);
  if (!permissoes.ver || !podeMarcarPresenca(perfil, { ehResponsavelDaTurma: permissoes.ehResponsavelDaTurma })) {
    return { erro: "Só o responsável pelo agendamento marca quem participou." };
  }
  const { turma } = contexto;
  if (ehVideo(turma)) return { erro: "Vídeo aula não tem marcação: os convidados respondem direto." };
  const status = statusListaEfetivo(turma, agoraUtc);
  if (status === "Aguardando turma") return { erro: "Você só marca os participantes depois que a turma terminar." };
  if (!podeConfirmarParticipantes({ statusLista: status, fimUtc: turma.fimUtc, agoraUtc })) return { erro: "A lista desta turma já foi confirmada." };

  const todas = dados.presencas.filter((p) => p.turmaId === turma.id);
  const validos = new Set(todas.map((p) => p.id));
  if (marcadosIds.some((id) => !validos.has(id))) return { erro: "A lista mudou. Atualize a página e tente de novo." };
  const marcados = new Set(marcadosIds);
  if (marcados.size === 0) return { erro: "Marque ao menos uma pessoa. Se ninguém participou, avise a Gestão de Pessoas." };

  const autorNome = dados.nomes[normalizarEmail(email)] ?? email;
  const confirmada: TurmaPresenca = { ...turma, statusLista: "Aguardando participantes", marcadoEmUtc: agoraUtc };
  const presencas = todas.map((p): PresencaHistorico => {
    const marcado = marcados.has(p.id);
    const atualizada: PresencaHistorico = { ...p, marcadoPeloResponsavel: marcado, respostaParticipante: "Sem resposta" };
    const final = presencaEfetiva(confirmada, atualizada, agoraUtc);
    return {
      ...atualizada,
      presenca: final,
      auditoria: marcado
        ? p.auditoria
        : [...p.auditoria, { acao: "Desmarcado da lista", autorEmail: normalizarEmail(email), autorNome, dataUtc: agoraUtc, motivo: "Não participou da turma" }],
    };
  });
  return { turma: confirmada, presencas };
}

/** Responsável envia à GP depois do prazo: quem ainda estava Pendente vira Faltou. A lista não muda mais. */
export function aplicarEnvioParaGp(
  dados: DadosTreinamentos,
  perfil: PerfilTreinamento,
  email: string,
  turmaId: string,
  observacao: string,
  agoraUtc: string,
): ResultadoLista {
  const contexto = contextoDaLista(dados, turmaId);
  if (!contexto) return { erro: "Turma não encontrada." };
  const permissoes = permissoesDaLista(perfil, email, contexto);
  if (!permissoes.ver || !podeEnviarListaParaGp({ ehResponsavelDaTurma: permissoes.ehResponsavelDaTurma })) {
    return { erro: "Só o responsável pelo agendamento envia a lista à Gestão de Pessoas." };
  }
  const { turma } = contexto;
  if (turma.statusLista === "Com a GP" || turma.statusLista === "Finalizada") return { erro: "Esta lista já foi enviada à Gestão de Pessoas." };
  if (!podeEnviarListaGp({ statusLista: turma.statusLista, prazoUtc: turma.prazoConfirmacaoUtc, agoraUtc })) {
    return { erro: "O envio libera quando o prazo de confirmação dos participantes terminar." };
  }
  const texto = observacao.trim();
  if (texto.length > MAX_OBSERVACAO_GP) return { erro: `A observação aceita até ${MAX_OBSERVACAO_GP} caracteres.` };

  const turmaFinal: TurmaPresenca = { ...turma, statusLista: "Com a GP", enviadoGpEmUtc: agoraUtc, ...(texto ? { observacaoResponsavel: texto } : {}) };
  const presencas = dados.presencas
    .filter((p) => p.turmaId === turma.id)
    .map((p): PresencaHistorico => ({ ...p, presenca: presencaEfetiva({ ...turma, statusLista: "Aguardando envio" }, p, agoraUtc) }));
  return { turma: turmaFinal, presencas };
}
