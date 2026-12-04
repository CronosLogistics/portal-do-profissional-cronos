import { keepPreviousData, useMutation, useQueryClient } from "@tanstack/react-query";

import {
  aprovarAgendamentoGp,
  decidirCadastroGp,
  devolverAgendamentoGp,
  finalizarTreinamentoGp,
  lembrarResponsavelGp,
  painelGestao,
  relatorioPresenca,
} from "@/lib/treinamentos-gestao.functions";
import type { FiltrosRelatorio } from "@/lib/treinamentos-relatorios.rules";

/** Mesmo prefixo por usuário dos demais hooks de Treinamentos: uma invalidação atualiza painel, listas e relatórios. */
const chave = (userId: string, ...resto: (string | number)[]) => ["treinamentos", userId, "gestao", ...resto] as const;

export const painelGestaoQuery = (userId: string) => ({
  queryKey: chave(userId, "painel"),
  queryFn: () => painelGestao(),
  staleTime: 15_000,
});

export const relatorioPresencaQuery = (userId: string, filtros: Partial<FiltrosRelatorio>) => ({
  queryKey: chave(userId, "relatorio", filtros.periodo ?? "", filtros.departamento ?? "", filtros.treinamentoId ?? "", filtros.classificacao ?? ""),
  queryFn: () => relatorioPresenca({ data: filtros }),
  placeholderData: keepPreviousData,
  staleTime: 15_000,
});

function useInvalidarTudo(userId: string) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ["treinamentos", userId] });
}

export function useDecidirCadastro(userId: string) {
  const invalidar = useInvalidarTudo(userId);
  return useMutation({
    mutationFn: (entrada: { treinamentoId: string; decisao: "aprovar" | "reprovar"; motivo?: string }) => decidirCadastroGp({ data: entrada }),
    onSuccess: () => void invalidar(),
  });
}

export function useAprovarAgendamento(userId: string) {
  const invalidar = useInvalidarTudo(userId);
  return useMutation({
    mutationFn: (agendamentoId: string) => aprovarAgendamentoGp({ data: { agendamentoId } }),
    onSuccess: () => void invalidar(),
  });
}

export function useDevolverAgendamento(userId: string) {
  const invalidar = useInvalidarTudo(userId);
  return useMutation({
    mutationFn: (entrada: { agendamentoId: string; motivo: string }) => devolverAgendamentoGp({ data: entrada }),
    onSuccess: () => void invalidar(),
  });
}

export function useFinalizarTreinamento(userId: string) {
  const invalidar = useInvalidarTudo(userId);
  return useMutation({
    mutationFn: (entrada: { turmaId: string; direto?: boolean }) => finalizarTreinamentoGp({ data: entrada }),
    onSuccess: () => void invalidar(),
  });
}

export function useLembrarResponsavel(userId: string) {
  const invalidar = useInvalidarTudo(userId);
  return useMutation({
    mutationFn: (turmaId: string) => lembrarResponsavelGp({ data: { turmaId } }),
    onSuccess: () => void invalidar(),
  });
}
