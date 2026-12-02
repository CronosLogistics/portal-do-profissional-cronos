import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { destinatariosAusencia } from "./ausencia.rules";

/** Resolves only the caller's recipients; no browser-provided identity or address is accepted. */
export const consultarDestinatariosAusencia = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: profissional, error } = await context.supabase.from("profiles")
      .select("is_active").eq("id", context.userId).maybeSingle();
    if (error) throw error;
    if (!profissional?.is_active) throw new Error("Acesso não autorizado.");
    // Temporariamente restrita a administradores até a liberação geral.
    const { data: perms, error: permsError } = await context.supabase.rpc("minhas_permissoes");
    if (permsError) throw permsError;
    if (!((perms as string[] | null) ?? []).includes("admin.usuarios")) throw new Error("Acesso não autorizado.");
    const { contatoGestorDoUsuario } = await import("./gestor-perfil.server");
    const gestor = await contatoGestorDoUsuario(context.userId);
    if (gestor && !gestor.email) throw new Error("O gestor está sem e-mail no cadastro corporativo.");
    return { gestor: gestor?.nome ?? null, destinatarios: destinatariosAusencia(gestor?.email ?? null) };
  });