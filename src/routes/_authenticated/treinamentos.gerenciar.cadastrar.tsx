import { createFileRoute, redirect } from "@tanstack/react-router";

import { CadastrarTreinamento } from "@/components/treinamentos/CadastrarTreinamento";
import { currentUserQuery } from "@/hooks/useAuth";
import { treinamentosPerfilQuery } from "@/hooks/useTreinamentosPerfil";
import { podeCadastrarEAgendar } from "@/lib/treinamentos.rules";

export const Route = createFileRoute("/_authenticated/treinamentos/gerenciar/cadastrar")({
  beforeLoad: async ({ context }) => {
    const me = await context.queryClient.ensureQueryData(currentUserQuery);
    if (!me) throw redirect({ to: "/auth" });
    const perfil = await context.queryClient.ensureQueryData(treinamentosPerfilQuery(me.id));
    if (!podeCadastrarEAgendar(perfil)) throw redirect({ to: "/treinamentos/gerenciar" });
  },
  component: CadastrarTreinamento,
});
