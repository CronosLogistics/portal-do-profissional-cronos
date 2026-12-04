import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { PerfilTreinamento } from "./treinamentos-types";

/**
 * Perfil de Treinamentos do usuário logado. Líder e GP vêm da estrutura de departamentos (mesma fonte
 * das pendências); admin vem das permissões do portal; responsável e instrutor vêm do catálogo.
 */
export const perfilTreinamentoAtual = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<PerfilTreinamento> => {
    const { carregarContextoTreinamentos } = await import("./treinamentos-contexto.server");
    return (await carregarContextoTreinamentos(context)).perfil;
  });
