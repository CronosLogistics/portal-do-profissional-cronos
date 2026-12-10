import { describe, expect, it } from "vitest";
import {
  anexoAvisoPermitido,
  bytesSaoPdf,
  contarAnexosNoHtml,
  erroValidacaoAnexoPdf,
  LIMITE_ANEXOS_AVISO,
  LIMITE_BYTES_ANEXO_AVISO,
  nomeAnexoSeguro,
  rotaAnexoAviso,
} from "@/lib/aviso-anexo";
import { limparTextoFormatado, linkPermitido } from "@/lib/rich-text";

const HASH = "a".repeat(64);
const URL = `/api/public/aviso-anexo/${HASH}.pdf`;

describe("Anexos PDF de avisos", () => {
  it("aceita só rotas do portal com hash e extensão pdf", () => {
    expect(anexoAvisoPermitido(URL)).toBe(true);
    expect(anexoAvisoPermitido(`/api/public/aviso-anexo/${HASH}.png`)).toBe(false);
    expect(anexoAvisoPermitido("https://evil.test/a.pdf")).toBe(false);
    expect(rotaAnexoAviso(`${HASH}.pdf`)).toBe(URL);
  });

  it("valida tamanho, extensão e cabeçalho %PDF", () => {
    expect(erroValidacaoAnexoPdf({ name: "tabela.pdf", size: 10, type: "application/pdf" })).toBeNull();
    expect(erroValidacaoAnexoPdf({ name: "tabela.xlsx", size: 10, type: "application/vnd.ms-excel" })).toMatch(/PDF/i);
    expect(erroValidacaoAnexoPdf({ name: "tabela.pdf", size: 0, type: "application/pdf" })).toMatch(/vazio/i);
    expect(erroValidacaoAnexoPdf({ name: "tabela.pdf", size: LIMITE_BYTES_ANEXO_AVISO + 1, type: "application/pdf" })).toMatch(/10 MB/i);
    expect(bytesSaoPdf(new TextEncoder().encode("%PDF-1.7"))).toBe(true);
    expect(bytesSaoPdf(new TextEncoder().encode("not-pdf"))).toBe(false);
  });

  it("sanitiza o nome exibido e conta anexos no HTML", () => {
    expect(nomeAnexoSeguro("C:\\\\temp\\\\Tabela <RH>.pdf")).toBe("Tabela RH.pdf");
    expect(nomeAnexoSeguro("sem-extensao")).toBe("sem-extensao.pdf");
    expect(contarAnexosNoHtml(`<a href="${URL}">a</a><a href="${URL}">b</a>`)).toBe(2);
    expect(LIMITE_ANEXOS_AVISO).toBe(5);
  });

  it("mantém o link do PDF do portal no texto sanitizado", () => {
    expect(limparTextoFormatado(`<a href="${URL}">Tabela.pdf</a>`)).toBe(`<a href="${URL}">Tabela.pdf</a>`);
    expect(linkPermitido(URL)).toBe(true);
    expect(linkPermitido("javascript:alert(1)")).toBe(false);
  });
});
