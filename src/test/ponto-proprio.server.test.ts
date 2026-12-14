// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { consultarMeuPontoNoServidor } from "@/lib/ponto-proprio.server";
import { respostaContemCampoTangerino } from "@/lib/ponto-mapeamento-staging.rules";

const USER = "11111111-1111-4111-8111-111111111111";
const AGORA = new Date("2026-03-10T15:00:00.000Z");

type Result = { data: unknown; error: unknown };

function adminFake(
  handlers: Record<string, (args: { col?: string | undefined; val?: unknown }) => Result>,
) {
  return {
    from: (table: string) => ({
      select: () => {
        const state: { col?: string; val?: unknown } = {};
        const api: Record<string, unknown> = {};
        api["eq"] = (col: string, val: unknown) => {
          state.col = col;
          state.val = val;
          return api;
        };
        api["maybeSingle"] = async () => handlers[table]!({ col: state.col, val: state.val });
        return api;
      },
    }),
  };
}

function pagina(content: unknown[]) {
  return {
    content,
    page: 0,
    size: 100,
    totalElements: content.length,
    totalPages: 1,
    last: true,
  };
}

const escala = {
  id: "77",
  name: "Comercial",
  ignoreHoliday: true,
  inactive: false,
  timetable: [
    {
      day: 3,
      startShift1: 39_600_000,
      endShift1: 54_000_000,
      startShift2: 57_600_000,
      endShift2: 75_600_000,
      startShift3: null,
      endShift3: null,
      startShift4: null,
      endShift4: null,
      startShift5: null,
      endShift5: null,
      startShift6: null,
      endShift6: null,
    },
  ],
};

describe("ponto-proprio.server", () => {
  it("recusa perfil inativo antes do Tangerino", async () => {
    const consultarBatidas = vi.fn();
    const admin = adminFake({
      profiles: () => ({ data: { email: "ana@cronos.test", is_active: false }, error: null }),
    });
    await expect(
      consultarMeuPontoNoServidor(USER, {}, { admin: admin as never, consultarBatidas, agora: AGORA }),
    ).rejects.toThrow(/não disponível/i);
    expect(consultarBatidas).not.toHaveBeenCalled();
  });

  it("usuário sem e-mail não chama Tangerino", async () => {
    const consultarBatidas = vi.fn();
    const admin = adminFake({
      profiles: () => ({ data: { email: "  ", is_active: true }, error: null }),
    });
    const out = await consultarMeuPontoNoServidor(
      USER,
      {},
      { admin: admin as never, consultarBatidas, agora: AGORA },
    );
    expect(out.motivoInelegibilidade).toBe("sem_email");
    expect(consultarBatidas).not.toHaveBeenCalled();
  });

  it("usuário sem mapeamento não chama Tangerino", async () => {
    const consultarBatidas = vi.fn();
    const admin = adminFake({
      profiles: () => ({ data: { email: "ana@cronos.test", is_active: true }, error: null }),
      ponto_mapeamento: () => ({ data: null, error: null }),
    });
    await expect(
      consultarMeuPontoNoServidor(
        USER,
        { email: "outro@cronos.test" },
        { admin: admin as never, consultarBatidas, agora: AGORA },
      ),
    ).rejects.toThrow(/próprio ponto/i);
    const out = await consultarMeuPontoNoServidor(
      USER,
      {},
      { admin: admin as never, consultarBatidas, agora: AGORA },
    );
    expect(out.motivoInelegibilidade).toBe("sem_mapeamento");
    expect(consultarBatidas).not.toHaveBeenCalled();
  });

  it("não participante e sem ID não chamam Tangerino", async () => {
    const consultarBatidas = vi.fn();
    const adminNao = adminFake({
      profiles: () => ({ data: { email: "pj@cronos.test", is_active: true }, error: null }),
      ponto_mapeamento: ({ val }) => {
        expect(val).toBe("pj@cronos.test");
        return {
          data: {
            email_corporativo: "pj@cronos.test",
            sharepoint_item_id: "1",
            participa_controle: false,
            tangerino_id: null,
            situacao: "ATIVO",
          },
          error: null,
        };
      },
    });
    const nao = await consultarMeuPontoNoServidor(
      USER,
      {},
      { admin: adminNao as never, consultarBatidas, agora: AGORA },
    );
    expect(nao.motivoInelegibilidade).toBe("nao_participa");

    const adminSemId = adminFake({
      profiles: () => ({ data: { email: "clt@cronos.test", is_active: true }, error: null }),
      ponto_mapeamento: () => ({
        data: {
          email_corporativo: "clt@cronos.test",
          sharepoint_item_id: "2",
          participa_controle: true,
          tangerino_id: null,
          situacao: "ATIVO",
        },
        error: null,
      }),
    });
    const semId = await consultarMeuPontoNoServidor(
      USER,
      {},
      { admin: adminSemId as never, consultarBatidas, agora: AGORA },
    );
    expect(semId.motivoInelegibilidade).toBe("sem_id");
    expect(consultarBatidas).not.toHaveBeenCalled();
  });

  it("consulta só o ID do próprio mapeamento e sanitiza o DTO", async () => {
    const consultarBatidas = vi.fn(async (args: { employeeId: string }) => {
      expect(args.employeeId).toBe("4242");
      return pagina([
        {
          id: "1",
          employeeId: "4242",
          employeeName: "Ana",
          status: "APPROVED",
          dateInMillis: Date.parse("2026-03-10T11:00:00.000Z"),
          dateOutMillis: Date.parse("2026-03-10T15:00:00.000Z"),
          date: "2026-03-10",
          ajuste: false,
        },
        {
          id: "2",
          employeeId: "4242",
          employeeName: "Ana",
          status: "APPROVED",
          dateInMillis: Date.parse("2026-03-10T16:00:00.000Z"),
          dateOutMillis: Date.parse("2026-03-10T21:00:00.000Z"),
          date: "2026-03-10",
          ajuste: false,
        },
      ]);
    });
    const consultarEscala = vi.fn(async (id: string) => {
      expect(id).toBe("4242");
      return escala;
    });
    const admin = adminFake({
      profiles: ({ col, val }) => {
        expect(col).toBe("id");
        expect(val).toBe(USER);
        return { data: { email: "Ana@Cronos.Test", is_active: true }, error: null };
      },
      ponto_mapeamento: ({ col, val }) => {
        expect(col).toBe("email_corporativo");
        expect(val).toBe("ana@cronos.test");
        return {
          data: {
            email_corporativo: "ana@cronos.test",
            sharepoint_item_id: "9",
            participa_controle: true,
            tangerino_id: "4242",
            situacao: "ATIVO",
          },
          error: null,
        };
      },
    });

    const out = await consultarMeuPontoNoServidor(
      USER,
      { data: "2026-03-10" },
      {
        admin: admin as never,
        agora: AGORA,
        consultarBatidas: consultarBatidas as never,
        consultarEscala: consultarEscala as never,
      },
    );

    expect(out.elegivel).toBe(true);
    expect(out.situacao).toBe("encerrado");
    expect(out.previsaoDisponivel).toBe(true);
    expect(respostaContemCampoTangerino(out)).toBe(false);
    expect(JSON.stringify(out)).not.toMatch(/4242|employeeId|tangerino/i);
    expect(consultarBatidas).toHaveBeenCalledTimes(1);
  });

  it("falha de batidas vira erro temporário", async () => {
    const admin = adminFake({
      profiles: () => ({ data: { email: "ana@cronos.test", is_active: true }, error: null }),
      ponto_mapeamento: () => ({
        data: {
          email_corporativo: "ana@cronos.test",
          sharepoint_item_id: "9",
          participa_controle: true,
          tangerino_id: "4242",
          situacao: "ATIVO",
        },
        error: null,
      }),
    });
    const out = await consultarMeuPontoNoServidor(
      USER,
      { data: "2026-03-10" },
      {
        admin: admin as never,
        agora: AGORA,
        consultarBatidas: async () => {
          throw new Error("A API Tangerino está temporariamente indisponível. Tente novamente.");
        },
      },
    );
    expect(out.situacao).toBe("erro");
    expect(out.erro).toMatch(/Tangerino/i);
    expect(JSON.stringify(out)).not.toContain("4242");
  });

  it("falha de escala mantém batidas e previsão indisponível", async () => {
    const admin = adminFake({
      profiles: () => ({ data: { email: "ana@cronos.test", is_active: true }, error: null }),
      ponto_mapeamento: () => ({
        data: {
          email_corporativo: "ana@cronos.test",
          sharepoint_item_id: "9",
          participa_controle: true,
          tangerino_id: "4242",
          situacao: "ATIVO",
        },
        error: null,
      }),
    });
    const out = await consultarMeuPontoNoServidor(
      USER,
      { data: "2026-03-10" },
      {
        admin: admin as never,
        agora: AGORA,
        consultarBatidas: async () =>
          pagina([
            {
              id: "1",
              employeeId: "4242",
              employeeName: "Ana",
              status: "APPROVED",
              dateInMillis: Date.parse("2026-03-10T11:00:00.000Z"),
              dateOutMillis: null,
              date: "2026-03-10",
            },
          ]) as never,
        consultarEscala: async () => {
          throw new Error("falha escala");
        },
        consultarColaborador: async () => {
          throw new Error("falha colaborador");
        },
      },
    );
    expect(out.situacao).toBe("em_andamento");
    expect(out.previsaoDisponivel).toBe(false);
    expect(out.previstoSaidaIso).toBeNull();
    expect(JSON.stringify(out)).not.toContain("4242");
  });

  it("no dia atual consulta a escala e calcula a previsão", async () => {
    const consultarEscala = vi.fn(async () => escala);
    const consultarColaborador = vi.fn();
    const consultarFeriados = vi.fn();
    const admin = adminFake({
      profiles: () => ({ data: { email: "ana@cronos.test", is_active: true }, error: null }),
      ponto_mapeamento: () => ({
        data: {
          email_corporativo: "ana@cronos.test",
          sharepoint_item_id: "9",
          participa_controle: true,
          tangerino_id: "4242",
          situacao: "ATIVO",
        },
        error: null,
      }),
    });
    const out = await consultarMeuPontoNoServidor(
      USER,
      { data: "2026-03-10" },
      {
        admin: admin as never,
        agora: AGORA,
        consultarBatidas: async () =>
          pagina([
            {
              id: "1",
              employeeId: "4242",
              employeeName: "Ana",
              status: "APPROVED",
              dateInMillis: Date.parse("2026-03-10T11:00:00.000Z"),
              dateOutMillis: null,
              date: "2026-03-10",
            },
          ]) as never,
        consultarEscala: consultarEscala as never,
        consultarColaborador: consultarColaborador as never,
        consultarFeriados: consultarFeriados as never,
      },
    );
    expect(consultarEscala).toHaveBeenCalledWith("4242");
    expect(consultarColaborador).not.toHaveBeenCalled();
    expect(out.previsaoDisponivel).toBe(true);
    expect(out.previstoSaidaIso).toBe("2026-03-10T21:00:00.000Z");
    expect(out.codigoPrevisao).toBeNull();
  });

  it("em dia passado consulta batidas e não consulta a escala atual", async () => {
    const consultarBatidas = vi.fn(async (args: { dataInicio: string; dataFim: string }) => {
      expect(args.dataInicio).toBe("2026-03-08");
      expect(args.dataFim).toBe("2026-03-10");
      return pagina([
        {
          id: "1",
          employeeId: "4242",
          employeeName: "Ana",
          status: "APPROVED",
          dateInMillis: Date.parse("2026-03-09T11:00:00.000Z"),
          dateOutMillis: Date.parse("2026-03-09T20:00:00.000Z"),
          date: "2026-03-09",
        },
      ]);
    });
    const consultarEscala = vi.fn();
    const consultarColaborador = vi.fn();
    const consultarFeriados = vi.fn();
    const admin = adminFake({
      profiles: () => ({ data: { email: "ana@cronos.test", is_active: true }, error: null }),
      ponto_mapeamento: () => ({
        data: {
          email_corporativo: "ana@cronos.test",
          sharepoint_item_id: "9",
          participa_controle: true,
          tangerino_id: "4242",
          situacao: "ATIVO",
        },
        error: null,
      }),
    });
    const out = await consultarMeuPontoNoServidor(
      USER,
      { data: "2026-03-09" },
      {
        admin: admin as never,
        agora: AGORA,
        consultarBatidas: consultarBatidas as never,
        consultarEscala: consultarEscala as never,
        consultarColaborador: consultarColaborador as never,
        consultarFeriados: consultarFeriados as never,
      },
    );
    expect(consultarBatidas).toHaveBeenCalled();
    expect(consultarEscala).not.toHaveBeenCalled();
    expect(consultarColaborador).not.toHaveBeenCalled();
    expect(consultarFeriados).not.toHaveBeenCalled();
    expect(out.batidas).toHaveLength(1);
    expect(out.previsaoDisponivel).toBe(false);
    expect(out.previstoSaidaIso).toBeNull();
    expect(out.saidaRealDisponivel).toBe(false);
    expect(out.saidaRealIso).toBeNull();
    expect(out.codigoPrevisao).toBe("escala_historica_indisponivel");
    expect(out.motivoPrevisao).toMatch(/batidas históricas/i);
    expect(JSON.stringify(out)).not.toContain("4242");
  });
});
