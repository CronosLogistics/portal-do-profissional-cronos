import { createFileRoute, redirect } from "@tanstack/react-router";

import { RelatorioPresenca } from "@/components/treinamentos/RelatorioPresenca";
import { currentUserQuery } from "@/hooks/useAuth";
import { treinamentosPerfilQuery } from "@/hooks/useTreinamentosPerfil";
import { podeVerRelatoriosTreinamento } from "@/lib/treinamentos-navegacao";

export const Route = createFileRoute("/_authenticated/treinamentos/gestao/relatorios")({
  beforeLoad: async ({ context }) => {
    const me = await context.queryClient.ensureQueryData(currentUserQuery);
    if (!me) throw redirect({ to: "/auth" });
    const perfil = await context.queryClient.ensureQueryData(treinamentosPerfilQuery(me.id));
    if (!podeVerRelatoriosTreinamento(perfil)) throw redirect({ to: "/treinamentos/gestao" });
  },
  component: RelatorioPresenca,
});
