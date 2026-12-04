import { normalizarEmail } from "./departamentos.rules";
import type { DadosTreinamentos } from "./treinamentos-colaborador.rules";
import type {
  AgendamentoTreinamento,
  AvaliacaoTreinamento,
  AvisoTreinamento,
  ConfirmacaoVideoAula,
  PresencaHistorico,
  ProfissionalRef,
  TreinamentoCatalogo,
  TurmaPresenca,
} from "./treinamentos-types";

/**
 * Fonte única dos dados de Treinamentos: todas as telas, o perfil e as funções de servidor passam por aqui.
 * No portal publicado e na prévia, lê e grava nas listas do SharePoint e no banco do portal
 * (`treinamentos-sharepoint.server.ts`). Só no desenvolvimento local sem credencial privilegiada do banco
 * (ou com `TREINAMENTOS_MOCK_EMAIL`) vale o cenário de demonstração em memória (`treinamentos-fonte-mock.ts`).
 */

function personaLocal(): string | undefined {
  return import.meta.env.DEV ? process.env["TREINAMENTOS_MOCK_EMAIL"]?.trim() || undefined : undefined;
}

export function emDemonstracao(): boolean {
  return import.meta.env.DEV && (!process.env["SUPABASE_SERVICE_ROLE_KEY"] || !!personaLocal());
}

const real = () => import("./treinamentos-sharepoint.server");
const demo = () => import("./treinamentos-fonte-mock");
const mockBase = () => import("./mocks/treinamentos-mock");

/** Relógio da fonte: o instante atual; na demonstração, o instante fixo do cenário. */
export async function agoraUtc(): Promise<string> {
  return emDemonstracao() ? (await mockBase()).AGORA_REFERENCIA_UTC : new Date().toISOString();
}

/** E-mail cujos dados as telas mostram: sempre o autenticado, exceto na demonstração local com persona. */
export function emailEfetivo(emailAutenticado: string): string {
  return normalizarEmail((emDemonstracao() && personaLocal()) || emailAutenticado);
}

/** Perfil da persona de demonstração; nulo fora dela (vale o perfil real calculado no servidor). */
export async function perfilDaPersona(): Promise<{ lider: boolean; gestaoPessoas: boolean; admin: boolean } | null> {
  const persona = emDemonstracao() ? personaLocal() : undefined;
  if (!persona) return null;
  const { PESSOAS } = await mockBase();
  const email = normalizarEmail(persona);
  return {
    lider: [PESSOAS.helena.email, PESSOAS.bruno.email].some((lider) => normalizarEmail(lider) === email),
    gestaoPessoas: email === normalizarEmail(PESSOAS.gabriela.email),
    admin: false,
  };
}

export function proximoId(prefixo: string): string {
  return `${prefixo}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export async function catalogoTreinamentos(): Promise<readonly TreinamentoCatalogo[]> {
  return emDemonstracao() ? (await demo()).catalogoTreinamentos() : (await real()).catalogoTreinamentos();
}

export async function dadosTreinamentos(): Promise<DadosTreinamentos & { avaliacoes: readonly AvaliacaoTreinamento[] }> {
  return emDemonstracao() ? (await demo()).dadosTreinamentos() : (await real()).dadosTreinamentos();
}

/** Profissionais ativos da lista Profissionais Brasil (nome, e-mail, departamento e escritório). */
export async function diretorioProfissionais(): Promise<readonly ProfissionalRef[]> {
  return emDemonstracao() ? (await demo()).diretorioProfissionais() : (await real()).diretorioProfissionais();
}

/** Resposta do participante; a confirmação de vídeo aula entra junto, na lista própria. */
export async function gravarRespostaPresenca(presenca: PresencaHistorico, confirmacao?: ConfirmacaoVideoAula): Promise<void> {
  return emDemonstracao() ? (await demo()).gravarRespostaPresenca(presenca, confirmacao) : (await real()).gravarRespostaPresenca(presenca, confirmacao);
}

export async function gravarAvaliacao(avaliacao: AvaliacaoTreinamento, presenca: PresencaHistorico): Promise<void> {
  return emDemonstracao() ? (await demo()).gravarAvaliacao(avaliacao, presenca) : (await real()).gravarAvaliacao(avaliacao, presenca);
}

/** Cria ou atualiza o cadastro (inclusive a decisão da GP) e devolve o ID definitivo. */
export async function gravarTreinamento(treinamento: TreinamentoCatalogo): Promise<string> {
  return emDemonstracao() ? (await demo()).gravarTreinamento(treinamento) : (await real()).gravarTreinamento(treinamento);
}

/** Cria ou atualiza o agendamento e devolve o ID definitivo. Com `geradas`, as turmas do agendamento são regravadas. */
export async function gravarAgendamento(
  agendamento: AgendamentoTreinamento,
  geradas?: { turmas: readonly TurmaPresenca[]; presencas: readonly PresencaHistorico[] },
): Promise<string> {
  return emDemonstracao() ? (await demo()).gravarAgendamento(agendamento, geradas) : (await real()).gravarAgendamento(agendamento, geradas);
}

/** Turma e presenças da lista (confirmação de participantes ou envio à GP). */
export async function gravarLista(turma: TurmaPresenca, presencas: readonly PresencaHistorico[]): Promise<void> {
  return emDemonstracao() ? (await demo()).gravarLista(turma, presencas) : (await real()).gravarLista(turma, presencas);
}

/** Avisos da central de Treinamentos; com e-mail, só os dessa pessoa. */
export async function avisosTreinamento(email?: string): Promise<readonly AvisoTreinamento[]> {
  return emDemonstracao() ? (await demo()).avisosTreinamento(email) : (await real()).avisosTreinamento(email);
}

export async function gravarAvisos(avisos: readonly AvisoTreinamento[]): Promise<void> {
  return emDemonstracao() ? (await demo()).gravarAvisos(avisos) : (await real()).gravarAvisos(avisos);
}

/** Marcação de lido em avisos existentes. */
export async function atualizarAvisos(avisos: readonly AvisoTreinamento[]): Promise<void> {
  return emDemonstracao() ? (await demo()).atualizarAvisos(avisos) : (await real()).atualizarAvisos(avisos);
}

/** Lembrete da GP: registra na turma e cria o aviso do responsável. */
export async function gravarLembrete(turma: TurmaPresenca, aviso: AvisoTreinamento): Promise<void> {
  return emDemonstracao() ? (await demo()).gravarLembrete(turma, aviso) : (await real()).gravarLembrete(turma, aviso);
}

/** Finalização pela GP. No SharePoint os pontos são lançados pelos fluxos; a demonstração soma na hora. */
export async function gravarFinalizacao(entrada: {
  turma: TurmaPresenca;
  presencas: readonly PresencaHistorico[];
  agendamento: AgendamentoTreinamento | null;
  pontos: readonly { email: string; ano: number; semestre: 1 | 2; pontos: number }[];
}): Promise<void> {
  return emDemonstracao() ? (await demo()).gravarFinalizacao(entrada) : (await real()).gravarFinalizacao(entrada);
}
