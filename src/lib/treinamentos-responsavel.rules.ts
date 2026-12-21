/**
 * Telas do responsável pelo treinamento: T6 (Meus treinamentos como responsável) e T9 (Lista de participantes),
 * mais o pedido da lista de presença ao fluxo. Puro: sem I/O, sem React e sem relógio implícito.
 * O cadastro (T7) e o agendamento (T8) ficam em `treinamentos-cadastro.rules.ts`.
 */
import { normalizarEmail } from "./departamentos.rules";
import type { DadosTreinamentos } from "./treinamentos-colaborador.rules";
import { quando } from "./treinamentos-colaborador.rules";
import type { PedidoPresenca } from "./treinamentos-fluxos.rules";
import { dataCurta, faixaHorario, horaBrasilia } from "./treinamentos-formato";
import {
  ehInstrutorDaTurma,
  ehTreinamentoDeCatalogo,
  podeAgirNaLista,
  podeEnviarListaGp,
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

const LISTA_CONFIRMADA: readonly StatusListaTurma[] = ["Aguardando participantes", "Aguardando conferência", "Aguardando GP", "Finalizado"];
const ehVideo = (turma: Pick<TurmaPresenca, "formato">) => turma.formato === "Vídeo aula";
const rotuloTurma = (turma: Pick<TurmaPresenca, "codigoTurma">) => `Turma ${turma.codigoTurma.slice(1)}`;
const mesmoEmail = (a: string, b: string) => normalizarEmail(a) === normalizarEmail(b);

/** Turma "Só online": depois da marcação do responsável vai direto para a GP, sem assinatura dos participantes. */
export const turmaSoOnline = (turma: Pick<TurmaPresenca, "formato" | "sala">) => turma.formato === "Online (Teams)" || turma.sala === "Online – Microsoft Teams";

/**
 * Status da lista como as telas devem mostrar agora. Presencial e Teams seguem o Status do item em Anexos - Treinamento,
 * que só os fluxos mudam (inclusive pelo tempo, no fluxo de prazos). Vídeo aula não tem item: vencido o prazo do
 * vídeo, a lista aguarda a conferência do responsável.
 */
export function statusListaEfetivo(
  turma: Pick<TurmaPresenca, "statusLista" | "formato" | "fimUtc" | "prazoConfirmacaoUtc">,
  agoraUtc: string,
): StatusListaTurma {
  if (ehVideo(turma) && turma.statusLista === "Aguardando participantes" && Date.parse(turma.prazoConfirmacaoUtc) <= Date.parse(agoraUtc)) return "Aguardando conferência";
  // O fluxo de prazos às vezes libera a marcação antes do fim: a lista só passa a "Aguardando responsável" depois do horário de fim.
  if (!ehVideo(turma) && turma.statusLista === "Aguardando responsável" && Date.parse(turma.fimUtc) > Date.parse(agoraUtc)) return "Pendente";
  return turma.statusLista;
}

/** Presencial e Teams: vale a Presença gravada pelo fluxo. Vídeo aula: quem não respondeu até o prazo é Faltou. */
export function presencaEfetiva(
  turma: Pick<TurmaPresenca, "statusLista" | "formato" | "prazoConfirmacaoUtc">,
  presenca: Pick<PresencaHistorico, "presenca" | "marcadoPeloResponsavel" | "respostaParticipante">,
  agoraUtc: string,
): PresencaStatus {
  if (presenca.presenca === "Treinamento Cancelado" || !ehVideo(turma)) return presenca.presenca;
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
  | "conferencia"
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
  conferencia: { rotulo: "Aguardando sua conferência", tom: "alerta", ordem: 1 },
  envio: { rotulo: "Aguardando envio à GP", tom: "alerta", ordem: 1 },
  part: { rotulo: "Participantes assinando", tom: "marca", ordem: 2 },
  "sem-agendamento": { rotulo: "Aprovado, sem turmas", tom: "info", ordem: 3 },
  agendado: { rotulo: "Agendado", tom: "info", ordem: 4 },
  "aguardando-gp": { rotulo: "Aguardando aprovação GP", tom: "neutro", ordem: 5 },
  devolvido: { rotulo: "Devolvido pela GP", tom: "alerta", ordem: 0 },
  "com-gp": { rotulo: "Aguardando GP", tom: "neutro", ordem: 6 },
  finalizado: { rotulo: "Finalizado", tom: "sucesso", ordem: 7 },
  reprovado: { rotulo: "Reprovado", tom: "erro", ordem: 8 },
  cancelado: { rotulo: "Cancelado", tom: "erro", ordem: 9 },
};

function situacaoDaLista(status: StatusListaTurma, video: boolean): SituacaoLinha {
  switch (status) {
    case "Aguardando responsável": return "voce";
    case "Aguardando conferência": return video ? "envio" : "conferencia";
    case "Aguardando participantes": return "part";
    case "Aguardando GP": return "com-gp";
    case "Finalizado": return "finalizado";
    case "Treinamento Cancelado": return "cancelado";
    default: return "agendado";
  }
}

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
      const status = statusListaEfetivo(turma, agoraUtc);
      if (status === "Aguardando responsável" || status === "Aguardando conferência") esperando.push({ turma, titulo: treinamento.titulo });
    }
    const ranqueadas = turmas
      .map((turma) => ({ turma, situacao: situacaoDaLista(statusListaEfetivo(turma, agoraUtc), ehVideo(turma)) }))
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
      case "conferencia":
        linhas.push({ ...base, situacao: selo("conferencia"), acao: { rotulo: "Concluir conferência", destino: listaDestino } });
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
          (statusListaEfetivo(primeira.turma, agoraUtc) === "Aguardando conferência"
            ? `${primeira.titulo} · ${rotuloTurma(primeira.turma)}: o prazo das assinaturas venceu. Confira a lista e conclua.`
            : `${primeira.titulo} · ${rotuloTurma(primeira.turma)} terminou ${quando(primeira.turma.fimUtc, agoraUtc)}: marque quem participou.`) +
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
  /** Na marcação todos começam marcados; nas demais etapas, quem o responsável marcou como presente. Instrutor nunca marca. */
  marcado: boolean;
  resposta: { rotulo: string; tom: TomSelo };
  /** Quem está em E_x002d_mailInstrutor ou no Instrutor interno do cadastro. */
  instrutor: boolean;
};

/**
 * `enviar-assinatura` e `concluir-conferencia` chamam o fluxo de presença; `enviar-gp` é a conferência da vídeo aula,
 * que não tem item em Anexos e é gravada direto.
 */
export type AcaoLista = "enviar-assinatura" | "concluir-conferencia" | "enviar-gp" | "aguardar-prazo" | "nenhuma";

export type DetalheLista = {
  turmaId: string;
  agendamentoId: string;
  titulo: string;
  subtitulo: string;
  video: boolean;
  /** Turma só online: a lista marcada vai direto à GP, sem assinatura. */
  soOnline: boolean;
  status: { rotulo: string; tom: TomSelo };
  etapas: EtapaLista[];
  banner: { texto: string; tom: TomSelo };
  linhas: LinhaLista[];
  acao: AcaoLista;
  /** Falso para o instrutor (só consulta) e para quem não é o responsável da turma. */
  podeAgir: boolean;
  /** "As assinaturas vão até 07/12, 23h59": enquanto os participantes assinam. */
  liberaEm: string | null;
  observacao: string | null;
};

const ETAPAS_PRESENCIAL = ["Marcar quem participou", "Participantes assinam", "Conferência do responsável", "Finalização pela GP"];
const ETAPAS_SO_ONLINE = ["Marcar quem participou", "Finalização pela GP"];
const ETAPAS_VIDEO = ["Participantes assistem e confirmam", "Conferência do responsável", "Finalização pela GP"];

type ContextoLista = { turma: TurmaPresenca; agendamento: AgendamentoTreinamento; treinamento: TreinamentoCatalogo };

function contextoDaLista(dados: DadosTreinamentos, turmaId: string): ContextoLista | null {
  const turma = dados.turmas.find((t) => t.id === turmaId);
  const agendamento = turma && dados.agendamentos.find((a) => a.id === turma.agendamentoId);
  const treinamento = agendamento && dados.treinamentos.find((t) => t.id === agendamento.treinamentoId);
  return turma && agendamento && treinamento ? { turma, agendamento, treinamento } : null;
}

function permissoesDaLista(perfil: PerfilTreinamento, email: string, contexto: ContextoLista) {
  const ehResponsavelDaTurma = mesmoEmail(contexto.agendamento.responsavelEmail, email);
  const instrutorDaTurma = ehInstrutorDaTurma(email, contexto.treinamento, contexto.agendamento);
  return { ehResponsavelDaTurma, ehInstrutorDaTurma: instrutorDaTurma, ver: podeVerListaTurma(perfil, { ehResponsavelDaTurma, ehInstrutorDaTurma: instrutorDaTurma }) };
}

function etapasDaLista(status: StatusListaTurma, turma: TurmaPresenca): EtapaLista[] {
  const video = ehVideo(turma);
  const rotulos = video ? ETAPAS_VIDEO : turmaSoOnline(turma) ? ETAPAS_SO_ONLINE : ETAPAS_PRESENCIAL;
  const ultima = rotulos.length;
  const atual = ((): number => {
    if (status === "Pendente" || status === "Treinamento Cancelado") return 0;
    if (status === "Aguardando GP") return ultima;
    if (status === "Finalizado") return ultima + 1;
    if (video) return status === "Aguardando conferência" ? 2 : 1;
    if (status === "Aguardando responsável") return 1;
    return status === "Aguardando participantes" ? 2 : 3;
  })();
  return rotulos.map((rotulo, i) => ({ rotulo, estado: i + 1 < atual ? "feita" : i + 1 === atual ? "atual" : "futura" }));
}

function chipDaResposta(turma: TurmaPresenca, status: StatusListaTurma, presenca: PresencaHistorico, agoraUtc: string): { rotulo: string; tom: TomSelo } {
  if (status === "Pendente" || status === "Aguardando responsável") return { rotulo: "—", tom: "neutro" };
  if (status === "Treinamento Cancelado" || presenca.presenca === "Treinamento Cancelado") return { rotulo: "Treinamento cancelado", tom: "neutro" };
  if (ehVideo(turma)) {
    const final = presencaEfetiva({ ...turma, statusLista: status }, presenca, agoraUtc);
    if (final === "Compareceu") return { rotulo: "Assistiu", tom: "sucesso" };
    if (final === "Pendente") return { rotulo: "Aguardando", tom: "alerta" };
    return { rotulo: presenca.respostaParticipante === "Nao" ? "Não assistiu" : "Sem resposta", tom: "erro" };
  }
  if (presenca.presenca !== "Compareceu") return { rotulo: "Faltou", tom: "erro" };
  if (turmaSoOnline(turma)) return { rotulo: "Compareceu", tom: "sucesso" };
  if (presenca.respostaParticipante === "Sim") return { rotulo: "Assinou", tom: "sucesso" };
  return status === "Aguardando participantes" ? { rotulo: "Aguardando assinatura", tom: "alerta" } : { rotulo: "Não assinou", tom: "alerta" };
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
  const semItem = !video && !turma.anexoId;

  let statusInfo: { rotulo: string; tom: TomSelo };
  let banner: { texto: string; tom: TomSelo };
  switch (status) {
    case "Pendente":
      statusInfo = { rotulo: "Aguardando a turma", tom: "neutro" };
      banner = { texto: `A turma acontece ${quando(turma.inicioUtc, agoraUtc)}. Depois que ela passar, você marca quem participou.`, tom: "neutro" };
      break;
    case "Aguardando responsável":
      statusInfo = { rotulo: "Aguardando você", tom: "alerta" };
      banner = {
        texto: turmaSoOnline(turma)
          ? "A turma passou. Desmarque quem não participou e clique em Enviar lista. Turma só online vai direto para a Gestão de Pessoas."
          : "A turma passou. Desmarque quem não participou e clique em Enviar lista para assinatura. Os presentes assinam no portal até o fim do próximo dia útil.",
        tom: "alerta",
      };
      break;
    case "Aguardando participantes":
      statusInfo = { rotulo: video ? "Participantes confirmando" : "Participantes assinando", tom: "marca" };
      banner = {
        texto: video
          ? `Os convidados têm até ${prazo} para assistir ao vídeo e confirmar. A conferência libera quando o prazo vencer.`
          : `Os presentes têm até ${prazo} para assinar. Quando todos assinarem, a lista vai sozinha para a Gestão de Pessoas.`,
        tom: "marca",
      };
      break;
    case "Aguardando conferência":
      statusInfo = { rotulo: "Aguardando sua conferência", tom: "alerta" };
      banner = video
        ? { texto: "Prazo encerrado. Quem não respondeu ficou como Faltou. Confira a lista e envie à Gestão de Pessoas.", tom: "alerta" }
        : { texto: "O prazo venceu com assinaturas faltando. Confirme quem participou (desmarque quem faltou) e clique em Concluir conferência.", tom: "alerta" };
      break;
    case "Aguardando GP":
      statusInfo = { rotulo: "Aguardando GP", tom: "sucesso" };
      banner = { texto: "Lista com a Gestão de Pessoas. Quando ela finalizar a turma, a lista de presença (RQ-02-16) fica nos anexos e quem compareceu recebe a avaliação.", tom: "sucesso" };
      break;
    case "Treinamento Cancelado":
      statusInfo = { rotulo: "Treinamento cancelado", tom: "erro" };
      banner = { texto: "Esta turma foi cancelada. A lista fica só para consulta.", tom: "neutro" };
      break;
    default:
      statusInfo = { rotulo: "Finalizado", tom: "sucesso" };
      banner = { texto: "Turma finalizada pela Gestão de Pessoas. A lista de presença (RQ-02-16) está nos anexos da turma no SharePoint.", tom: "sucesso" };
  }
  if (semItem && status !== "Finalizado" && status !== "Treinamento Cancelado") {
    banner = { texto: "A lista de presença desta turma ainda não foi criada no SharePoint (Anexos - Treinamento). Avise a Gestão de Pessoas.", tom: "alerta" };
  }

  const responsavelAge = podeAgirNaLista({ ehResponsavelDaTurma: permissoes.ehResponsavelDaTurma });
  let acao: AcaoLista = "nenhuma";
  if (responsavelAge && !semItem) {
    if (!video && status === "Aguardando responsável") acao = "enviar-assinatura";
    else if (!video && status === "Aguardando conferência") acao = "concluir-conferencia";
    else if (video && status === "Aguardando conferência" && podeEnviarListaGp({ statusLista: status, prazoUtc: turma.prazoConfirmacaoUtc, agoraUtc })) acao = "enviar-gp";
    else if (status === "Aguardando participantes") acao = "aguardar-prazo";
  }

  const linhas: LinhaLista[] = presencas.map((p) => {
    const instrutor = ehInstrutorDaTurma(p.participanteEmail, treinamento, agendamento);
    return {
      presencaId: p.id,
      nome: p.participanteNome,
      email: p.participanteEmail,
      departamento: p.departamento,
      marcado: instrutor ? false : status === "Aguardando responsável" || video ? true : p.presenca === "Compareceu",
      resposta: instrutor ? { rotulo: "Instrutor", tom: "marca" as const } : chipDaResposta(turma, status, p, agoraUtc),
      instrutor,
    };
  });

  const local = video ? "Vídeo aula" : turmaSoOnline(turma) ? "Só online (Teams)" : turma.formato === "Híbrido" ? `${turma.sala ?? "Sala a definir"} + Teams` : turma.sala ?? "Local a definir";
  const participantes = linhas.filter((l) => !l.instrutor).length;
  const quantidade = `${participantes} ${participantes === 1 ? "participante" : "participantes"}`;
  const subtitulo = video
    ? `${local} · Prazo até ${dataCurta(turma.prazoConfirmacaoUtc)} · ${quantidade}`
    : `${dataCurta(turma.inicioUtc)} · ${faixaHorario(turma.inicioUtc, turma.fimUtc)} · ${local} · ${quantidade}`;

  return {
    turmaId: turma.id,
    agendamentoId: agendamento.id,
    titulo: video ? treinamento.titulo : `${treinamento.titulo} · ${rotuloTurma(turma)}`,
    subtitulo,
    video,
    soOnline: turmaSoOnline(turma),
    status: statusInfo,
    etapas: etapasDaLista(status, turma),
    banner,
    linhas,
    acao,
    podeAgir: acao === "enviar-assinatura" || acao === "concluir-conferencia" || acao === "enviar-gp",
    liberaEm: acao === "aguardar-prazo" ? (video ? `A conferência libera em ${prazo}.` : `As assinaturas vão até ${prazo}.`) : null,
    observacao: turma.observacaoResponsavel ?? null,
  };
}

// ---------------------------------------------------------------------------
// Ações do responsável sobre a lista
// ---------------------------------------------------------------------------

export const MAX_OBSERVACAO_GP = 1000;

export type ResultadoLista = { turma: TurmaPresenca; presencas: PresencaHistorico[] } | { erro: string };

export type PedidoListaResponsavel = {
  turma: TurmaPresenca;
  pedido: Extract<PedidoPresenca, { acao: "enviar_assinatura" | "concluir_conferencia" }>;
};

/**
 * Responsável envia a lista marcada ao fluxo de presença: "enviar_assinatura" quando a turma aguarda a marcação,
 * "concluir_conferencia" quando o prazo das assinaturas venceu. Quem não está marcado vai em `faltaram`; a lista vazia é
 * aceita (ninguém compareceu: o fluxo manda direto para a GP).
 */
export function pedidoDaListaDoResponsavel(
  dados: DadosTreinamentos,
  perfil: PerfilTreinamento,
  email: string,
  turmaId: string,
  marcadosIds: readonly string[],
  agoraUtc: string,
): PedidoListaResponsavel | { erro: string } {
  const contexto = contextoDaLista(dados, turmaId);
  if (!contexto) return { erro: "Turma não encontrada." };
  const permissoes = permissoesDaLista(perfil, email, contexto);
  if (!permissoes.ver || !podeAgirNaLista({ ehResponsavelDaTurma: permissoes.ehResponsavelDaTurma })) {
    return { erro: "Só o responsável pelo agendamento envia a lista de presença." };
  }
  const { turma, agendamento, treinamento } = contexto;
  if (ehVideo(turma)) return { erro: "Vídeo aula não tem lista para assinatura: os convidados confirmam direto." };
  if (!turma.anexoId) return { erro: "A lista de presença desta turma ainda não foi criada no SharePoint. Avise a Gestão de Pessoas." };
  const status = statusListaEfetivo(turma, agoraUtc);
  if (status === "Pendente") return { erro: "Você só marca os participantes depois que a turma passar." };
  if (status !== "Aguardando responsável" && status !== "Aguardando conferência") return { erro: "Esta lista não aguarda você agora. Atualize a página." };

  const todas = dados.presencas.filter((p) => p.turmaId === turma.id);
  const validos = new Set(todas.map((p) => p.id));
  if (marcadosIds.some((id) => !validos.has(id))) return { erro: "A lista mudou. Atualize a página e tente de novo." };
  const participantes = todas.filter((p) => !ehInstrutorDaTurma(p.participanteEmail, treinamento, agendamento));
  const marcados = new Set(marcadosIds);
  return {
    turma,
    pedido: {
      acao: status === "Aguardando responsável" ? "enviar_assinatura" : "concluir_conferencia",
      anexoId: turma.anexoId,
      email: normalizarEmail(email),
      participaram: participantes.filter((p) => marcados.has(p.id)).map((p) => p.id),
      faltaram: participantes.filter((p) => !marcados.has(p.id)).map((p) => p.id),
    },
  };
}

/** Vídeo aula: o responsável envia à GP depois do prazo; quem ainda estava Pendente vira Faltou. A lista não muda mais. */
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
  if (!permissoes.ver || !podeAgirNaLista({ ehResponsavelDaTurma: permissoes.ehResponsavelDaTurma })) {
    return { erro: "Só o responsável pelo agendamento envia a lista à Gestão de Pessoas." };
  }
  const { turma, agendamento, treinamento } = contexto;
  if (!ehVideo(turma)) return { erro: "Turmas presenciais e no Teams seguem a lista de presença: use Concluir conferência." };
  if (turma.statusLista === "Aguardando GP" || turma.statusLista === "Finalizado") return { erro: "Esta lista já foi enviada à Gestão de Pessoas." };
  if (!podeEnviarListaGp({ statusLista: statusListaEfetivo(turma, agoraUtc), prazoUtc: turma.prazoConfirmacaoUtc, agoraUtc })) {
    return { erro: "O envio libera quando o prazo do vídeo terminar." };
  }
  const texto = observacao.trim();
  if (texto.length > MAX_OBSERVACAO_GP) return { erro: `A observação aceita até ${MAX_OBSERVACAO_GP} caracteres.` };

  const turmaFinal: TurmaPresenca = { ...turma, statusLista: "Aguardando GP", enviadoGpEmUtc: agoraUtc, ...(texto ? { observacaoResponsavel: texto } : {}) };
  const presencas = dados.presencas
    .filter((p) => p.turmaId === turma.id)
    .map((p): PresencaHistorico => (
      ehInstrutorDaTurma(p.participanteEmail, treinamento, agendamento)
        ? p
        : { ...p, presenca: presencaEfetiva({ ...turma, statusLista: "Aguardando conferência" }, p, agoraUtc) }
    ));
  return { turma: turmaFinal, presencas };
}
