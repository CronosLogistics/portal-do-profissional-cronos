import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  catalogoParaColaborador,
  centralAvisosTreinamento,
  detalheAvaliacao,
  detalhePresenca,
  enviarAvaliacao,
  historicoTreinamentos,
  marcarAvisosTreinamentoLidos,
  responderPresenca,
  visaoMeusTreinamentos,
} from "@/lib/treinamentos-colaborador.functions";
import type { AvaliacaoGeral, Concordancia } from "@/lib/treinamentos-types";

/** Todas as consultas do colaborador compartilham o prefixo por usuário, para invalidar tudo de uma vez. */
const chave = (userId: string, ...resto: (string | number)[]) => ["treinamentos", userId, ...resto] as const;

export const visaoMeusQuery = (userId: string) => ({
  queryKey: chave(userId, "meus"),
  queryFn: () => visaoMeusTreinamentos(),
  staleTime: 60_000,
});

export const historicoQuery = (userId: string, alvo?: { ano: number; semestre: 1 | 2 }) => ({
  queryKey: chave(userId, "historico", alvo ? `${alvo.ano}-${alvo.semestre}` : "atual"),
  queryFn: () => historicoTreinamentos({ data: alvo ?? {} }),
  staleTime: 60_000,
});

export const catalogoQuery = (userId: string) => ({
  queryKey: chave(userId, "catalogo"),
  queryFn: () => catalogoParaColaborador(),
  staleTime: 5 * 60_000,
});

export const presencaQuery = (userId: string, turmaId: string) => ({
  queryKey: chave(userId, "presenca", turmaId),
  queryFn: () => detalhePresenca({ data: { turmaId } }),
});

export const avaliacaoQuery = (userId: string, turmaId: string) => ({
  queryKey: chave(userId, "avaliacao", turmaId),
  queryFn: () => detalheAvaliacao({ data: { turmaId } }),
});

export function useVisaoMeus(userId: string | undefined) {
  return useQuery({ ...visaoMeusQuery(userId ?? ""), enabled: !!userId });
}

/** Número do selo "Meus treinamentos" no menu: respostas pendentes mais avaliações a fazer. */
export function usePendenciasTreinamento(userId: string | undefined): number {
  return useVisaoMeus(userId).data?.totalPendencias ?? 0;
}

export function useResponderPresenca(userId: string, turmaId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (resposta: "Sim" | "Nao") => responderPresenca({ data: { turmaId, resposta } }),
    onSuccess: ({ detalhe }) => {
      queryClient.setQueryData(presencaQuery(userId, turmaId).queryKey, detalhe);
      void queryClient.invalidateQueries({ queryKey: chave(userId), predicate: (q) => q.queryKey[2] !== "presenca" });
    },
  });
}

export type RespostasAvaliacao = {
  P06ConteudoRelevante: Concordancia;
  P07DominioInstrutor: Concordancia;
  P08DidaticaInstrutor: Concordancia;
  P09CargaHoraria: Concordancia;
  P11PreparadoAplicar: Concordancia;
  P12AvaliacaoGeral: AvaliacaoGeral;
  P13MaisGostou?: string;
  P14PoderiaMelhorar?: string;
  P15TemasFuturos?: string;
};

export function useEnviarAvaliacao(userId: string, turmaId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (respostas: RespostasAvaliacao) => enviarAvaliacao({ data: { turmaId, ...respostas } }),
    onSuccess: (detalhe) => {
      queryClient.setQueryData(avaliacaoQuery(userId, turmaId).queryKey, detalhe);
      void queryClient.invalidateQueries({ queryKey: chave(userId), predicate: (q) => q.queryKey[2] !== "avaliacao" });
    },
  });
}

export const avisosQuery = (userId: string) => ({
  queryKey: chave(userId, "avisos"),
  queryFn: () => centralAvisosTreinamento(),
  staleTime: 30_000,
});

export function useCentralAvisos(userId: string | undefined) {
  return useQuery({ ...avisosQuery(userId ?? ""), enabled: !!userId });
}

/** Número de avisos de Treinamentos ainda não lidos, para a aba "Avisos". */
export function useAvisosNaoLidosTreinamento(userId: string | undefined): number {
  return useCentralAvisos(userId).data?.naoLidos ?? 0;
}

export function useMarcarAvisosLidos(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[] | "todos") => marcarAvisosTreinamentoLidos({ data: { ids } }),
    onSuccess: (central) => queryClient.setQueryData(avisosQuery(userId).queryKey, central),
  });
}