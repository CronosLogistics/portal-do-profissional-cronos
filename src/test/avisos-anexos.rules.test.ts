import { describe, expect, it } from "vitest";
import { erroAnexo } from "@/lib/avisos-anexos.rules";

const MB = 1024 * 1024;
const pdf = (size: number, name = "tabela.pdf", type = "application/pdf") => ({ name, type, size });

describe("anexos de avisos", () => {
  it("aceita PDF de até 15 MB", () => {
    expect(erroAnexo(pdf(15 * MB), 0)).toBeNull();
  });
  it("recusa PDF acima de 15 MB", () => {
    expect(erroAnexo(pdf(15 * MB + 1), 0)).toBe("O anexo passa do limite de 15 MB.");
  });
  it("recusa arquivos que não são PDF", () => {
    expect(erroAnexo(pdf(MB, "tabela.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"), 0)).toBe("Só é possível anexar arquivos PDF.");
    expect(erroAnexo(pdf(MB, "foto.pdf", "image/png"), 0)).toBe("Só é possível anexar arquivos PDF.");
  });
});
