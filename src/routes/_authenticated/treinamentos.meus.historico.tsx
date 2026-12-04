import { createFileRoute } from "@tanstack/react-router";

import { HistoricoPontos } from "@/components/treinamentos/HistoricoPontos";

export const Route = createFileRoute("/_authenticated/treinamentos/meus/historico")({
  component: HistoricoPontos,
});
