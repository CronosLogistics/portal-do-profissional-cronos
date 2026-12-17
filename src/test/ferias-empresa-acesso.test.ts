import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => {
  const cadeia = { middleware: () => cadeia, inputValidator: () => cadeia, handler: (fn: unknown) => fn };
  return { createServerFn: () => cadeia };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

const feriasDaEmpresa = vi.fn(async () => ({ permitido: true, profissionais: [], setores: [] as string[], erro: null }));
vi.mock("@/lib/ferias-empresa.server", () => ({ feriasDaEmpresa }));

import { feriasEmpresa } from "@/lib/saldo-ferias.functions";

function consultar(opts: { email?: string | null; ativo?: boolean; admin?: boolean; erroAdmin?: Error | null }) {
  const eq = vi.fn().mockReturnValue({
    maybeSingle: async () => ({
      data: { email: opts.email ?? "pessoa@cronoslogistics.com.br", is_active: opts.ativo ?? true },
      error: null,
    }),
  });
  const context = {
    userId: "usuario",
    supabase: {
      from: () => ({ select: () => ({ eq }) }),
      rpc: vi.fn(async () => ({
        data: opts.admin === true,
        error: opts.erroAdmin ?? null,
      })),
    },
  };
  return (feriasEmpresa as unknown as (args: { context: typeof context }) => Promise<unknown>)({ context });
}

describe("Acesso a Férias da Empresa (GP)", () => {
  it("consulta o servidor com e-mail e flag de administrador", async () => {
    feriasDaEmpresa.mockClear();
    const resultado = { permitido: true, profissionais: [], setores: ["Comercial"], erro: null };
    feriasDaEmpresa.mockResolvedValueOnce(resultado);
    await expect(consultar({ email: "rayane.betin@cronoslogistics.com.br", admin: false })).resolves.toBe(resultado);
    expect(feriasDaEmpresa).toHaveBeenCalledWith({
      userId: "usuario",
      email: "rayane.betin@cronoslogistics.com.br",
      admin: false,
    });
  });

  it("marca administrador quando has_role confirma", async () => {
    feriasDaEmpresa.mockClear();
    await consultar({ admin: true });
    expect(feriasDaEmpresa).toHaveBeenCalledWith(expect.objectContaining({ admin: true }));
  });

  it("recusa profissionais inativos antes de montar a lista", async () => {
    feriasDaEmpresa.mockClear();
    await expect(consultar({ ativo: false })).rejects.toThrow("Profissional não disponível.");
    expect(feriasDaEmpresa).not.toHaveBeenCalled();
  });
});
