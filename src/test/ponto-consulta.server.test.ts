// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  consultarBatidasDoLideradoNoServidor,
  listarEscopoConsultaPontoNoBanco,
  tangerinoIdDoLideradoAutorizado,
} from "@/lib/ponto-consulta.server";

const USER = "11111111-1111-4111-8111-111111111111";

type Result = { data: unknown; error: unknown };

function adminFake(handlers: Record<string, (args: { col?: string | undefined; val?: unknown }) => Result>) {
  return {
    from: (table: string) => ({
      select: () => {
        const state: { col?: string | undefined; val?: unknown; op?: string } = {};
        const api: Record<string, unknown> = {};
        api["eq"] = (col: string, val: unknown) => {
          state.col = col;
          state.val = val;
          state.op = "eq";
          return api;
        };
        api["in"] = (col: string, val: unknown) => {
          state.col = col;
          state.val = val;
          state.op = "in";
          return api;
        };
        api["maybeSingle"] = async () => handlers[table]!({ col: state.col, val: state.val });
        api["then"] = (resolve: (v: Result) => unknown, reject?: (e: unknown) => unknown) =>
          Promise.resolve(handlers[table]!({ col: state.col, val: state.val })).then(resolve, reject);
        return api;
      },
    }),
  };
}

describe("ponto-consulta.server", () => {
  it("monta escopo sem materializar tangerino_id na resposta", async () => {
    let profilesCalls = 0;
    const admin = adminFake({
      profiles: ({ col }) => {
        profilesCalls += 1;
        if (col === "id" || profilesCalls === 1) {
          return { data: { email: "lider@cronos.test", is_active: true }, error: null };
        }
        return {
          data: [{ email: "clt@cronos.test", full_name: "Ana - Cronos Logistics", is_active: true }],
          error: null,
        };
      },
      departamento_relacoes: () => ({
        data: [
          { lider_email: "lider@cronos.test", liderado_email: "clt@cronos.test" },
          { lider_email: "lider@cronos.test", liderado_email: "coord@cronos.test" },
        ],
        error: null,
      }),
      ponto_mapeamento: () => ({
        data: [
          {
            email_corporativo: "clt@cronos.test",
            sharepoint_item_id: "1",
            participa_controle: true,
            tangerino_id: "tg-interno-secreto",
            situacao: "ATIVO",
          },
          {
            email_corporativo: "coord@cronos.test",
            sharepoint_item_id: "2",
            participa_controle: false,
            tangerino_id: null,
            situacao: "ATIVO",
          },
        ],
        error: null,
      }),
    });

    const out = await listarEscopoConsultaPontoNoBanco(USER, {
      admin: admin as never,
    });
    expect(out.erro).toBeNull();
    expect(out.temLiderados).toBe(true);
    expect(out.consultaveis).toBe(1);
    expect(out.profissionais).toEqual([
      { email: "clt@cronos.test", nome: "Ana", situacao: "ATIVO", podeConsultar: true },
      { email: "coord@cronos.test", nome: null, situacao: "ATIVO", podeConsultar: false },
    ]);
    expect(JSON.stringify(out)).not.toContain("tg-interno-secreto");
    expect(JSON.stringify(out)).not.toMatch(/tangerino/i);
  });

  it("resolve ID interno só para liderado autorizado", async () => {
    const admin = adminFake({
      profiles: () => ({ data: { email: "lider@cronos.test", is_active: true }, error: null }),
      departamento_relacoes: () => ({
        data: [{ lider_email: "lider@cronos.test", liderado_email: "clt@cronos.test" }],
        error: null,
      }),
      ponto_mapeamento: () => ({
        data: [
          {
            email_corporativo: "clt@cronos.test",
            sharepoint_item_id: "1",
            participa_controle: true,
            tangerino_id: "tg-ok",
            situacao: null,
          },
        ],
        error: null,
      }),
    });

    await expect(
      tangerinoIdDoLideradoAutorizado(USER, "clt@cronos.test", { admin: admin as never }),
    ).resolves.toBe("tg-ok");
    await expect(
      tangerinoIdDoLideradoAutorizado(USER, "outro@cronos.test", { admin: admin as never }),
    ).resolves.toBeNull();
  });

  it("falha amigável sem vazar detalhes quando a leitura quebra", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const admin = {
      from: () => {
        throw new Error("falha-interna-xyz");
      },
    };
    const out = await listarEscopoConsultaPontoNoBanco(USER, { admin: admin as never });
    expect(out.erro).toMatch(/não foi possível carregar o escopo/i);
    expect(out.profissionais).toEqual([]);
    expect(JSON.stringify(out)).not.toContain("falha-interna-xyz");
    spy.mockRestore();
  });

  it("consulta batidas do liderado autorizado sem expor employeeId", async () => {
    const admin = adminFake({
      profiles: () => ({ data: { email: "lider@cronos.test", is_active: true }, error: null }),
      departamento_relacoes: () => ({
        data: [{ lider_email: "lider@cronos.test", liderado_email: "clt@cronos.test" }],
        error: null,
      }),
      ponto_mapeamento: () => ({
        data: [
          {
            email_corporativo: "clt@cronos.test",
            sharepoint_item_id: "1",
            participa_controle: true,
            tangerino_id: "tg-interno-42",
            situacao: "ATIVO",
          },
        ],
        error: null,
      }),
    });

    const consultarBatidas = vi.fn(async () => ({
      content: [
        {
          id: "9",
          employeeId: "tg-interno-42",
          employeeName: "Ana",
          status: "APPROVED",
          dateInMillis: 1_000,
          dateOutMillis: 2_000,
          date: "2026-03-01",
        },
      ],
      page: 0,
      size: 100,
      totalElements: 1,
      totalPages: 1,
      last: true,
    }));

    const out = await consultarBatidasDoLideradoNoServidor(
      USER,
      { email: "clt@cronos.test", dataInicio: "2026-03-01", dataFim: "2026-03-01" },
      { admin: admin as never, consultarBatidas },
    );

    expect(consultarBatidas).toHaveBeenCalledWith(
      expect.objectContaining({ employeeId: "tg-interno-42", dataInicio: "2026-03-01" }),
    );
    expect(out.erro).toBeNull();
    expect(out.batidas).toHaveLength(1);
    expect(out.batidas[0]).toMatchObject({ id: "9", nome: "Ana", status: "APPROVED" });
    expect(JSON.stringify(out)).not.toContain("tg-interno-42");
    expect(JSON.stringify(out)).not.toMatch(/employeeId|tangerino/i);
  });

  it("nega consulta fora do escopo sem chamar Tangerino", async () => {
    const admin = adminFake({
      profiles: () => ({ data: { email: "lider@cronos.test", is_active: true }, error: null }),
      departamento_relacoes: () => ({
        data: [{ lider_email: "lider@cronos.test", liderado_email: "clt@cronos.test" }],
        error: null,
      }),
      ponto_mapeamento: () => ({
        data: [
          {
            email_corporativo: "clt@cronos.test",
            sharepoint_item_id: "1",
            participa_controle: true,
            tangerino_id: "tg-ok",
            situacao: null,
          },
        ],
        error: null,
      }),
    });
    const consultarBatidas = vi.fn();
    const out = await consultarBatidasDoLideradoNoServidor(
      USER,
      { email: "outro@cronos.test", dataInicio: "2026-03-01", dataFim: "2026-03-01" },
      { admin: admin as never, consultarBatidas },
    );
    expect(consultarBatidas).not.toHaveBeenCalled();
    expect(out.erro).toMatch(/ponto deste profissional/i);
    expect(out.batidas).toEqual([]);
  });
});
