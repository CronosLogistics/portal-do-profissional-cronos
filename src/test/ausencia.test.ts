import { describe, expect, it } from "vitest";
import { ausenciaSchema, destinatariosAusencia } from "@/lib/ausencia.rules";

describe("Comunicação de ausência", () => {
  it("aceita somente meio período ou dia inteiro", () => {
    expect(ausenciaSchema.safeParse({ data: "2026-12-10", periodo: "Meio período" }).success).toBe(true);
    expect(ausenciaSchema.safeParse({ data: "2026-12-10", periodo: "Dia inteiro" }).success).toBe(true);
    expect(ausenciaSchema.safeParse({ data: "2026-12-10", periodo: "Semana inteira" }).success).toBe(false);
  });
  it("exige uma data real", () => {
    expect(ausenciaSchema.safeParse({ data: "", periodo: "Dia inteiro" }).success).toBe(false);
    expect(ausenciaSchema.safeParse({ data: "2026-02-30", periodo: "Dia inteiro" }).success).toBe(false);
  });
  it("mantém a observação opcional", () => {
    expect(ausenciaSchema.parse({ data: "2026-12-10", periodo: "Dia inteiro" }).observacao).toBe("");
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