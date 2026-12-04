import { createFileRoute } from "@tanstack/react-router";

import { AgendarTurmas } from "@/components/treinamentos/AgendarTurmas";

export const Route = createFileRoute("/_authenticated/treinamentos/gerenciar/agendar")({
  validateSearch: (busca: Record<string, unknown>): { treinamento?: string } =>
    typeof busca["treinamento"] === "string" && busca["treinamento"] ? { treinamento: busca["treinamento"].slice(0, 80) } : {},
  component: function AgendarRota() {
    const { treinamento } = Route.useSearch();
    return <AgendarTurmas {...(treinamento ? { treinamentoInicial: treinamento } : {})} />;
  },
});
