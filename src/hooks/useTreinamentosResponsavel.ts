import { useMutation, useQueryClient } from "@tanstack/react-query";

import {
  buscarProfissionais,
  cadastrarTreinamento,
  dadosFormularioAgendamento,
  detalheCadastro,
  detalheLista,
  enviarListaParaGp,
  enviarListaResponsavel,
  salvarAgendamento,
  visaoResponsavel,
} from "@/lib/treinamentos-responsavel.functions";
import type { FormularioAgendamento, FormularioCadastro } from "@/lib/treinamentos-cadastro.rules";

/** Mesmo prefixo por usuário das consultas do colaborador: uma invalidação atualiza menu, pendências e listas. */
const chave = (userId: string, ...resto: (string | number)[]) => ["treinamentos", userId, "responsavel", ...resto] as const;

export const visaoResponsavelQuery = (userId: string) => ({
  queryKey: chave(userId, "visao"),
  queryFn: () => visaoResponsavel(),
  staleTime: 30_000,
});

export const listaQuery = (userId: string, turmaId: string) => ({
  queryKey: chave(userId, "lista", turmaId),
  queryFn: () => detalheLista({ data: { turmaId } }),
});

export const cadastroQuery = (userId: string, treinamentoId: string) => ({
  queryKey: chave(userId, "cadastro", treinamentoId),
  queryFn: () => detalheCadastro({ data: { treinamentoId } }),
});

export const formularioAgendamentoQuery = (userId: string, agendamentoId?: string) => ({
  queryKey: chave(userId, "agendamento", agendamentoId ?? "novo"),
  queryFn: () => dadosFormularioAgendamento({ data: agendamentoId ? { agendamentoId } : {} }),
});

export const buscaProfissionaisQuery = (userId: string, termo: string, excluir: readonly string[]) => ({
  queryKey: chave(userId, "pessoas", termo, excluir.join(",")),
  queryFn: () => buscarProfissionais({ data: { termo, excluir: [...excluir] } }),
  staleTime: 60_000,
});

function useInvalidarTudo(userId: string) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ["treinamentos", userId] });
}

export function useCadastrarTreinamento(userId: string) {
  const invalidar = useInvalidarTudo(userId);
  return useMutation({
    mutationFn: (formulario: FormularioCadastro) => cadastrarTreinamento({ data: formulario }),
    onSuccess: (resultado) => {
      if (resultado.ok) void invalidar();
    },
  });
}

export function useSalvarAgendamento(userId: string) {
  const invalidar = useInvalidarTudo(userId);
  return useMutation({
    mutationFn: (entrada: { agendamentoId?: string; formulario: FormularioAgendamento }) =>
      salvarAgendamento({ data: { ...(entrada.agendamentoId ? { agendamentoId: entrada.agendamentoId } : {}), formulario: entrada.formulario } }),
    onSuccess: (resultado) => {
      if (resultado.ok) void invalidar();
    },
  });
}

/** Presencial e Teams: "Enviar lista para assinatura" ou "Concluir conferência" (fluxo de presença). */
export function useEnviarListaResponsavel(userId: string, turmaId: string) {
  const queryClient = useQueryClient();
  const invalidar = useInvalidarTudo(userId);
  return useMutation({
    mutationFn: (entrada: { marcados: string[]; observacao: string }) => enviarListaResponsavel({ data: { turmaId, ...entrada } }),
    onSuccess: ({ lista }) => {
      queryClient.setQueryData(listaQuery(userId, turmaId).queryKey, lista);
      void invalidar();
    },
  });
}

export function useEnviarLista(userId: string, turmaId: string) {
  const queryClient = useQueryClient();
  const invalidar = useInvalidarTudo(userId);
  return useMutation({
    mutationFn: (observacao: string) => enviarListaParaGp({ data: { turmaId, observacao } }),
    onSuccess: (detalhe) => {
      queryClient.setQueryData(listaQuery(userId, turmaId).queryKey, detalhe);
      void invalidar();
    },
  });
}
