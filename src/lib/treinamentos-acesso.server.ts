import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/** Liberação temporária baseada nas permissões e no setor reais, nunca em personas. */
export async function acessoTemporarioTreinamentos(supabase: SupabaseClient<Database>): Promise<boolean> {
  const resultados = await Promise.all([
    supabase.rpc("tem_permissao", { _permissao: "admin.usuarios" }),
    supabase.rpc("tem_permissao", { _permissao: "admin.perfis" }),
    supabase.rpc("meu_escopo_departamento"),
  ]);
  if (resultados.some((resultado) => resultado.error)) throw new Error("Não foi possível verificar seu acesso aos Treinamentos.");
  const escopo = resultados[2]?.data;
  const gp = !!escopo && typeof escopo === "object" && !Array.isArray(escopo) && escopo["gestaoPessoas"] === true;
  return resultados[0]?.data === true || resultados[1]?.data === true || gp;
}

export async function exigirAcessoTreinamentos(supabase: SupabaseClient<Database>): Promise<void> {
  if (!await acessoTemporarioTreinamentos(supabase)) throw new Error("Treinamentos disponível temporariamente apenas para administradores e Gestão de Pessoas.");
}