/** Decisão de UI/loader: o escopo dos liderados só carrega com a permissão. */
export function deveCarregarEscopoPontoLiderados(podeConsultarLiderados: boolean): boolean {
  return podeConsultarLiderados === true;
}
