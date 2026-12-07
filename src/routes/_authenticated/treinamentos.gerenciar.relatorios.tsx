import { createFileRoute, redirect } from "@tanstack/react-router";

import { currentUserQuery } from "@/hooks/useAuth";
import { treinamentosPerfilQuery } from "@/hooks/useTreinamentosPerfil";

/** Rota legada: a aba Relatórios saiu de Gerenciar; GP continua em Gestão de Pessoas. */
export const Route = createFileRoute("/_authenticated/treinamentos/gerenciar/relatorios")({
  beforeLoad: async ({ context }) => {
    const me = await context.queryClient.ensureQueryData(currentUserQuery);
    if (!me) throw redirect({ to: "/auth" });
    const perfil = await context.queryClient.ensureQueryData(treinamentosPerfilQuery(me.id));
    throw redirect({ to: perfil.gestaoPessoas ? "/treinamentos/gestao/relatorios" : "/treinamentos/gerenciar" });
  },
});
