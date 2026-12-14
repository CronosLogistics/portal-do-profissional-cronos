// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadEnv } from "vite";
import {
  authorizationBasicTangerino,
  carregarConfigTangerino,
  normalizarTokenTangerino,
  TANGERINO_EMPLOYER_BASE_DEFAULT,
  TANGERINO_PUNCH_BASE_DEFAULT,
} from "@/lib/tangerino.config";
import {
  consultarBatidasTangerino,
  consultarCalendariosFeriadoTangerino,
  consultarColaboradorTangerino,
  consultarEscalaDoColaboradorTangerino,
  testarConexaoTangerino,
} from "@/lib/tangerino.server";

/** Injeta TANGERINO_* do .env em process.env (Vitest não expõe vars sem VITE_ por padrão). */
function carregarEnvTangerinoLocal() {
  const env = loadEnv("development", process.cwd(), "");
  for (const [k, v] of Object.entries(env)) {
    if (k.startsWith("TANGERINO_") && process.env[k] == null) process.env[k] = v;
  }
}

const TOKEN = "token-teste-abc";

function configBase(over: Partial<ReturnType<typeof carregarConfigTangerino>> = {}) {
  return {
    token: TOKEN,
    employerBaseUrl: TANGERINO_EMPLOYER_BASE_DEFAULT,
    punchBaseUrl: TANGERINO_PUNCH_BASE_DEFAULT,
    timeoutMs: 5_000,
    ...over,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("tangerino.config", () => {
  it("normaliza token com prefixo Basic e monta Authorization", () => {
    expect(normalizarTokenTangerino("Basic abc123")).toBe("abc123");
    expect(authorizationBasicTangerino("Basic abc123")).toBe("Basic abc123");
    expect(authorizationBasicTangerino("abc123")).toBe("Basic abc123");
  });

  it("carrega defaults e exige token", () => {
    expect(() => carregarConfigTangerino({})).toThrow(/não configurada/i);
    const cfg = carregarConfigTangerino({
      TANGERINO_TOKEN: "  Basic  xyz  ",
      TANGERINO_TIMEOUT_MS: "15000",
    });
    expect(cfg.token).toBe("xyz");
    expect(cfg.timeoutMs).toBe(15_000);
    expect(cfg.employerBaseUrl).toBe(TANGERINO_EMPLOYER_BASE_DEFAULT);
    expect(cfg.punchBaseUrl).toBe(TANGERINO_PUNCH_BASE_DEFAULT);
  });

  it("rejeita URL não https", () => {
    expect(() =>
      carregarConfigTangerino({
        TANGERINO_TOKEN: "t",
        TANGERINO_EMPLOYER_BASE_URL: "http://employer.tangerino.com.br",
      }),
    ).toThrow(/inválida/i);
  });
});

describe("tangerino.server — mocks", () => {
  it("testarConexao envia Authorization Basic sem duplicar prefixo", async () => {
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe(`${TANGERINO_EMPLOYER_BASE_DEFAULT}/test`);
      const h = new Headers(init?.headers);
      expect(h.get("Authorization")).toBe(`Basic ${TOKEN}`);
      return new Response(JSON.stringify({ message: "Hello, Cronos." }), { status: 200 });
    });

    const out = await testarConexaoTangerino({ config: configBase(), fetchImpl: fetchImpl as typeof fetch });
    expect(out.ok).toBe(true);
    expect(out.mensagem).toMatch(/Hello/i);
  });

  it("consulta batidas monta query de datas e employeeId", async () => {
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      const u = new URL(url);
      expect(u.origin + u.pathname.replace(/\/$/, "")).toBe(TANGERINO_PUNCH_BASE_DEFAULT);
      expect(u.searchParams.get("employeeId")).toBe("42");
      expect(u.searchParams.get("startDateInMillis")).toBe(
        String(Date.parse("2026-03-01T00:00:00.000-03:00")),
      );
      expect(u.searchParams.get("endDateInMillis")).toBe(
        String(Date.parse("2026-03-07T23:59:59.999-03:00")),
      );
      expect(u.searchParams.get("page")).toBe("0");
      expect(u.searchParams.get("size")).toBe("50");
      const h = new Headers(init?.headers);
      expect(h.get("Authorization")).toBe(`Basic ${TOKEN}`);
      expect(JSON.stringify(init?.headers)).not.toContain("VITE_");

      return new Response(
        JSON.stringify({
          content: [
            {
              id: 1,
              employeeId: 42,
              employeeName: "Ana",
              status: "APPROVED",
              dateIn: 1000,
              dateOut: 2000,
              date: "2026-03-01",
            },
          ],
          number: 0,
          size: 50,
          totalElements: 1,
          totalPages: 1,
          last: true,
        }),
        { status: 200 },
      );
    });

    const pagina = await consultarBatidasTangerino(
      {
        employeeId: "42",
        dataInicio: "2026-03-01",
        dataFim: "2026-03-07",
        page: 0,
        size: 50,
      },
      { config: configBase(), fetchImpl: fetchImpl as typeof fetch },
    );

    expect(pagina.content[0]?.employeeId).toBe("42");
    expect(pagina.content[0]?.status).toBe("APPROVED");
    expect(JSON.stringify(pagina)).not.toContain(TOKEN);
  });

  it("mapeia 401/500 para erros amigáveis sem vazar corpo", async () => {
    const fetch401 = vi.fn(async () => new Response("token=segredo-xyz", { status: 401 }));
    await expect(
      testarConexaoTangerino({ config: configBase(), fetchImpl: fetch401 as typeof fetch }),
    ).rejects.toThrow(/autenticar/i);

    const fetch500 = vi.fn(async () => new Response("stacktrace", { status: 500 }));
    await expect(
      consultarBatidasTangerino(
        { employeeId: "1", dataInicio: "2026-03-01", dataFim: "2026-03-01" },
        { config: configBase(), fetchImpl: fetch500 as typeof fetch },
      ),
    ).rejects.toThrow(/indisponível/i);
  });

  it("timeout vira mensagem amigável", async () => {
    const fetchImpl = vi.fn(async () => {
      const err = new Error("The operation was aborted due to timeout");
      err.name = "TimeoutError";
      throw err;
    });
    await expect(
      testarConexaoTangerino({ config: configBase(), fetchImpl: fetchImpl as typeof fetch }),
    ).rejects.toThrow(/tempo limite/i);
  });

  it("consulta escala do colaborador sem enviar date e sem vazar token", async () => {
    const fetchImpl = vi.fn(async (url: string) => {
      expect(url).toBe(`${TANGERINO_EMPLOYER_BASE_DEFAULT}/employee-work-schedule/42`);
      expect(url).not.toContain("date=");
      return new Response(
        JSON.stringify({
          id: 7,
          name: "Comercial",
          ignoreHoliday: false,
          inactive: false,
          workScheduleTimetableList: [{ day: 3, startShift1: 39600000, endShift2: 75600000 }],
        }),
        { status: 200 },
      );
    });
    const escala = await consultarEscalaDoColaboradorTangerino("42", {
      config: configBase(),
      fetchImpl: fetchImpl as typeof fetch,
    });
    expect(escala.timetable[0]?.day).toBe(3);
    expect(JSON.stringify(escala)).not.toContain(TOKEN);
  });

  it("consulta colaborador por tangerinoId e calendário de feriados", async () => {
    const fetchColab = vi.fn(async (url: string) => {
      const u = new URL(url);
      expect(u.pathname).toBe("/employee/find");
      expect(u.searchParams.get("tangerinoId")).toBe("42");
      return new Response(
        JSON.stringify({
          id: 42,
          currentWorkSchedule: { id: 7, ignoreHoliday: true, workScheduleTimetableList: [] },
        }),
        { status: 200 },
      );
    });
    const colab = await consultarColaboradorTangerino("42", {
      config: configBase(),
      fetchImpl: fetchColab as typeof fetch,
    });
    expect(colab.currentWorkSchedule?.ignoreHoliday).toBe(true);

    const fetchFeriado = vi.fn(async (url: string) => {
      const u = new URL(url);
      expect(u.pathname).toBe("/holiday-calendar/");
      expect(u.searchParams.get("year")).toBe("2026");
      return new Response(
        JSON.stringify({
          list: [{ id: 1, name: "Nacional", year: 2026, holidays: [{ date: "2026-12-25" }] }],
        }),
        { status: 200 },
      );
    });
    const calendarios = await consultarCalendariosFeriadoTangerino(2026, {
      config: configBase(),
      fetchImpl: fetchFeriado as typeof fetch,
    });
    expect(calendarios[0]?.holidays[0]?.date).toBe("2026-12-25");
  });

  it("rejeita resposta punch sem content", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    await expect(
      consultarBatidasTangerino(
        { employeeId: "1", dataInicio: "2026-03-01", dataFim: "2026-03-01" },
        { config: configBase(), fetchImpl: fetchImpl as typeof fetch },
      ),
    ).rejects.toThrow(/formato inesperado/i);
  });
});

describe("tangerino.server — smoke opcional", () => {
  carregarEnvTangerinoLocal();
  const temToken = Boolean(process.env["TANGERINO_TOKEN"]?.trim());

  it.skipIf(!temToken)("testarConexao contra employer real quando TANGERINO_TOKEN existe", async () => {
    const out = await testarConexaoTangerino();
    expect(out.ok).toBe(true);
  });
});
