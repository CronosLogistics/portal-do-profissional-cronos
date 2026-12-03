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

function consultar(permissoes: string[]) {
  const eq = vi.fn().mockReturnValue({ maybeSingle: async () => ({ data: { is_active: true }, error: null }) });
  const context = { userId: "gestor", supabase: { from: () => ({ select: () => ({ eq }) }), rpc: vi.fn(async () => ({ data: permissoes, error: null })) } };
  return (feriasLiderados as unknown as (args: { context: typeof context }) => Promise<unknown>)({ context });
}

describe("Acesso temporário a Férias dos Liderados", () => {
  it("não entrega saldos da equipe a gestores sem permissão de administrador", async () => {
    feriasDosLiderados.mockClear();
    await expect(consultar(["avisos.interacao"])).resolves.toEqual({ temLiderados: false, liderados: [], erro: null });
    expect(feriasDosLiderados).not.toHaveBeenCalled();
  });
  it("entrega a equipe a administradores", async () => {
    await expect(consultar(["admin.usuarios"])).resolves.toBe(equipe);
    expect(feriasDosLiderados).toHaveBeenCalledWith("gestor");
  });
});
