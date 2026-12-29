import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { normalizarEmail } from "./departamentos.rules";
import { escopoDepartamento } from "./departamentos.server";
import { catalogoTreinamentos, diretorioProfissionais, emailEfetivo, perfilDaPersona } from "./treinamentos-fonte";
import { montarPerfilTreinamento } from "./treinamentos.rules";
import type { PerfilTreinamento } from "./treinamentos-types";
import { exigirAcessoTreinamentos } from "./treinamentos-acesso.server";

export type ContextoServidor = { supabase: SupabaseClient<Database>; userId: string };

export type ContextoTreinamentos = {
  /** E-mail cujos dados as telas mostram (o autenticado; em desenvolvimento, a persona do mock). */
  email: string;
  /** Nome da pessoa que age (auditoria). Na demonstração, o da persona quando ela existe no mock. */
  nome: string;
  perfil: PerfilTreinamento;
  /** Departamento atual do profissional, usado como setor dos treinamentos que ele cadastra. */
  departamento: string;
};

/**
 * Identidade e perfil de Treinamentos do profissional autenticado. Líder e GP vêm da estrutura de departamentos
 * (mesma fonte das pendências); admin vem das permissões do portal; responsável e instrutor vêm do catálogo.
 * Sempre calculado no servidor: o navegador nunca informa e-mail nem perfil.
 */
export async function carregarContextoTreinamentos(context: ContextoServidor): Promise<ContextoTreinamentos> {
  await exigirAcessoTreinamentos(context.supabase);
  const { data: perfilDb, error } = await context.supabase.from("profiles").select("email,full_name,is_active").eq("id", context.userId).maybeSingle();
  if (error || perfilDb?.is_active !== true || !perfilDb.email) throw new Error("Profissional não disponível.");

  const escopo = await escopoDepartamento(context.supabase, context.userId);
  const [usuarios, perfis] = await Promise.all([
    context.supabase.rpc("tem_permissao", { _permissao: "admin.usuarios" }),
    context.supabase.rpc("tem_permissao", { _permissao: "admin.perfis" }),
  ]);
  if (usuarios.error || perfis.error) throw new Error("Não foi possível verificar seu perfil.");

  const proprio = normalizarEmail(perfilDb.email);
  const email = emailEfetivo(proprio);
  const persona = await perfilDaPersona();
  const perfil = montarPerfilTreinamento({
    email,
    lider: persona ? persona.lider : escopo.emails.some((outro) => outro !== proprio),
    gestaoPessoas: persona ? persona.gestaoPessoas : escopo.gestaoPessoas,
    admin: persona ? persona.admin : usuarios.data === true || perfis.data === true,
    catalogo: await catalogoTreinamentos(),
  });
  const nome = (persona ? await nomeDaPersona(email) : null) ?? (perfilDb.full_name?.trim() || email);
  return { email, nome, perfil, departamento: escopo.departamento ?? "Geral" };
}

async function nomeDaPersona(email: string): Promise<string | null> {
  const pessoa = (await diretorioProfissionais()).find((p) => normalizarEmail(p.email) === email);
  return pessoa?.nome ?? null;
}
