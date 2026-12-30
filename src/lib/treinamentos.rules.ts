/**
 * Regras puras do módulo Treinamentos (sem I/O, sem React, sem relógio implícito).
 * Toda decisão de prazo, presença, permissão, pontuação e validação passa por aqui.
 *
 * Instantes são strings ISO em UTC. O calendário de dias úteis usa o horário de Brasília (UTC-3,
 * fixo: o Brasil não adota horário de verão desde 2019) e o calendário de feriados de cada unidade
 * via `feriadosEm`, a mesma fonte das férias.
 */
import { feriadosEm } from "./ferias-inicio.rules";
import { normalizarEmail } from "./departamentos.rules";
import { emailDoDominioCorporativo } from "./acesso-portal.rules";
import {
  CAMPOS_CONTROLE_FLUXO,
  CLASSIFICACOES_TREINAMENTO,
  ESCALA_CONCORDANCIA,
  AVALIACAO_GERAL,
  type AvaliacaoGeral,
  type AvaliacaoTreinamento,
  type ClassificacaoTreinamento,
  type Concordancia,
  type FormatoTreinamento,
  type PerfilTreinamento,
  type PresencaHistorico,
  type PresencaStatus,
  type PropostaTurma,
  type RespostaParticipante,
  type StatusListaTurma,
  type TurmaPresenca,
  type AgendamentoTreinamento,
  type TreinamentoCatalogo,
} from "./treinamentos-types";

// ---------------------------------------------------------------------------
// Constantes de negócio
// ---------------------------------------------------------------------------

export const HORAS_UTEIS_CONFIRMACAO = 24;
export const DIAS_PRAZO_VIDEO_AULA_PADRAO = 7;
export const DIAS_ANTES_LEMBRETE_VIDEO = 2;
export const HORAS_ALERTA_RESPONSAVEL_APOS_FIM = 1;
export const HORAS_REPETICAO_ALERTA_RESPONSAVEL = 2;
export const HORAS_ALERTA_FIM_DO_PRAZO = 4;
export const DIAS_UTEIS_ATRASO_LISTA = 3;
export const MAX_TURMAS_AGENDAMENTO = 5;
export const DIAS_RETENCAO_AVISO_LIDO = 90;
export { DOMINIO_CORPORATIVO } from "./acesso-portal.rules";

/** Tabela oficial de pontuação (demais classificações não pontuam). Mudanças de regra estão fora desta fase. */
export const PONTOS_POR_CLASSIFICACAO: Record<ClassificacaoTreinamento, number> = {
  "Treinamento externo promovido pela Cronos": 100,
  "Treinamento Interno (entre setores)": 60,
  "Pós-graduação / Especialização": 200,
  "Curso/Treinamento externo por iniciativa do profissional": 100,
  Intradepartamental: 0,
  "Mudança de Função": 0,
  Onboarding: 0,
  Campanhas: 0,
  "Treinamento Obrigatório (Normativo/Regulatório)": 0,
  "Levantamento de Necessidades de Treinamento - ANT": 0,
};

/** E-mails de um texto livre ("a@x.com; b@y.com"), sem repetição e em minúsculas. */
export function separarEmails(texto: string): string[] {
  const emails = texto.split(/[;,\s]+/).map(normalizarEmail).filter((e) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(e));
  return [...new Set(emails)];
}

/** "Ana Souza", "Ana Souza e Bruno Lima", "Ana, Bruno e consultor@empresa.com". */
export function rotuloInstrutores(nomesInternos: readonly string[], externos: readonly string[]): string {
  const todos = [...nomesInternos, ...externos].filter(Boolean);
  if (todos.length <= 1) return todos[0] ?? "";
  return `${todos.slice(0, -1).join(", ")} e ${todos[todos.length - 1]}`;
}

/** Instrutor principal e os demais instrutores internos do cadastro: todos consultam a lista das turmas. */
export function emailsDosInstrutores(treinamento: Pick<TreinamentoCatalogo, "instrutorEmail" | "instrutoresInternos">): string[] {
  const emails = [treinamento.instrutorEmail, ...(treinamento.instrutoresInternos ?? []).map((i) => i.email)].map(normalizarEmail).filter(Boolean);
  return [...new Set(emails)];
}

type CadastroInstrutores = Pick<TreinamentoCatalogo, "instrutorEmail" | "instrutorExterno" | "instrutoresInternos" | "instrutoresExternos">;

/** Instrutores internos do cadastro. Cadastros antigos guardavam só o principal em `instrutorEmail`. */
export function emailsInstrutoresInternos(treinamento: CadastroInstrutores): string[] {
  const lista = treinamento.instrutoresInternos?.map((i) => i.email)
    ?? (!treinamento.instrutorExterno && treinamento.instrutorEmail ? [treinamento.instrutorEmail] : []);
  return [...new Set(lista.map(normalizarEmail).filter(Boolean))];
}

/** E-mails do cadastro para `E_x002d_mailInstrutor`: internos e externos, sem repetição. */
export function emailsInstrutoresDoCadastro(treinamento: CadastroInstrutores): string[] {
  const externos = treinamento.instrutoresExternos?.length
    ? treinamento.instrutoresExternos
    : treinamento.instrutorExterno && treinamento.instrutorEmail
      ? [treinamento.instrutorEmail]
      : [];
  return [...new Set([...emailsInstrutoresInternos(treinamento), ...externos.map(normalizarEmail)].filter(Boolean))];
}

/** Texto gravado em `E_x002d_mailInstrutor`: e-mails separados por `;`. */
export function textoEmailsInstrutor(emails: readonly string[]): string {
  return [...new Set(emails.map(normalizarEmail).filter(Boolean))].join(";");
}

/**
 * Instrutor da turma: está em `E_x002d_mailInstrutor` do agendamento ou no Instrutor interno do cadastro.
 * Não entra na marcação, na assinatura nem nas contagens de presença.
 */
export function ehInstrutorDaTurma(
  email: string,
  treinamento: CadastroInstrutores,
  agendamento?: { emailsInstrutor?: readonly string[] },
): boolean {
  const alvo = normalizarEmail(email);
  if (!alvo) return false;
  if ((agendamento?.emailsInstrutor ?? []).some((item) => normalizarEmail(item) === alvo)) return true;
  return emailsInstrutoresInternos(treinamento).includes(alvo);
}

// ---------------------------------------------------------------------------
// Tempo: Brasília sem depender do fuso do navegador ou do servidor
// ---------------------------------------------------------------------------

const HORA_MS = 3_600_000;
const DIA_MS = 24 * HORA_MS;
const OFFSET_BRASILIA_MS = -3 * HORA_MS;

/** Converte um instante UTC em "relógio de Brasília" (um número de ms cujo UTC mostra a hora local). */
const paraRelogio = (instanteUtc: string) => Date.parse(instanteUtc) + OFFSET_BRASILIA_MS;
const deRelogio = (relogioMs: number) => new Date(relogioMs - OFFSET_BRASILIA_MS).toISOString();
const dataDoRelogio = (relogioMs: number) => new Date(relogioMs).toISOString().slice(0, 10);

/** Data civil de Brasília (AAAA-MM-DD) de um instante UTC. */
export function dataBrasilia(instanteUtc: string): string {
  return dataDoRelogio(paraRelogio(instanteUtc));
}

/** Semestre civil de Brasília: 1º (jan–jun) ou 2º (jul–dez). */
export function semestreDe(instanteUtc: string): { ano: number; semestre: 1 | 2 } {
  const data = dataBrasilia(instanteUtc);
  const mes = Number(data.slice(5, 7));
  return { ano: Number(data.slice(0, 4)), semestre: mes <= 6 ? 1 : 2 };
}

/** Dia útil: segunda a sexta e fora dos feriados da unidade (nacional, estadual e municipal). */
export function ehDiaUtil(data: string, escritorio: string | null): boolean {
  const diaSemana = new Date(`${data}T00:00:00Z`).getUTCDay();
  if (diaSemana === 0 || diaSemana === 6) return false;
  return feriadosEm(data, escritorio).length === 0;
}

/**
 * Soma horas úteis a um instante: só contam as horas de dias úteis da unidade.
 * Ex.: turma termina quinta 16h, sexta é feriado → prazo de 24 h úteis cai na segunda 16h.
 */
export function somarHorasUteis(inicioUtc: string, horas: number, escritorio: string | null): string {
  let restanteMs = horas * HORA_MS;
  let relogio = paraRelogio(inicioUtc);
  for (let i = 0; i < 1000; i++) {
    const dia = dataDoRelogio(relogio);
    const inicioDoDia = Date.parse(`${dia}T00:00:00Z`);
    const fimDoDia = inicioDoDia + DIA_MS;
    if (ehDiaUtil(dia, escritorio)) {
      const disponivelMs = fimDoDia - relogio;
      if (restanteMs <= disponivelMs) return deRelogio(relogio + restanteMs);
      restanteMs -= disponivelMs;
    }
    relogio = fimDoDia;
  }
  throw new Error("Não foi possível calcular o prazo em dias úteis.");
}

/** Soma dias úteis mantendo o horário de Brasília (usado para o atraso da lista com o responsável). */
export function somarDiasUteis(instanteUtc: string, dias: number, escritorio: string | null): string {
  let relogio = paraRelogio(instanteUtc);
  let contados = 0;
  for (let i = 0; i < 1000 && contados < dias; i++) {
    relogio += DIA_MS;
    if (ehDiaUtil(dataDoRelogio(relogio), escritorio)) contados++;
  }
  return deRelogio(relogio);
}

// ---------------------------------------------------------------------------
// Prazos
// ---------------------------------------------------------------------------

/** Prazo de confirmação de presença: fim da turma + 24 h úteis da unidade do participante. */
export function calcularPrazoConfirmacaoUtc(fimTurmaUtc: string, escritorio: string | null): string {
  return somarHorasUteis(fimTurmaUtc, HORAS_UTEIS_CONFIRMACAO, escritorio);
}

/**
 * Prazo da turma inteira: o maior prazo entre as unidades dos participantes.
 * O responsável só recebe a lista final quando vence o último prazo.
 */
export function calcularPrazoEfetivoTurmaUtc(fimTurmaUtc: string, escritorios: readonly (string | null)[]): string {
  const unidades = [...new Set(escritorios.length ? escritorios : [null])];
  return unidades
    .map((escritorio) => calcularPrazoConfirmacaoUtc(fimTurmaUtc, escritorio))
    .reduce((maior, atual) => (Date.parse(atual) > Date.parse(maior) ? atual : maior));
}

/** Vídeo aula: prazo informado no agendamento ou 7 dias corridos após a aprovação. */
export function calcularPrazoVideoAulaUtc(aprovadoEmUtc: string, prazoInformadoUtc?: string): string {
  if (prazoInformadoUtc) return prazoInformadoUtc;
  return deRelogio(paraRelogio(aprovadoEmUtc) + DIAS_PRAZO_VIDEO_AULA_PADRAO * DIA_MS);
}

/** Lembrete de vídeo aula: dois dias antes do prazo para quem ainda não respondeu. */
export function lembreteVideoAulaUtc(prazoUtc: string): string {
  return deRelogio(paraRelogio(prazoUtc) - DIAS_ANTES_LEMBRETE_VIDEO * DIA_MS);
}

export type JanelaConfirmacao = "aberta" | "alerta" | "encerrada";

/** Situação da janela de confirmação: aberta, alerta (faltam até 4 h) ou encerrada. */
export function verificarJanelaConfirmacao(prazoUtc: string, agoraUtc: string): JanelaConfirmacao {
  const restanteMs = Date.parse(prazoUtc) - Date.parse(agoraUtc);
  if (restanteMs <= 0) return "encerrada";
  if (restanteMs <= HORAS_ALERTA_FIM_DO_PRAZO * HORA_MS) return "alerta";
  return "aberta";
}

/**
 * Alerta ao responsável para marcar quem participou: 1 h após o fim da turma e depois a cada 2 h
 * enquanto a lista não for confirmada.
 * Pendência: o PDF pede repetição "em horário comercial"; essa janela ainda não está modelada aqui.
 */
export function alertaResponsavelDevido(entrada: {
  fimUtc: string;
  agoraUtc: string;
  listaConfirmada: boolean;
  ultimoAlertaUtc?: string;
}): boolean {
  if (entrada.listaConfirmada) return false;
  const agora = Date.parse(entrada.agoraUtc);
  if (!entrada.ultimoAlertaUtc) {
    return agora >= Date.parse(entrada.fimUtc) + HORAS_ALERTA_RESPONSAVEL_APOS_FIM * HORA_MS;
  }
  return agora - Date.parse(entrada.ultimoAlertaUtc) >= HORAS_REPETICAO_ALERTA_RESPONSAVEL * HORA_MS;
}

/** Lista atrasada para a GP: sem envio 3 dias úteis após o fim do prazo de confirmação. */
export function listaAtrasada(entrada: {
  prazoUtc: string;
  agoraUtc: string;
  enviadaGp: boolean;
  escritorio: string | null;
}): boolean {
  if (entrada.enviadaGp) return false;
  return Date.parse(entrada.agoraUtc) >= Date.parse(somarDiasUteis(entrada.prazoUtc, DIAS_UTEIS_ATRASO_LISTA, entrada.escritorio));
}

// ---------------------------------------------------------------------------
// Ciclo da lista de presença
// ---------------------------------------------------------------------------

/** Vídeo aula: o envio à GP só libera depois do prazo do vídeo. */
export function podeEnviarListaGp(entrada: { statusLista: StatusListaTurma; prazoUtc: string; agoraUtc: string }): boolean {
  const listaConfirmada = entrada.statusLista === "Aguardando participantes" || entrada.statusLista === "Aguardando conferência";
  return listaConfirmada && Date.parse(entrada.agoraUtc) >= Date.parse(entrada.prazoUtc);
}

/** Agendamento vira Finalizado só quando todas as turmas estão finalizadas (canceladas não contam como abertas). */
export function agendamentoDeveFinalizar(turmas: readonly Pick<TurmaPresenca, "statusLista">[]): boolean {
  return turmas.some((turma) => turma.statusLista === "Finalizado") && turmas.every((turma) => turma.statusLista === "Finalizado" || turma.statusLista === "Treinamento Cancelado");
}

/** Remarcação: marcações anteriores são apagadas e o prazo acompanha a nova data. */
export function recalcularTurmaAposRemarcacao(entrada: {
  novoInicioUtc: string;
  novoFimUtc: string;
  escritorios: readonly (string | null)[];
}): { inicioUtc: string; fimUtc: string; prazoConfirmacaoUtc: string; statusLista: StatusListaTurma; marcacoesApagadas: true } {
  return {
    inicioUtc: entrada.novoInicioUtc,
    fimUtc: entrada.novoFimUtc,
    prazoConfirmacaoUtc: calcularPrazoEfetivoTurmaUtc(entrada.novoFimUtc, entrada.escritorios),
    statusLista: "Pendente",
    marcacoesApagadas: true,
  };
}

// ---------------------------------------------------------------------------
// Presença: dupla confirmação
// ---------------------------------------------------------------------------

export type EntradaPresenca = {
  formato: FormatoTreinamento;
  /** Presencial e Teams: se o responsável já confirmou a lista. Vídeo aula ignora. */
  listaConfirmada: boolean;
  /** Presencial e Teams: marcado pelo responsável. Vídeo aula ignora. */
  marcadoPeloResponsavel: boolean;
  /** Resposta do próprio participante, registrada apenas dentro do prazo. */
  resposta: RespostaParticipante;
  prazoEncerrado: boolean;
  turmaCancelada?: boolean;
};

/**
 * Status final da presença (antes da validação da GP).
 * - Turma cancelada → Treinamento Cancelado (nada é enviado).
 * - Presencial/Teams: antes de o responsável enviar a lista → Pendente; depois, a marcação dele decide
 *   (a assinatura do participante é só o registro do "Sim" e não muda a presença).
 * - Vídeo aula: a própria resposta decide. Sim = Compareceu; Não = Faltou.
 *   Sem resposta: Pendente até o prazo; depois do prazo, Faltou.
 */
export function resolverPresencaFinal(entrada: EntradaPresenca): PresencaStatus {
  if (entrada.turmaCancelada) return "Treinamento Cancelado";
  if (entrada.formato !== "Vídeo aula") {
    if (!entrada.listaConfirmada) return "Pendente";
    return entrada.marcadoPeloResponsavel ? "Compareceu" : "Faltou";
  }
  if (entrada.resposta === "Sim") return "Compareceu";
  if (entrada.resposta === "Nao") return "Faltou";
  return entrada.prazoEncerrado ? "Faltou" : "Pendente";
}

/** Rótulo do status da lista nas telas do responsável (T6 e T9). */
export function rotuloStatusLista(status: StatusListaTurma): string {
  const rotulos: Record<StatusListaTurma, string> = {
    Pendente: "Aguardando a turma",
    "Aguardando responsável": "Aguardando você marcar",
    "Aguardando participantes": "Participantes assinando",
    "Aguardando conferência": "Aguardando sua conferência",
    "Aguardando GP": "Aguardando GP",
    Finalizado: "Finalizado",
    "Treinamento Cancelado": "Treinamento cancelado",
  };
  return rotulos[status];
}

/** Rótulo da presença nas telas do participante (T4). Só vira Compareceu/Faltou depois da validação da GP. */
export function rotuloPresencaParticipante(entrada: { presenca: PresencaStatus; validadoPelaGp: boolean }): string {
  if (entrada.presenca === "Pendente") return "Aguardando sua resposta";
  if (entrada.presenca === "Treinamento Cancelado") return "Treinamento cancelado";
  if (!entrada.validadoPelaGp) return "Aguardando finalização";
  return entrada.presenca;
}

// ---------------------------------------------------------------------------
// Permissões por perfil e por item
// ---------------------------------------------------------------------------

/** Instrutor externo (sem e-mail corporativo) não acessa o portal. */
export function podeAcessarPortal(email: string): boolean {
  return emailDoDominioCorporativo(email);
}

/**
 * Monta o perfil de Treinamentos de uma pessoa. Líder, GP e admin vêm do servidor (departamentos e permissões);
 * responsável e instrutor vêm do catálogo: treinamento reprovado não concede papel a ninguém.
 */
export function montarPerfilTreinamento(entrada: {
  email: string;
  lider: boolean;
  gestaoPessoas: boolean;
  admin: boolean;
  catalogo: readonly Pick<TreinamentoCatalogo, "status" | "responsavelEmail" | "instrutorEmail" | "instrutoresInternos">[];
}): PerfilTreinamento {
  const alvo = normalizarEmail(entrada.email);
  const vigentes = entrada.catalogo.filter((t) => t.status !== "Reprovado");
  return {
    lider: entrada.lider,
    gestaoPessoas: entrada.gestaoPessoas,
    admin: entrada.admin,
    responsavelEmAlgum: vigentes.some((t) => normalizarEmail(t.responsavelEmail) === alvo),
    instrutorEmAlgum: vigentes.some((t) => emailsDosInstrutores(t).includes(alvo)),
  };
}

/** Menus do submenu Treinamentos. "Como funciona" é para todos. */
export function menusTreinamento(perfil: PerfilTreinamento) {
  return {
    meusTreinamentos: true,
    gerenciarTreinamentos: perfil.lider || perfil.responsavelEmAlgum || perfil.gestaoPessoas || perfil.admin,
    gestaoPessoas: perfil.gestaoPessoas || perfil.admin,
    comoFunciona: true,
  };
}

export function podeCadastrarEAgendar(perfil: PerfilTreinamento): boolean {
  return perfil.lider || perfil.gestaoPessoas || perfil.admin;
}

export function podeAprovarCadastroEAgendamento(perfil: PerfilTreinamento): boolean {
  return perfil.gestaoPessoas || perfil.admin;
}

export function podeFinalizarTreinamento(perfil: PerfilTreinamento): boolean {
  return perfil.gestaoPessoas || perfil.admin;
}

export function podeVerRespostasAvaliacao(perfil: PerfilTreinamento): boolean {
  return perfil.gestaoPessoas;
}

export function podeConfigurarRegras(perfil: PerfilTreinamento): boolean {
  return perfil.gestaoPessoas || perfil.admin;
}

/** Editar ou cancelar: GP e Admin sempre; responsável só os seus, antes da data da turma. */
export function podeEditarOuCancelarAgendamento(
  perfil: PerfilTreinamento,
  contexto: { ehResponsavelDoAgendamento: boolean; antesDaData: boolean },
): boolean {
  return perfil.gestaoPessoas || perfil.admin || (contexto.ehResponsavelDoAgendamento && contexto.antesDaData);
}

/** Enviar a lista para assinatura, concluir a conferência ou enviar o vídeo aula à GP: só o responsável da turma. */
export function podeAgirNaLista(contexto: { ehResponsavelDaTurma: boolean }): boolean {
  return contexto.ehResponsavelDaTurma;
}

/** Lista de participantes: GP e Admin veem todas; responsável e instrutor só as suas turmas. */
export function podeVerListaTurma(
  perfil: PerfilTreinamento,
  contexto: { ehResponsavelDaTurma: boolean; ehInstrutorDaTurma: boolean },
): boolean {
  return perfil.gestaoPessoas || perfil.admin || contexto.ehResponsavelDaTurma || contexto.ehInstrutorDaTurma;
}

/** Inclusão de participante: antes da turma o responsável pode incluir; depois, só a GP (ou Admin). */
export function podeIncluirParticipante(
  perfil: PerfilTreinamento,
  contexto: { ehResponsavelDaTurma: boolean; antesDoInicio: boolean },
): boolean {
  return perfil.gestaoPessoas || perfil.admin || (contexto.ehResponsavelDaTurma && contexto.antesDoInicio);
}

/** Relatórios de treinamentos são exclusivos da Gestão de Pessoas; administradores sem esse setor não os veem. */
export function escopoRelatorios(perfil: PerfilTreinamento): "todos" | "proprios" | null {
  return perfil.gestaoPessoas ? "todos" : null;
}

/** A GP reabre o prazo da turma uma única vez, com motivo registrado. */
export function podeReabrirPrazo(
  perfil: PerfilTreinamento,
  contexto: { jaReaberto: boolean; motivo: string },
): boolean {
  return perfil.gestaoPessoas && !contexto.jaReaberto && contexto.motivo.trim().length > 0;
}

// ---------------------------------------------------------------------------
// Pontuação e avaliação
// ---------------------------------------------------------------------------

export function pontosPorClassificacao(classificacao: ClassificacaoTreinamento): number {
  return PONTOS_POR_CLASSIFICACAO[classificacao] ?? 0;
}

/** Pontua só quem ficou como Compareceu e foi validado pela GP. */
export function pontosDaPresenca(entrada: {
  presenca: PresencaStatus;
  validadoPelaGp: boolean;
  classificacao: ClassificacaoTreinamento;
}): number {
  return entrada.presenca === "Compareceu" && entrada.validadoPelaGp ? pontosPorClassificacao(entrada.classificacao) : 0;
}

/** Total de pontos de um profissional em um semestre, somando apenas presenças validadas pela GP. */
export function calcularPontosSemestre(
  registros: readonly { presenca: PresencaStatus; validadoPelaGp: boolean; classificacao: ClassificacaoTreinamento; inicioUtc: string }[],
  alvo: { ano: number; semestre: 1 | 2 },
): number {
  return registros
    .filter((registro) => {
      const semestre = semestreDe(registro.inicioUtc);
      return semestre.ano === alvo.ano && semestre.semestre === alvo.semestre;
    })
    .reduce((total, registro) => total + pontosDaPresenca(registro), 0);
}

/** Avaliação: só quem compareceu, após a finalização da GP, e uma única resposta por pessoa e turma. */
export function elegivelParaAvaliacao(entrada: {
  presenca: PresencaStatus;
  validadoPelaGp: boolean;
  turmaFinalizada: boolean;
  jaRespondeu: boolean;
}): boolean {
  return entrada.presenca === "Compareceu" && entrada.validadoPelaGp && entrada.turmaFinalizada && !entrada.jaRespondeu;
}

const PONTUACAO_CONCORDANCIA: Record<Concordancia, number> = {
  "Concordo totalmente": 5,
  Concordo: 4,
  "Não concordo e nem discordo": 3,
  Discordo: 2,
  "Discordo totalmente": 1,
};

export type IndicadoresRelatorio = {
  /** Compareceram / (compareceram + faltaram), ignorando pendentes e cancelados. */
  taxaPresenca: number | null;
  /** Faltaram por não responder no prazo (vídeo aula) / total de presenças finalizadas. */
  percentualSemRespostaNoPrazo: number | null;
  /** Média das perguntas 6, 7, 8, 9 e 11 na escala 5 (Concordo totalmente) a 1 (Discordo totalmente). */
  notaMediaConcordancia: number | null;
  /** A pergunta 12 não tem escala numérica equivalente: é apresentada como distribuição. */
  distribuicaoAvaliacaoGeral: Record<AvaliacaoGeral, number>;
  totalAvaliacoes: number;
};

/** Vídeo aula: convidados têm `marcadoPeloResponsavel = true`; desmarcados nunca recebem o pedido de confirmação. */
export function calcularIndicadores(
  presencas: readonly Pick<PresencaHistorico, "presenca" | "respostaParticipante" | "marcadoPeloResponsavel">[],
  avaliacoes: readonly Pick<AvaliacaoTreinamento, "P06ConteudoRelevante" | "P07DominioInstrutor" | "P08DidaticaInstrutor" | "P09CargaHoraria" | "P11PreparadoAplicar" | "P12AvaliacaoGeral">[],
): IndicadoresRelatorio {
  const compareceram = presencas.filter((p) => p.presenca === "Compareceu").length;
  const faltaram = presencas.filter((p) => p.presenca === "Faltou").length;
  const semRespostaNoPrazo = presencas.filter(
    (p) => p.presenca === "Faltou" && p.marcadoPeloResponsavel && p.respostaParticipante === "Sem resposta",
  ).length;
  const finalizadas = compareceram + faltaram;

  const notas = avaliacoes.flatMap((a) =>
    [a.P06ConteudoRelevante, a.P07DominioInstrutor, a.P08DidaticaInstrutor, a.P09CargaHoraria, a.P11PreparadoAplicar].map(
      (c) => PONTUACAO_CONCORDANCIA[c],
    ),
  );
  const distribuicao = Object.fromEntries(AVALIACAO_GERAL.map((n) => [n, 0])) as Record<AvaliacaoGeral, number>;
  for (const a of avaliacoes) distribuicao[a.P12AvaliacaoGeral] += 1;

  return {
    taxaPresenca: finalizadas ? compareceram / finalizadas : null,
    percentualSemRespostaNoPrazo: finalizadas ? semRespostaNoPrazo / finalizadas : null,
    notaMediaConcordancia: notas.length ? notas.reduce((s, n) => s + n, 0) / notas.length : null,
    distribuicaoAvaliacaoGeral: distribuicao,
    totalAvaliacoes: avaliacoes.length,
  };
}

/** Diplomas e certificados pessoais não são treinamentos da Cronos: nunca entram no Catálogo. */
export const CLASSIFICACOES_CERTIFICACAO: readonly ClassificacaoTreinamento[] = [
  "Pós-graduação / Especialização",
  "Curso/Treinamento externo por iniciativa do profissional",
];

/** Catálogo (T5): só treinamento aprovado e de classificação própria de treinamento, nunca certificação. */
export function ehTreinamentoDeCatalogo(treinamento: Pick<TreinamentoCatalogo, "classificacao" | "status">): boolean {
  return treinamento.status === "Aprovado" && !CLASSIFICACOES_CERTIFICACAO.includes(treinamento.classificacao);
}

/** Resumo do Catálogo (T5): quantas vezes foi dado e a última turma já ocorrida. */
export function resumoCatalogo(
  treinamentoId: string,
  agendamentos: readonly Pick<AgendamentoTreinamento, "treinamentoId" | "situacao" | "id">[],
  turmas: readonly Pick<TurmaPresenca, "agendamentoId" | "inicioUtc">[],
  agoraUtc: string,
): { vezesDado: number; ultimaTurmaUtc: string | null } {
  const ids = new Set(agendamentos.filter((a) => a.treinamentoId === treinamentoId).map((a) => a.id));
  const vezesDado = agendamentos.filter((a) => a.treinamentoId === treinamentoId && a.situacao === "Finalizado").length;
  const passadas = turmas
    .filter((t) => ids.has(t.agendamentoId) && Date.parse(t.inicioUtc) <= Date.parse(agoraUtc))
    .map((t) => t.inicioUtc)
    .sort();
  return { vezesDado, ultimaTurmaUtc: passadas.length ? passadas[passadas.length - 1]! : null };
}

// ---------------------------------------------------------------------------
// Validações de formulário
// ---------------------------------------------------------------------------

export function validarCadastroTreinamento(entrada: Pick<TreinamentoCatalogo, "titulo" | "classificacao" | "formato" | "duracaoHoras" | "objetivo" | "conteudoProgramatico" | "instrutorNome" | "instrutorEmail" | "linkVideoValidacao">): string[] {
  const erros: string[] = [];
  if (!entrada.titulo.trim()) erros.push("Informe o nome do treinamento.");
  if (!(CLASSIFICACOES_TREINAMENTO as readonly string[]).includes(entrada.classificacao)) erros.push("Escolha a classificação.");
  if (!(entrada.duracaoHoras > 0)) erros.push("Informe a duração em horas.");
  if (!entrada.instrutorNome.trim()) erros.push("Informe o instrutor.");
  if (!entrada.objetivo.trim()) erros.push("Descreva o objetivo do treinamento.");
  if (!entrada.conteudoProgramatico.trim()) erros.push("Descreva o conteúdo programático.");
  if (entrada.formato === "Vídeo aula" && !/^https:\/\//i.test(entrada.linkVideoValidacao?.trim() ?? "")) {
    erros.push("Vídeo aula exige o link do vídeo para validação da GP.");
  }
  return erros;
}

export function validarAgendamento(entrada: {
  agoraUtc: string;
  formato: FormatoTreinamento;
  turmas: readonly PropostaTurma[];
  prazoVideoAulaUtc?: string;
  /** Vídeo aula para toda a empresa: o fluxo preenche os participantes. */
  todaEmpresa?: boolean;
}): string[] {
  const erros: string[] = [];
  const agora = Date.parse(entrada.agoraUtc);

  if (entrada.formato === "Vídeo aula") {
    if (entrada.turmas.length !== 1) erros.push("Vídeo aula tem uma única turma de participantes.");
    if (entrada.prazoVideoAulaUtc && Date.parse(entrada.prazoVideoAulaUtc) <= agora) erros.push("O prazo do vídeo precisa estar no futuro.");
    if (!entrada.todaEmpresa && entrada.turmas[0] && entrada.turmas[0].participantesEmails.length === 0) erros.push("Inclua ao menos um participante ou aplique a toda a empresa.");
    return erros;
  }

  if (entrada.turmas.length < 1 || entrada.turmas.length > MAX_TURMAS_AGENDAMENTO) {
    erros.push(`Agende de 1 a ${MAX_TURMAS_AGENDAMENTO} turmas.`);
  }
  const codigos = entrada.turmas.map((t) => t.codigo);
  if (new Set(codigos).size !== codigos.length) erros.push("Cada turma aparece uma única vez.");

  for (const turma of entrada.turmas) {
    const rotulo = turma.codigo;
    if (Date.parse(turma.fimUtc) <= Date.parse(turma.inicioUtc)) erros.push(`${rotulo}: o fim precisa ser depois do início.`);
    if (Date.parse(turma.inicioUtc) <= agora) erros.push(`${rotulo}: a data precisa estar no futuro.`);
    if (turma.participantesEmails.length === 0) erros.push(`${rotulo}: inclua ao menos um participante.`);
    if (turma.modalidadeTeams !== "online" && !turma.sala?.trim()) erros.push(`${rotulo}: informe a sala.`);
  }
  return erros;
}

export function validarAvaliacao(respostas: Partial<Pick<AvaliacaoTreinamento, "P06ConteudoRelevante" | "P07DominioInstrutor" | "P08DidaticaInstrutor" | "P09CargaHoraria" | "P11PreparadoAplicar" | "P12AvaliacaoGeral">>): string[] {
  const obrigatorias = ["P06ConteudoRelevante", "P07DominioInstrutor", "P08DidaticaInstrutor", "P09CargaHoraria", "P11PreparadoAplicar"] as const;
  const erros: string[] = [];
  for (const campo of obrigatorias) {
    const valor = respostas[campo];
    if (!valor || !(ESCALA_CONCORDANCIA as readonly string[]).includes(valor)) erros.push("Responda todas as perguntas de 6 a 11 obrigatórias.");
  }
  if (!respostas.P12AvaliacaoGeral || !(AVALIACAO_GERAL as readonly string[]).includes(respostas.P12AvaliacaoGeral)) {
    erros.push("Responda a avaliação geral (pergunta 12).");
  }
  return [...new Set(erros)];
}

/** Remove campos de controle dos fluxos antes de qualquer gravação no SharePoint. */
export function removerCamposControleFluxo<T extends object>(registro: T): Omit<T, (typeof CAMPOS_CONTROLE_FLUXO)[number] | "fluxoControle"> {
  const proibidos = new Set<string>([...CAMPOS_CONTROLE_FLUXO, "fluxoControle"]);
  return Object.fromEntries(Object.entries(registro).filter(([chave]) => !proibidos.has(chave))) as Omit<T, (typeof CAMPOS_CONTROLE_FLUXO)[number] | "fluxoControle">;
}
