/** Regras puras do fluxo de aprovação de férias pela liderança direta (sem acesso a banco ou rede). */
import { DESTINATARIOS_FERIAS, formatarDataBr } from "./saldo-ferias.rules";

export const STATUS_SOLICITACAO = ["pendente_gestor", "aprovada_gestor", "recusada_gestor", "cancelada"] as const;
export type StatusSolicitacao = (typeof STATUS_SOLICITACAO)[number];

export const ROTULO_STATUS: Record<StatusSolicitacao, string> = {
  pendente_gestor: "Aguardando o gestor",
  aprovada_gestor: "Aprovada pelo gestor",
  recusada_gestor: "Recusada pelo gestor",
  cancelada: "Cancelada",
};

export const MOTIVO_RECUSA_MIN = 3;
export const MOTIVO_RECUSA_MAX = 1000;

/** Solicitação como a tela do próprio colaborador a vê. */
export type MinhaSolicitacaoFerias = {
  id: string;
  periodoId: string;
  anoDireito: number;
  inicio: string;
  termino: string;
  dias: number;
  abono: boolean;
  observacoes: string | null;
  status: StatusSolicitacao;
  gestorNome: string | null;
  motivoRecusa: string | null;
  criadaEm: string;
  respondidaEm: string | null;
};

/** Solicitação aguardando decisão do gestor (visão do gestor). */
export type PendenciaFerias = {
  id: string;
  colaboradorNome: string;
  inicio: string;
  termino: string;
  dias: number;
  abono: boolean;
  observacoes: string | null;
  criadaEm: string;
  diasEspera: number;
};

/** Linha do acompanhamento da Gestão de Pessoas e administradores. */
export type AcompanhamentoFerias = {
  id: string;
  colaborador: string;
  setor: string | null;
  gestor: string | null;
  inicio: string;
  termino: string;
  dias: number;
  criadaEm: string;
  respondidaEm: string | null;
  status: StatusSolicitacao;
  diasEspera: number;
};

/** Cargos de liderança no departamento: têm autonomia e pedem férias direto à Gestão de Pessoas. */
export const NIVEIS_SOLICITACAO_DIRETA = ["lider", "coordenador", "supervisor"] as const;

export type VinculoNivel = { nivel: string | null; ativo: boolean; sistema: boolean; departamentoId: string | null };

/** Líder, coordenador ou supervisor ativo no departamento sincronizado (perfil de sistema não conta). */
export function solicitaFeriasDiretoGP(vinculos: readonly VinculoNivel[]): boolean {
  return vinculos.some((v) => v.ativo && !v.sistema && !!v.departamentoId && !!v.nivel && (NIVEIS_SOLICITACAO_DIRETA as readonly string[]).includes(v.nivel));
}

const diaBrasil = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

/** Dias corridos (data civil de Brasília) entre o pedido e a resposta, ou até hoje enquanto pendente. */
export function diasDeEspera(criadaEm: string, respondidaEm: string | null, agora: Date = new Date()): number {
  const inicio = Date.parse(`${diaBrasil(criadaEm)}T00:00:00Z`);
  const fim = Date.parse(`${respondidaEm ? diaBrasil(respondidaEm) : diaBrasil(agora.toISOString())}T00:00:00Z`);
  if (!Number.isFinite(inicio) || !Number.isFinite(fim)) return 0;
  return Math.max(0, Math.round((fim - inicio) / 86_400_000));
}

const plural = (n: number) => `${n} ${n === 1 ? "dia" : "dias"}`;

/** Texto exibido na coluna "Tempo de espera". */
export function textoEspera(status: StatusSolicitacao, dias: number): string {
  if (status === "pendente_gestor") return dias === 0 ? "Pendente desde hoje" : `Pendente há ${plural(dias)}`;
  if (status === "cancelada") return "-";
  return dias === 0 ? "Respondida no mesmo dia" : `Respondida em ${plural(dias)}`;
}

export const LIMITE_ESPERA_ATENCAO = 2;
export const LIMITE_ESPERA_CRITICO = 3;

/** Destaque do tempo de espera: só pedidos ainda sem resposta do gestor ganham alerta (amarelo ≥2 dias, vermelho >3). */
export function nivelEspera(status: StatusSolicitacao, dias: number): "normal" | "atencao" | "critico" {
  if (status !== "pendente_gestor") return "normal";
  if (dias > LIMITE_ESPERA_CRITICO) return "critico";
  if (dias >= LIMITE_ESPERA_ATENCAO) return "atencao";
  return "normal";
}

export const motivoRecusaValido = (motivo: string) => {
  const m = motivo.trim();
  return m.length >= MOTIVO_RECUSA_MIN && m.length <= MOTIVO_RECUSA_MAX;
};

export type DadosAprovacaoFerias = {
  colaborador: string;
  departamento: string | null;
  gestor: string;
  anoDireito: number;
  inicio: string;
  termino: string;
  dias: number;
  abono: boolean;
  observacoes: string | null;
};

/** E-mail para Gestão de Pessoas e Rayane informando que o gestor direto aprovou o pedido. */
export function emailAprovacaoGestor(d: DadosAprovacaoFerias): { para: string; assunto: string; corpo: string; mailto: string } {
  const extras = [
    d.abono ? "Abono pecuniário: Sim (venda de 1/3 das férias)" : null,
    d.observacoes?.trim() ? `Observações do colaborador: ${d.observacoes.trim()}` : null,
  ].filter((l): l is string => !!l);
  const assunto = `Férias aprovadas pelo gestor – ${d.colaborador}`;
  const corpo = [
    "Olá!",
    "",
    `Informo que eu, ${d.gestor}, gestor(a) direto(a), aprovei formalmente o pedido de férias abaixo e encaminho para o agendamento pela Gestão de Pessoas.`,
    "",
    "Dados do profissional",
    "",
    `Nome: ${d.colaborador}`,
    "",
    `Departamento: ${d.departamento ?? "-"}`,
    "",
    `Gestor direto: ${d.gestor}`,
    "",
    "Dados da solicitação",
    "",
    `Período aquisitivo: ${d.anoDireito}`,
    "",
    `Data de início: ${formatarDataBr(d.inicio)}`,
    "",
    `Data de término: ${formatarDataBr(d.termino)}`,
    "",
    `Quantidade de dias: ${d.dias}`,
    "",
    ...extras.flatMap((l) => [l, ""]),
    "Aguardo a confirmação do agendamento.",
    "",
    "Atenciosamente,",
    d.gestor,
  ].join("\n");
  const para = DESTINATARIOS_FERIAS.join(";");
  const mailto = `mailto:${para}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
  return { para, assunto, corpo, mailto };
}
