import { normalizarEmail } from "./departamentos.rules";

/**
 * Chamadas aos fluxos "PORTAL | ..." do Power Automate (conta cloud@, treinamentos). Puro: monta e valida o que vai
 * no POST; quem envia é `treinamentos-fluxos.server.ts`. Os IDs são sempre itens do SharePoint e o e-mail é sempre o
 * da sessão autenticada, nunca um campo digitado: no fluxo de presença ele vale como assinatura.
 */

export const FLUXOS = {
  aprovacaoCadastro: { nome: "Processar Aprovação do Cadastro", variavel: "TREINAMENTOS_FLUXO_APROVACAO_CADASTRO_URL" },
  atualizarAgendamento: { nome: "Atualizar Dados do Agendamento", variavel: "TREINAMENTOS_FLUXO_ATUALIZAR_AGENDAMENTO_URL" },
  confirmacaoVideo: { nome: "Registrar Confirmação de Vídeo Aula", variavel: "TREINAMENTOS_FLUXO_CONFIRMACAO_VIDEO_URL" },
  presencaTurma: { nome: "Registrar Presença da Turma", variavel: "TREINAMENTOS_FLUXO_PRESENCA_TURMA_URL" },
} as const;
export type Fluxo = keyof typeof FLUXOS;

/** O token precisa sair com o público https://service.flow.microsoft.com/ (com a barra) e o locatário da Cronos. */
export const ESCOPO_FLUXOS = "https://service.flow.microsoft.com//.default";

export type ChamadaFluxo = {
  fluxo: Fluxo;
  corpo: Record<string, unknown>;
  cabecalhos?: Record<string, string>;
};

export type AcaoPresenca = "enviar_assinatura" | "assinar" | "concluir_conferencia" | "finalizar";

type ListaMarcada = { anexoId: string; email: string; participaram: readonly string[]; faltaram: readonly string[] };
export type PedidoPresenca =
  | ({ acao: "enviar_assinatura" } & ListaMarcada)
  | ({ acao: "concluir_conferencia" } & ListaMarcada)
  | { acao: "assinar"; anexoId: string; email: string }
  | { acao: "finalizar"; anexoId: string; email: string };

/**
 * Endereço do fluxo aceito pelo portal: https no domínio de gatilhos do Power Platform. O POST leva o token do
 * Entra, então qualquer outro destino (variável trocada, erro de digitação) é recusado antes do envio.
 */
export function urlDoFluxo(valor: string | undefined): URL | null {
  const texto = valor?.trim();
  if (!texto) return null;
  try {
    const url = new URL(texto);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    if (!url.hostname.endsWith(".environment.api.powerplatform.com")) return null;
    if (!/\/triggers\/manual\/paths\/invoke$/.test(url.pathname)) return null;
    return url;
  } catch {
    return null;
  }
}

function idSharePoint(id: string, rotulo: string): number {
  if (!/^\d+$/.test(id)) throw new Error(`${rotulo} ainda não existe no SharePoint.`);
  return Number(id);
}

function emailCorporativo(email: string): string {
  const normalizado = normalizarEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizado)) throw new Error("E-mail da sessão inválido.");
  return normalizado;
}

/** Aprovar ou reprovar o cadastro: o Status já foi gravado no item de 01 - Treinamentos; o fluxo lê e avisa. */
export function chamadaAprovacaoCadastro(treinamentoId: string, emailQuemDecidiu: string): ChamadaFluxo {
  return {
    fluxo: "aprovacaoCadastro",
    corpo: { entity: { ID: idSharePoint(treinamentoId, "O cadastro") } },
    cabecalhos: { "x-ms-user-email": emailCorporativo(emailQuemDecidiu) },
  };
}

/** Depois de gravar o agendamento: o fluxo reorganiza a lista de presença e avisa quem entrou ou saiu. */
export function chamadaAtualizarAgendamento(agendamentoId: string): ChamadaFluxo {
  return { fluxo: "atualizarAgendamento", corpo: { entity: { ID: idSharePoint(agendamentoId, "O agendamento") } } };
}

/** Vídeo aula: o fluxo confere convite e prazo, registra a confirmação e atualiza a presença. */
export function chamadaConfirmacaoVideo(entrada: { email: string; agendamentoId: string; assistiu: boolean; treinamento?: string }): ChamadaFluxo {
  const titulo = entrada.treinamento?.trim();
  return {
    fluxo: "confirmacaoVideo",
    corpo: {
      email: emailCorporativo(entrada.email),
      agendamentoId: idSharePoint(entrada.agendamentoId, "O agendamento"),
      resposta: entrada.assistiu ? "Sim" : "Não",
      ...(titulo ? { treinamento: titulo } : {}),
    },
  };
}

/** Lista de presença da turma (item de Anexos - Treinamento); participaram/faltaram são IDs da Presença - Histórico. */
export function chamadaPresenca(pedido: PedidoPresenca): ChamadaFluxo {
  const base = { acao: pedido.acao, anexoId: idSharePoint(pedido.anexoId, "A lista de presença da turma"), email: emailCorporativo(pedido.email) };
  if (pedido.acao === "assinar" || pedido.acao === "finalizar") return { fluxo: "presencaTurma", corpo: base };
  const participaram = pedido.participaram.map((id) => idSharePoint(id, "A presença"));
  const faltaram = pedido.faltaram.map((id) => idSharePoint(id, "A presença"));
  if (new Set([...participaram, ...faltaram]).size !== participaram.length + faltaram.length) throw new Error("Cada pessoa entra uma única vez na lista.");
  return { fluxo: "presencaTurma", corpo: { ...base, participaram, faltaram } };
}

/** O que o portal pede aos fluxos, ainda com os IDs do portal: a fonte real monta a chamada, a demonstração simula. */
export type PedidoFluxo =
  | { fluxo: "aprovacaoCadastro"; treinamentoId: string; email: string }
  | { fluxo: "atualizarAgendamento"; agendamentoId: string }
  | { fluxo: "confirmacaoVideo"; email: string; agendamentoId: string; assistiu: boolean; treinamento?: string }
  | { fluxo: "presencaTurma"; pedido: PedidoPresenca };

export function chamadaDoPedido(pedido: PedidoFluxo): ChamadaFluxo {
  switch (pedido.fluxo) {
    case "aprovacaoCadastro": return chamadaAprovacaoCadastro(pedido.treinamentoId, pedido.email);
    case "atualizarAgendamento": return chamadaAtualizarAgendamento(pedido.agendamentoId);
    case "confirmacaoVideo": return chamadaConfirmacaoVideo(pedido);
    case "presencaTurma": return chamadaPresenca(pedido.pedido);
  }
}

/** Mensagem para a pessoa quando o fluxo não aceita a chamada (o detalhe técnico fica no registro do servidor). */
export function mensagemFalhaFluxo(fluxo: Fluxo, status: number | null): string {
  const nome = FLUXOS[fluxo].nome;
  if (status === 401 || status === 403) return `O Power Automate recusou o acesso do portal ao fluxo "${nome}". Avise a TI para conferir a permissão do aplicativo no Entra.`;
  if (status === null) return `O fluxo "${nome}" não respondeu a tempo. Tente novamente em instantes.`;
  return `Não foi possível acionar o fluxo "${nome}" (${status}). Tente novamente em instantes.`;
}
