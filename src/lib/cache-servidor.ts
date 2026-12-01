export function cacheCompartilhado<T>(ttlMs: number, carregar: () => Promise<T>, guardar: (valor: T) => boolean = () => true) {
  let valor: { dados: T; em: number } | null = null;
  let andamento: Promise<T> | null = null;
  return (): Promise<T> => {
    if (valor && Date.now() - valor.em < ttlMs) return Promise.resolve(valor.dados);
    andamento ??= carregar()
      .then((dados) => {
        if (guardar(dados)) valor = { dados, em: Date.now() };
        return dados;
      })
      .finally(() => { andamento = null; });
    return andamento;
  };
}
