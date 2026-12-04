import { createFileRoute } from "@tanstack/react-router";

import { AvaliacaoColaborador } from "@/components/treinamentos/AvaliacaoColaborador";

export const Route = createFileRoute("/_authenticated/treinamentos/avaliacao/$turmaId")({
  component: function AvaliacaoRota() {
    const { turmaId } = Route.useParams();
    return <AvaliacaoColaborador turmaId={turmaId} />;
  },
});
