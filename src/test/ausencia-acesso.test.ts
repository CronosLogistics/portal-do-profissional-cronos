import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    middleware: () => ({ handler: (fn: unknown) => fn }),
  }),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/gestor-perfil.server", () => ({ contatoGestorDoUsuario: vi.fn(async () => null) }));

import { consultarDestinatariosAusencia } from "@/lib/ausencia.functions";

function consultarAtivo(ativo: boolean | null) {
  const eq = vi.fn().mockReturnValue({ maybeSingle: async () => ({ data: ativo === null ? null : { is_active: ativo }, error: null }) });
  const rpc = vi.fn(async () => ({ data: [], error: null }));
  const context = { userId: "profissional-sem-admin", supabase: { from: vi.fn().mockReturnValue({ select: () => ({ eq }) }), rpc } };
  const handler = consultarDestinatariosAusencia as unknown as (args: { context: typeof context }) => Promise<{ gestor: string | null; destinatarios: string[] }>;
  return { resultado: () => handler({ context }), eq, rpc };
}

describe("Acesso à comunicação de ausência", () => {
  it("libera um profissional ativo sem permissões administrativas e consulta apenas seu perfil", async () => {
    const consulta = consultarAtivo(true);
    await expect(consulta.resultado()).resolves.toEqual({ gestor: null, destinatarios: ["gestaodepessoas@cronoslogistics.com.br", "rayane.betin@cronoslogistics.com.br"] });
    expect(consulta.eq).toHaveBeenCalledWith("id", "profissional-sem-admin");
    expect(consulta.rpc).not.toHaveBeenCalled();
  });
  it("mantém profissionais inativos ou sem perfil bloqueados", async () => {
    await expect(consultarAtivo(false).resultado()).rejects.toThrow("Acesso não autorizado.");
    await expect(consultarAtivo(null).resultado()).rejects.toThrow("Acesso não autorizado.");
  });
});