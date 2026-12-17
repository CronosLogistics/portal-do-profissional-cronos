import { selecionarPessoaGestora } from "./perfil-gestor.rules";

/** Gestor direto do profissional pela hierarquia sincronizada do SharePoint (mesma regra do perfil). */
export async function gestorDoUsuario(userId: string): Promise<string | null> {
  return (await contatoGestorDoUsuario(userId))?.nome ?? null;
}

/** Contact and display name come from the same selected profile ID, never a name match. */
export async function contatoGestorDoUsuario(userId: string): Promise<{ id: string; nome: string; email: string | null } | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: rel, error: erroRel } = await supabaseAdmin.from("departamento_liderados").select("departamento_id,lider_id").eq("liderado_id", userId);
  if (erroRel) throw erroRel;
  if (!rel?.length) return null;
  const ids = [...new Set(rel.map((r) => r.lider_id))];
  const [{ data: pessoas, error: erroPessoas }, { data: vinc, error: erroVinc }] = await Promise.all([
    supabaseAdmin.from("profiles").select("id,full_name,is_active,email").in("id", ids),
    supabaseAdmin.from("usuario_perfis").select("usuario_id,perfis(departamento_sp_id,nivel_departamento)").in("usuario_id", [...ids, userId]),
  ]);
  if (erroPessoas) throw erroPessoas;
  if (erroVinc) throw erroVinc;
  const gestor = selecionarPessoaGestora(userId, rel, vinc ?? [], pessoas ?? []);
  if (!gestor?.full_name) return null;
  return { id: gestor.id, nome: gestor.full_name.replace(/\s*-\s*Cronos Logistics$/i, "").trim(), email: gestor.email };
}
