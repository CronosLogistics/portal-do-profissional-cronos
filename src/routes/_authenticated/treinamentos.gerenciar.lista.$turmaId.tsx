import { createFileRoute } from "@tanstack/react-router";

import { ListaParticipantes } from "@/components/treinamentos/ListaParticipantes";

export const Route = createFileRoute("/_authenticated/treinamentos/gerenciar/lista/$turmaId")({
  component: function ListaRota() {
    const { turmaId } = Route.useParams();
    return <ListaParticipantes turmaId={turmaId} />;
  },
});
