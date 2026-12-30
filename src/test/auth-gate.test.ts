import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getUser: vi.fn(),
  signOut: vi.fn(),
  perfil: vi.fn(),
  registrarAcesso: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: mocks.getSession, getUser: mocks.getUser, signOut: mocks.signOut },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.perfil }) }) }),
  },
}));
vi.mock("@/lib/access.functions", () => ({ registrarAcesso: mocks.registrarAcesso }));
vi.mock("@/hooks/useAuth", () => ({ currentUserQueryKey: ["current-user"] }));

import { descartarVerificacaoAcesso, eventoTrocaUsuario, garantirAcesso } from "@/lib/auth-gate";

const sessao = (id: string) => ({ data: { session: { user: { id }, access_token: `token-${id}-abcdefghijklmnop`, provider_token: null } } });

describe("gate de acesso do portal", () => {
  let qc: QueryClient;
  beforeEach(() => {
    qc = new QueryClient();
    descartarVerificacaoAcesso();
    sessionStorage.clear();
    mocks.getSession.mockResolvedValue(sessao("u1"));
    mocks.getUser.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
    mocks.perfil.mockResolvedValue({ data: { is_active: true, email: "ana@cronoslogistics.com.br" } });
    mocks.registrarAcesso.mockResolvedValue({ ok: true });
  });
  afterEach(() => vi.clearAllMocks());

  it("verifica no servidor uma vez e reaproveita nas navegações seguintes", async () => {
    expect(await garantirAcesso(qc)).toEqual({ id: "u1" });
    expect(await garantirAcesso(qc)).toEqual({ id: "u1" });
    expect(await garantirAcesso(qc)).toEqual({ id: "u1" });
    expect(mocks.getUser).toHaveBeenCalledTimes(1);
    expect(mocks.perfil).toHaveBeenCalledTimes(1);
  });

  it("registra o acesso uma vez por sessão sem bloquear a liberação", async () => {
    let concluir!: () => void;
    mocks.registrarAcesso.mockReturnValue(new Promise((r) => { concluir = () => r({ ok: true }); }));
    const invalidar = vi.spyOn(qc, "invalidateQueries");
    expect(await garantirAcesso(qc)).toEqual({ id: "u1" });
    expect(mocks.registrarAcesso).toHaveBeenCalledTimes(1);
    expect(invalidar).not.toHaveBeenCalled();
    concluir();
    await vi.waitFor(() => expect(invalidar).toHaveBeenCalledWith({ queryKey: ["current-user"] }));
    expect(Object.keys(sessionStorage).some((k) => k.startsWith("portal-acesso:"))).toBe(true);
  });

  it("não registra de novo quando a sessão já foi registrada", async () => {
    sessionStorage.setItem("portal-acesso:abcdefghijklmnop", "1");
    await garantirAcesso(qc);
    await vi.waitFor(() => expect(mocks.getSession).toHaveBeenCalled());
    expect(mocks.registrarAcesso).not.toHaveBeenCalled();
  });

  it("encerra a sessão de conta desativada e não guarda a negação", async () => {
    mocks.perfil.mockResolvedValue({ data: { is_active: false, email: "ana@cronoslogistics.com.br" } });
    expect(await garantirAcesso(qc)).toBeNull();
    expect(mocks.signOut).toHaveBeenCalled();
    mocks.perfil.mockResolvedValue({ data: { is_active: true, email: "ana@cronoslogistics.com.br" } });
    expect(await garantirAcesso(qc)).toEqual({ id: "u1" });
    expect(mocks.getUser).toHaveBeenCalledTimes(2);
  });

  it("espera o registro antes de negar quando o perfil ainda não existe", async () => {
    mocks.perfil.mockResolvedValueOnce({ data: null }).mockResolvedValueOnce({ data: { is_active: true, email: "ana@cronoslogistics.com.br" } });
    expect(await garantirAcesso(qc)).toEqual({ id: "u1" });
    expect(mocks.registrarAcesso).toHaveBeenCalledTimes(1);
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it("sem sessão local não consulta o servidor", async () => {
    mocks.getSession.mockResolvedValue({ data: { session: null } });
    expect(await garantirAcesso(qc)).toBeNull();
    expect(mocks.getUser).not.toHaveBeenCalled();
  });

  it("verifica de novo quando o usuário da sessão muda ou o cache é descartado", async () => {
    await garantirAcesso(qc);
    mocks.getSession.mockResolvedValue(sessao("u2"));
    mocks.getUser.mockResolvedValue({ data: { user: { id: "u2" } }, error: null });
    expect(await garantirAcesso(qc)).toEqual({ id: "u2" });
    descartarVerificacaoAcesso();
    await garantirAcesso(qc);
    expect(mocks.getUser).toHaveBeenCalledTimes(3);
  });

  it("falha do servidor de autenticação nega o acesso", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: { message: "expired" } });
    expect(await garantirAcesso(qc)).toBeNull();
  });

  it("encerra a sessão de conta ativa fora do domínio corporativo", async () => {
    mocks.perfil.mockResolvedValue({ data: { is_active: true, email: "externo@consultoria.com" } });
    expect(await garantirAcesso(qc)).toBeNull();
    expect(mocks.signOut).toHaveBeenCalled();
  });
});

describe("eventos de autenticação", () => {
  it("ignora o SIGNED_IN que o supabase-js reemite ao voltar para a aba", () => {
    expect(eventoTrocaUsuario("SIGNED_IN", "u1", "u1")).toBe(false);
  });
  it("trata login real e troca de usuário", () => {
    expect(eventoTrocaUsuario("SIGNED_IN", "u1", null)).toBe(true);
    expect(eventoTrocaUsuario("SIGNED_IN", "u2", "u1")).toBe(true);
    expect(eventoTrocaUsuario("SIGNED_IN", "u1", undefined)).toBe(true);
  });
  it("logout só conta quando havia alguém logado", () => {
    expect(eventoTrocaUsuario("SIGNED_OUT", null, "u1")).toBe(true);
    expect(eventoTrocaUsuario("SIGNED_OUT", null, null)).toBe(false);
  });
  it("renovação de token e sessão inicial não recarregam nada", () => {
    expect(eventoTrocaUsuario("TOKEN_REFRESHED", "u1", "u1")).toBe(false);
    expect(eventoTrocaUsuario("INITIAL_SESSION", "u1", undefined)).toBe(false);
    expect(eventoTrocaUsuario("USER_UPDATED", "u1", "u1")).toBe(true);
  });
});
