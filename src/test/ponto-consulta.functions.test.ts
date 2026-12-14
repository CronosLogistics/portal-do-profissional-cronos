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

const listarEscopoConsultaPontoNoBanco = vi.fn();
const consultarBatidasDoLideradoNoServidor = vi.fn();
vi.mock("@/lib/ponto-consulta.server", () => ({
  listarEscopoConsultaPontoNoBanco: (...a: unknown[]) => listarEscopoConsultaPontoNoBanco(...a),
  consultarBatidasDoLideradoNoServidor: (...a: unknown[]) => consultarBatidasDoLideradoNoServidor(...a),
}));

import { consultarBatidasLideradoPonto, listarEscopoConsultaPonto } from "@/lib/ponto-consulta.functions";

type Handler = (args: {
  data?: unknown;
  context: { userId: string; supabase: { rpc: ReturnType<typeof vi.fn> } };
}) => Promise<unknown>;

function supabaseComPermissao(permitido: boolean, admin = true) {
  return {
    rpc: vi.fn(async (fn: string) => ({ data: fn === "has_role" ? admin : permitido, error: null })),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  listarEscopoConsultaPontoNoBanco.mockReset();
  consultarBatidasDoLideradoNoServidor.mockReset();
});

describe("listarEscopoConsultaPonto", () => {
  it("lê o escopo do líder autenticado sem exigir administrador", async () => {
    listarEscopoConsultaPontoNoBanco.mockResolvedValue({
      temLiderados: false,
      consultaveis: 0,
      profissionais: [],
      erro: null,
    });
    const supabase = supabaseComPermissao(true, false);
    await (listarEscopoConsultaPonto as unknown as Handler)({
      context: { userId: "user-1", supabase },
    });
    expect(supabase.rpc).toHaveBeenCalledWith("tem_permissao", { _permissao: "ponto.liderados" });
    expect(listarEscopoConsultaPontoNoBanco).toHaveBeenCalledWith("user-1");
  });

  it("devolve escopo sanitizado do usuário autenticado", async () => {
    listarEscopoConsultaPontoNoBanco.mockResolvedValue({
      temLiderados: true,
      consultaveis: 1,
      profissionais: [
        { email: "clt@cronos.test", nome: "Ana", situacao: "ATIVO", podeConsultar: true },
      ],
      erro: null,
    });
    const supabase = supabaseComPermissao(true);
    const out = await (listarEscopoConsultaPonto as unknown as Handler)({
      context: { userId: "user-1", supabase },
    });
    expect(supabase.rpc).toHaveBeenCalledWith("tem_permissao", { _permissao: "ponto.liderados" });
    expect(listarEscopoConsultaPontoNoBanco).toHaveBeenCalledWith("user-1");
    expect(out).toEqual({
      temLiderados: true,
      consultaveis: 1,
      profissionais: [
        { email: "clt@cronos.test", nome: "Ana", situacao: "ATIVO", podeConsultar: true },
      ],
      erro: null,
    });
    expect(respostaContemCampoTangerino(out)).toBe(false);
  });

  it("bloqueia se o server vazar campo tangerino", async () => {
    listarEscopoConsultaPontoNoBanco.mockResolvedValue({
      temLiderados: true,
      consultaveis: 1,
      profissionais: [],
      erro: null,
      tangerino_id: "nao-pode",
    });
    await expect(
      (listarEscopoConsultaPonto as unknown as Handler)({
        context: { userId: "user-1", supabase: supabaseComPermissao(true) },
      }),
    ).rejects.toThrow(/escopo de ponto/i);
  });

  it("recusa usuário sem ponto.liderados antes de ler o escopo", async () => {
    await expect(
      (listarEscopoConsultaPonto as unknown as Handler)({
        context: { userId: "user-1", supabase: supabaseComPermissao(false) },
      }),
    ).rejects.toThrow("Acesso negado.");
    expect(listarEscopoConsultaPontoNoBanco).not.toHaveBeenCalled();
  });
});

describe("consultarBatidasLideradoPonto", () => {
  it("consulta batidas do liderado sem exigir administrador quando há ponto.liderados", async () => {
    consultarBatidasDoLideradoNoServidor.mockResolvedValue({
      email: "clt@cronos.test",
      dataInicio: "2026-03-01",
      dataFim: "2026-03-07",
      batidas: [],
      truncado: false,
      erro: null,
    });
    await (consultarBatidasLideradoPonto as unknown as Handler)({
      data: { email: "clt@cronos.test", dataInicio: "2026-03-01", dataFim: "2026-03-07" },
      context: { userId: "user-1", supabase: supabaseComPermissao(true, false) },
    });
    expect(consultarBatidasDoLideradoNoServidor).toHaveBeenCalled();
  });

  it("valida input e consulta batidas sanitizadas", async () => {
    consultarBatidasDoLideradoNoServidor.mockResolvedValue({
      email: "clt@cronos.test",
      dataInicio: "2026-03-01",
      dataFim: "2026-03-07",
      batidas: [
        {
          id: "1",
          nome: "Ana",
          status: "APPROVED",
          date: "2026-03-01",
          entradaIso: "2026-03-01T11:00:00.000Z",
          saidaIso: "2026-03-01T20:00:00.000Z",
        },
      ],
      truncado: false,
      erro: null,
    });
    const data = {
      email: "clt@cronos.test",
      dataInicio: "2026-03-01",
      dataFim: "2026-03-07",
    };
    const supabase = supabaseComPermissao(true);
    const out = await (consultarBatidasLideradoPonto as unknown as Handler)({
      data,
      context: { userId: "user-1", supabase },
    });
    expect(supabase.rpc).toHaveBeenCalledWith("tem_permissao", { _permissao: "ponto.liderados" });
    expect(consultarBatidasDoLideradoNoServidor).toHaveBeenCalledWith("user-1", data);
    expect(respostaContemCampoTangerino(out)).toBe(false);
    expect(JSON.stringify(out)).not.toMatch(/employeeId|tangerino/i);
  });

  it("inputValidator rejeita e-mail inválido antes do server", () => {
    const validator = (consultarBatidasLideradoPonto as unknown as { __validator?: (v: unknown) => unknown })
      .__validator;
    expect(validator).toBeTypeOf("function");
    expect(() =>
      validator!({ email: "x", dataInicio: "2026-03-01", dataFim: "2026-03-01" }),
    ).toThrow(/ponto deste profissional/i);
    expect(consultarBatidasDoLideradoNoServidor).not.toHaveBeenCalled();
  });

  it("chamada direta sem permissão é bloqueada antes do servidor de consulta", async () => {
    await expect(
      (consultarBatidasLideradoPonto as unknown as Handler)({
        data: { email: "clt@cronos.test", dataInicio: "2026-03-01", dataFim: "2026-03-07" },
        context: { userId: "admin-1", supabase: supabaseComPermissao(false) },
      }),
    ).rejects.toThrow("Acesso negado.");
    expect(consultarBatidasDoLideradoNoServidor).not.toHaveBeenCalled();
  });
});
