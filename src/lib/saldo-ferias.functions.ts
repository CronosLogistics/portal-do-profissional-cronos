import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { FeriasEmpresa } from "./saldo-ferias-empresa.rules";
import type { FeriasLiderados, MinhasFerias } from "./saldo-ferias.rules";

export type { FeriasEmpresa, FeriasLiderados, MinhasFerias };

/** Saldos de férias do próprio profissional. */
export const minhasFerias = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MinhasFerias> => {
    const { dadosFeriasDoUsuario } = await import("./minhas-ferias.server");
    return dadosFeriasDoUsuario(context.supabase, context.userId);
  });

/** Saldos de férias dos liderados diretos de quem consulta (coordenador ou supervisor); o escopo é resolvido no servidor. */
export const feriasLiderados = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<FeriasLiderados> => {
    const { data: perfil, error } = await context.supabase.from("profiles").select("is_active").eq("id", context.userId).maybeSingle();
    if (error || perfil?.is_active !== true) throw new Error("Profissional não disponível.");
    const { feriasDosLiderados } = await import("./ferias-liderados.server");
    return feriasDosLiderados(context.userId);
  });

/**
 * Saldos de férias de todos os profissionais ativos (visão Gestão de Pessoas).
 * Sem acesso nominal ou de administrador devolve permitido:false sem montar a lista.
 */
export const feriasEmpresa = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<FeriasEmpresa> => {
    const { data: perfil, error } = await context.supabase.from("profiles").select("email,is_active").eq("id", context.userId).maybeSingle();
    if (error || perfil?.is_active !== true) throw new Error("Profissional não disponível.");
    const { data: admin, error: erroAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (erroAdmin) throw erroAdmin;
    const { feriasDaEmpresa } = await import("./ferias-empresa.server");
    return feriasDaEmpresa({
      userId: context.userId,
      email: perfil.email ?? null,
      admin: admin === true,
    });
  });
