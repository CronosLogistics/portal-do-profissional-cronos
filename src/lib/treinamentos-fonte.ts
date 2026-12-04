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
 * Fonte única dos dados de Treinamentos. Hoje parte do mock local e guarda as alterações em memória (valem até
 * reiniciar o servidor); na integração com as listas do SharePoint, só este arquivo muda. Todas as telas, o perfil
 * e as funções de servidor passam por aqui.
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

/** Relógio da fonte: fixo no mock para o cenário de demonstração ficar estável. Com SharePoint passa a ser `new Date()`. */
export function agoraUtc(): string {
  return AGORA_REFERENCIA_UTC;
}

/**
 * E-mail cujos dados as telas de Treinamentos mostram. Só em desenvolvimento, `TREINAMENTOS_MOCK_EMAIL`
 * permite ver o cenário de demonstração como outra pessoa; em produção vale sempre o e-mail autenticado.
 */
export function emailEfetivo(emailAutenticado: string): string {
  const persona = import.meta.env.DEV ? process.env["TREINAMENTOS_MOCK_EMAIL"]?.trim() : undefined;
  return normalizarEmail(persona || emailAutenticado);
}

/**
 * Perfil de acesso da pessoa de demonstração. Em desenvolvimento, com `TREINAMENTOS_MOCK_EMAIL`, o líder, a GP e
 * o admin passam a seguir a persona (e não o login real), para testar cada visão sem trocar de conta.
 * Sem persona (ou em produção) retorna nulo e vale o perfil real calculado no servidor.
 */
export function perfilDaPersona(): { lider: boolean; gestaoPessoas: boolean; admin: boolean } | null {
  const persona = import.meta.env.DEV ? process.env["TREINAMENTOS_MOCK_EMAIL"]?.trim() : undefined;
  if (!persona) return null;
  const email = normalizarEmail(persona);
  return {
    lider: [PESSOAS.helena.email, PESSOAS.bruno.email].some((lider) => normalizarEmail(lider) === email),
    gestaoPessoas: email === normalizarEmail(PESSOAS.gabriela.email),
    admin: false,
  };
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

export async function gravarTreinamento(treinamento: TreinamentoCatalogo): Promise<void> {
  gravarPorId(armazem.treinamentos, treinamento);
}

/**
 * Grava o agendamento. Quando as turmas vêm (agendamento já aprovado), elas e as presenças do agendamento
 * são substituídas pelo conjunto novo; sem turmas, só a proposta é gravada.
 */
export async function gravarAgendamento(
  agendamento: AgendamentoTreinamento,
  geradas?: { turmas: readonly TurmaPresenca[]; presencas: readonly PresencaHistorico[] },
): Promise<void> {
  gravarPorId(armazem.agendamentos, agendamento);
  if (!geradas) return;
  armazem.turmas = [...armazem.turmas.filter((t) => t.agendamentoId !== agendamento.id), ...geradas.turmas];
  armazem.presencas = [...armazem.presencas.filter((p) => p.agendamentoId !== agendamento.id), ...geradas.presencas];
}

/** Grava a turma e as presenças da lista (confirmação de participantes ou envio à GP). */
export async function gravarLista(turma: TurmaPresenca, presencas: readonly PresencaHistorico[]): Promise<void> {
  gravarPorId(armazem.turmas, turma);
  for (const presenca of presencas) gravarPorId(armazem.presencas, presenca);
}

export function proximoId(prefixo: string): string {
  return `${prefixo}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Grava a decisão da GP sobre um cadastro. */
export async function gravarDecisaoCadastro(treinamento: TreinamentoCatalogo): Promise<void> {
  gravarPorId(armazem.treinamentos, treinamento);
}

/** Avisos da central de Treinamentos (lista "Avisos - Portal"). */
export async function avisosTreinamento(): Promise<readonly AvisoTreinamento[]> {
  return armazem.avisos.map((a) => ({ ...a }));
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