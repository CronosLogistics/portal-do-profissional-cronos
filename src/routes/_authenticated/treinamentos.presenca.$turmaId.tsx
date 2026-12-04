import { createFileRoute } from "@tanstack/react-router";

import { ConfirmarPresenca } from "@/components/treinamentos/ConfirmarPresenca";

export const Route = createFileRoute("/_authenticated/treinamentos/presenca/$turmaId")({
  component: function PresencaRota() {
    const { turmaId } = Route.useParams();
    return <ConfirmarPresenca turmaId={turmaId} />;
  },
});
