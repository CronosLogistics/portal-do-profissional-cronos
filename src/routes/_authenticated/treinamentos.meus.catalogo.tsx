import { createFileRoute } from "@tanstack/react-router";

import { CatalogoTreinamentos } from "@/components/treinamentos/CatalogoTreinamentos";

export const Route = createFileRoute("/_authenticated/treinamentos/meus/catalogo")({
  component: () => <CatalogoTreinamentos contexto="meus" />,
});
