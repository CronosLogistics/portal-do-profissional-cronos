import { describe, expect, it } from "vitest";
import { selecionarGestorPerfil, selecionarPessoaGestora } from "@/lib/perfil-gestor.rules";

const pessoas = [
  { id: "coordenador", full_name: "Gabrielle Rossato - Cronos Logistics", is_active: true },
  { id: "supervisor", full_name: "Supervisor", is_active: true },
  { id: "lider", full_name: "Fabio Rengel", is_active: true },
];
function gestor(nivel: string, disponiveis = ["lider", "supervisor", "coordenador"]) {
  const vinculos = ["lider", "supervisor", "coordenador"].map(id => ({
    usuario_id: id, perfis: { departamento_sp_id: "1", nivel_departamento: id },
  }));
  vinculos.push({ usuario_id: "profissional", perfis: { departamento_sp_id: "1", nivel_departamento: nivel } });
  return selecionarGestorPerfil("profissional", disponiveis.map(id => ({ departamento_id: "1", lider_id: id })), vinculos, pessoas);
}
describe("gestor do perfil pela hierarquia corporativa", () => {
  it("retorna o contato do mesmo gestor do perfil sem confundir nomes iguais", () => {
    const contatos = pessoas.map(p => ({ ...p, full_name: "Mesmo Nome", email: `${p.id}@cronoslogistics.com.br` }));
    const relacoes = [{ departamento_id: "1", lider_id: "supervisor" }, { departamento_id: "1", lider_id: "coordenador" }];
    const vinculos = contatos.map(p => ({ usuario_id: p.id, perfis: { departamento_sp_id: "1", nivel_departamento: p.id } }));
    expect(selecionarGestorPerfil("profissional", relacoes, vinculos, contatos)).toBe("Mesmo Nome");
    expect(selecionarPessoaGestora("profissional", relacoes, vinculos, contatos)?.email).toBe("coordenador@cronoslogistics.com.br");
  });
  it("prioriza coordenador para integrante da equipe, mesmo com supervisor", () => {
    expect(gestor("liderado")).toBe("Gabrielle Rossato");
  });
  it("usa supervisor para integrante sem coordenador", () => {
    expect(gestor("liderado", ["lider", "supervisor"])).toBe("Supervisor");
  });
  it("usa líder direto para integrante sem coordenador nem supervisor", () => {
    expect(gestor("liderado", ["lider"])).toBe("Fabio Rengel");
  });
  it("coordenador usa exclusivamente líder direto", () => {
    expect(gestor("coordenador")).toBe("Fabio Rengel");
    expect(gestor("coordenador", ["supervisor"])).toBeNull();
  });
  it("supervisor usa coordenador antes do líder direto", () => {
    expect(gestor("supervisor")).toBe("Gabrielle Rossato");
  });
  it("supervisor sem coordenador usa líder direto", () => {
    expect(gestor("supervisor", ["lider"])).toBe("Fabio Rengel");
  });
  it("ignora vínculos de outro departamento e gestores inativos", () => {
    expect(selecionarGestorPerfil("profissional", [{ departamento_id: "1", lider_id: "coordenador" }],
      [{ usuario_id: "coordenador", perfis: { departamento_sp_id: "2", nivel_departamento: "coordenador" } }], pessoas)).toBeNull();
    expect(selecionarGestorPerfil("profissional", [{ departamento_id: "1", lider_id: "coordenador" }],
      [{ usuario_id: "coordenador", perfis: { departamento_sp_id: "1", nivel_departamento: "coordenador" } }],
      pessoas.map(p => ({ ...p, is_active: false })))).toBeNull();
  });
});
describe("férias dos liderados: quem o coordenador ou supervisor acompanha", () => {
  const ativo = (id: string) => ({ id, full_name: id, is_active: true });
  const todos = ["lider", "coordenador", "supervisor", "a", "b"].map(ativo);
  const vinc = (id: string, nivel: string, dep = "1") => ({ usuario_id: id, perfis: { departamento_sp_id: dep, nivel_departamento: nivel } });
  const rel = (lider: string, liderado: string, dep = "1") => ({ departamento_id: dep, lider_id: lider, liderado_id: liderado });
  const ids = (lista: { id: string }[]) => lista.map(p => p.id).sort();

  it("com coordenador, só ele vê a equipe e o supervisor; o supervisor não vê ninguém", async () => {
    const { lideradosDoGestor } = await import("@/lib/perfil-gestor.rules");
    const vinculos = [vinc("lider", "lider"), vinc("coordenador", "coordenador"), vinc("supervisor", "supervisor"), vinc("a", "liderado"), vinc("b", "liderado")];
    const relacoes = ["coordenador", "supervisor", "a", "b"].map(x => rel("lider", x))
      .concat(["supervisor", "a", "b"].map(x => rel("coordenador", x)), ["a", "b"].map(x => rel("supervisor", x)));
    expect(ids(lideradosDoGestor("coordenador", relacoes, vinculos, todos))).toEqual(["a", "b", "supervisor"]);
    expect(lideradosDoGestor("supervisor", relacoes, vinculos, todos)).toEqual([]);
  });
  it("sem coordenador, o supervisor vê a equipe", async () => {
    const { lideradosDoGestor } = await import("@/lib/perfil-gestor.rules");
    const vinculos = [vinc("lider", "lider"), vinc("supervisor", "supervisor"), vinc("a", "liderado"), vinc("b", "liderado")];
    const relacoes = ["supervisor", "a", "b"].map(x => rel("lider", x)).concat(["a", "b"].map(x => rel("supervisor", x)));
    expect(ids(lideradosDoGestor("supervisor", relacoes, vinculos, todos))).toEqual(["a", "b"]);
  });
  it("líder direto e integrante da equipe não veem ninguém; inativos ficam de fora", async () => {
    const { lideradosDoGestor } = await import("@/lib/perfil-gestor.rules");
    const vinculos = [vinc("lider", "lider"), vinc("supervisor", "supervisor"), vinc("a", "liderado"), vinc("b", "liderado")];
    const relacoes = ["supervisor", "a", "b"].map(x => rel("lider", x)).concat(["a", "b"].map(x => rel("supervisor", x)));
    expect(lideradosDoGestor("lider", relacoes, vinculos, todos)).toEqual([]);
    expect(lideradosDoGestor("a", relacoes, vinculos, todos)).toEqual([]);
    const comInativo = todos.map(p => p.id === "b" ? { ...p, is_active: false } : p);
    expect(ids(lideradosDoGestor("supervisor", relacoes, vinculos, comInativo))).toEqual(["a"]);
  });
});
