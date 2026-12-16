/**
 * Central de avisos de Treinamentos (T12): o que cada pessoa vê, como marca como lido e quais avisos cada ação do
 * módulo gera. Puro: sem I/O, sem React e sem relógio implícito. Na integração com o SharePoint, a geração passa
 * para os fluxos do Power Automate e a lista "Avisos - Portal" continua sendo lida por aqui.
 */
import { normalizarEmail } from "./departamentos.rules";
import { dataCurta, faixaHorario, horaBrasilia } from "./treinamentos-formato";
import type { DestinoLinha } from "./treinamentos-responsavel.rules";
import { DIAS_RETENCAO_AVISO_LIDO, dataBrasilia } from "./treinamentos.rules";
import type {
  AgendamentoTreinamento,
  AvisoTreinamento,
  PresencaHistorico,
  TipoAviso,
  TreinamentoCatalogo,
  TurmaPresenca,
} from "./treinamentos-types";

const DIA_MS = 24 * 3_600_000;

const ROTULO_TIPO: Record<TipoAviso, string> = {
  PRESENCA: "PRESENÇA",
  VIDEO_AULA: "VÍDEO AULA",
  AVALIACAO: "AVALIAÇÃO",
  AGENDA: "AGENDA",
  PONTOS: "PONTOS",
  RESPONSAVEL: "RESPONSÁVEL",
  GP: "GESTÃO DE PESSOAS",
};

const CHAMADA_TIPO: Record<TipoAviso, string> = {
  PRESENCA: "Confirmar",
  VIDEO_AULA: "Assistir",
  AVALIACAO: "Avaliar",
  AGENDA: "Ver",
  PONTOS: "Ver pontos",
  RESPONSAVEL: "Abrir",
  GP: "Abrir",
};

// ---------------------------------------------------------------------------
// Destino: o link gravado no aviso vira uma rota tipada
// ---------------------------------------------------------------------------

export type DestinoAviso =
  | DestinoLinha
  | { tipo: "presenca" | "video" | "avaliacao"; turmaId: string }
  | { tipo: "rota"; to: "/treinamentos/meus" | "/treinamentos/meus/historico" | "/treinamentos/gerenciar" | "/treinamentos/gestao" };

const ROTAS_FIXAS = ["/treinamentos/meus", "/treinamentos/meus/historico", "/treinamentos/gerenciar", "/treinamentos/gestao"] as const;
const PADROES: { regex: RegExp; destino: (id: string) => DestinoAviso }[] = [
  { regex: /^\/treinamentos\/presenca\/([^/?#]+)$/, destino: (turmaId) => ({ tipo: "presenca", turmaId }) },
  { regex: /^\/treinamentos\/video\/([^/?#]+)$/, destino: (turmaId) => ({ tipo: "video", turmaId }) },
  { regex: /^\/treinamentos\/avaliacao\/([^/?#]+)$/, destino: (turmaId) => ({ tipo: "avaliacao", turmaId }) },
  { regex: /^\/treinamentos\/gerenciar\/lista\/([^/?#]+)$/, destino: (turmaId) => ({ tipo: "lista", turmaId }) },
  { regex: /^\/treinamentos\/gerenciar\/agendamento\/([^/?#]+)$/, destino: (agendamentoId) => ({ tipo: "agendamento", agendamentoId }) },
  { regex: /^\/treinamentos\/gerenciar\/cadastro\/([^/?#]+)$/, destino: (treinamentoId) => ({ tipo: "cadastro", treinamentoId }) },
];

/** Aceita só caminhos internos conhecidos; qualquer outra coisa (inclusive links externos) cai em "Meus treinamentos". */
export function destinoDoAviso(linkPortal: string): DestinoAviso {
  const caminho = linkPortal.trim();
  const fixa = ROTAS_FIXAS.find((rota) => rota === caminho);
  if (fixa) return { tipo: "rota", to: fixa };
  for (const { regex, destino } of PADROES) {
    const achou = regex.exec(caminho);
    if (achou?.[1]) return destino(decodeURIComponent(achou[1]));
  }
  return { tipo: "rota", to: "/treinamentos/meus" };
}

// ---------------------------------------------------------------------------
// Central
// ---------------------------------------------------------------------------

export type ItemAviso = {
  id: string;
  tag: string;
  quando: string;
  titulo: string;
  texto: string;
  cta: string;
  destino: DestinoAviso;
  naoLido: boolean;
};

export type CentralAvisos = { itens: ItemAviso[]; naoLidos: number };

/** "Hoje, 08h00" · "Ontem, 14h20" · "02/12, 10h05". */
export function rotuloQuandoAviso(utc: string, agoraUtc: string): string {
  const dia = dataBrasilia(utc);
  const hora = horaBrasilia(utc);
  if (dia === dataBrasilia(agoraUtc)) return `Hoje, ${hora}`;
  if (dia === dataBrasilia(new Date(Date.parse(agoraUtc) - DIA_MS).toISOString())) return `Ontem, ${hora}`;
  return `${dataCurta(utc)}, ${hora}`;
}

/** Aviso lido sai da central 90 dias depois de lido; o não lido fica até alguém ler. */
function aindaVisivel(aviso: AvisoTreinamento, agoraUtc: string): boolean {
  if (!aviso.lido) return true;
  const referencia = Date.parse(aviso.lidoEmUtc ?? aviso.criadoEmUtc);
  return Date.parse(agoraUtc) - referencia <= DIAS_RETENCAO_AVISO_LIDO * DIA_MS;
}

export function montarCentralAvisos(avisos: readonly AvisoTreinamento[], email: string, agoraUtc: string): CentralAvisos {
  const dono = normalizarEmail(email);
  const itens = avisos
    .filter((a) => normalizarEmail(a.destinatarioEmail) === dono && aindaVisivel(a, agoraUtc))
    .sort((a, b) => Date.parse(b.criadoEmUtc) - Date.parse(a.criadoEmUtc))
    .map((a): ItemAviso => ({
      id: a.id,
      tag: ROTULO_TIPO[a.tipo],
      quando: rotuloQuandoAviso(a.criadoEmUtc, agoraUtc),
      titulo: a.titulo,
      texto: a.texto,
      cta: CHAMADA_TIPO[a.tipo],
      destino: destinoDoAviso(a.linkPortal),
      naoLido: !a.lido,
    }));
  return { itens, naoLidos: itens.filter((i) => i.naoLido).length };
}

/**
 * Marca como lidos os avisos da própria pessoa (um, vários ou todos). Devolve só os que mudaram; ids de outras
 * pessoas ou inexistentes são ignorados, então ninguém lê o aviso de outro.
 */
export function marcarAvisosComoLidos(
  avisos: readonly AvisoTreinamento[],
  email: string,
  alvo: readonly string[] | "todos",
  agoraUtc: string,
): AvisoTreinamento[] {
  const dono = normalizarEmail(email);
  const ids = alvo === "todos" ? null : new Set(alvo);
  return avisos
    .filter((a) => !a.lido && normalizarEmail(a.destinatarioEmail) === dono && (ids === null || ids.has(a.id)))
    .map((a) => ({ ...a, lido: true, lidoEmUtc: agoraUtc }));
}

// ---------------------------------------------------------------------------
// Geração dos avisos de cada ação
// ---------------------------------------------------------------------------

type NovoId = (prefixo: string) => string;

const rotuloTurma = (turma: Pick<TurmaPresenca, "codigoTurma">) => `Turma ${turma.codigoTurma.slice(1)}`;

function aviso(entrada: Omit<AvisoTreinamento, "id" | "lido"> & { novoId: NovoId }): AvisoTreinamento {
  const { novoId, ...resto } = entrada;
  return { id: novoId("av"), lido: false, ...resto, destinatarioEmail: normalizarEmail(resto.destinatarioEmail) };
}

function localDaTurma(turma: Pick<TurmaPresenca, "formato" | "sala">): string {
  if (turma.formato === "Online (Teams)") return "Online (Teams)";
  if (turma.formato === "Híbrido") return turma.sala ? `${turma.sala} e Online (Teams)` : "Híbrido (Teams)";
  return turma.sala ?? "Local a definir";
}

/** GP aprovou o agendamento: convite da agenda (ou vídeo aula liberada) para cada participante e aviso ao responsável. */
export function avisosDeAgendamentoAprovado(entrada: {
  agendamento: AgendamentoTreinamento;
  treinamento: Pick<TreinamentoCatalogo, "titulo">;
  turmas: readonly TurmaPresenca[];
  presencas: readonly PresencaHistorico[];
  agoraUtc: string;
  novoId: NovoId;
}): AvisoTreinamento[] {
  const { agendamento, treinamento, turmas, presencas, agoraUtc, novoId } = entrada;
  const avisos: AvisoTreinamento[] = [];
  for (const turma of turmas) {
    const video = turma.formato === "Vídeo aula";
    for (const presenca of presencas.filter((p) => p.turmaId === turma.id)) {
      avisos.push(
        video
          ? aviso({
              novoId, destinatarioEmail: presenca.participanteEmail, tipo: "VIDEO_AULA", enviarEmail: false, criadoEmUtc: agoraUtc,
              titulo: `Vídeo aula liberada: ${treinamento.titulo}`,
              texto: `Assista e responda até ${dataCurta(turma.prazoConfirmacaoUtc)}.`,
              linkPortal: `/treinamentos/video/${turma.id}`,
            })
          : aviso({
              novoId, destinatarioEmail: presenca.participanteEmail, tipo: "AGENDA", enviarEmail: false, criadoEmUtc: agoraUtc,
              titulo: `Convite para ${treinamento.titulo}`,
              texto: `${dataCurta(turma.inicioUtc)}, ${faixaHorario(turma.inicioUtc, turma.fimUtc)}, ${localDaTurma(turma)}. O convite está na sua agenda do Teams.`,
              linkPortal: "/treinamentos/meus",
            }),
      );
    }
  }
  avisos.push(
    aviso({
      novoId, destinatarioEmail: agendamento.responsavelEmail, tipo: "RESPONSAVEL", enviarEmail: false, criadoEmUtc: agoraUtc,
      titulo: `Agendamento aprovado: ${treinamento.titulo}`,
      texto: `As turmas foram criadas e os participantes avisados.`,
      linkPortal: `/treinamentos/gerenciar/agendamento/${agendamento.id}`,
    }),
  );
  return avisos;
}

/** GP devolveu o agendamento: o responsável vê o motivo e o caminho para ajustar. */
export function avisoDeAgendamentoDevolvido(entrada: {
  agendamento: AgendamentoTreinamento;
  treinamento: Pick<TreinamentoCatalogo, "titulo">;
  agoraUtc: string;
  novoId: NovoId;
}): AvisoTreinamento {
  const { agendamento, treinamento } = entrada;
  return aviso({
    novoId: entrada.novoId, destinatarioEmail: agendamento.responsavelEmail, tipo: "RESPONSAVEL", enviarEmail: false, criadoEmUtc: entrada.agoraUtc,
    titulo: `Agendamento devolvido: ${treinamento.titulo}`,
    texto: agendamento.motivoReprovacaoOuCancelamento ?? "A Gestão de Pessoas pediu ajustes.",
    linkPortal: `/treinamentos/gerenciar/agendamento/${agendamento.id}`,
  });
}

/** Decisão da GP sobre um cadastro: o responsável fica sabendo se já pode agendar ou o que ajustar. */
export function avisoDeDecisaoCadastro(entrada: { treinamento: TreinamentoCatalogo; agoraUtc: string; novoId: NovoId }): AvisoTreinamento {
  const { treinamento } = entrada;
  const aprovado = treinamento.status === "Aprovado";
  return aviso({
    novoId: entrada.novoId, destinatarioEmail: treinamento.responsavelEmail, tipo: "RESPONSAVEL", enviarEmail: false, criadoEmUtc: entrada.agoraUtc,
    titulo: `${aprovado ? "Cadastro aprovado" : "Cadastro reprovado"}: ${treinamento.titulo}`,
    texto: aprovado ? "Você já pode agendar turmas deste treinamento." : treinamento.motivoReprovacao ?? "A Gestão de Pessoas reprovou o cadastro.",
    linkPortal: `/treinamentos/gerenciar/cadastro/${treinamento.id}`,
  });
}

/**
 * Responsável enviou a lista para assinatura: só quem ele marcou como presente recebe o pedido, e só em turma
 * presencial ou presencial + Teams (só online vai direto à GP).
 */
export function avisosDeAssinatura(entrada: {
  turma: TurmaPresenca;
  treinamento: Pick<TreinamentoCatalogo, "titulo">;
  presencas: readonly PresencaHistorico[];
  participaramIds: readonly string[];
  agoraUtc: string;
  novoId: NovoId;
}): AvisoTreinamento[] {
  const { turma, treinamento, agoraUtc, novoId } = entrada;
  if (turma.formato === "Online (Teams)" || turma.formato === "Vídeo aula") return [];
  const presentes = new Set(entrada.participaramIds);
  return entrada.presencas
    .filter((p) => p.turmaId === turma.id && presentes.has(p.id))
    .map((p) =>
      aviso({
        novoId, destinatarioEmail: p.participanteEmail, tipo: "PRESENCA", enviarEmail: false, criadoEmUtc: agoraUtc,
        titulo: `Assine sua presença em ${treinamento.titulo}`,
        texto: `O responsável marcou você como presente na ${rotuloTurma(turma)}. A assinatura fica aberta até o fim do próximo dia útil.`,
        linkPortal: `/treinamentos/presenca/${turma.id}`,
      }),
    );
}

/** GP finalizou a turma: quem compareceu recebe o aviso de pontos lançados e o convite para avaliar. */
export function avisosDeFinalizacao(entrada: {
  turma: TurmaPresenca;
  treinamento: Pick<TreinamentoCatalogo, "titulo">;
  presencas: readonly PresencaHistorico[];
  agoraUtc: string;
  novoId: NovoId;
}): AvisoTreinamento[] {
  const { turma, treinamento, agoraUtc, novoId } = entrada;
  return entrada.presencas
    .filter((p) => p.turmaId === turma.id && p.presenca === "Compareceu")
    .map((p) =>
      aviso({
        novoId, destinatarioEmail: p.participanteEmail, tipo: "AVALIACAO", enviarEmail: false, criadoEmUtc: agoraUtc,
        titulo: `${treinamento.titulo} foi finalizado`,
        texto: "Seus pontos foram lançados. Responda a avaliação do treinamento.",
        linkPortal: `/treinamentos/avaliacao/${turma.id}`,
      }),
    );
}
