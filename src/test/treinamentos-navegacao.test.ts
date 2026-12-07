import { describe, expect, it } from "vitest";

import { PORTAL_MODULES, PORTAL_NAV_GROUPS, principalNav, visibleModules } from "@/lib/portal-modules";
import {
  SECOES_TREINAMENTO,
  abasVisiveis,
  ehTelaDeAba,
  podeAcessarSecao,
  rotaDeMenuTreinamentos,
  secaoPorId,
  secoesOcultas,
  secoesVisiveis,
  tituloTreinamentos,
} from "@/lib/treinamentos-navegacao";
import type { PerfilTreinamento } from "@/lib/treinamentos-types";

const BASE: PerfilTreinamento = { lider: false, gestaoPessoas: false, admin: false, responsavelEmAlgum: false, instrutorEmAlgum: false };
const perfil = (parcial: Partial<PerfilTreinamento>): PerfilTreinamento => ({ ...BASE, ...parcial });
const ids = (p: PerfilTreinamento | null | undefined) => secoesVisiveis(p).map((secao) => secao.id);

describe("seções do módulo Treinamentos (submenu como no protótipo)", () => {
  it("mantém a ordem e os nomes do protótipo", () => {
    expect(SECOES_TREINAMENTO.map((secao) => secao.menu)).toEqual(["Meus treinamentos", "Gerenciar treinamentos", "Gestão de Pessoas", "Como funciona"]);
  });

  it("cada seção tem uma entrada no registro de módulos, dentro do grupo Treinamentos", () => {
    for (const secao of SECOES_TREINAMENTO) {
      const modulo = PORTAL_MODULES.find((item) => item.to === secao.to);
      expect(modulo?.label, secao.to).toBe(secao.menu);
      expect(modulo?.group, secao.to).toBe("treinamentos");
    }
    expect(PORTAL_NAV_GROUPS.treinamentos.label).toBe("Treinamentos");
  });

  it("as abas seguem o protótipo", () => {
    expect(secaoPorId("meus").abas.map((aba) => aba.label)).toEqual(["Pendências e agenda", "Histórico e pontos", "Catálogo", "Avisos"]);
    expect(secaoPorId("gerenciar").abas.map((aba) => aba.label)).toEqual(["Meus treinamentos como responsável", "Catálogo"]);
    expect(secaoPorId("gestao").abas.map((aba) => aba.label)).toEqual(["Painel", "Relatórios"]);
  });

  it("a primeira aba de cada seção é a própria rota da seção", () => {
    for (const secao of SECOES_TREINAMENTO.filter((item) => item.abas.length)) expect(secao.abas[0]?.to).toBe(secao.to);
  });
});

describe("visibilidade por perfil", () => {
  it("colaborador comum vê só Meus treinamentos e Como funciona", () => {
    expect(ids(BASE)).toEqual(["meus", "como-funciona"]);
  });

  it("enquanto o perfil não carrega, só as seções de todos aparecem", () => {
    expect(ids(undefined)).toEqual(["meus", "como-funciona"]);
    expect(ids(null)).toEqual(["meus", "como-funciona"]);
  });

  it.each([
    ["líder", { lider: true }],
    ["responsável em algum treinamento", { responsavelEmAlgum: true }],
  ] as const)("%s também vê Gerenciar treinamentos, mas não Gestão de Pessoas", (_nome, parcial) => {
    expect(ids(perfil(parcial))).toEqual(["meus", "gerenciar", "como-funciona"]);
  });

  it.each([{ gestaoPessoas: true }, { admin: true }])("Gestão de Pessoas ou administrador vê tudo (%j)", (papel) => {
    expect(ids(perfil(papel))).toEqual(["meus", "gerenciar", "gestao", "como-funciona"]);
  });

  it("Gerenciar não tem Relatórios; a GP usa a aba da própria seção", () => {
    const rotulos = (p: PerfilTreinamento | null | undefined) => abasVisiveis("gerenciar", p).map((aba) => aba.label);
    expect(rotulos(perfil({ responsavelEmAlgum: true }))).toEqual(["Meus treinamentos como responsável", "Catálogo"]);
    expect(rotulos(perfil({ admin: true }))).toEqual(["Meus treinamentos como responsável", "Catálogo"]);
    expect(rotulos(perfil({ lider: true }))).toEqual(["Meus treinamentos como responsável", "Catálogo"]);
    expect(rotulos(perfil({ gestaoPessoas: true, admin: true }))).toEqual(["Meus treinamentos como responsável", "Catálogo"]);
    expect(rotulos(undefined)).toEqual(["Meus treinamentos como responsável", "Catálogo"]);
    expect(abasVisiveis("gestao", perfil({ gestaoPessoas: true })).map((aba) => aba.label)).toEqual(["Painel", "Relatórios"]);
    expect(abasVisiveis("gestao", perfil({ admin: true })).map((aba) => aba.label)).toEqual(["Painel"]);
    expect(abasVisiveis("gestao", perfil({ admin: true, gestaoPessoas: true })).map((aba) => aba.label)).toEqual(["Painel", "Relatórios"]);
  });

  it("instrutor sem outro papel não ganha Gerenciar treinamentos", () => {
    expect(ids(perfil({ instrutorEmAlgum: true }))).toEqual(["meus", "como-funciona"]);
  });

  it("podeAcessarSecao acompanha a visibilidade", () => {
    expect(podeAcessarSecao("gestao", BASE)).toBe(false);
    expect(podeAcessarSecao("gestao", perfil({ gestaoPessoas: true }))).toBe(true);
    expect(podeAcessarSecao("gestao", perfil({ admin: true }))).toBe(true);
    expect(podeAcessarSecao("meus", undefined)).toBe(true);
  });

  it("secoesOcultas esconde do submenu exatamente o que o perfil não vê", () => {
    expect(secoesOcultas(BASE)).toEqual(["/treinamentos/gerenciar", "/treinamentos/gestao"]);
    expect(secoesOcultas(perfil({ lider: true }))).toEqual(["/treinamentos/gestao"]);
    expect(secoesOcultas(perfil({ gestaoPessoas: true }))).toEqual([]);
  });

  it("o menu lateral aplica a ocultação por perfil", () => {
    const grupo = (ocultar: Parameters<typeof principalNav>[1]) =>
      principalNav(["funcionario"], ocultar).find((entrada) => entrada.type === "group" && entrada.id === "treinamentos");
    const colaborador = grupo(secoesOcultas(BASE));
    expect(colaborador?.type === "group" ? colaborador.children.map((filho) => filho.label) : []).toEqual(["Meus treinamentos", "Como funciona"]);
    const gp = grupo(secoesOcultas(perfil({ gestaoPessoas: true })));
    expect(gp?.type === "group" ? gp.children.length : 0).toBe(4);
    expect(visibleModules(["funcionario"], secoesOcultas(BASE)).map((modulo) => modulo.to)).not.toContain("/treinamentos/gestao");
  });
});

describe("trilha do topo e item ativo do menu", () => {
  it.each([
    ["/treinamentos/meus", "Treinamentos › Meus treinamentos"],
    ["/treinamentos/meus/historico", "Treinamentos › Meus treinamentos › Histórico e pontos"],
    ["/treinamentos/meus/catalogo", "Treinamentos › Meus treinamentos › Catálogo"],
    ["/treinamentos/meus/avisos", "Treinamentos › Meus treinamentos › Avisos"],
    ["/treinamentos/gerenciar/catalogo", "Treinamentos › Gerenciar treinamentos › Catálogo"],
    ["/treinamentos/gestao/relatorios", "Treinamentos › Gestão de Pessoas › Relatórios"],
    ["/treinamentos/como-funciona", "Treinamentos › Como funciona"],
    ["/treinamentos/gerenciar/cadastrar", "Treinamentos › Gerenciar treinamentos › Cadastrar treinamento"],
    ["/treinamentos/gerenciar/cadastro/trn-001", "Treinamentos › Gerenciar treinamentos › Cadastro do treinamento"],
    ["/treinamentos/gerenciar/agendar", "Treinamentos › Gerenciar treinamentos › Agendar turmas"],
    ["/treinamentos/gerenciar/agendamento/agd-002", "Treinamentos › Gerenciar treinamentos › Agendar turmas"],
    ["/treinamentos/gerenciar/lista/tur-011", "Treinamentos › Gerenciar treinamentos › Lista de participantes"],
    ["/treinamentos/presenca/tur-001", "Treinamentos › Confirmar presença"],
    ["/treinamentos/video/tur-005", "Treinamentos › Vídeo aula"],
    ["/treinamentos/avaliacao/tur-006", "Treinamentos › Avaliação"],
    ["/treinamentos", "Treinamentos"],
  ])("%s → %s", (caminho, esperado) => {
    expect(tituloTreinamentos(caminho)).toBe(esperado);
  });

  it("não interfere em outras páginas", () => {
    expect(tituloTreinamentos("/avisos")).toBeNull();
    expect(tituloTreinamentos("/treinamentosfalsos")).toBeNull();
  });

  it("o cabeçalho com abas só aparece nas abas, não nas telas de ação do responsável", () => {
    for (const aba of ["/treinamentos/gerenciar", "/treinamentos/gerenciar/", "/treinamentos/gerenciar/catalogo"]) expect(ehTelaDeAba(aba), aba).toBe(true);
    for (const acao of ["/treinamentos/gerenciar/cadastrar", "/treinamentos/gerenciar/cadastro/trn-001", "/treinamentos/gerenciar/agendar", "/treinamentos/gerenciar/agendamento/agd-002", "/treinamentos/gerenciar/lista/tur-011", "/treinamentos/gerenciar/lista/tur-011/"]) {
      expect(ehTelaDeAba(acao), acao).toBe(false);
    }
  });

  it("as telas do responsável continuam destacando Gerenciar treinamentos no menu", () => {
    expect(rotaDeMenuTreinamentos("/treinamentos/gerenciar/lista/tur-011")).toBe("/treinamentos/gerenciar/lista/tur-011");
  });

  it("telas de ação ficam sob Meus treinamentos no menu", () => {
    expect(rotaDeMenuTreinamentos("/treinamentos/presenca/tur-001")).toBe("/treinamentos/meus");
    expect(rotaDeMenuTreinamentos("/treinamentos/video/tur-005")).toBe("/treinamentos/meus");
    expect(rotaDeMenuTreinamentos("/treinamentos/avaliacao/tur-006")).toBe("/treinamentos/meus");
    expect(rotaDeMenuTreinamentos("/treinamentos/gestao/relatorios")).toBe("/treinamentos/gestao/relatorios");
    expect(rotaDeMenuTreinamentos("/avisos")).toBe("/avisos");
  });
});
