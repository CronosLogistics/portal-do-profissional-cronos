import type { Permissao } from "./permissions";

export const PERMISSAO_PONTO_LIDERADOS: Permissao = "ponto.liderados";
export const MENSAGEM_ACESSO_PONTO_LIDERADOS = "Acesso negado.";

export const MENSAGEM_ACESSO_PONTO_ADMIN = "Acesso restrito a administradores.";

/** Liberação temporária: valida o papel de sistema com o cliente autenticado. */
export async function exigirAdminPonto(context: {
  userId: string;
  supabase: {
    rpc: (fn: "has_role", args: { _user_id: string; _role: "admin" }) =>
      PromiseLike<{ data: unknown; error: unknown }>;
  };
}): Promise<void> {
  const { data, error } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (error || data !== true) throw new Error(MENSAGEM_ACESSO_PONTO_ADMIN);
}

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
