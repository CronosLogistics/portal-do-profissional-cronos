import { createFileRoute } from "@tanstack/react-router";

import { ConfirmarPresenca } from "@/components/treinamentos/ConfirmarPresenca";

export const Route = createFileRoute("/_authenticated/treinamentos/video/$turmaId")({
  component: function VideoRota() {
    const { turmaId } = Route.useParams();
    return <ConfirmarPresenca turmaId={turmaId} />;
  },
});
