import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/** Liberação temporária: verificar o administrador real antes de consultar as fontes ou personas. */
export async function exigirAdminTreinamentos(supabase: SupabaseClient<Database>): Promise<void> {
  const resultados = await Promise.all([
    supabase.rpc("tem_permissao", { _permissao: "admin.usuarios" }),
    supabase.rpc("tem_permissao", { _permissao: "admin.perfis" }),
  ]);
  if (resultados.some((resultado) => resultado.error)) throw new Error("Não foi possível verificar seu acesso aos Treinamentos.");
  if (!resultados.some((resultado) => resultado.data === true)) throw new Error("Treinamentos disponível temporariamente apenas para administradores.");
}