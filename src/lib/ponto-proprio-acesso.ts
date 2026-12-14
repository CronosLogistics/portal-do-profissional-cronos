const NIVEIS_LIDERANCA_PONTO = new Set(["lider", "coordenador", "supervisor"]);

/** Cargo de liderança no departamento sincronizado. Perfil de sistema não conta. */
export function temCargoLiderancaPonto(
  vinculos: readonly {
    nivel: string | null;
    ativo: boolean;
    departamentoId: string | null;
    sistema: boolean;
  }[],
): boolean {
  return vinculos.some(
    (vinculo) =>
      vinculo.ativo &&
      !vinculo.sistema &&
      !!vinculo.departamentoId &&
      !!vinculo.nivel &&
      NIVEIS_LIDERANCA_PONTO.has(vinculo.nivel),
  );
}

/** A seção de liderados só aparece com permissão e cargo de liderança. */
export function deveCarregarEscopoPontoLiderados(
  podeConsultarLiderados: boolean,
  temCargoLideranca = false,
): boolean {
  return podeConsultarLiderados === true && temCargoLideranca === true;
}
