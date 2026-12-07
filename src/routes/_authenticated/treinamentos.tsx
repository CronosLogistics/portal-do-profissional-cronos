import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { currentUserQuery } from "@/hooks/useAuth";

import { AvisoDemonstracao } from "@/components/treinamentos/AvisoDemonstracao";

export const Route = createFileRoute("/_authenticated/treinamentos")({
  beforeLoad: async ({ context }) => {
    const me = await context.queryClient.ensureQueryData(currentUserQuery);
    if (!me?.isAdmin) throw redirect({ to: "/" });
  },
  head: () => ({
    meta: [
      { title: "Treinamentos | Portal do Profissional Cronos" },
      { name: "description", content: "Treinamentos, presença, histórico, pontos e catálogo da Cronos Logistics." },
    ],
  }),
  component: TreinamentosLayout,
});

/** Casca do módulo. O menu lateral e o título vêm do PortalShell; cada seção desenha o próprio cabeçalho e abas. */
function TreinamentosLayout() {
  return (
    <div className="space-y-6">
      <AvisoDemonstracao />
      <Outlet />
    </div>
  );
}
