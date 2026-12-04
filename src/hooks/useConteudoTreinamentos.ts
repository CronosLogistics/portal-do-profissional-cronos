import { useQuery } from "@tanstack/react-query";

import { CONTEUDO_PADRAO, carregarTreinamentos, resolverImagens } from "@/lib/treinamentos-client";

/** Conteúdo editável da página (links, certificados, pontuação e etapas) e as imagens resolvidas. */
export function useConteudoTreinamentos() {
  const { data: conteudo = CONTEUDO_PADRAO } = useQuery({ queryKey: ["treinamentos-conteudo"], queryFn: carregarTreinamentos });
  const refs = conteudo.etapas.map((etapa) => etapa.image).filter(Boolean);
  const { data: imagens = {} } = useQuery({
    queryKey: ["treinamentos-imagens", refs],
    queryFn: () => resolverImagens(refs),
    staleTime: 30 * 60 * 1000,
  });
  return { conteudo, imagens };
}
