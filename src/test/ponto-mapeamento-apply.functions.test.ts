import { afterEach, describe, expect, it, vi } from "vitest";
import {
  erroAmigavelPontoApply,
  garantirRespostaApplySegura,
  montarResultadoAplicacao,
  montarResultadoReversao,
  validarUuidCargaPonto,
} from "@/lib/ponto-mapeamento-apply.rules";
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

const aplicarCargaPontoNoBanco = vi.fn();
const reverterCargaPontoNoBanco = vi.fn();
vi.mock("@/lib/ponto-mapeamento-apply.server", () => ({
  aplicarCargaPontoNoBanco: (...a: unknown[]) => aplicarCargaPontoNoBanco(...a),
  reverterCargaPontoNoBanco: (...a: unknown[]) => reverterCargaPontoNoBanco(...a),
}));

import { aplicarCargaImportacaoPonto, reverterCargaImportacaoPonto } from "@/lib/ponto-mapeamento.functions";

function contextoAdmin(permitido: boolean) {
  return {
    userId: "admin-apply",
    supabase: {
      rpc: vi.fn(async (nome: string) => {
        if (nome === "has_role") return { data: permitido, error: null };
        return { data: null, error: { message: "rpc inesperada" } };
      }),
      from: vi.fn(() => {
        throw new Error("Acesso direto a tabelas pelo cliente autenticado é proibido neste fluxo.");
      }),
    },
  };
}

type Handler = (args: { data?: unknown; context: ReturnType<typeof contextoAdmin> }) => Promise<unknown>;

afterEach(() => {
  vi.restoreAllMocks();
  aplicarCargaPontoNoBanco.mockReset();
  reverterCargaPontoNoBanco.mockReset();
});

describe("regras apply/revert", () => {
  it("rejeita UUID inválido com mensagem genérica", () => {
    expect(() => validarUuidCargaPonto("------------------------------------")).toThrow(/não encontrada/i);
    expect(() => validarUuidCargaPonto("11111111-1111-1111-1111-111111111111")).toThrow(/não encontrada/i);
    expect(() => validarUuidCargaPonto("nao-e-uuid")).toThrow(/não encontrada/i);
    expect(() => validarUuidCargaPonto("")).toThrow(/não encontrada/i);
    expect(validarUuidCargaPonto("11111111-1111-4111-8111-111111111111")).toBe(
      "11111111-1111-4111-8111-111111111111",
    );
  });

  it("montarResultado falha sem presumir status de sucesso", () => {
    expect(() =>
      montarResultadoAplicacao({
        cargaId: "11111111-1111-4111-8111-111111111111",
        status: null as unknown as string,
        modo: "incremental",
      }),
    ).toThrow(/aplicação da carga/i);
    expect(() =>
      montarResultadoReversao({
        cargaId: "11111111-1111-4111-8111-111111111111",
        status: null as unknown as string,
      }),
    ).toThrow(/reversão da carga/i);
  });

  it("DTO de aplicação/reversão não inclui snapshots nem tangerino", () => {
    const app = montarResultadoAplicacao({
      cargaId: "11111111-1111-4111-8111-111111111111",
      status: "aplicada",
      modo: "incremental",
    });
    expect(app).toEqual({
      cargaId: "11111111-1111-4111-8111-111111111111",
      status: "aplicada",
      modo: "incremental",
    });
    expect(respostaContemCampoTangerino(app)).toBe(false);

    const rev = montarResultadoReversao({
      cargaId: "11111111-1111-4111-8111-111111111111",
      status: "revertida",
    });
    expect(rev.status).toBe("revertida");
    expect(() =>
      garantirRespostaApplySegura({ ...rev, snapshot_antes: [{ tangerino_id: "x" }] }),
    ).toThrow(/mapeamento definitivo/i);
  });

  it("bloqueia resposta com campo tangerino", () => {
    expect(() => garantirRespostaApplySegura({ tangerino_id: "tg-x" })).toThrow(/mapeamento definitivo/i);
  });

  it("mensagens amigáveis de apply/revert não reencaminham IDs", () => {
    expect(erroAmigavelPontoApply({ message: "substituicao_total exige ponto_mapeamento vazia" }).message).toMatch(
      /vazio/i,
    );
    expect(erroAmigavelPontoApply({ message: "Só a última carga aplicada pode ser revertida" }).message).toMatch(
      /última|ultima/i,
    );
    expect(
      erroAmigavelPontoApply({ message: "Estado atual difere do snapshot pós-apply; tangerino_id=tg-secreto" }).message,
    ).not.toContain("tg-secreto");
    expect(erroAmigavelPontoApply({ message: "Carga não está pronta para apply (status=dry_run)" }).message).toMatch(
      /pronta/i,
    );
    expect(
      erroAmigavelPontoApply({
        message: "must be owner of table ponto_mapeamento",
        code: "42501",
      }).message,
    ).toMatch(/dono da tabela/i);
    expect(
      erroAmigavelPontoApply({ message: "erro interno xyz tangerino_id=999999", code: "XX000" }).message,
    ).not.toContain("999999");
  });
});

describe("server functions apply/revert", () => {
  it("bloqueia apply sem admin e não persiste", async () => {
    await expect(
      (aplicarCargaImportacaoPonto as unknown as Handler)({
        data: { cargaId: "11111111-1111-4111-8111-111111111111" },
        context: contextoAdmin(false),
      }),
    ).rejects.toThrow(/administradores/i);
    expect(aplicarCargaPontoNoBanco).not.toHaveBeenCalled();
  });

  it("bloqueia revert sem admin e não persiste", async () => {
    await expect(
      (reverterCargaImportacaoPonto as unknown as Handler)({
        data: { cargaId: "11111111-1111-4111-8111-111111111111" },
        context: contextoAdmin(false),
      }),
    ).rejects.toThrow(/administradores/i);
    expect(reverterCargaPontoNoBanco).not.toHaveBeenCalled();
  });

  it("admin aplica carga e recebe DTO sanitizado", async () => {
    aplicarCargaPontoNoBanco.mockResolvedValue({
      cargaId: "11111111-1111-4111-8111-111111111111",
      status: "aplicada",
      modo: "substituicao_total",
    });
    const ctx = contextoAdmin(true);
    const out = await (aplicarCargaImportacaoPonto as unknown as Handler)({
      data: { cargaId: "11111111-1111-4111-8111-111111111111" },
      context: ctx,
    });
    expect(aplicarCargaPontoNoBanco).toHaveBeenCalledWith("11111111-1111-4111-8111-111111111111");
    expect(out).toEqual({
      cargaId: "11111111-1111-4111-8111-111111111111",
      status: "aplicada",
      modo: "substituicao_total",
    });
    expect(ctx.supabase.from).not.toHaveBeenCalled();
    expect(JSON.stringify(out)).not.toMatch(/snapshot/i);
  });

  it("admin reverte carga e não usa from no contexto do usuário", async () => {
    reverterCargaPontoNoBanco.mockResolvedValue({
      cargaId: "11111111-1111-4111-8111-111111111111",
      status: "revertida",
    });
    const ctx = contextoAdmin(true);
    const out = await (reverterCargaImportacaoPonto as unknown as Handler)({
      data: { cargaId: "11111111-1111-4111-8111-111111111111" },
      context: ctx,
    });
    expect(out).toEqual({
      cargaId: "11111111-1111-4111-8111-111111111111",
      status: "revertida",
    });
    expect(ctx.supabase.from).not.toHaveBeenCalled();
  });

  it("inputValidator rejeita UUID inválido antes de chamar o banco", async () => {
    const validator = (aplicarCargaImportacaoPonto as unknown as { __validator?: (v: unknown) => unknown })
      .__validator;
    expect(validator).toBeTypeOf("function");
    expect(() => validator!({ cargaId: "------------------------------------" })).toThrow(/não encontrada/i);
    expect(() => validator!({ cargaId: "abc" })).toThrow(/não encontrada/i);
    expect(aplicarCargaPontoNoBanco).not.toHaveBeenCalled();
  });
});
