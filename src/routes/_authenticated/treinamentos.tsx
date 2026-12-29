import { createFileRoute, Outlet } from "@tanstack/react-router";

import { AvisoDemonstracao } from "@/components/treinamentos/AvisoDemonstracao";

export const Route = createFileRoute("/_authenticated/treinamentos")({
  head: () => ({
    meta: [
      { title: "Treinamentos | Portal do Profissional Cronos" },
      { name: "description", content: "Treinamentos, presença, histórico, pontos e catálogo da Cronos Logistics." },
      { property: "og:title", content: "Treinamentos | Portal do Profissional Cronos" },
      { property: "og:description", content: "Treinamentos, presença, histórico, pontos e catálogo da Cronos Logistics." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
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
