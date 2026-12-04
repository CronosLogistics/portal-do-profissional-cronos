import { createFileRoute } from "@tanstack/react-router";

import { AgendarTurmas } from "@/components/treinamentos/AgendarTurmas";

export const Route = createFileRoute("/_authenticated/treinamentos/gerenciar/agendamento/$agendamentoId")({
  component: function AgendamentoRota() {
    const { agendamentoId } = Route.useParams();
    return <AgendarTurmas agendamentoId={agendamentoId} />;
  },
});
