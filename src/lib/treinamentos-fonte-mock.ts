import {
  AGENDAMENTOS,
  AGORA_REFERENCIA_UTC,
  AVALIACOES,
  AVISOS,
  CONFIRMACOES_VIDEO,
  PESSOAS,
  PONTUACOES,
  PRESENCAS,
  TREINAMENTOS,
  TURMAS,
} from "./mocks/treinamentos-mock";
import { normalizarEmail } from "./departamentos.rules";
import type { DadosTreinamentos } from "./treinamentos-colaborador.rules";
import type { PedidoFluxo, PedidoPresenca } from "./treinamentos-fluxos.rules";
import { agendamentoDeveFinalizar, calcularPrazoConfirmacaoUtc, pontosPorClassificacao, semestreDe } from "./treinamentos.rules";
import type {
  AgendamentoTreinamento,
  AvaliacaoTreinamento,
  AvisoTreinamento,
  ConfirmacaoVideoAula,
  PontuacaoSemestral,
  PresencaHistorico,
  DepartamentoOpcao,
  SalaOpcao,
  ProfissionalRef,
  TreinamentoCatalogo,
  TurmaPresenca,
} from "./treinamentos-types";

/**
 * Cenário de demonstração de Treinamentos (desenvolvimento local sem credenciais): parte do mock e guarda as
 * alterações em memória. Só `treinamentos-fonte.ts` escolhe entre este arquivo e a fonte real do SharePoint.
 */

type Armazem = {
  treinamentos: TreinamentoCatalogo[];
  agendamentos: AgendamentoTreinamento[];
  turmas: TurmaPresenca[];
  presencas: PresencaHistorico[];
  avaliacoes: AvaliacaoTreinamento[];
  confirmacoesVideo: ConfirmacaoVideoAula[];
  avisos: AvisoTreinamento[];
  pontuacoes: PontuacaoSemestral[];
};

const armazem: Armazem = {
  treinamentos: [...TREINAMENTOS],
  agendamentos: [...AGENDAMENTOS],
  turmas: [...TURMAS],
  presencas: [...PRESENCAS],
  avaliacoes: [...AVALIACOES],
  confirmacoesVideo: [...CONFIRMACOES_VIDEO],
  avisos: [...AVISOS],
  pontuacoes: PONTUACOES.map((p) => ({ ...p })),
};

const NOMES: Record<string, string> = Object.fromEntries(Object.values(PESSOAS).map((pessoa) => [normalizarEmail(pessoa.email), pessoa.nome]));

function gravarPorId<T extends { id: string }>(lista: T[], item: T): void {
  const indice = lista.findIndex((existente) => existente.id === item.id);
  if (indice >= 0) lista[indice] = item;
  else lista.push(item);
}

export async function catalogoTreinamentos(): Promise<readonly TreinamentoCatalogo[]> {
  return [...armazem.treinamentos];
}

export async function treinamentoPorId(id: string): Promise<TreinamentoCatalogo | null> {
  return armazem.treinamentos.find((t) => t.id === id) ?? null;
}

export async function dadosTreinamentos(): Promise<DadosTreinamentos & { avaliacoes: readonly AvaliacaoTreinamento[] }> {
  return {
    treinamentos: [...armazem.treinamentos],
    agendamentos: [...armazem.agendamentos],
    turmas: [...armazem.turmas],
    presencas: [...armazem.presencas],
    avaliacoes: [...armazem.avaliacoes],
    pontuacoes: armazem.pontuacoes.map((p) => ({ ...p })),
    nomes: NOMES,
  };
}

/** Lista Profissionais Brasil (nome, e-mail, departamento e escritório). Hoje o mock; depois a lista do SharePoint. */
export async function diretorioProfissionais(): Promise<readonly ProfissionalRef[]> {
  return Object.values(PESSOAS);
}

export async function departamentosAgendamento(): Promise<readonly DepartamentoOpcao[]> {
  const nomes = [...new Set(Object.values(PESSOAS).map((p) => p.departamento).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  return nomes.map((nome, i) => ({ id: String(i + 1), nome }));
}

export async function salasAgendamento(): Promise<readonly SalaOpcao[]> {
  const { SALAS_DEMONSTRACAO } = await import("./treinamentos-cadastro.rules");
  return SALAS_DEMONSTRACAO;
}

/**
 * Simula em memória o que cada fluxo do Power Automate faz no SharePoint, para as telas mostrarem o resultado.
 * Aprovação do cadastro e atualização do agendamento só mandam e-mails e reorganizam listas: aqui não mudam nada.
 */
export async function acionarFluxo(pedido: PedidoFluxo): Promise<void> {
  if (pedido.fluxo === "confirmacaoVideo") return simularConfirmacaoVideo(pedido);
  if (pedido.fluxo === "presencaTurma") return simularPresenca(pedido.pedido);
}

function simularConfirmacaoVideo(pedido: Extract<PedidoFluxo, { fluxo: "confirmacaoVideo" }>): void {
  const email = normalizarEmail(pedido.email);
  const presenca = armazem.presencas.find((p) => p.agendamentoId === pedido.agendamentoId && normalizarEmail(p.participanteEmail) === email);
  if (!presenca) return;
  const agora = AGORA_REFERENCIA_UTC;
  gravarPorId(armazem.presencas, { ...presenca, respostaParticipante: pedido.assistiu ? "Sim" : "Nao", dataRespostaUtc: agora, presenca: pedido.assistiu ? "Compareceu" : "Faltou" });
  armazem.confirmacoesVideo.push({ id: `vid-${armazem.confirmacoesVideo.length + 1}`, agendamentoId: pedido.agendamentoId, turmaId: presenca.turmaId, participanteEmail: email, assistiuIntegralmente: pedido.assistiu, respondidoEmUtc: agora });
}

function simularPresenca(pedido: PedidoPresenca): void {
  const turma = armazem.turmas.find((t) => t.anexoId === pedido.anexoId);
  if (!turma) return;
  const agora = AGORA_REFERENCIA_UTC;
  const daTurma = () => armazem.presencas.filter((p) => p.turmaId === turma.id);
  const mudarTurma = (mudancas: Partial<TurmaPresenca>) => gravarPorId(armazem.turmas, { ...armazem.turmas.find((t) => t.id === turma.id)!, ...mudancas });

  if (pedido.acao === "enviar_assinatura" || pedido.acao === "concluir_conferencia") {
    const presentes = new Set(pedido.participaram);
    for (const p of daTurma()) {
      if (!presentes.has(p.id) && !pedido.faltaram.includes(p.id)) continue;
      const compareceu = presentes.has(p.id);
      gravarPorId(armazem.presencas, { ...p, presenca: compareceu ? "Compareceu" : "Faltou", marcadoPeloResponsavel: compareceu });
    }
    const semAssinatura = pedido.acao === "concluir_conferencia" || turma.formato === "Online (Teams)" || presentes.size === 0;
    mudarTurma(semAssinatura
      ? { statusLista: "Aguardando GP", enviadoGpEmUtc: agora }
      : { statusLista: "Aguardando participantes", marcadoEmUtc: agora, prazoConfirmacaoUtc: calcularPrazoConfirmacaoUtc(agora, null) });
    return;
  }

  if (pedido.acao === "assinar") {
    const email = normalizarEmail(pedido.email);
    const minha = daTurma().find((p) => normalizarEmail(p.participanteEmail) === email && p.presenca === "Compareceu");
    if (!minha) return;
    gravarPorId(armazem.presencas, { ...minha, respostaParticipante: "Sim", dataRespostaUtc: agora });
    if (daTurma().every((p) => p.presenca !== "Compareceu" || p.respostaParticipante === "Sim")) mudarTurma({ statusLista: "Aguardando GP", enviadoGpEmUtc: agora });
    return;
  }

  const agendamento = armazem.agendamentos.find((a) => a.id === turma.agendamentoId);
  const treinamento = armazem.treinamentos.find((t) => t.id === agendamento?.treinamentoId);
  const email = normalizarEmail(pedido.email);
  for (const p of daTurma()) gravarPorId(armazem.presencas, { ...p, presenca: p.presenca === "Pendente" ? "Faltou" : p.presenca, validadoPelaGp: true });
  mudarTurma({
    statusLista: "Finalizado",
    finalizadoPorEmail: email,
    finalizadoEmUtc: agora,
    auditoria: [...turma.auditoria, { acao: "Finalizou a turma", autorEmail: email, autorNome: NOMES[email] ?? email, dataUtc: agora }],
  });
  if (agendamento && agendamentoDeveFinalizar(armazem.turmas.filter((t) => t.agendamentoId === agendamento.id))) gravarPorId(armazem.agendamentos, { ...agendamento, situacao: "Finalizado" });
  const pontos = treinamento ? pontosPorClassificacao(treinamento.classificacao) : 0;
  if (pontos <= 0) return;
  const { ano, semestre } = semestreDe(turma.inicioUtc);
  for (const p of daTurma().filter((p) => p.presenca === "Compareceu")) somarPontos({ email: normalizarEmail(p.participanteEmail), ano, semestre, pontos });
}

function somarPontos(ponto: { email: string; ano: number; semestre: 1 | 2; pontos: number }): void {
  const atual = armazem.pontuacoes.find((p) => normalizarEmail(p.emailProfissional) === ponto.email && p.ano === ponto.ano && p.semestre === ponto.semestre);
  if (atual) atual.totalPontos += ponto.pontos;
  else armazem.pontuacoes.push({ emailProfissional: ponto.email, ano: ponto.ano, semestre: ponto.semestre, totalPontos: ponto.pontos });
}

export async function gravarAvaliacao(avaliacao: AvaliacaoTreinamento, presenca: PresencaHistorico): Promise<void> {
  armazem.avaliacoes.push(avaliacao);
  gravarPorId(armazem.presencas, presenca);
}

export async function gravarTreinamento(treinamento: TreinamentoCatalogo): Promise<string> {
  gravarPorId(armazem.treinamentos, treinamento);
  return treinamento.id;
}

/**
 * Grava o agendamento. Quando as turmas vêm (agendamento já aprovado), elas e as presenças do agendamento
 * são substituídas pelo conjunto novo; sem turmas, só a proposta é gravada.
 */
export async function gravarAgendamento(
  agendamento: AgendamentoTreinamento,
  geradas?: { turmas: readonly TurmaPresenca[]; presencas: readonly PresencaHistorico[] },
): Promise<string> {
  gravarPorId(armazem.agendamentos, agendamento);
  if (!geradas) return agendamento.id;
  // No SharePoint o fluxo cria o item de Anexos de cada turma presencial ou online.
  const comAnexo = geradas.turmas.map((t) => (t.formato === "Vídeo aula" || t.anexoId ? t : { ...t, anexoId: `anx-${t.id}` }));
  armazem.turmas = [...armazem.turmas.filter((t) => t.agendamentoId !== agendamento.id), ...comAnexo];
  armazem.presencas = [...armazem.presencas.filter((p) => p.agendamentoId !== agendamento.id), ...geradas.presencas];
  return agendamento.id;
}

/** Grava a turma e as presenças da lista (confirmação de participantes ou envio à GP). */
export async function gravarLista(turma: TurmaPresenca, presencas: readonly PresencaHistorico[]): Promise<void> {
  gravarPorId(armazem.turmas, turma);
  for (const presenca of presencas) gravarPorId(armazem.presencas, presenca);
}

/** Avisos da central de Treinamentos (lista "Avisos - Portal"). */
export async function avisosTreinamento(email?: string): Promise<readonly AvisoTreinamento[]> {
  return armazem.avisos.filter((a) => !email || normalizarEmail(a.destinatarioEmail) === normalizarEmail(email)).map((a) => ({ ...a }));
}

/** Novos avisos na central dos destinatários (o envio por e-mail é feito pelo fluxo de notificações). */
export async function gravarAvisos(avisos: readonly AvisoTreinamento[]): Promise<void> {
  armazem.avisos.push(...avisos);
}

/** Atualiza avisos já existentes (marcação de lido). */
export async function atualizarAvisos(avisos: readonly AvisoTreinamento[]): Promise<void> {
  for (const aviso of avisos) gravarPorId(armazem.avisos, aviso);
}

/** Lembrete da GP: registra na auditoria da turma e cria o aviso do responsável. */
export async function gravarLembrete(turma: TurmaPresenca, aviso: AvisoTreinamento): Promise<void> {
  gravarPorId(armazem.turmas, turma);
  armazem.avisos.push(aviso);
}

/**
 * Finalização pela GP. Na integração com o SharePoint, pontos, RQ-02-16 e avaliações são feitos pelos fluxos;
 * aqui o mock soma os pontos à lista semestral para o colaborador ver o resultado na hora.
 */
export async function gravarFinalizacao(entrada: {
  turma: TurmaPresenca;
  presencas: readonly PresencaHistorico[];
  agendamento: AgendamentoTreinamento | null;
  pontos: readonly { email: string; ano: number; semestre: 1 | 2; pontos: number }[];
}): Promise<void> {
  await gravarLista(entrada.turma, entrada.presencas);
  if (entrada.agendamento) gravarPorId(armazem.agendamentos, entrada.agendamento);
  for (const ponto of entrada.pontos) somarPontos(ponto);
}