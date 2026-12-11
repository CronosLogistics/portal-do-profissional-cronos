import { describe, expect, it } from "vitest";
import {
  emailsLideradosDoGestorPonto,
  garantirRespostaConsultaPontoSegura,
  garantirRespostaEscopoPontoSegura,
  montarEscopoConsultaPonto,
  projetarBatidaConsultaPonto,
  projetarPaginaBatidasConsultaPonto,
  resolverTangerinoIdNoEscopo,
  validarInputConsultaBatidasPonto,
} from "@/lib/ponto-consulta.rules";
import { respostaContemCampoTangerino } from "@/lib/ponto-mapeamento-staging.rules";
import type { RegistroPontoMapeamento } from "@/lib/ponto-mapeamento.rules";

const relacoes = [
  { lider_email: "lider@cronos.test", liderado_email: "coord@cronos.test" },
  { lider_email: "lider@cronos.test", liderado_email: "sup@cronos.test" },
  { lider_email: "lider@cronos.test", liderado_email: "clt@cronos.test" },
  { lider_email: "coord@cronos.test", liderado_email: "sup@cronos.test" },
  { lider_email: "coord@cronos.test", liderado_email: "clt@cronos.test" },
  { lider_email: "sup@cronos.test", liderado_email: "clt@cronos.test" },
];

const mapa = (parcial: Partial<RegistroPontoMapeamento> & Pick<RegistroPontoMapeamento, "email_corporativo">): RegistroPontoMapeamento => ({
  sharepoint_item_id: "1",
  participa_controle: false,
  tangerino_id: null,
  situacao: "ATIVO",
  ...parcial,
});

describe("ponto-consulta.rules — hierarquia", () => {
  it("líder vê todos os níveis abaixo via departamento_relacoes", () => {
    expect(emailsLideradosDoGestorPonto(relacoes, "Lider@Cronos.Test")).toEqual([
      "clt@cronos.test",
      "coord@cronos.test",
      "sup@cronos.test",
    ]);
  });

  it("coordenador e supervisor veem apenas seus liderados", () => {
    expect(emailsLideradosDoGestorPonto(relacoes, "coord@cronos.test")).toEqual([
      "clt@cronos.test",
      "sup@cronos.test",
    ]);
    expect(emailsLideradosDoGestorPonto(relacoes, "sup@cronos.test")).toEqual(["clt@cronos.test"]);
  });

  it("liderado sem arestas de liderança não tem escopo", () => {
    expect(emailsLideradosDoGestorPonto(relacoes, "clt@cronos.test")).toEqual([]);
  });
});

describe("ponto-consulta.rules — cruzamento com mapeamento", () => {
  const mapeamento: RegistroPontoMapeamento[] = [
    mapa({ email_corporativo: "clt@cronos.test", participa_controle: true, tangerino_id: "tg-secreto", situacao: "ATIVO" }),
    mapa({ email_corporativo: "coord@cronos.test", participa_controle: false, tangerino_id: null, situacao: "ATIVO" }),
    mapa({ email_corporativo: "pj-fora@cronos.test", participa_controle: true, tangerino_id: "tg-outro", situacao: "ATIVO" }),
  ];

  it("monta escopo sem tangerino_id e marca só consultáveis elegíveis", () => {
    const escopo = montarEscopoConsultaPonto({
      emailGestor: "lider@cronos.test",
      relacoes,
      mapeamento,
      nomesPorEmail: new Map([["clt@cronos.test", "Ana CLT"]]),
    });
    expect(escopo.temLiderados).toBe(true);
    expect(escopo.consultaveis).toBe(1);
    expect(escopo.profissionais).toEqual([
      { email: "clt@cronos.test", nome: "Ana CLT", situacao: "ATIVO", podeConsultar: true },
      { email: "coord@cronos.test", nome: null, situacao: "ATIVO", podeConsultar: false },
    ]);
    expect(respostaContemCampoTangerino(escopo)).toBe(false);
    expect(JSON.stringify(escopo)).not.toContain("tg-secreto");
  });

  it("não inclui quem está fora da hierarquia mesmo com mapeamento", () => {
    const escopo = montarEscopoConsultaPonto({
      emailGestor: "sup@cronos.test",
      relacoes,
      mapeamento,
    });
    expect(escopo.profissionais.map((p) => p.email)).toEqual(["clt@cronos.test"]);
    expect(escopo.profissionais.some((p) => p.email === "pj-fora@cronos.test")).toBe(false);
  });

  it("resolve ID só para alvo autorizado e consultável", () => {
    expect(
      resolverTangerinoIdNoEscopo({
        emailGestor: "lider@cronos.test",
        emailAlvo: "clt@cronos.test",
        relacoes,
        mapeamento,
      }),
    ).toBe("tg-secreto");
    expect(
      resolverTangerinoIdNoEscopo({
        emailGestor: "lider@cronos.test",
        emailAlvo: "coord@cronos.test",
        relacoes,
        mapeamento,
      }),
    ).toBeNull();
    expect(
      resolverTangerinoIdNoEscopo({
        emailGestor: "sup@cronos.test",
        emailAlvo: "pj-fora@cronos.test",
        relacoes,
        mapeamento,
      }),
    ).toBeNull();
  });

  it("bloqueia resposta com campo tangerino", () => {
    expect(() => garantirRespostaEscopoPontoSegura({ tangerino_id: "x" })).toThrow(/escopo de ponto/i);
  });
});

describe("ponto-consulta.rules — batidas", () => {
  it("valida input de consulta", () => {
    expect(
      validarInputConsultaBatidasPonto({
        email: "CLT@Cronos.Test",
        dataInicio: "2026-03-01",
        dataFim: "2026-03-07",
      }),
    ).toEqual({
      email: "clt@cronos.test",
      dataInicio: "2026-03-01",
      dataFim: "2026-03-07",
    });
    expect(() =>
      validarInputConsultaBatidasPonto({
        email: "x",
        dataInicio: "2026-03-01",
        dataFim: "2026-03-01",
      }),
    ).toThrow(/ponto deste profissional/i);
    expect(() =>
      validarInputConsultaBatidasPonto({
        email: "a@b.co",
        dataInicio: "2026-03-10",
        dataFim: "2026-03-01",
      }),
    ).toThrow(/data inicial/i);
  });

  it("projeta batida sem employeeId e bloqueia vazamento do ID", () => {
    const id = "tg-secreto-999";
    const batida = projetarBatidaConsultaPonto({
      id: "1",
      employeeId: id,
      employeeName: "Ana",
      status: "APPROVED",
      dateInMillis: Date.parse("2026-03-01T08:00:00.000-03:00"),
      dateOutMillis: Date.parse("2026-03-01T17:00:00.000-03:00"),
      date: "2026-03-01",
    });
    expect(batida).toMatchObject({
      id: "1",
      nome: "Ana",
      status: "APPROVED",
      date: "2026-03-01",
    });
    expect(batida).not.toHaveProperty("employeeId");
    expect(JSON.stringify(batida)).not.toContain(id);
    expect(batida.entradaIso).toBeTruthy();
    expect(batida.saidaIso).toBeTruthy();

    expect(() =>
      projetarPaginaBatidasConsultaPonto(
        {
          content: [
            {
              id: "1",
              employeeId: id,
              employeeName: id,
              status: "APPROVED",
              dateInMillis: null,
              dateOutMillis: null,
              date: null,
            },
          ],
          page: 0,
          size: 1,
          totalElements: 1,
          totalPages: 1,
          last: true,
        },
        [id],
      ),
    ).toThrow(/consultar o ponto/i);

    expect(() => garantirRespostaConsultaPontoSegura({ employeeId: id }, [id])).toThrow(
      /consultar o ponto/i,
    );
  });
});
