import { createFileRoute, redirect } from "@tanstack/react-router";

import { RelatorioPresenca } from "@/components/treinamentos/RelatorioPresenca";
import { currentUserQuery } from "@/hooks/useAuth";
import { treinamentosPerfilQuery } from "@/hooks/useTreinamentosPerfil";
import { escopoRelatorios } from "@/lib/treinamentos.rules";

export const Route = createFileRoute("/_authenticated/treinamentos/gerenciar/relatorios")({
  beforeLoad: async ({ context }) => {
    const me = await context.queryClient.ensureQueryData(currentUserQuery);
    if (!me) throw redirect({ to: "/auth" });
    const perfil = await context.queryClient.ensureQueryData(treinamentosPerfilQuery(me.id));
    // A GP lê o relatório na própria seção; quem não é responsável nem admin não tem relatório.
    if (perfil.gestaoPessoas) throw redirect({ to: "/treinamentos/gestao/relatorios" });
    if (escopoRelatorios(perfil) === null) throw redirect({ to: "/treinamentos/gerenciar" });
  },
  component: RelatorioPresenca,
});
