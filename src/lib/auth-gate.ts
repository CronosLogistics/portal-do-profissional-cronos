import type { QueryClient } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";

import { supabase } from "@/integrations/supabase/client";
import { registrarAcesso } from "@/lib/access.functions";
import { emailDoDominioCorporativo } from "@/lib/acesso-portal.rules";
import { currentUserQueryKey } from "@/hooks/useAuth";

let verificacao: { userId: string; promise: Promise<User | null> } | null = null;
let registro: Promise<void> | null = null;

export function descartarVerificacaoAcesso() {
  verificacao = null;
}

export async function garantirAcesso(queryClient: QueryClient): Promise<User | null> {
  const { data } = await supabase.auth.getSession();
  const session = data.session;
  if (!session) {
    verificacao = null;
    return null;
  }
  if (verificacao?.userId !== session.user.id) {
    const promise = verificarAcesso(queryClient);
    verificacao = { userId: session.user.id, promise };
    void promise.then(
      (user) => { if (!user && verificacao?.promise === promise) verificacao = null; },
      () => { if (verificacao?.promise === promise) verificacao = null; },
    );
  }
  return verificacao.promise;
}

async function verificarAcesso(queryClient: QueryClient): Promise<User | null> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  const user = data.user;

  const pendente = iniciarRegistro(queryClient, user.id);

  // Contas desativadas ou fora do domínio corporativo não acessam o portal, mesmo com sessão antiga.
  let ativo = await perfilPodeEntrar(user.id);
  if (!ativo) {
    await pendente;
    ativo = await perfilPodeEntrar(user.id);
  }
  if (!ativo) {
    await supabase.auth.signOut();
    return null;
  }
  return user;
}

async function perfilPodeEntrar(userId: string) {
  const { data } = await supabase.from("profiles").select("is_active, email").eq("id", userId).maybeSingle();
  return data?.is_active === true && emailDoDominioCorporativo(data.email);
}

function iniciarRegistro(queryClient: QueryClient, userId: string): Promise<void> {
  registro ??= (async () => {
    const { data } = await supabase.auth.getSession();
    const sess = data.session;
    const flag = `portal-acesso:${sess?.access_token.slice(-16) ?? userId}`;
    if (sessionStorage.getItem(flag)) return;
    try {
      await registrarAcesso({ data: { providerToken: sess?.provider_token ?? null } });
      sessionStorage.setItem(flag, "1");
      void queryClient.invalidateQueries({ queryKey: currentUserQueryKey });
    } catch (e) {
      console.error(e);
    }
  })().finally(() => { registro = null; });
  return registro;
}

export function eventoTrocaUsuario(evento: string, atual: string | null, anterior: string | null | undefined): boolean {
  if (evento === "SIGNED_OUT") return anterior !== null;
  if (evento === "USER_UPDATED") return true;
  if (evento === "SIGNED_IN") return atual !== anterior;
  return false;
}
