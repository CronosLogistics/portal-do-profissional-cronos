import { createFileRoute } from "@tanstack/react-router";

import { PainelGestao } from "@/components/treinamentos/PainelGestao";

export const Route = createFileRoute("/_authenticated/treinamentos/gestao/")({
  component: PainelGestao,
});
