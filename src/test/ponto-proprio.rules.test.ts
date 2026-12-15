import { describe, expect, it } from "vitest";
import {
  avaliarFeriadoDoDia,
  batidaPertenceAoDia,
  calcularPrevisaoSaida,
  calcularSaidaReal,
  classificarMeuPonto,
  CODIGO_ESCALA_HISTORICA_INDISPONIVEL,
  dataCivilNoFuso,
  diaSemanaTangerino,
  garantirRespostaMeuPontoSegura,
  instanteDoOffsetEscala,
  jornadaPrevistaDoTurno,
  previsaoEscalaHistoricaIndisponivel,
  tempoRestanteAteSaida,
  validarInputConsultaMeuPonto,
} from "@/lib/ponto-proprio.rules";
import {
  deveCarregarEscopoPontoLiderados,
  temCargoLiderancaPonto,
} from "@/lib/ponto-proprio-acesso";
import type { CalendarioFeriadoTangerino, EscalaTangerino } from "@/lib/tangerino.rules";

const DIA = "2026-03-10"; // terça
const agoraMeioDia = new Date("2026-03-10T15:00:00.000Z"); // 12:00 SP

function isoSp(hora: string): string {
  return new Date(`${DIA}T${hora}:00.000-03:00`).toISOString();
}

function batida(
  entrada: string | null,
  saida: string | null,
  status = "APPROVED",
  extra: { id?: string; ajuste?: boolean } = {},
) {
  return {
    id: extra.id ?? `${entrada}-${saida}`,
    nome: "Ana",
    status,
    date: DIA,
    entradaIso: entrada ? isoSp(entrada) : null,
    saidaIso: saida ? isoSp(saida) : null,
    ajuste: extra.ajuste ?? null,
  };
}

function escalaPadrao(over: Partial<EscalaTangerino> = {}): EscalaTangerino {
  return {
    id: "10",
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
    ...over,
  };
}

it("soma a jornada prevista pelos turnos da escala", () => {
  expect(jornadaPrevistaDoTurno(escalaPadrao().timetable[0]!)).toBe(9 * 3_600_000);
  expect(previsaoOk.jornadaPrevistaMs).toBe(9 * 3_600_000);
});

const previsaoOk = calcularPrevisaoSaida({
  dataCivil: DIA,
  escala: escalaPadrao(),
  calendarios: [],
  falhaEscala: false,
  falhaCalendario: false,
});

describe("ponto-proprio.rules — fuso e acesso", () => {
  it("identifica terça no fuso de São Paulo e o offset oficial de 8h", () => {
    expect(diaSemanaTangerino(DIA)).toBe(3);
    expect(dataCivilNoFuso(new Date("2026-03-10T02:30:00.000Z"))).toBe("2026-03-09");
    const oito = instanteDoOffsetEscala(DIA, 39_600_000);
    expect(oito).toBe(Date.parse("2026-03-10T11:00:00.000Z"));
  });

  it("não carrega escopo de liderados sem a permissão ou sem cargo de liderança", () => {
    expect(deveCarregarEscopoPontoLiderados(false, true)).toBe(false);
    expect(deveCarregarEscopoPontoLiderados(true, false)).toBe(false);
    expect(deveCarregarEscopoPontoLiderados(true, true)).toBe(true);
  });

  it("reconhece cargo de liderança só em perfil departamental ativo", () => {
    expect(
      temCargoLiderancaPonto([
        { nivel: "liderado", ativo: true, departamentoId: "10", sistema: false },
      ]),
    ).toBe(false);
    expect(
      temCargoLiderancaPonto([
        { nivel: "coordenador", ativo: true, departamentoId: "10", sistema: false },
      ]),
    ).toBe(true);
    expect(
      temCargoLiderancaPonto([
        { nivel: "lider", ativo: true, departamentoId: null, sistema: true },
      ]),
    ).toBe(false);
  });

  it("rejeita identidade enviada pelo cliente", () => {
    expect(() => validarInputConsultaMeuPonto({ email: "outro@cronos.test" })).toThrow(
      /próprio ponto/i,
    );
    expect(() => validarInputConsultaMeuPonto({ tangerinoId: "42" })).toThrow(/próprio ponto/i);
    expect(validarInputConsultaMeuPonto({ data: DIA })).toEqual({ data: DIA });
  });
});

describe("ponto-proprio.rules — classificação", () => {
  it("classifica entrada e saída simples", () => {
    const out = classificarMeuPonto({
      dataCivil: DIA,
      batidas: [batida("08:00", "17:00")],
      previsao: {
        ...previsaoOk,
        previstoSaidaMs: Date.parse(isoSp("17:00")),
        previstoSaidaIso: isoSp("17:00"),
      },
      agora: agoraMeioDia,
    });
    expect(out.primeiraEntradaIso).toBe(isoSp("08:00"));
    expect(out.batidas[0]?.tipoEntrada).toBe("entrada");
    expect(out.batidas[0]?.tipoSaida).toBe("saida_final");
    expect(out.situacao).toBe("encerrado");
    expect(out.horasTrabalhadasMs).toBe(9 * 3_600_000);
    expect(out.horasDefinitivas).toBe(true);
  });

  it("classifica intervalo e retorno", () => {
    const intervalo = classificarMeuPonto({
      dataCivil: DIA,
      batidas: [batida("08:00", "12:00")],
      previsao: previsaoOk,
      agora: new Date("2026-03-10T15:30:00.000Z"),
    });
    expect(intervalo.situacao).toBe("em_intervalo");
    expect(intervalo.batidas[0]?.tipoSaida).toBe("saida_intervalo");

    const out = classificarMeuPonto({
      dataCivil: DIA,
      batidas: [batida("08:00", "12:00"), batida("13:00", "17:00")],
      previsao: previsaoOk,
      agora: new Date("2026-03-10T21:00:00.000Z"),
    });
    expect(out.batidas.map((b) => [b.tipoEntrada, b.tipoSaida])).toEqual([
      ["entrada", "saida_intervalo"],
      ["retorno", "saida_final"],
    ]);
    expect(out.horasTrabalhadasMs).toBe(8 * 3_600_000);
  });

  it("classifica múltiplos intervalos", () => {
    const out = classificarMeuPonto({
      dataCivil: DIA,
      batidas: [batida("08:00", "10:00"), batida("10:15", "12:00"), batida("13:00", "18:00")],
      previsao: previsaoOk,
      agora: new Date("2026-03-10T21:30:00.000Z"),
    });
    expect(out.batidas.map((b) => b.tipoSaida)).toEqual([
      "saida_intervalo",
      "saida_intervalo",
      "saida_final",
    ]);
    expect(out.horasTrabalhadasMs).toBe((2 + 1.75 + 5) * 3_600_000);
  });

  it("marca período aberto como expediente em andamento e horas parciais", () => {
    const out = classificarMeuPonto({
      dataCivil: DIA,
      batidas: [batida("08:00", null)],
      previsao: previsaoOk,
      agora: new Date("2026-03-10T14:00:00.000Z"), // 11:00 SP
    });
    expect(out.situacao).toBe("em_andamento");
    expect(out.horasParciais).toBe(true);
    expect(out.horasDefinitivas).toBe(false);
    expect(out.horasTrabalhadasMs).toBe(3 * 3_600_000);
  });

  it("trata dia sem batidas", () => {
    const out = classificarMeuPonto({
      dataCivil: DIA,
      batidas: [],
      previsao: previsaoOk,
      agora: agoraMeioDia,
    });
    expect(out.situacao).toBe("nao_iniciado");
    expect(out.primeiraEntradaIso).toBeNull();
    expect(out.horasTrabalhadasMs).toBeNull();
  });

  it("não trata pendente como aprovado", () => {
    const out = classificarMeuPonto({
      dataCivil: DIA,
      batidas: [batida("08:00", "17:00", "PENDING")],
      previsao: previsaoOk,
      agora: agoraMeioDia,
    });
    expect(out.horasDefinitivas).toBe(false);
    expect(out.primeiraEntradaIso).toBeNull();
    expect(out.avisos.some((a) => /pendente/i.test(a))).toBe(true);
  });

  it("não contabiliza rejeitado ou cancelado", () => {
    const out = classificarMeuPonto({
      dataCivil: DIA,
      batidas: [batida("08:00", "12:00", "REJECTED"), batida("13:00", "17:00", "CANCELLED")],
      previsao: previsaoOk,
      agora: agoraMeioDia,
    });
    expect(out.horasTrabalhadasMs).toBe(0);
    expect(out.horasDefinitivas).toBe(false);
    expect(out.batidas).toHaveLength(2);
  });

  it("sinaliza pares inconsistentes sem descartá-los", () => {
    const out = classificarMeuPonto({
      dataCivil: DIA,
      batidas: [
        batida(null, "12:00"),
        batida("13:00", "12:30"),
        batida("08:00", "12:00", "APPROVED", { id: "dup" }),
        batida("08:00", "12:00", "APPROVED", { id: "dup" }),
        batida("11:00", "14:00"),
      ],
      previsao: previsaoOk,
      agora: agoraMeioDia,
    });
    expect(out.situacao).toBe("inconsistente");
    expect(out.horasDefinitivas).toBe(false);
    expect(out.batidas.length).toBe(5);
    expect(out.avisos.join(" ")).toMatch(/entrada|anterior|duplicad|sobrepost/i);
  });

  it("reconhece jornada noturna pela escala", () => {
    const previsao = calcularPrevisaoSaida({
      dataCivil: DIA,
      escala: escalaPadrao({
        timetable: [
          {
            day: 3,
            startShift1: 90_000_000, // 22:00 SP = 01:00 UTC do dia seguinte
            endShift1: 118_800_000, // 06:00 SP do dia seguinte
            startShift2: null,
            endShift2: null,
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
      }),
      calendarios: [],
      falhaEscala: false,
      falhaCalendario: false,
    });
    expect(previsao.jornadaNoturna).toBe(true);
    expect(previsao.previstoSaidaIso).toBe("2026-03-11T09:00:00.000Z");
  });
});

const DIA_SEGUINTE = "2026-03-11";
const ENTRADA_NOTURNA = "2026-03-11T01:00:00.000Z"; // 22:00 SP do dia 10
const SAIDA_NOTURNA = "2026-03-11T09:00:00.000Z"; // 06:00 SP do dia 11
const AGORA_APOS_NOTURNA = new Date("2026-03-11T10:00:00.000Z"); // 07:00 SP do dia 11

function batidaNoturna(
  extra: {
    saida?: string | null;
    status?: string;
    date?: string | null;
    entradaIso?: string | null;
  } = {},
) {
  return {
    id: "noite-1",
    nome: "Ana",
    status: extra.status ?? "APPROVED",
    date: extra.date === undefined ? DIA : extra.date,
    entradaIso: extra.entradaIso === undefined ? ENTRADA_NOTURNA : extra.entradaIso,
    saidaIso: extra.saida === undefined ? SAIDA_NOTURNA : extra.saida,
    ajuste: null,
  };
}

function previsaoNoturna() {
  return calcularPrevisaoSaida({
    dataCivil: DIA,
    escala: escalaPadrao({
      timetable: [
        {
          day: 3,
          startShift1: 90_000_000,
          endShift1: 118_800_000,
          startShift2: null,
          endShift2: null,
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
    }),
    calendarios: [],
    falhaEscala: false,
    falhaCalendario: false,
  });
}

function calendario(holidays: Array<{ date: string | null }>, id = "cal"): CalendarioFeriadoTangerino {
  return {
    id,
    name: id,
    year: 2026,
    holidays: holidays.map((h) => ({ date: h.date, description: "Feriado" })),
  };
}

describe("ponto-proprio.rules — jornada noturna", () => {
  it("atribui a jornada das 22h às 6h somente ao dia da entrada", () => {
    const noite = batidaNoturna();
    expect(dataCivilNoFuso(new Date(ENTRADA_NOTURNA))).toBe(DIA);
    expect(dataCivilNoFuso(new Date(SAIDA_NOTURNA))).toBe(DIA_SEGUINTE);
    expect(batidaPertenceAoDia(noite, DIA)).toBe(true);
    expect(batidaPertenceAoDia(noite, DIA_SEGUINTE)).toBe(false);

    const dia10 = classificarMeuPonto({
      dataCivil: DIA,
      batidas: [noite],
      previsao: previsaoNoturna(),
      agora: AGORA_APOS_NOTURNA,
    });
    const dia11 = classificarMeuPonto({
      dataCivil: DIA_SEGUINTE,
      batidas: [noite],
      previsao: calcularPrevisaoSaida({
        dataCivil: DIA_SEGUINTE,
        escala: escalaPadrao({
          timetable: [
            {
              day: 4,
              startShift1: 39_600_000,
              endShift1: 75_600_000,
              startShift2: null,
              endShift2: null,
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
        }),
        calendarios: [],
        falhaEscala: false,
        falhaCalendario: false,
      }),
      agora: AGORA_APOS_NOTURNA,
    });

    expect(dia10.batidas).toHaveLength(1);
    expect(dia10.primeiraEntradaIso).toBe(ENTRADA_NOTURNA);
    expect(dia10.batidas[0]?.tipoEntrada).toBe("entrada");
    expect(dia10.batidas[0]?.tipoSaida).toBe("saida_final");
    expect(dia10.horasTrabalhadasMs).toBe(8 * 3_600_000);
    expect(dia10.situacao).toBe("encerrado");

    expect(dia11.batidas).toHaveLength(0);
    expect(dia11.primeiraEntradaIso).toBeNull();
    expect(dia11.situacao).not.toBe("em_andamento");
    expect(dia11.situacao).not.toBe("em_intervalo");
    expect(dia11.horasTrabalhadasMs).toBeNull();
    expect((dia10.horasTrabalhadasMs ?? 0) + (dia11.horasTrabalhadasMs ?? 0)).toBe(8 * 3_600_000);
  });

  it("não interpreta a saída das 6h como nova entrada no dia seguinte", () => {
    const dia11 = classificarMeuPonto({
      dataCivil: DIA_SEGUINTE,
      batidas: [batidaNoturna()],
      previsao: previsaoOk,
      agora: AGORA_APOS_NOTURNA,
    });
    expect(dia11.batidas.some((b) => b.tipoEntrada === "entrada")).toBe(false);
    expect(dia11.primeiraEntradaIso).not.toBe(SAIDA_NOTURNA);
    expect(dia11.situacao).not.toBe("em_andamento");
  });

  it("mantém jornada noturna aberta no dia da entrada e fora do dia seguinte", () => {
    const aberta = batidaNoturna({ saida: null });
    const dia10 = classificarMeuPonto({
      dataCivil: DIA,
      batidas: [aberta],
      previsao: previsaoNoturna(),
      agora: new Date("2026-03-11T04:00:00.000Z"), // 01:00 SP do dia 11
    });
    const dia11 = classificarMeuPonto({
      dataCivil: DIA_SEGUINTE,
      batidas: [aberta],
      previsao: previsaoOk,
      agora: new Date("2026-03-11T04:00:00.000Z"),
    });
    expect(dia10.situacao).toBe("em_andamento");
    expect(dia10.batidas).toHaveLength(1);
    expect(dia11.batidas).toHaveLength(0);
    expect(dia11.situacao).not.toBe("em_andamento");
  });

  it("jornada noturna pendente não gera total definitivo nem aparece no dia seguinte", () => {
    const pendente = batidaNoturna({ status: "PENDING" });
    const dia10 = classificarMeuPonto({
      dataCivil: DIA,
      batidas: [pendente],
      previsao: previsaoNoturna(),
      agora: AGORA_APOS_NOTURNA,
    });
    const dia11 = classificarMeuPonto({
      dataCivil: DIA_SEGUINTE,
      batidas: [pendente],
      previsao: previsaoOk,
      agora: AGORA_APOS_NOTURNA,
    });
    expect(dia10.batidas).toHaveLength(1);
    expect(dia10.horasDefinitivas).toBe(false);
    expect(dia10.avisos.some((a) => /pendente/i.test(a))).toBe(true);
    expect(dia11.batidas).toHaveLength(0);
    expect(dia11.horasTrabalhadasMs).toBeNull();
  });

  it("marca jornada noturna com data de referência inconsistente sem inventar entrada", () => {
    const inconsistente = batidaNoturna({
      entradaIso: "horario-invalido",
      date: "data-ilegivel",
    });
    expect(batidaPertenceAoDia(inconsistente, DIA)).toBe(false);
    expect(batidaPertenceAoDia(inconsistente, DIA_SEGUINTE)).toBe(false);

    const dia11 = classificarMeuPonto({
      dataCivil: DIA_SEGUINTE,
      batidas: [inconsistente],
      previsao: previsaoOk,
      agora: AGORA_APOS_NOTURNA,
    });
    expect(dia11.situacao).toBe("inconsistente");
    expect(dia11.primeiraEntradaIso).toBeNull();
    expect(dia11.horasDefinitivas).toBe(false);
    expect(dia11.batidas[0]?.tipoEntrada).not.toBe("entrada");
    expect(dia11.avisos.join(" ")).toMatch(/referência|entrada/i);
  });
});

describe("ponto-proprio.rules — escala histórica e feriados", () => {
  it("expõe previsão indisponível por ausência de escala histórica", () => {
    const previsao = previsaoEscalaHistoricaIndisponivel();
    expect(previsao.disponivel).toBe(false);
    expect(previsao.previstoSaidaIso).toBeNull();
    expect(previsao.codigo).toBe(CODIGO_ESCALA_HISTORICA_INDISPONIVEL);

    const out = classificarMeuPonto({
      dataCivil: "2026-03-09",
      batidas: [
        {
          id: "1",
          nome: "Ana",
          status: "APPROVED",
          date: "2026-03-09",
          entradaIso: "2026-03-09T11:00:00.000Z",
          saidaIso: "2026-03-09T20:00:00.000Z",
          ajuste: null,
        },
      ],
      previsao,
      agora: agoraMeioDia,
    });
    expect(out.codigoPrevisao).toBe(CODIGO_ESCALA_HISTORICA_INDISPONIVEL);
    expect(out.previsaoDisponivel).toBe(false);
    expect(out.previstoSaidaIso).toBeNull();
    expect(out.saidaRealDisponivel).toBe(false);
    expect(out.saidaRealIso).toBeNull();
    expect(out.batidas).toHaveLength(1);
    expect(out.motivoPrevisao).toMatch(/batidas históricas/i);
  });

  it("aceita calendários com a mesma data de feriado", () => {
    const feriado = avaliarFeriadoDoDia({
      dataCivil: DIA,
      ignoreHoliday: false,
      calendarios: [calendario([{ date: DIA }], "a"), calendario([{ date: `${DIA}T00:00:00.000Z` }], "b")],
      falhaCalendario: false,
    });
    expect(feriado).toEqual({ conhecido: true, feriado: true, motivo: null });
  });

  it("deixa a previsão indisponível quando os calendários divergem", () => {
    const feriado = avaliarFeriadoDoDia({
      dataCivil: DIA,
      ignoreHoliday: false,
      calendarios: [calendario([{ date: DIA }], "a"), calendario([{ date: "2026-03-11" }], "b")],
      falhaCalendario: false,
    });
    expect(feriado.conhecido).toBe(false);
    expect(feriado.motivo).toMatch(/não é uniforme/i);

    const previsao = calcularPrevisaoSaida({
      dataCivil: DIA,
      escala: escalaPadrao({ ignoreHoliday: false }),
      calendarios: [calendario([{ date: DIA }], "a"), calendario([{ date: "2026-03-11" }], "b")],
      falhaEscala: false,
      falhaCalendario: false,
    });
    expect(previsao.disponivel).toBe(false);
    expect(previsao.previstoSaidaIso).toBeNull();
  });

  it("deixa a previsão indisponível quando a data de feriado é ilegível", () => {
    const feriado = avaliarFeriadoDoDia({
      dataCivil: DIA,
      ignoreHoliday: false,
      calendarios: [calendario([{ date: "feriado-invalido" }])],
      falhaCalendario: false,
    });
    expect(feriado.conhecido).toBe(false);
    expect(feriado.motivo).toMatch(/não pôde ser interpretada/i);
  });

  it("ignora feriados quando a escala marca ignoreHoliday", () => {
    const feriado = avaliarFeriadoDoDia({
      dataCivil: DIA,
      ignoreHoliday: true,
      calendarios: [calendario([{ date: DIA }], "a"), calendario([{ date: "2026-03-11" }], "b")],
      falhaCalendario: true,
    });
    expect(feriado).toEqual({ conhecido: true, feriado: false, motivo: null });

    const previsao = calcularPrevisaoSaida({
      dataCivil: DIA,
      escala: escalaPadrao({ ignoreHoliday: true }),
      calendarios: [calendario([{ date: DIA }])],
      falhaEscala: false,
      falhaCalendario: false,
    });
    expect(previsao.feriado).toBe(false);
    expect(previsao.disponivel).toBe(true);
    expect(previsao.previstoSaidaIso).toBe("2026-03-10T21:00:00.000Z");
  });
});

describe("ponto-proprio.rules — previsão", () => {
  it("usa o fim do último turno e não inventa 8 horas", () => {
    expect(previsaoOk.disponivel).toBe(true);
    expect(previsaoOk.previstoSaidaIso).toBe("2026-03-10T21:00:00.000Z");
  });

  it("zera tempo restante depois do horário previsto e após saída final", () => {
    const previsto = Date.parse("2026-03-10T21:00:00.000Z");
    expect(tempoRestanteAteSaida(previsto, Date.parse("2026-03-10T22:00:00.000Z"), false)).toBe(0);
    expect(tempoRestanteAteSaida(previsto, Date.parse("2026-03-10T20:00:00.000Z"), true)).toBe(0);
    expect(tempoRestanteAteSaida(previsto, Date.parse("2026-03-10T20:00:00.000Z"), false)).toBe(
      3_600_000,
    );
  });

  it("trata folga e dia sem turno", () => {
    const out = calcularPrevisaoSaida({
      dataCivil: "2026-03-15", // domingo
      escala: escalaPadrao(),
      calendarios: [],
      falhaEscala: false,
      falhaCalendario: false,
    });
    expect(out.folga).toBe(true);
    expect(out.previstoSaidaIso).toBeNull();
  });

  it("não calcula previsão quando a escala falha", () => {
    const out = calcularPrevisaoSaida({
      dataCivil: DIA,
      escala: null,
      calendarios: null,
      falhaEscala: true,
      falhaCalendario: false,
    });
    expect(out.disponivel).toBe(false);
    expect(out.previstoSaidaIso).toBeNull();
  });

  it("soma o atraso da primeira entrada à saída prevista", () => {
    const inicio = instanteDoOffsetEscala(DIA, 36_000_000);
    const saida = instanteDoOffsetEscala(DIA, 72_000_000);
    const umMinuto = calcularSaidaReal({
      dataCivil: DIA,
      agora: agoraMeioDia,
      primeiraEntradaIso: new Date((inicio ?? 0) + 60_000).toISOString(),
      previstoEntradaMs: inicio,
      previstoSaidaMs: saida,
      previsaoDisponivel: true,
      codigoPrevisao: null,
    });
    expect(inicio).not.toBeNull();
    expect(saida).not.toBeNull();
    expect(umMinuto.saidaRealIso).toBe(new Date((saida ?? 0) + 60_000).toISOString());
    expect(dataCivilNoFuso(new Date(umMinuto.saidaRealIso!))).toBe(DIA);

    const saida18 = instanteDoOffsetEscala(DIA, 75_600_000);
    const atraso = calcularSaidaReal({
      dataCivil: DIA,
      agora: agoraMeioDia,
      primeiraEntradaIso: new Date((inicio ?? 0) + 41 * 60_000).toISOString(),
      previstoEntradaMs: inicio,
      previstoSaidaMs: saida18,
      previsaoDisponivel: true,
      codigoPrevisao: null,
    });
    expect(atraso.saidaRealIso).toBe(new Date((saida18 ?? 0) + 41 * 60_000).toISOString());
    expect(
      new Date(atraso.saidaRealIso!).toLocaleTimeString("pt-BR", {
        timeZone: "America/Sao_Paulo",
        hour: "2-digit",
        minute: "2-digit",
      }),
    ).toBe("18:41");
  });

  it("antecipa a saída real quando a primeira entrada ocorre antes do previsto", () => {
    const inicio = instanteDoOffsetEscala(DIA, 36_000_000)!;
    const saida = instanteDoOffsetEscala(DIA, 72_000_000)!;
    const out = calcularSaidaReal({
      dataCivil: DIA,
      agora: agoraMeioDia,
      primeiraEntradaIso: new Date(inicio - 10 * 60_000).toISOString(),
      previstoEntradaMs: inicio,
      previstoSaidaMs: saida,
      previsaoDisponivel: true,
      codigoPrevisao: null,
    });
    expect(out.saidaRealIso).toBe(new Date(saida - 10 * 60_000).toISOString());
  });

  it("não inventa saída real sem primeira entrada, escala ou início confiável", () => {
    const inicio = instanteDoOffsetEscala(DIA, 36_000_000);
    const saida = instanteDoOffsetEscala(DIA, 72_000_000);
    expect(
      calcularSaidaReal({
        dataCivil: DIA,
        agora: agoraMeioDia,
        primeiraEntradaIso: null,
        previstoEntradaMs: inicio,
        previstoSaidaMs: saida,
        previsaoDisponivel: true,
        codigoPrevisao: null,
      }).disponivel,
    ).toBe(false);
    expect(
      calcularSaidaReal({
        dataCivil: DIA,
        agora: agoraMeioDia,
        primeiraEntradaIso: new Date(inicio!).toISOString(),
        previstoEntradaMs: null,
        previstoSaidaMs: saida,
        previsaoDisponivel: true,
        codigoPrevisao: null,
      }).saidaRealIso,
    ).toBeNull();
    expect(
      calcularSaidaReal({
        dataCivil: DIA,
        agora: agoraMeioDia,
        primeiraEntradaIso: new Date(inicio!).toISOString(),
        previstoEntradaMs: inicio,
        previstoSaidaMs: null,
        previsaoDisponivel: false,
        codigoPrevisao: null,
      }).disponivel,
    ).toBe(false);
  });

  it("usa o início do primeiro período e o fim do último em jornada com intervalo", () => {
    const previsao = calcularPrevisaoSaida({
      dataCivil: DIA,
      escala: escalaPadrao({
        timetable: [
          {
            day: 3,
            startShift1: 36_000_000,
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
      }),
      calendarios: [],
      falhaEscala: false,
      falhaCalendario: false,
    });
    const primeira = new Date(previsao.previstoEntradaMs! + 41 * 60_000).toISOString();
    const out = classificarMeuPonto({
      dataCivil: DIA,
      batidas: [
        {
          id: "1",
          nome: "Ana",
          status: "APPROVED",
          date: DIA,
          entradaIso: primeira,
          saidaIso: new Date(previsao.previstoEntradaMs! + 5 * 3_600_000).toISOString(),
        },
        {
          id: "2",
          nome: "Ana",
          status: "APPROVED",
          date: DIA,
          entradaIso: new Date(previsao.previstoEntradaMs! + 6 * 3_600_000).toISOString(),
          saidaIso: null,
        },
      ],
      previsao,
      agora: agoraMeioDia,
    });
    expect(previsao.previstoEntradaIso).toBe(new Date(instanteDoOffsetEscala(DIA, 36_000_000)!).toISOString());
    expect(out.previstoSaidaIso).toBe(previsao.previstoSaidaIso);
    expect(out.saidaRealIso).toBe(new Date(previsao.previstoSaidaMs! + 41 * 60_000).toISOString());
    expect(out.tempoRestanteMs).toBe(
      tempoRestanteAteSaida(out.saidaRealIso ? Date.parse(out.saidaRealIso) : null, agoraMeioDia.getTime(), false),
    );
    expect(out.tempoRestanteMs).not.toBe(
      tempoRestanteAteSaida(previsao.previstoSaidaMs, agoraMeioDia.getTime(), false),
    );
  });

  it("calcula o tempo restante pela saída real e não pela prevista", () => {
    const previsao = calcularPrevisaoSaida({
      dataCivil: DIA,
      escala: escalaPadrao(),
      calendarios: [],
      falhaEscala: false,
      falhaCalendario: false,
    });
    const atrasoMs = 41 * 60_000;
    const out = classificarMeuPonto({
      dataCivil: DIA,
      batidas: [batida("08:41", null)],
      previsao,
      agora: agoraMeioDia,
    });
    const previstoRestante = tempoRestanteAteSaida(
      previsao.previstoSaidaMs,
      agoraMeioDia.getTime(),
      false,
    );
    const realRestante = tempoRestanteAteSaida(
      (previsao.previstoSaidaMs ?? 0) + atrasoMs,
      agoraMeioDia.getTime(),
      false,
    );
    expect(out.saidaRealDisponivel).toBe(true);
    expect(out.tempoRestanteMs).toBe(realRestante);
    expect(out.tempoRestanteMs).not.toBe(previstoRestante);
  });

  it("não calcula saída real em data histórica e preserva a saída prevista", () => {
    const historica = classificarMeuPonto({
      dataCivil: "2026-03-09",
      batidas: [
        {
          id: "1",
          nome: "Ana",
          status: "APPROVED",
          date: "2026-03-09",
          entradaIso: "2026-03-09T10:01:00.000Z",
          saidaIso: "2026-03-09T20:00:00.000Z",
        },
      ],
      previsao: previsaoEscalaHistoricaIndisponivel(),
      agora: agoraMeioDia,
    });
    expect(historica.saidaRealDisponivel).toBe(false);
    expect(historica.saidaRealIso).toBeNull();
    expect(historica.previstoSaidaIso).toBeNull();

    const prevista = calcularPrevisaoSaida({
      dataCivil: DIA,
      escala: escalaPadrao(),
      calendarios: [],
      falhaEscala: false,
      falhaCalendario: false,
    });
    const atual = classificarMeuPonto({
      dataCivil: DIA,
      batidas: [batida("08:01", "12:00")],
      previsao: prevista,
      agora: agoraMeioDia,
    });
    expect(atual.previstoSaidaIso).toBe(prevista.previstoSaidaIso);
    expect(atual.saidaRealIso).not.toBe(atual.previstoSaidaIso);
  });

  it("mantém a saída real no dia civil seguinte quando a jornada noturna atravessa a meia-noite", () => {
    const previsao = calcularPrevisaoSaida({
      dataCivil: DIA,
      escala: escalaPadrao({
        timetable: [
          {
            day: 3,
            startShift1: 90_000_000,
            endShift1: 118_800_000,
            startShift2: null,
            endShift2: null,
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
      }),
      calendarios: [],
      falhaEscala: false,
      falhaCalendario: false,
    });
    const out = calcularSaidaReal({
      dataCivil: DIA,
      agora: agoraMeioDia,
      primeiraEntradaIso: new Date(previsao.previstoEntradaMs! + 15 * 60_000).toISOString(),
      previstoEntradaMs: previsao.previstoEntradaMs,
      previstoSaidaMs: previsao.previstoSaidaMs,
      previsaoDisponivel: true,
      codigoPrevisao: null,
    });
    expect(previsao.previstoSaidaIso).toBe("2026-03-11T09:00:00.000Z");
    expect(out.saidaRealIso).toBe("2026-03-11T09:15:00.000Z");
    expect(dataCivilNoFuso(new Date(out.saidaRealIso!))).toBe("2026-03-11");
  });

  it("bloqueia DTO com identificador Tangerino", () => {
    expect(() =>
      garantirRespostaMeuPontoSegura({ employeeId: "42", situacao: "ok" }, ["42"]),
    ).toThrow(/próprio ponto/i);
  });
});
