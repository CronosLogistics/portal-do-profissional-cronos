import { useQuery, type QueryClient } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";

import { currentUserQuery } from "@/hooks/useAuth";
import { acessoTreinamentosAtual, perfilTreinamentoAtual } from "@/lib/treinamentos.functions";
import { podeAcessarSecao, type SecaoTreinamentoId } from "@/lib/treinamentos-navegacao";

export const treinamentosPerfilQuery = (userId: string) => ({
  queryKey: ["treinamentos-perfil", userId] as const,
  queryFn: () => perfilTreinamentoAtual(),
  staleTime: 5 * 60_000,
});

export const treinamentosAcessoQuery = (userId: string) => ({
  queryKey: ["treinamentos-acesso", userId] as const,
  queryFn: () => acessoTreinamentosAtual(),
  staleTime: 5 * 60_000,
});

export function useAcessoTreinamentos(userId: string | undefined) {
  return useQuery({ ...treinamentosAcessoQuery(userId ?? ""), enabled: !!userId });
}

export function usePerfilTreinamento(userId: string | undefined) {
  return useQuery({ ...treinamentosPerfilQuery(userId ?? ""), enabled: !!userId });
}

/** Guarda de rota: quem não tem a seção volta para "Meus treinamentos". Reaproveita o perfil em cache. */
export function guardaSecaoTreinamento(secao: SecaoTreinamentoId) {
  return async ({ context }: { context: { queryClient: QueryClient } }) => {
    const me = await context.queryClient.ensureQueryData(currentUserQuery);
    if (!me) throw redirect({ to: "/auth" });
    const perfil = await context.queryClient.ensureQueryData(treinamentosPerfilQuery(me.id));
    if (!podeAcessarSecao(secao, perfil)) throw redirect({ to: "/treinamentos/meus" });
  };
}
