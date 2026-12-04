import { createFileRoute } from "@tanstack/react-router";

import { AvisosTreinamento } from "@/components/treinamentos/AvisosTreinamento";

export const Route = createFileRoute("/_authenticated/treinamentos/meus/avisos")({
  component: AvisosTreinamento,
});
