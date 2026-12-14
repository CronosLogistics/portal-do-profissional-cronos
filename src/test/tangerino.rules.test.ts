import { describe, expect, it } from "vitest";
import {
  erroAmigavelTangerino,
  MAX_DIAS_CONSULTA_PONTO,
  normalizarBatidaTangerino,
  parsePaginaBatidasTangerino,
  periodoConsultaParaMillis,
  validarEmployeeIdTangerino,
  validarPaginacaoTangerino,
} from "@/lib/tangerino.rules";

describe("tangerino.rules — datas", () => {
  it("converte bordas do dia civil BR para millis", () => {
    const p = periodoConsultaParaMillis("2026-03-10", "2026-03-10");
    expect(p.startDateInMillis).toBe(Date.parse("2026-03-10T00:00:00.000-03:00"));
    expect(p.endDateInMillis).toBe(Date.parse("2026-03-10T23:59:59.999-03:00"));
  });

  it("aceita intervalo de até 62 dias inclusivos", () => {
    expect(() => periodoConsultaParaMillis("2026-01-01", "2026-03-03")).not.toThrow();
    const dias = MAX_DIAS_CONSULTA_PONTO;
    expect(dias).toBe(62);
  });

  it("rejeita intervalo invertido", () => {
    expect(() => periodoConsultaParaMillis("2026-03-10", "2026-03-09")).toThrow(
      /data inicial não pode ser posterior/i,
    );
  });

  it("rejeita período acima de 62 dias", () => {
    expect(() => periodoConsultaParaMillis("2026-01-01", "2026-03-05")).toThrow(/62 dias/i);
  });

  it("rejeita data civil inválida", () => {
    expect(() => periodoConsultaParaMillis("2026-02-30", "2026-02-30")).toThrow(/período de datas válido/i);
    expect(() => periodoConsultaParaMillis("10/03/2026", "10/03/2026")).toThrow(/período de datas válido/i);
  });
});

describe("tangerino.rules — parse", () => {
  const fixture = {
    content: [
      {
        id: 99,
        employeeId: 42,
        employeeName: "Ana",
        status: "APPROVED",
        dateIn: 1_710_057_600_000,
        dateOut: 1_710_086_400_000,
        date: "2024-03-10",
      },
    ],
    number: 0,
    size: 100,
    totalElements: 1,
    totalPages: 1,
    last: true,
  };

  it("parseia página Spring com content", () => {
    const pagina = parsePaginaBatidasTangerino(fixture);
    expect(pagina.content).toHaveLength(1);
    expect(pagina.content[0]).toEqual({
      id: "99",
      employeeId: "42",
      employeeName: "Ana",
      status: "APPROVED",
      dateInMillis: 1_710_057_600_000,
      dateOutMillis: 1_710_086_400_000,
      date: "2024-03-10",
      ajuste: null,
    });
    expect(pagina.page).toBe(0);
    expect(pagina.totalElements).toBe(1);
    expect(pagina.last).toBe(true);
  });

  it("rejeita payload sem content", () => {
    expect(() => parsePaginaBatidasTangerino({ totalElements: 0 })).toThrow(/formato inesperado/i);
    expect(() => parsePaginaBatidasTangerino(null)).toThrow(/formato inesperado/i);
  });

  it("normaliza batida com campos ausentes", () => {
    expect(normalizarBatidaTangerino({ id: "1" })).toMatchObject({
      id: "1",
      employeeId: null,
      employeeName: null,
      status: null,
      dateInMillis: null,
      dateOutMillis: null,
      date: null,
      ajuste: null,
    });
  });
});

describe("tangerino.rules — validação e erros", () => {
  it("valida employeeId e paginação", () => {
    expect(validarEmployeeIdTangerino("emp-42")).toBe("emp-42");
    expect(() => validarEmployeeIdTangerino("")).toThrow(/não foi possível consultar/i);
    expect(() => validarEmployeeIdTangerino("a b")).toThrow(/não foi possível consultar/i);
    expect(validarPaginacaoTangerino(undefined, undefined)).toEqual({ page: 0, size: 100 });
    expect(() => validarPaginacaoTangerino(-1, 10)).toThrow(/não foi possível consultar/i);
    expect(() => validarPaginacaoTangerino(0, 500)).toThrow(/não foi possível consultar/i);
  });

  it("erro amigável não reencaminha token nem detalhes brutos", () => {
    const err = erroAmigavelTangerino({
      message: "Authorization Basic segredo-super-token status=401",
    });
    expect(err.message).toMatch(/autenticar/i);
    expect(err.message).not.toContain("segredo-super-token");
    expect(erroAmigavelTangerino(new Error("The operation was aborted due to timeout")).message).toMatch(
      /tempo limite/i,
    );
  });
});
