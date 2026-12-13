import type { Permissao } from "./permissions";

export const PERMISSAO_PONTO_LIDERADOS: Permissao = "ponto.liderados";
export const MENSAGEM_ACESSO_PONTO_LIDERADOS = "Acesso negado.";

type RpcPermissao = {
  rpc: (
    fn: "tem_permissao",
    args: { _permissao: string },
  ) => PromiseLike<{ data: boolean | null; error: unknown }>;
};

/** Autorização da consulta de ponto dos liderados. Não consulta hierarquia nem Tangerino. */
export async function exigirPermissaoPontoLiderados(supabase: RpcPermissao): Promise<void> {
  const { data, error } = await supabase.rpc("tem_permissao", {
    _permissao: PERMISSAO_PONTO_LIDERADOS,
  });
  if (error || data !== true) {
    throw new Error(MENSAGEM_ACESSO_PONTO_LIDERADOS);
  }
}
