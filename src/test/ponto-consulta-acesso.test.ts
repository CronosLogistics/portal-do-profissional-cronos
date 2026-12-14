import { describe, expect, it } from "vitest";
import { permissoesEfetivas } from "@/lib/permissions";
import { montarEscopoConsultaPonto } from "@/lib/ponto-consulta.rules";
import { exigirPermissaoPontoLiderados } from "@/lib/ponto-consulta-acesso";
import { ajustarMenuPonto, principalNav, visibleModules } from "@/lib/portal-modules";
import { deveCarregarEscopoPontoLiderados } from "@/lib/ponto-proprio-acesso";

describe("autorização independente de ponto.liderados", () => {
  it("esconde Ponto no menu sem liderança e separa Meu ponto e Ponto da equipe para líderes", async () => {
    await expect(
      exigirPermissaoPontoLiderados({
        rpc: async () => ({ data: false, error: null }),
      }),
    ).rejects.toThrow("Acesso negado.");
    expect(visibleModules(["funcionario"]).some((m) => m.to === "/ponto")).toBe(true);
    const base = principalNav(["funcionario"]);
    const semMenu = ajustarMenuPonto(base, deveCarregarEscopoPontoLiderados(true, false));
    const grupoSemMenu = semMenu.find((e) => e.type === "group" && e.id === "feriasAusencias");
    expect(grupoSemMenu?.type === "group" && grupoSemMenu.children.some((c) => c.to === "/ponto")).toBe(false);
    const comMenu = ajustarMenuPonto(base, deveCarregarEscopoPontoLiderados(true, true));
    const grupoComMenu = comMenu.find((e) => e.type === "group" && e.id === "feriasAusencias");
    expect(grupoComMenu?.type === "group" ? grupoComMenu.children.filter((c) => c.to === "/ponto").map((c) => c.label) : []).toEqual([
      "Meu ponto",
      "Ponto da equipe",
    ]);
  });

  it("usuário com a permissão consulta somente os próprios liderados", () => {
    const escopo = montarEscopoConsultaPonto({
      emailGestor: "gestor@cronos.test",
      relacoes: [
        { lider_email: "gestor@cronos.test", liderado_email: "meu@cronos.test" },
        { lider_email: "outro@cronos.test", liderado_email: "alheio@cronos.test" },
      ],
      mapeamento: [
        {
          email_corporativo: "meu@cronos.test",
          sharepoint_item_id: "1",
          participa_controle: true,
          tangerino_id: "tg-meu",
          situacao: "ATIVO",
        },
        {
          email_corporativo: "alheio@cronos.test",
          sharepoint_item_id: "2",
          participa_controle: true,
          tangerino_id: "tg-alheio",
          situacao: "ATIVO",
        },
      ],
    });
    expect(escopo.profissionais.map((p) => p.email)).toEqual(["meu@cronos.test"]);
    expect(JSON.stringify(escopo)).not.toMatch(/tg-meu|tg-alheio|tangerino/i);
  });

  it("gestor PJ sem ID Tangerino próprio consulta liderados elegíveis", () => {
    const escopo = montarEscopoConsultaPonto({
      emailGestor: "pj@cronos.test",
      relacoes: [{ lider_email: "pj@cronos.test", liderado_email: "clt@cronos.test" }],
      mapeamento: [
        {
          email_corporativo: "pj@cronos.test",
          sharepoint_item_id: "9",
          participa_controle: false,
          tangerino_id: null,
          situacao: "ATIVO",
        },
        {
          email_corporativo: "clt@cronos.test",
          sharepoint_item_id: "1",
          participa_controle: true,
          tangerino_id: "tg-clt",
          situacao: "ATIVO",
        },
      ],
    });
    expect(escopo.consultaveis).toBe(1);
    expect(escopo.profissionais).toEqual([
      { email: "clt@cronos.test", nome: null, situacao: "ATIVO", podeConsultar: true },
    ]);
  });

  it("administrador de sistema herda o catálogo e continua limitado à própria hierarquia", () => {
    expect(
      permissoesEfetivas(true, [{ id: "adm", nome: "Administrador", ativo: true, sistema: true, permissoes: [] }]),
    ).toContain("ponto.liderados");
    const escopo = montarEscopoConsultaPonto({
      emailGestor: "admin@cronos.test",
      relacoes: [{ lider_email: "admin@cronos.test", liderado_email: "liderado@cronos.test" }],
      mapeamento: [
        {
          email_corporativo: "liderado@cronos.test",
          sharepoint_item_id: "1",
          participa_controle: true,
          tangerino_id: "tg-1",
          situacao: "ATIVO",
        },
        {
          email_corporativo: "outro-depto@cronos.test",
          sharepoint_item_id: "2",
          participa_controle: true,
          tangerino_id: "tg-2",
          situacao: "ATIVO",
        },
      ],
    });
    expect(escopo.profissionais.map((p) => p.email)).toEqual(["liderado@cronos.test"]);
  });

  it("parâmetro de outro departamento não entra no escopo", () => {
    const escopo = montarEscopoConsultaPonto({
      emailGestor: "gestor@cronos.test",
      relacoes: [{ lider_email: "gestor@cronos.test", liderado_email: "meu@cronos.test" }],
      mapeamento: [
        {
          email_corporativo: "outro-depto@cronos.test",
          sharepoint_item_id: "3",
          participa_controle: true,
          tangerino_id: "tg-outro",
          situacao: "ATIVO",
        },
      ],
    });
    expect(escopo.profissionais).toEqual([]);
  });
});
