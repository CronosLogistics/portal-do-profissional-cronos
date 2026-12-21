/**
 * Guarda só o resultado concluído. Nunca a promessa em andamento: no servidor, uma promessa pertence
 * à requisição que a criou e não resolve para as outras, então cada requisição faz a própria leitura.
 */
export function cacheCompartilhado<T>(ttlMs: number, carregar: () => Promise<T>, guardar: (valor: T) => boolean = () => true) {
  let valor: { dados: T; em: number } | null = null;
  return async (): Promise<T> => {
    if (valor && Date.now() - valor.em < ttlMs) return valor.dados;
    const dados = await carregar();
    if (guardar(dados)) valor = { dados, em: Date.now() };
    return dados;
  };
}
