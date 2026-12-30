import { describe, expect, it } from "vitest";

import { emailDoDominioCorporativo } from "@/lib/acesso-portal.rules";

describe("domínio corporativo do portal", () => {
  it("aceita o e-mail Microsoft no domínio Cronos, inclusive com caixa e espaços", () => {
    expect(emailDoDominioCorporativo("ana.souza@cronoslogistics.com.br")).toBe(true);
    expect(emailDoDominioCorporativo("  Ana.Souza@CronosLogistics.com.br ")).toBe(true);
  });

  it("recusa outro domínio, sufixo parecido e valor vazio", () => {
    expect(emailDoDominioCorporativo("ricardo.alves@consultoria-externa.com.br")).toBe(false);
    expect(emailDoDominioCorporativo("x@cronoslogistics.com.br.evil.com")).toBe(false);
    expect(emailDoDominioCorporativo("ana@cronos.com")).toBe(false);
    expect(emailDoDominioCorporativo("")).toBe(false);
    expect(emailDoDominioCorporativo(null)).toBe(false);
  });
});
