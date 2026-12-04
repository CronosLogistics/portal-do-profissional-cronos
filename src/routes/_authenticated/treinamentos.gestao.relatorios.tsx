import { createFileRoute } from "@tanstack/react-router";

import { RelatorioPresenca } from "@/components/treinamentos/RelatorioPresenca";

export const Route = createFileRoute("/_authenticated/treinamentos/gestao/relatorios")({
  component: RelatorioPresenca,
});
