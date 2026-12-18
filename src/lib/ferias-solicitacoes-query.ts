import { queryOptions } from "@tanstack/react-query";
import { acessoSaldosFerias, acompanhamentoSolicitacoesAdmin, minhasSolicitacoesFerias, pendenciasAprovacaoFerias } from "./ferias-solicitacoes.functions";

export const minhasSolicitacoesQuery = queryOptions({ queryKey: ["ferias-minhas-solicitacoes"], queryFn: () => minhasSolicitacoesFerias(), staleTime: 30_000 });
export const pendenciasFeriasQuery = queryOptions({ queryKey: ["ferias-pendencias-gestor"], queryFn: () => pendenciasAprovacaoFerias(), staleTime: 30_000 });
export const acompanhamentoFeriasQuery = queryOptions({ queryKey: ["ferias-acompanhamento"], queryFn: () => acompanhamentoSolicitacoesAdmin(), staleTime: 30_000 });
export const acessoSaldosFeriasQuery = queryOptions({ queryKey: ["ferias-acesso-saldos"], queryFn: () => acessoSaldosFerias(), staleTime: 60_000 });

/** Chaves afetadas por qualquer mudança em uma solicitação. */
export const chavesSolicitacoesFerias = [
  minhasSolicitacoesQuery.queryKey,
  pendenciasFeriasQuery.queryKey,
  acompanhamentoFeriasQuery.queryKey,
] as const;
