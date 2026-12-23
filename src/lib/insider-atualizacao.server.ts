import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { atualizarPessoasInsider, caminhosImagensInsider, conteudoInsiderSchema, type ConteudoInsider } from "./insider.rules";
import { lerProfissionaisInsider } from "./insider.server";

export async function atualizarPessoasEdicao(
  context: { supabase: SupabaseClient<Database>; userId: string },
  data: { id: string; revisao: number; titulo: string; conteudo: ConteudoInsider },
) {
  const admin = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (admin.error || admin.data !== true) throw new Error("Somente administradores atualizam as pessoas pelo SharePoint.");
  const ativo = await context.supabase.rpc("is_active_user", { _user_id: context.userId });
  if (ativo.error || ativo.data !== true) throw new Error("Seu acesso ao portal não está ativo.");
  if (caminhosImagensInsider(data.conteudo).some(p => !p.startsWith(`${data.id}/`))) throw new Error("Imagem de outra edição não permitida.");
  const edicao = await context.supabase.from("insider_edicoes").select("mes_ano,revisao").eq("id", data.id).maybeSingle();
  if (edicao.error) throw new Error(edicao.error.message);
  if (!edicao.data) throw new Error("Edição não encontrada ou sem acesso.");
  if (edicao.data.revisao !== data.revisao) throw new Error("A edição foi alterada por outra pessoa. Reabra antes de atualizar.");
  const conteudo = conteudoInsiderSchema.parse(atualizarPessoasInsider(data.conteudo, await lerProfissionaisInsider(), edicao.data.mes_ano));
  // A RPC verifica a revisão novamente sob bloqueio e salva tudo na mesma transação.
  const salvo = await context.supabase.rpc("salvar_edicao_insider", { _id: data.id, _revisao: data.revisao, _titulo: data.titulo, _conteudo: conteudo });
  if (salvo.error) throw new Error(salvo.error.message);
  return { conteudo, revisao: salvo.data.revisao };
}