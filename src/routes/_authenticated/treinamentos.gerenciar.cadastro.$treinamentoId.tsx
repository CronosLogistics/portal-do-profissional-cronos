import { createFileRoute } from "@tanstack/react-router";

import { CadastroEnviado } from "@/components/treinamentos/CadastrarTreinamento";

export const Route = createFileRoute("/_authenticated/treinamentos/gerenciar/cadastro/$treinamentoId")({
  component: function CadastroRota() {
    const { treinamentoId } = Route.useParams();
    return <CadastroEnviado treinamentoId={treinamentoId} />;
  },
});
