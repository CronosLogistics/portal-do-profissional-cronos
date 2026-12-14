import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { respostaContemCampoTangerino } from "@/lib/ponto-mapeamento-staging.rules";

vi.mock("@tanstack/react-start", () => {
  const cadeia = {
    middleware: () => cadeia,
    inputValidator: (fn: (v: unknown) => unknown) => ({
      ...cadeia,
      handler: (h: unknown) => {
        (h as { __validator?: unknown }).__validator = fn;
        return h;
      },
      middleware: () => ({
        handler: (h: unknown) => {
          (h as { __validator?: unknown }).__validator = fn;
          return h;
        },
      }),
    }),
    handler: (fn: unknown) => fn,
  };
  return { createServerFn: () => cadeia };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

const consultarMeuPontoNoServidor = vi.fn();
vi.mock("@/lib/ponto-proprio.server", () => ({
  consultarMeuPontoNoServidor: (...a: unknown[]) => consultarMeuPontoNoServidor(...a),
}));

import { consultarMeuPonto } from "@/lib/ponto-proprio.functions";

type Handler = (args: {
  data?: unknown;
  context: { userId: string; supabase: { rpc: ReturnType<typeof vi.fn> } };
}) => Promise<unknown>;

afterEach(() => {
  consultarMeuPontoNoServidor.mockReset();
});

describe("consultarMeuPonto", () => {
  it("consulta o próprio ponto do usuário autenticado sem exigir administrador", async () => {
    consultarMeuPontoNoServidor.mockResolvedValue({
      data: "2026-03-10",
      elegivel: true,
      situacao: "em_andamento",
      batidas: [],
      avisos: [],
      erro: null,
    });
    const rpc = vi.fn(async () => ({ data: false, error: null }));
    await (consultarMeuPonto as unknown as Handler)({
      data: {},
      context: { userId: "user-1", supabase: { rpc } },
    });
    expect(rpc).not.toHaveBeenCalled();
    expect(consultarMeuPontoNoServidor).toHaveBeenCalledWith("user-1", {});
  });

  it("exige autenticação no módulo da server function", () => {
    const fonte = readFileSync(path.join(process.cwd(), "src/lib/ponto-proprio.functions.ts"), "utf8");
    expect(fonte).toContain("requireSupabaseAuth");
    expect(fonte).not.toContain("exigirPermissaoPontoLiderados");
    expect(fonte).not.toContain("departamento_relacoes");
  });

  it("consulta o próprio ponto sem aceitar identidade do cliente", async () => {
    consultarMeuPontoNoServidor.mockResolvedValue({
      data: "2026-03-10",
      elegivel: true,
      situacao: "em_andamento",
      batidas: [],
      avisos: [],
      erro: null,
    });
    const out = await (consultarMeuPonto as unknown as Handler)({
      data: { data: "2026-03-10" },
      context: { userId: "user-1", supabase: { rpc: vi.fn(async () => ({ data: true, error: null })) } },
    });
    expect(consultarMeuPontoNoServidor).toHaveBeenCalledWith("user-1", { data: "2026-03-10" });
    expect(respostaContemCampoTangerino(out)).toBe(false);
  });

  it("rejeita e-mail ou ID no input antes do servidor", () => {
    const validator = (consultarMeuPonto as unknown as { __validator?: (v: unknown) => unknown })
      .__validator;
    expect(validator).toBeTypeOf("function");
    expect(() => validator!({ email: "outro@cronos.test" })).toThrow(/próprio ponto/i);
    expect(() => validator!({ employeeId: "99" })).toThrow(/próprio ponto/i);
    expect(consultarMeuPontoNoServidor).not.toHaveBeenCalled();
  });

  it("bloqueia resposta com vazamento", async () => {
    consultarMeuPontoNoServidor.mockResolvedValue({
      situacao: "ok",
      tangerino_id: "secreto",
    });
    await expect(
      (consultarMeuPonto as unknown as Handler)({
        data: {},
        context: { userId: "user-1", supabase: { rpc: vi.fn(async () => ({ data: true, error: null })) } },
      }),
    ).rejects.toThrow(/próprio ponto/i);
  });
});
