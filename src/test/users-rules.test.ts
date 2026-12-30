import { describe, expect, it } from "vitest";

import { normalizeUserInput } from "@/lib/users.rules";
import { filtrarNav, principalNav, visibleModules } from "@/lib/portal-modules";

describe("cadastro de usuários", () => {
  it("normaliza o e-mail para minúsculas, evitando contas duplicadas por caixa", () => {
    const r = normalizeUserInput({ email: " Ana@CronosLogistics.COM.BR ", fullName: "Ana  Souza", employeeId: "", role: "funcionario" });
    expect(r.email).toBe("ana@cronoslogistics.com.br");
    expect(r.fullName).toBe("Ana Souza");
  });

  it("recusa perfis de acesso fora da lista", () => {
    expect(() => normalizeUserInput({ email: "a@b.com", fullName: "A", employeeId: "", role: "superuser" })).toThrow();
  });

  it("exige nome completo", () => {
    expect(() => normalizeUserInput({ email: "a@cronoslogistics.com.br", fullName: "  ", employeeId: "", role: "admin" })).toThrow();
  });

  it("recusa e-mail fora do domínio corporativo", () => {
    expect(() => normalizeUserInput({ email: "ana@consultoria.com", fullName: "Ana Souza", employeeId: "", role: "funcionario" })).toThrow(/cronoslogistics/);
  });
});

describe("navegação do portal", () => {
  it("mostra o grupo Treinamentos com Meus treinamentos para funcionários", () => {
    const nav = principalNav(["funcionario"]);
    const group = nav.find((entry) => entry.type === "group" && entry.id === "treinamentos");
    expect(group).toMatchObject({ id: "treinamentos", label: "Treinamentos" });
    expect(visibleModules(["funcionario"]).map((m) => m.label)).toContain("Meus treinamentos");
  });

  it("coloca Benefícios e Parceiros como submenus do menu Benefícios", () => {
    const nav = principalNav(["funcionario"]);
    const group = nav.find((entry) => entry.type === "group" && entry.id === "beneficios");
    expect(group).toMatchObject({
      id: "beneficios",
      label: "Benefícios",
      children: [
        { to: "/beneficios", label: "Benefícios" },
        { to: "/parceiros", label: "Parceiros" },
      ],
    });
    expect(nav.some((entry) => entry.type === "link" && entry.to === "/parceiros")).toBe(false);
  });

  it("coloca Elogios e Feedback do gestor como submenus do menu Feedbacks", () => {
    const nav = principalNav(["funcionario"]);
    const group = nav.find((entry) => entry.type === "group" && entry.id === "feedbacks");
    expect(group).toMatchObject({
      id: "feedbacks",
      label: "Feedbacks",
      children: [
        { to: "/feedback", label: "Elogios" },
        { to: "/feedback-gestor", label: "Feedback do gestor" },
      ],
    });
    expect(nav.some((entry) => entry.type === "link" && entry.to === "/feedback")).toBe(false);
  });

  it("exibe Pendências sem o sufixo prioritárias logo abaixo do grupo Avisos", () => {
    const nav = principalNav(["funcionario"]);
    const idxAvisos = nav.findIndex((entry) => entry.type === "group" && entry.id === "avisos");
    const idxPendencias = nav.findIndex((entry) => entry.type === "link" && entry.to === "/pendencias" && entry.label === "Pendências");
    expect(idxPendencias).toBe(idxAvisos + 1);
  });

  it("agrupa Formulários Internos e Formulários SharePoint sob o menu Formulários", () => {
    const nav = principalNav(["funcionario"]);
    const group = nav.find((entry) => entry.type === "group" && entry.id === "formularios");
    expect(group).toMatchObject({
      id: "formularios",
      label: "Formulários",
      children: [
        { to: "/formularios-internos", label: "Pesquisas" },
        { to: "/formularios", label: "Central de Formulários Internos" },
      ],
    });
    expect(nav.some((entry) => entry.type === "link" && (entry.to === "/formularios" || entry.to === "/formularios-internos"))).toBe(false);
  });

  it("agrupa Solicitar Férias, Ausência e Ponto sob o menu Férias e Ausências", () => {
    const nav = principalNav(["funcionario"]);
    const group = nav.find((entry) => entry.type === "group" && entry.id === "feriasAusencias");
    expect(group).toMatchObject({
      id: "feriasAusencias",
      label: "Férias e Ausências",
      children: [
        { to: "/solicitar-ferias", label: "Solicitar Férias" },
        { to: "/saldos-ferias", label: "Saldos de férias" },
        { to: "/solicitar-ausencia", label: "Solicitar Ausência" },
        { to: "/ponto", label: "Ponto" },
      ],
    });
    expect(
      nav.some(
        (entry) =>
          entry.type === "link" &&
          (entry.to === "/solicitar-ferias" || entry.to === "/solicitar-ausencia" || entry.to === "/ponto"),
      ),
    ).toBe(false);
  });

  it("busca menus e submenus sem acento e sem alterar a lista original", () => {
    const nav = principalNav(["funcionario"]);
    const porDesconto = filtrarNav(nav, "descontos");
    expect(porDesconto).toMatchObject([
      { type: "group", id: "beneficios", children: [{ to: "/parceiros", label: "Parceiros" }] },
    ]);
    const porFerias = filtrarNav(nav, "Ferias");
    const avisos = porFerias.find((entry) => entry.type === "group" && entry.id === "avisos");
    expect(avisos?.type === "group" && avisos.children.some((child) => child.to === "/ferias")).toBe(true);
    const porFormulario = filtrarNav(nav, "formul");
    const formularios = porFormulario.find((entry) => entry.type === "group" && entry.id === "formularios");
    expect(formularios?.type === "group" && formularios.children.length).toBeGreaterThan(1);
    expect(filtrarNav(nav, "   ").map((entry) => entry.label)).toEqual(nav.map((entry) => entry.label));
    expect(filtrarNav(nav, "xyz")).toEqual([]);
    expect(nav.find((entry) => entry.type === "group" && entry.id === "beneficios")).toMatchObject({
      children: [
        { to: "/beneficios", label: "Benefícios" },
        { to: "/parceiros", label: "Parceiros" },
      ],
    });
  });
});
