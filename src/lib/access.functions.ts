import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { emailDoDominioCorporativo } from "@/lib/acesso-portal.rules";

type MicrosoftIdentity = { oid: string | null; name: string | null; email: string | null };

/** Lê nome, e-mail e oid direto da Microsoft (Graph /me), nunca do navegador. */
async function fromGraph(providerToken: string): Promise<MicrosoftIdentity | null> {
  const res = await fetch(
    "https://graph.microsoft.com/v1.0/me?$select=id,displayName,mail,userPrincipalName",
    { headers: { Authorization: `Bearer ${providerToken}` }, signal: AbortSignal.timeout(10000) },
  );
  if (!res.ok) return null;
  const me = (await res.json()) as { id?: string; displayName?: string; mail?: string; userPrincipalName?: string };
  return { oid: me.id ?? null, name: me.displayName ?? null, email: me.mail ?? me.userPrincipalName ?? null };
}

/**
 * Registra o acesso: grava ou atualiza o profissional a cada login.
 * Dados vêm do Graph (token Microsoft) ou da identidade verificada no servidor de autenticação.
 */
export const registrarAcesso = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { providerToken?: string | null }) => ({
    providerToken: typeof input?.providerToken === "string" ? input.providerToken : null,
  }))
  .handler(async ({ data, context }) => {
    if (import.meta.env.DEV && !process.env["SUPABASE_SERVICE_ROLE_KEY"]) {
      const { data: perfil, error } = await context.supabase
        .from("profiles")
        .select("is_active, email")
        .eq("id", context.userId)
        .maybeSingle();
      if (error || perfil?.is_active !== true || !emailDoDominioCorporativo(perfil.email)) {
        throw new Error("Profissional não disponível.");
      }
      // Do not fabricate access records or update corporate identity without admin credentials.
      return { ok: true, registroIgnorado: true };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: au, error } = await supabaseAdmin.auth.admin.getUserById(context.userId);
    if (error || !au.user) throw new Error("Não foi possível identificar o usuário.");

    let ms: MicrosoftIdentity | null = data.providerToken ? await fromGraph(data.providerToken) : null;
    if (!ms) {
      const identity = au.user.identities?.find((i) => i.provider === "azure");
      const d = (identity?.identity_data ?? {}) as Record<string, unknown>;
      const claims = (d['custom_claims'] ?? {}) as Record<string, unknown>;
      ms = {
        oid: (claims['oid'] as string) ?? (d['oid'] as string) ?? (identity?.id as string) ?? null,
        name: (d['full_name'] as string) ?? (d['name'] as string) ?? null,
        email: (d['email'] as string) ?? au.user.email ?? null,
      };
    }

    const { data: current } = await supabaseAdmin
      .from("profiles")
      .select("full_name, email, primeiro_acesso")
      .eq("id", context.userId)
      .maybeSingle();

    const email = (ms.email ?? current?.email ?? au.user.email ?? "").toLowerCase();
    if (!emailDoDominioCorporativo(email)) {
      if (current) await supabaseAdmin.from("profiles").update({ is_active: false }).eq("id", context.userId);
      throw new Error("Acesso restrito a contas @cronoslogistics.com.br.");
    }

    const now = new Date().toISOString();
    const { error: upErr } = await supabaseAdmin.from("profiles").upsert({
      id: context.userId,
      entra_oid: ms.oid,
      full_name: ms.name?.trim() || current?.full_name || "",
      email,
      is_active: true,
      primeiro_acesso: current?.primeiro_acesso ?? now,
      ultimo_acesso: now,
    });
    if (upErr) throw new Error("Não foi possível registrar o acesso.");
    await supabaseAdmin.from("historico_acessos").insert({ usuario_id: context.userId, acessado_em: now });
    const { sincronizarDepartamentos } = await import("./departamentos.server");
    try {
      await sincronizarDepartamentos();
    } catch (e) {
      console.error(e);
      return { ok: true, setoresSincronizados: false };
    }
    return { ok: true };
  });
