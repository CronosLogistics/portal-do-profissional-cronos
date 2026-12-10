import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => {
  const cadeia = { middleware: () => cadeia, inputValidator: () => cadeia, handler: (fn: unknown) => fn };
  return { createServerFn: () => cadeia };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
const equipe = { temLiderados: true, liderados: [], erro: null };
const feriasDosLiderados = vi.fn(async () => equipe);
vi.mock("@/lib/ferias-liderados.server", () => ({ feriasDosLiderados }));

import { feriasLiderados } from "@/lib/saldo-ferias.functions";

function consultar(permissoes: string[], ativo = true) {
  const eq = vi.fn().mockReturnValue({ maybeSingle: async () => ({ data: { is_active: ativo }, error: null }) });
  const context = { userId: "gestor", supabase: { from: () => ({ select: () => ({ eq }) }), rpc: vi.fn(async () => ({ data: permissoes, error: null })) } };
  return (feriasLiderados as unknown as (args: { context: typeof context }) => Promise<unknown>)({ context });
}

describe("Acesso a Férias dos Liderados", () => {
  it("entrega a equipe a gestores sem permissão de administrador", async () => {
    feriasDosLiderados.mockClear();
    await expect(consultar(["avisos.interacao"])).resolves.toBe(equipe);
    expect(feriasDosLiderados).toHaveBeenCalledWith("gestor");
  });
  it("recusa profissionais inativos", async () => {
    feriasDosLiderados.mockClear();
    await expect(consultar(["admin.usuarios"], false)).rejects.toThrow("Profissional não disponível.");
    expect(feriasDosLiderados).not.toHaveBeenCalled();
  });
});
