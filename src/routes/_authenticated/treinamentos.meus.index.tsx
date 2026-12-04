import { createFileRoute } from "@tanstack/react-router";

import { DiplomasEGamificacao } from "@/components/treinamentos/DiplomasEGamificacao";
import { PendenciasEAgenda } from "@/components/treinamentos/PendenciasEAgenda";

export const Route = createFileRoute("/_authenticated/treinamentos/meus/")({
  component: () => (
    <div className="space-y-10">
      <PendenciasEAgenda />
      <DiplomasEGamificacao />
    </div>
  ),
});
