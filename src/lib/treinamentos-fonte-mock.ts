import {
  AGENDAMENTOS,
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
import type {
  AgendamentoTreinamento,
  AvaliacaoTreinamento,
  AvisoTreinamento,
  ConfirmacaoVideoAula,
  PontuacaoSemestral,
  PresencaHistorico,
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

/** Grava a resposta do participante; a confirmação de vídeo aula entra junto, como na lista própria. */
export async function gravarRespostaPresenca(presenca: PresencaHistorico, confirmacao?: ConfirmacaoVideoAula): Promise<void> {
  gravarPorId(armazem.presencas, presenca);
  if (confirmacao) armazem.confirmacoesVideo.push(confirmacao);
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
  armazem.turmas = [...armazem.turmas.filter((t) => t.agendamentoId !== agendamento.id), ...geradas.turmas];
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
  for (const ponto of entrada.pontos) {
    const atual = armazem.pontuacoes.find((p) => normalizarEmail(p.emailProfissional) === ponto.email && p.ano === ponto.ano && p.semestre === ponto.semestre);
    if (atual) atual.totalPontos += ponto.pontos;
    else armazem.pontuacoes.push({ emailProfissional: ponto.email, ano: ponto.ano, semestre: ponto.semestre, totalPontos: ponto.pontos });
  }
}