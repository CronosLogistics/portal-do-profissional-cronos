import { describe, expect, it } from "vitest";
import { ausenciaSchema, destinatariosAusencia, emailAusencia } from "@/lib/ausencia.rules";

describe("Comunicação de ausência", () => {
  it("abre um rascunho de e-mail com GP, Rayane, gestor e os dados preenchidos", () => {
    const link = emailAusencia({ data: "2026-12-10", retorno: "2026-12-10", periodo: "Meio período", observacao: "consulta médica & exames" }, "Maria", destinatariosAusencia("coordenador@cronoslogistics.com.br"));
    const [endereco, parametros] = link.split("?");
    expect(endereco).toBe("mailto:gestaodepessoas@cronoslogistics.com.br;rayane.betin@cronoslogistics.com.br;coordenador@cronoslogistics.com.br");
    const query = new URLSearchParams(parametros);
    expect(query.get("subject")).toBe("Comunicação de Ausência – Maria");
    expect(query.get("body")).toBe("Oi Rayane, no dia 10/12/2026, irei me ausentar durante meio período por consulta médica & exames. Retorno em 10/12/2026.");
  });
  it("gera o e-mail de dia inteiro sem exigir observação", () => {
    const link = emailAusencia({ data: "2026-12-10", retorno: "2026-12-10", periodo: "Dia inteiro" }, "Maria", destinatariosAusencia(null));
    expect(new URLSearchParams(link.split("?")[1]).get("body")).toBe("Oi Rayane, no dia 10/12/2026, irei me ausentar durante o dia inteiro. Retorno em 10/12/2026.");
  });
  it("aceita somente meio período ou dia inteiro", () => {
    expect(ausenciaSchema.safeParse({ data: "2026-12-10", retorno: "2026-12-10", periodo: "Meio período" }).success).toBe(true);
    expect(ausenciaSchema.safeParse({ data: "2026-12-10", retorno: "2026-12-10", periodo: "Dia inteiro" }).success).toBe(true);
    expect(ausenciaSchema.safeParse({ data: "2026-12-10", retorno: "2026-12-10", periodo: "Semana inteira" }).success).toBe(false);
  });
  it("exige uma data real", () => {
    expect(ausenciaSchema.safeParse({ data: "", retorno: "2026-12-10", periodo: "Dia inteiro" }).success).toBe(false);
    expect(ausenciaSchema.safeParse({ data: "2026-02-30", retorno: "2026-12-10", periodo: "Dia inteiro" }).success).toBe(false);
  });
  it("mantém a observação opcional", () => {
    expect(ausenciaSchema.parse({ data: "2026-12-10", retorno: "2026-12-10", periodo: "Dia inteiro" }).observacao).toBe("");
  });
  it("inclui início e retorno de uma ausência de vários dias no e-mail", () => {
    const link = emailAusencia({ data: "2026-12-10", retorno: "2026-12-14", periodo: "Dia inteiro", observacao: "compensação" }, "Maria", destinatariosAusencia(null));
    expect(new URLSearchParams(link.split("?")[1]).get("body")).toBe("Oi Rayane, a partir de 10/12/2026, irei me ausentar durante o dia inteiro por compensação. Retorno em 14/12/2026.");
  });
  it("permite apenas dia inteiro quando início e retorno são diferentes", () => {
    expect(ausenciaSchema.safeParse({ data: "2026-12-10", retorno: "2026-12-14", periodo: "Meio período" }).success).toBe(false);
    expect(ausenciaSchema.safeParse({ data: "2026-12-10", retorno: "2026-12-14", periodo: "Dia inteiro" }).success).toBe(true);
    expect(ausenciaSchema.safeParse({ data: "2026-12-10", retorno: "2026-12-10", periodo: "Meio período" }).success).toBe(true);
  });
  it("exige retorno real e não anterior ao início, aceitando retorno no mesmo dia", () => {
    expect(ausenciaSchema.safeParse({ data: "2026-12-10", retorno: "2026-12-09", periodo: "Dia inteiro" }).success).toBe(false);
    expect(ausenciaSchema.safeParse({ data: "2026-12-10", retorno: "", periodo: "Dia inteiro" }).success).toBe(false);
    expect(ausenciaSchema.safeParse({ data: "2026-02-20", retorno: "2026-02-30", periodo: "Dia inteiro" }).success).toBe(false);
    expect(ausenciaSchema.safeParse({ data: "2026-12-10", retorno: "2026-12-10", periodo: "Meio período" }).success).toBe(true);
  });
  it("inclui GP, Rayane e a liderança verificada sem duplicar destinatários", () => {
    expect(destinatariosAusencia("coordenador@cronoslogistics.com.br")).toEqual([
      "gestaodepessoas@cronoslogistics.com.br", "rayane.betin@cronoslogistics.com.br", "coordenador@cronoslogistics.com.br",
    ]);
    expect(destinatariosAusencia("RAYANE.BETIN@cronoslogistics.com.br")).toHaveLength(2);
    expect(() => destinatariosAusencia("")).toThrow();
  });
  it("sem gestor vinculado mantém apenas Gestão de Pessoas e Rayane", () => {
    expect(destinatariosAusencia(null)).toEqual([
      "gestaodepessoas@cronoslogistics.com.br", "rayane.betin@cronoslogistics.com.br",
    ]);
  });
});