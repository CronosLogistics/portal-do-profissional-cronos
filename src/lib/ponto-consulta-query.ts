import { queryOptions } from "@tanstack/react-query";
import { listarEscopoConsultaPonto } from "@/lib/ponto-consulta.functions";
import { consultarMeuPonto } from "@/lib/ponto-proprio.functions";

export const escopoPontoQuery = queryOptions({
  queryKey: ["ponto-escopo-consulta"],
  queryFn: () => listarEscopoConsultaPonto(),
  staleTime: 60_000,
});

export function meuPontoQuery(data?: string) {
  return queryOptions({
    queryKey: ["ponto-proprio", data ?? "hoje"],
    queryFn: () => consultarMeuPonto({ data: data ? { data } : {} }),
    staleTime: 30_000,
  });
}
