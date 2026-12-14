import {
  tempoRestanteAteSaida,
  type ResultadoMeuPonto,
  type SituacaoMeuPonto,
} from "@/lib/ponto-proprio.rules";

export const ROTULO_SITUACAO_MEU_PONTO: Record<SituacaoMeuPonto, string> = {
  inelegivel: "Você não participa do controle de ponto",
  sem_batidas: "Sem batidas",
  nao_iniciado: "Expediente ainda não iniciado",
  em_andamento: "Expediente em andamento",
  em_intervalo: "Em intervalo",
  encerrado: "Expediente encerrado",
  saida_registrada: "Saída registrada",
  inconsistente: "Dados incompletos ou inconsistentes",
  erro: "Erro temporário na integração",
};

export const ROTULO_TIPO_MEU_PONTO: Record<string, string> = {
  entrada: "Entrada",
  retorno: "Retorno",
  saida_intervalo: "Saída para intervalo",
  saida_final: "Saída",
  saida_registrada: "Saída",
  aberto: "Em aberto",
  ignorada: "Não contabilizada",
  inconsistente: "Inconsistente",
};

export function formatarHoraMeuPonto(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "—";
  return d.toLocaleTimeString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatarDuracaoMeuPonto(ms: number | null): string {
  if (ms == null || !Number.isFinite(ms)) return "—";
  const totalMin = Math.floor(Math.max(0, ms) / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}h ${String(m).padStart(2, "0")}min`;
}

export function rotuloStatusMeuPonto(status: string | null): string {
  if (!status) return "—";
  const mapa: Record<string, string> = {
    APPROVED: "Aprovado",
    PENDING: "Pendente",
    REJECTED: "Rejeitado",
    REPROVED: "Reprovado",
    CANCELLED: "Cancelado",
  };
  return mapa[status] ?? status;
}

export function expedienteEncerradoMeuPonto(situacao: SituacaoMeuPonto): boolean {
  return situacao === "encerrado" || situacao === "saida_registrada";
}

export function tempoRestanteExibidoMeuPonto(
  resultado: Pick<
    ResultadoMeuPonto,
    "situacao" | "previstoSaidaIso" | "previsaoDisponivel" | "tempoRestanteMs"
  >,
  agoraMs: number,
): number | null {
  if (expedienteEncerradoMeuPonto(resultado.situacao)) return 0;
  if (resultado.situacao === "em_intervalo") return resultado.tempoRestanteMs;
  if (!resultado.previsaoDisponivel || !resultado.previstoSaidaIso) return null;
  const previsto = Date.parse(resultado.previstoSaidaIso);
  if (!Number.isFinite(previsto)) return null;
  return tempoRestanteAteSaida(previsto, agoraMs, false);
}

export function horasTrabalhadasAoVivoMeuPonto(
  resultado: Pick<ResultadoMeuPonto, "situacao" | "horasTrabalhadasMs" | "horasParciais">,
  consultadoEmMs: number,
  agoraMs: number,
): number | null {
  if (resultado.horasTrabalhadasMs == null) return null;
  if (resultado.situacao === "em_andamento" && resultado.horasParciais && consultadoEmMs > 0) {
    return resultado.horasTrabalhadasMs + Math.max(0, agoraMs - consultadoEmMs);
  }
  return resultado.horasTrabalhadasMs;
}

export function percentualJornadaMeuPonto(
  horasMs: number | null,
  jornadaMs: number | null,
  encerrado: boolean,
): number {
  if (encerrado) return 100;
  if (horasMs == null || jornadaMs == null || jornadaMs <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((horasMs / jornadaMs) * 100)));
}

export function temBatidaPendenteOuAjuste(
  batidas: readonly { status: string | null; ajuste: boolean | null }[],
): boolean {
  return batidas.some(
    (batida) => (batida.status ?? "").trim().toUpperCase() === "PENDING" || batida.ajuste === true,
  );
}

export function tomSituacaoMeuPonto(
  situacao: SituacaoMeuPonto,
): "andamento" | "intervalo" | "encerrado" | "neutro" {
  if (situacao === "em_andamento") return "andamento";
  if (situacao === "em_intervalo") return "intervalo";
  if (expedienteEncerradoMeuPonto(situacao)) return "encerrado";
  return "neutro";
}
