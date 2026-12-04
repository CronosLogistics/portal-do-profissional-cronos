import { createFileRoute } from "@tanstack/react-router";

import { ResponsavelTreinamentos } from "@/components/treinamentos/ResponsavelTreinamentos";

export const Route = createFileRoute("/_authenticated/treinamentos/gerenciar/")({
  component: ResponsavelTreinamentos,
});
