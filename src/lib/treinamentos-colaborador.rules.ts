/**
 * Montagem das telas do colaborador (T1 Meus treinamentos, T2 Confirmar presença, T3 Vídeo aula,
 * T4 Histórico e pontos, Catálogo e T13 Avaliação) a partir dos dados das listas. Puro: sem I/O, sem React
 * e sem relógio implícito (o instante atual entra sempre como parâmetro). Os resultados são serializáveis.
 */
import { normalizarEmail } from "./departamentos.rules";
import {
  blocoData,
  dataCompleta,
  dataCurta,
  faixaHorario,
  horaBrasilia,
  rotuloAte,
  rotuloDuracao,
  rotuloPrazo,
} from "./treinamentos-formato";
import type { PedidoPresenca } from "./treinamentos-fluxos.rules";
import {
  dataBrasilia,
  ehInstrutorDaTurma,
  ehTreinamentoDeCatalogo,
  elegivelParaAvaliacao,
  pontosDaPresenca,
  semestreDe,
} from "./treinamentos.rules";
import { SALA_SO_ONLINE } from "./treinamentos-types";
import type {
  AgendamentoTreinamento,
  AvaliacaoTreinamento,
  ClassificacaoTreinamento,
  FormatoTreinamento,
  PontuacaoSemestral,
  PresencaHistorico,
  PresencaStatus,
  RespostaParticipante,
  StatusListaTurma,
  TreinamentoCatalogo,
  TurmaPresenca,
} from "./treinamentos-types";

export type DadosTreinamentos = {
  treinamentos: readonly TreinamentoCatalogo[];
  agendamentos: readonly AgendamentoTreinamento[];
  turmas: readonly TurmaPresenca[];
  presencas: readonly PresencaHistorico[];
  avaliacoes: readonly Pick<AvaliacaoTreinamento, "Agendamento" | "Turma" | "Participante">[];
  pontuacoes: readonly PontuacaoSemestral[];
  /** E-mail normalizado → nome, para exibir responsável e instrutor. */
  nomes: Readonly<Record<string, string>>;
};

type Contexto = { turma: TurmaPresenca; agendamento: AgendamentoTreinamento; treinamento: TreinamentoCatalogo };


const nomeDe = (dados: DadosTreinamentos, email: string) => dados.nomes[normalizarEmail(email)] ?? email;
const rotuloTurma = (turma: Pick<TurmaPresenca, "codigoTurma">) => `Turma ${turma.codigoTurma.slice(1)}`;
const ehVideo = (turma: Pick<TurmaPresenca, "formato">) => turma.formato === "Vídeo aula";

function contextoDaTurma(turmaId: string, dados: DadosTreinamentos): Contexto | null {
  const turma = dados.turmas.find((t) => t.id === turmaId);
  const agendamento = turma && dados.agendamentos.find((a) => a.id === turma.agendamentoId);
  const treinamento = agendamento && dados.treinamentos.find((t) => t.id === agendamento.treinamentoId);
  return turma && agendamento && treinamento ? { turma, agendamento, treinamento } : null;
}

function minhaPresenca(dados: DadosTreinamentos, email: string, turmaId: string): PresencaHistorico | undefined {
  const alvo = normalizarEmail(email);
  return dados.presencas.find((p) => p.turmaId === turmaId && normalizarEmail(p.participanteEmail) === alvo);
}

/** "hoje às 15h00" | "ontem às 15h00" | "em 03/12 às 15h00". */
export function quando(utc: string, agoraUtc: string): string {
  const dia = dataBrasilia(utc);
  if (dia === dataBrasilia(agoraUtc)) return `hoje às ${horaBrasilia(utc)}`;
  if (dia === dataBrasilia(new Date(Date.parse(agoraUtc) - 24 * 3_600_000).toISOString())) return `ontem às ${horaBrasilia(utc)}`;
  return `em ${dataCurta(utc)} às ${horaBrasilia(utc)}`;
}

function localDaTurma(turma: TurmaPresenca): string {
  switch (turma.formato) {
    case "Online (Teams)": return "Online (Teams)";
    case "Híbrido": return turma.sala ? `${turma.sala} e Online (Teams)` : "Híbrido (Teams)";
    case "Vídeo aula": return "Vídeo aula";
    default: return turma.sala ?? "Local a definir";
  }
}

/** "Entrar na reunião" só em Presencial + Teams e Só online, e só com link https. Turma só presencial não mostra o botão. */
function linkReuniaoDaAgenda(turma: Pick<TurmaPresenca, "formato" | "sala" | "linkReuniaoTeams">): string | null {
  const usaTeams = turma.formato === "Híbrido" || turma.formato === "Online (Teams)" || turma.sala === SALA_SO_ONLINE;
  if (!usaTeams) return null;
  return turma.linkReuniaoTeams?.startsWith("https://") ? turma.linkReuniaoTeams : null;
}

/** Origem corporativa para atalhos relativos do SharePoint (`/:v:/…`, `/sites/…`). */
export const ORIGEM_SHAREPOINT_TREINAMENTOS = "https://cronoslogisticscombr.sharepoint.com";

/** Decodifica entidades numéricas e `&amp;` que o e-mail/SharePoint deixa no HTML da mensagem. */
function decodificarEntidadesHtmlLeves(texto: string): string {
  return texto
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/&amp;/gi, "&");
}

function ehCaminhoSharePoint(caminho: string): boolean {
  return /^\/(?::[a-z]:\/|sites\/|teams\/|personal\/)/i.test(caminho);
}

/**
 * Aceita https absoluto ou caminho relativo típico do SharePoint e devolve URL https absoluta.
 * Outros esquemas (http, javascript, etc.) são rejeitados.
 */
export function normalizarLinkSharePoint(url: string): string | null {
  const limpo = decodificarEntidadesHtmlLeves(url.trim());
  if (!limpo) return null;
  try {
    if (/^https:\/\//i.test(limpo)) {
      const parsed = new URL(limpo);
      return parsed.protocol === "https:" ? parsed.href : null;
    }
    if (ehCaminhoSharePoint(limpo)) {
      return new URL(limpo, ORIGEM_SHAREPOINT_TREINAMENTOS).href;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Primeiro link utilizável da mensagem da vídeo aula: https absoluto ou atalho relativo do SharePoint
 * (`/:v:/…`, inclusive com `&#58;`), lido de `href` ou do texto.
 */
export function extrairLinkVideo(mensagem: string | undefined): string | null {
  if (!mensagem) return null;
  const texto = decodificarEntidadesHtmlLeves(mensagem);
  const candidatos: string[] = [];
  for (const m of texto.matchAll(/\bhref\s*=\s*["']([^"']+)["']/gi)) {
    if (m[1]) candidatos.push(m[1]);
  }
  const https = texto.match(/https:\/\/[^\s<>"']+/i)?.[0];
  if (https) candidatos.push(https);
  const relativo = texto.match(/\/:[a-z]:\/[^\s<>"']+/i)?.[0];
  if (relativo) candidatos.push(relativo);
  for (const candidato of candidatos) {
    const normalizado = normalizarLinkSharePoint(candidato);
    if (normalizado) return normalizado;
  }
  return null;
}

/**
 * Link da vídeo aula: o cadastro (`LinkVideoValidacao`) é a fonte, porque a mensagem do responsável é opcional.
 * Caminhos relativos do SharePoint viram https. Sem link válido no cadastro, usa o primeiro link da mensagem.
 */
export function linkVideoDaAula(linkCadastro: string | undefined, mensagem: string | undefined): string | null {
  const doCadastro = linkCadastro ? normalizarLinkSharePoint(linkCadastro) : null;
  return doCadastro ?? extrairLinkVideo(mensagem);
}

/** Reescreve hrefs relativos do SharePoint na mensagem antes da sanitização/exibição. */
export function prepararMensagemVideo(mensagem: string): string {
  const texto = decodificarEntidadesHtmlLeves(mensagem);
  return texto.replace(/\bhref\s*=\s*(["'])([^"']+)\1/gi, (trecho, aspas: string, href: string) => {
    const normalizado = normalizarLinkSharePoint(href);
    return normalizado ? `href=${aspas}${normalizado}${aspas}` : trecho;
  });
}

// ---------------------------------------------------------------------------
// T1 · Meus treinamentos: pendências, agenda, avaliações e pontos
// ---------------------------------------------------------------------------

export type PendenciaTreinamento = {
  tipo: "PRESENCA" | "VIDEO_AULA";
  turmaId: string;
  titulo: string;
  texto: string;
  prazoUtc: string;
  /** "Prazo: hoje, 15h00" ou "Até 12/12". */
  rotulo: string;
  /** Prazo termina em até 24 horas: destaca o selo. */
  urgente: boolean;
};

export type ItemAgenda = {
  turmaId: string;
  titulo: string;
  dia: string;
  mes: string;
  horario: string;
  local: string;
  instrutor: string;
  formato: FormatoTreinamento;
  linkTeams: string | null;
  inicioUtc: string;
};

export type AvaliacaoPendente = { turmaId: string; titulo: string; texto: string };

export type VisaoMeusTreinamentos = {
  pendencias: PendenciaTreinamento[];
  agenda: ItemAgenda[];
  avaliacoes: AvaliacaoPendente[];
  pontos: { total: number; semestre: string };
  /** Pendências de resposta + avaliações a responder: número do selo no menu. */
  totalPendencias: number;
};

export function rotuloSemestreCompleto(alvo: { ano: number; semestre: 1 | 2 }): string {
  return `${alvo.semestre}º semestre de ${alvo.ano}`;
}

export function pontosDoSemestre(dados: DadosTreinamentos, email: string, alvo: { ano: number; semestre: 1 | 2 }): number {
  const alvoEmail = normalizarEmail(email);
  return dados.pontuacoes.find((p) => normalizarEmail(p.emailProfissional) === alvoEmail && p.ano === alvo.ano && p.semestre === alvo.semestre)?.totalPontos ?? 0;
}

export function montarVisaoMeusTreinamentos(dados: DadosTreinamentos, email: string, agoraUtc: string): VisaoMeusTreinamentos {
  const agora = Date.parse(agoraUtc);
  const alvo = normalizarEmail(email);
  const pendencias: PendenciaTreinamento[] = [];
  const agenda: ItemAgenda[] = [];
  const avaliacoes: AvaliacaoPendente[] = [];

  for (const presenca of dados.presencas.filter((p) => normalizarEmail(p.participanteEmail) === alvo)) {
    const contexto = contextoDaTurma(presenca.turmaId, dados);
    if (!contexto || presenca.presenca === "Treinamento Cancelado") continue;
    const { turma, agendamento, treinamento } = contexto;
    const prazo = Date.parse(turma.prazoConfirmacaoUtc);
    const video = ehVideo(turma);
    const instrutor = ehInstrutorDaTurma(presenca.participanteEmail, treinamento, agendamento);

    if (!instrutor && video && presenca.presenca === "Pendente" && presenca.respostaParticipante === "Sem resposta" && prazo > agora) {
      pendencias.push({
        tipo: "VIDEO_AULA", turmaId: turma.id, titulo: "Vídeo aula para assistir",
        texto: `${treinamento.titulo}. Assista e responda se assistiu o vídeo inteiro.`,
        prazoUtc: turma.prazoConfirmacaoUtc, rotulo: rotuloAte(turma.prazoConfirmacaoUtc), urgente: false,
      });
    } else if (!instrutor && !video && assinaturaAberta(turma, presenca, agoraUtc)) {
      // Só depois que a turma passou e o responsável enviou a lista (status do item em Anexos - Treinamento).
      pendencias.push({
        tipo: "PRESENCA", turmaId: turma.id, titulo: "Assine sua presença",
        texto: `${treinamento.titulo} · ${rotuloTurma(turma)}. Terminou ${quando(turma.fimUtc, agoraUtc)} e o responsável marcou você como presente.`,
        prazoUtc: turma.prazoConfirmacaoUtc, rotulo: rotuloPrazo(turma.prazoConfirmacaoUtc, agoraUtc),
        urgente: prazo - agora <= 24 * 3_600_000,
      });
    }

    if (!video && Date.parse(turma.fimUtc) > agora) {
      agenda.push({
        turmaId: turma.id, titulo: treinamento.titulo, ...blocoData(turma.inicioUtc),
        horario: faixaHorario(turma.inicioUtc, turma.fimUtc), local: localDaTurma(turma),
        instrutor: treinamento.instrutorNome, formato: turma.formato,
        linkTeams: linkReuniaoDaAgenda(turma), inicioUtc: turma.inicioUtc,
      });
    }

    const jaAvaliou = presenca.avaliacaoRespondida || dados.avaliacoes.some((a) => a.Agendamento === turma.agendamentoId && a.Turma === turma.codigoTurma && normalizarEmail(a.Participante) === alvo);
    if (!instrutor && elegivelParaAvaliacao({ presenca: presenca.presenca, validadoPelaGp: presenca.validadoPelaGp, turmaFinalizada: turma.statusLista === "Finalizado", jaRespondeu: jaAvaliou })) {
      avaliacoes.push({ turmaId: turma.id, titulo: treinamento.titulo, texto: `${treinamento.titulo} foi finalizado. Conte como foi.` });
    }
  }

  pendencias.sort((a, b) => Date.parse(a.prazoUtc) - Date.parse(b.prazoUtc));
  agenda.sort((a, b) => Date.parse(a.inicioUtc) - Date.parse(b.inicioUtc));
  const semestre = semestreDe(agoraUtc);
  return {
    pendencias, agenda, avaliacoes,
    pontos: { total: pontosDoSemestre(dados, email, semestre), semestre: rotuloSemestreCompleto(semestre) },
    totalPendencias: pendencias.length + avaliacoes.length,
  };
}

// ---------------------------------------------------------------------------
// T4 · Histórico e pontos
// ---------------------------------------------------------------------------

export type SituacaoHistorico = "compareceu" | "faltou" | "aguardando-resposta" | "aguardando-responsavel" | "aguardando-finalizacao";

export type LinhaHistorico = {
  turmaId: string;
  titulo: string;
  data: string;
  classificacao: ClassificacaoTreinamento;
  situacao: SituacaoHistorico;
  /** Nulo enquanto a GP não finalizou: a tela mostra "—". */
  pontos: number | null;
  inicioUtc: string;
};

export type VisaoHistorico = {
  semestre: { ano: number; semestre: 1 | 2; rotulo: string };
  semestres: { ano: number; semestre: 1 | 2; rotulo: string }[];
  pontos: number;
  comPresenca: number;
  linhas: LinhaHistorico[];
};

const chaveSemestre = (s: { ano: number; semestre: 1 | 2 }) => s.ano * 10 + s.semestre;

export function montarHistorico(
  dados: DadosTreinamentos,
  email: string,
  agoraUtc: string,
  alvo: { ano: number; semestre: 1 | 2 } = semestreDe(agoraUtc),
): VisaoHistorico {
  const agora = Date.parse(agoraUtc);
  const dono = normalizarEmail(email);
  const todas: LinhaHistorico[] = [];

  for (const presenca of dados.presencas.filter((p) => normalizarEmail(p.participanteEmail) === dono)) {
    const contexto = contextoDaTurma(presenca.turmaId, dados);
    if (!contexto || presenca.presenca === "Treinamento Cancelado") continue;
    const { turma, treinamento } = contexto;
    if (Date.parse(turma.fimUtc) > agora) continue;
    const finalizada = turma.statusLista === "Finalizado";
    const estado = estadoConfirmacao(entradaDoEstado(turma, presenca), agoraUtc);
    const aguardandoMarcacao = !ehVideo(turma) && (turma.statusLista === "Pendente" || turma.statusLista === "Aguardando responsável");
    const situacao: SituacaoHistorico = finalizada
      ? presenca.presenca === "Compareceu" ? "compareceu" : presenca.presenca === "Faltou" ? "faltou" : "aguardando-finalizacao"
      : aguardandoMarcacao ? "aguardando-responsavel"
      : estado === "pendente" ? "aguardando-resposta" : "aguardando-finalizacao";
    todas.push({
      turmaId: turma.id, titulo: treinamento.titulo, data: dataCompleta(turma.inicioUtc), classificacao: treinamento.classificacao,
      situacao, inicioUtc: turma.inicioUtc,
      pontos: finalizada ? pontosDaPresenca({ presenca: presenca.presenca, validadoPelaGp: presenca.validadoPelaGp, classificacao: treinamento.classificacao }) : null,
    });
  }

  const doSemestre = (utc: string) => chaveSemestre(semestreDe(utc)) === chaveSemestre(alvo);
  const linhas = todas.filter((l) => doSemestre(l.inicioUtc)).sort((a, b) => Date.parse(b.inicioUtc) - Date.parse(a.inicioUtc));
  const disponiveis = new Map<number, { ano: number; semestre: 1 | 2 }>();
  for (const s of [semestreDe(agoraUtc), alvo, ...todas.map((l) => semestreDe(l.inicioUtc)), ...dados.pontuacoes.filter((p) => normalizarEmail(p.emailProfissional) === dono).map((p) => ({ ano: p.ano, semestre: p.semestre }))]) {
    disponiveis.set(chaveSemestre(s), s);
  }
  return {
    semestre: { ...alvo, rotulo: rotuloSemestreCompleto(alvo) },
    semestres: [...disponiveis.values()].sort((a, b) => chaveSemestre(b) - chaveSemestre(a)).map((s) => ({ ...s, rotulo: rotuloSemestreCompleto(s) })),
    pontos: pontosDoSemestre(dados, email, alvo),
    comPresenca: linhas.filter((l) => l.situacao === "compareceu").length,
    linhas,
  };
}

// ---------------------------------------------------------------------------
// Catálogo: só treinamento que já aconteceu na Cronos; certificação nunca entra
// ---------------------------------------------------------------------------

export type CartaoCatalogo = {
  id: string;
  titulo: string;
  classificacao: ClassificacaoTreinamento;
  rotuloClassificacao: string;
  setor: string;
  formato: FormatoTreinamento;
  /** "Presencial · 2h" */
  meta: string;
  vezes: number;
  ultimaTurma: string;
  responsavel: string;
  instrutor: string;
  objetivo: string;
  conteudoProgramatico: string;
};

export function rotuloClassificacao(classificacao: ClassificacaoTreinamento): string {
  return classificacao === "Treinamento Interno (entre setores)" ? "Treinamento Interno" : classificacao;
}

export function montarCatalogo(dados: DadosTreinamentos, agoraUtc: string): CartaoCatalogo[] {
  const agora = Date.parse(agoraUtc);
  const cartoes: CartaoCatalogo[] = [];
  for (const treinamento of dados.treinamentos.filter(ehTreinamentoDeCatalogo)) {
    const ids = new Set(dados.agendamentos.filter((a) => a.treinamentoId === treinamento.id && a.statusAprovacao === "Aprovado").map((a) => a.id));
    const realizadas = dados.turmas.filter((t) => ids.has(t.agendamentoId) && Date.parse(t.fimUtc) <= agora).sort((a, b) => Date.parse(a.inicioUtc) - Date.parse(b.inicioUtc));
    const ultima = realizadas[realizadas.length - 1];
    if (!ultima) continue;
    cartoes.push({
      id: treinamento.id, titulo: treinamento.titulo, classificacao: treinamento.classificacao,
      rotuloClassificacao: rotuloClassificacao(treinamento.classificacao), setor: treinamento.setor, formato: treinamento.formato,
      meta: `${treinamento.formato === "Vídeo aula" ? "Vídeo" : treinamento.formato} · ${rotuloDuracao(treinamento.duracaoHoras)}`,
      vezes: realizadas.length, ultimaTurma: dataCompleta(ultima.inicioUtc),
      responsavel: nomeDe(dados, treinamento.responsavelEmail), instrutor: treinamento.instrutorNome,
      objetivo: treinamento.objetivo, conteudoProgramatico: treinamento.conteudoProgramatico,
    });
  }
  return cartoes.sort((a, b) => a.titulo.localeCompare(b.titulo, "pt-BR"));
}

export const FILTRO_TODOS = "Todos";
export const FILTRO_VIDEO_AULA = "Vídeo aula";

const semAcento = (texto: string) => texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

export function opcoesCatalogo(cartoes: readonly CartaoCatalogo[]): { setores: string[]; chips: string[] } {
  const setores = [...new Set(cartoes.map((c) => c.setor))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const classes = [...new Set(cartoes.map((c) => c.rotuloClassificacao))];
  const chips = [FILTRO_TODOS, ...classes, ...(cartoes.some((c) => c.formato === "Vídeo aula") ? [FILTRO_VIDEO_AULA] : [])];
  return { setores: [FILTRO_TODOS, ...setores], chips };
}

export function filtrarCatalogo(
  cartoes: readonly CartaoCatalogo[],
  filtros: { busca: string; setor: string; chip: string },
): CartaoCatalogo[] {
  const termo = semAcento(filtros.busca);
  return cartoes.filter((c) => {
    if (filtros.setor !== FILTRO_TODOS && c.setor !== filtros.setor) return false;
    if (filtros.chip === FILTRO_VIDEO_AULA ? c.formato !== "Vídeo aula" : filtros.chip !== FILTRO_TODOS && c.rotuloClassificacao !== filtros.chip) return false;
    return !termo || semAcento(`${c.titulo} ${c.instrutor} ${c.setor}`).includes(termo);
  });
}

// ---------------------------------------------------------------------------
// T2 / T3 · Confirmar presença e vídeo aula
// ---------------------------------------------------------------------------

export type EstadoConfirmacao = "pendente" | "sim" | "nao" | "encerrado" | "indisponivel" | "instrutor";

export type DetalhePresenca = {
  turmaId: string;
  /** "online" é a turma só online: o responsável marca a presença e não há assinatura. */
  tipo: "presencial" | "online" | "video";
  titulo: string;
  turma: string;
  dataHorario: string;
  local: string;
  instrutor: string;
  responsavel: string;
  estado: EstadoConfirmacao;
  prazoRotulo: string;
  /** Preenchido quando o prazo encerrou: "04/12, 15h00". */
  encerradoEm: string;
  respondidoQuando: string | null;
  mensagem: string | null;
  linkVideo: string | null;
};

/**
 * Vídeo aula: Sim/Não do próprio participante até o prazo. Presencial e Teams: "sim" é a assinatura; só quem o
 * responsável marcou como presente assina, enquanto o item em Anexos está em Aguardando participantes e no prazo.
 */
export function estadoConfirmacao(
  entrada: { formato: FormatoTreinamento; statusLista: StatusListaTurma; prazoUtc: string; marcadoPeloResponsavel: boolean; resposta: RespostaParticipante; presenca: PresencaStatus },
  agoraUtc: string,
): EstadoConfirmacao {
  if (entrada.formato === "Online (Teams)") return "indisponivel";
  if (entrada.resposta === "Sim") return "sim";
  const video = entrada.formato === "Vídeo aula";
  if (video && entrada.resposta === "Nao") return "nao";
  const prazoVencido = Date.parse(entrada.prazoUtc) <= Date.parse(agoraUtc);
  if (video) return prazoVencido ? "encerrado" : "pendente";
  if (entrada.statusLista === "Aguardando participantes" && entrada.presenca === "Compareceu") return prazoVencido ? "encerrado" : "pendente";
  if (entrada.presenca === "Compareceu" && (entrada.statusLista === "Aguardando conferência" || entrada.statusLista === "Aguardando GP" || entrada.statusLista === "Finalizado")) return "encerrado";
  return "indisponivel";
}

const entradaDoEstado = (turma: TurmaPresenca, presenca: PresencaHistorico) => ({
  formato: turma.formato,
  statusLista: turma.statusLista,
  prazoUtc: turma.prazoConfirmacaoUtc,
  marcadoPeloResponsavel: presenca.marcadoPeloResponsavel,
  resposta: presenca.respostaParticipante,
  presenca: presenca.presenca,
});

/** Turma presencial ou presencial + Teams com a assinatura aberta para esta pessoa. "Só online" não tem assinatura. */
function assinaturaAberta(turma: TurmaPresenca, presenca: PresencaHistorico, agoraUtc: string): boolean {
  return estadoConfirmacao(entradaDoEstado(turma, presenca), agoraUtc) === "pendente";
}

export function montarDetalhePresenca(dados: DadosTreinamentos, email: string, turmaId: string, agoraUtc: string): DetalhePresenca | null {
  const contexto = contextoDaTurma(turmaId, dados);
  const presenca = minhaPresenca(dados, email, turmaId);
  if (!contexto || !presenca || presenca.presenca === "Treinamento Cancelado") return null;
  const { turma, agendamento, treinamento } = contexto;
  const video = ehVideo(turma);
  const instrutor = ehInstrutorDaTurma(email, treinamento, agendamento);
  return {
    turmaId, tipo: video ? "video" : turma.formato === "Online (Teams)" ? "online" : "presencial", titulo: treinamento.titulo, turma: rotuloTurma(turma),
    dataHorario: video ? "" : `${dataCurta(turma.inicioUtc)}, ${faixaHorario(turma.inicioUtc, turma.fimUtc)}`,
    local: localDaTurma(turma), instrutor: treinamento.instrutorNome, responsavel: nomeDe(dados, treinamento.responsavelEmail),
    estado: instrutor ? "instrutor" : estadoConfirmacao(entradaDoEstado(turma, presenca), agoraUtc),
    prazoRotulo: video ? rotuloAte(turma.prazoConfirmacaoUtc) : rotuloPrazo(turma.prazoConfirmacaoUtc, agoraUtc),
    encerradoEm: `${dataCurta(turma.prazoConfirmacaoUtc)}, ${horaBrasilia(turma.prazoConfirmacaoUtc)}`,
    respondidoQuando: presenca.dataRespostaUtc ? quando(presenca.dataRespostaUtc, agoraUtc) : null,
    mensagem: video && agendamento.mensagemVideoAula ? prepararMensagemVideo(agendamento.mensagemVideoAula) : null,
    linkVideo: video ? linkVideoDaAula(treinamento.linkVideoValidacao, agendamento.mensagemVideoAula) : null,
  };
}

export type PedidoParticipante =
  | { tipo: "assinar"; turmaId: string; pedido: Extract<PedidoPresenca, { acao: "assinar" }> }
  | { tipo: "video"; turmaId: string; agendamentoId: string; email: string; assistiu: boolean; treinamento: string };

/**
 * O que o participante pode pedir ao fluxo agora: assinar a presença (presencial e presencial + Teams) ou confirmar a
 * vídeo aula. O e-mail é sempre o da sessão; prazo, convite e etapa da lista são conferidos aqui e de novo no fluxo.
 */
export function pedidoDoParticipante(
  dados: DadosTreinamentos,
  email: string,
  turmaId: string,
  resposta: "Sim" | "Nao",
  agoraUtc: string,
): PedidoParticipante | { erro: string } {
  const contexto = contextoDaTurma(turmaId, dados);
  const presenca = minhaPresenca(dados, email, turmaId);
  if (!contexto || !presenca) return { erro: "Treinamento não encontrado para você." };
  const { turma, agendamento, treinamento } = contexto;
  const video = ehVideo(turma);
  if (ehInstrutorDaTurma(email, treinamento, agendamento)) return { erro: "Instrutor não confirma presença nem assina a lista desta turma." };
  const estado = estadoConfirmacao(entradaDoEstado(turma, presenca), agoraUtc);
  if (estado === "sim" || estado === "nao") return { erro: video ? "Você já respondeu a esta confirmação." : "Você já assinou esta lista de presença." };
  if (estado === "encerrado") return { erro: video ? "O prazo para responder terminou." : "O prazo para assinar terminou. O responsável conclui a conferência." };
  if (estado === "indisponivel") return { erro: "A assinatura só abre depois que a turma passa e o responsável marca você como presente." };
  if (video) return { tipo: "video", turmaId, agendamentoId: turma.agendamentoId, email: normalizarEmail(email), assistiu: resposta === "Sim", treinamento: treinamento.titulo };
  if (turma.formato === "Online (Teams)") return { erro: "Turma só online não tem assinatura de presença." };
  if (resposta !== "Sim") return { erro: "A lista de presença só aceita a sua assinatura." };
  if (!turma.anexoId) return { erro: "A lista de presença desta turma ainda não foi criada no SharePoint. Avise a Gestão de Pessoas." };
  return { tipo: "assinar", turmaId, pedido: { acao: "assinar", anexoId: turma.anexoId, email: normalizarEmail(email) } };
}

// ---------------------------------------------------------------------------
// T13 · Avaliação de reação
// ---------------------------------------------------------------------------

export type DetalheAvaliacao = {
  turmaId: string;
  respondente: string;
  treinamento: string;
  instrutor: string;
  data: string;
  estado: "aberta" | "respondida" | "indisponivel";
};

export function montarDetalheAvaliacao(dados: DadosTreinamentos, email: string, turmaId: string): DetalheAvaliacao | null {
  const contexto = contextoDaTurma(turmaId, dados);
  const presenca = minhaPresenca(dados, email, turmaId);
  if (!contexto || !presenca) return null;
  const { turma, treinamento } = contexto;
  const jaAvaliou = presenca.avaliacaoRespondida || dados.avaliacoes.some((a) => a.Agendamento === turma.agendamentoId && a.Turma === turma.codigoTurma && normalizarEmail(a.Participante) === normalizarEmail(email));
  const elegivel = elegivelParaAvaliacao({ presenca: presenca.presenca, validadoPelaGp: presenca.validadoPelaGp, turmaFinalizada: turma.statusLista === "Finalizado", jaRespondeu: false });
  return {
    turmaId, respondente: presenca.participanteNome, treinamento: `${treinamento.titulo} · ${rotuloTurma(turma)}`,
    instrutor: treinamento.instrutorNome, data: dataCompleta(turma.inicioUtc),
    estado: jaAvaliou ? "respondida" : elegivel ? "aberta" : "indisponivel",
  };
}
