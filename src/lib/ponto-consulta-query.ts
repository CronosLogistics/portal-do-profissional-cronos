import { queryOptions } from "@tanstack/react-query";
import { listarEscopoConsultaPonto } from "@/lib/ponto-consulta.functions";

export const escopoPontoQuery = queryOptions({
  queryKey: ["ponto-escopo-consulta"],
  queryFn: () => listarEscopoConsultaPonto(),
  staleTime: 60_000,
});
