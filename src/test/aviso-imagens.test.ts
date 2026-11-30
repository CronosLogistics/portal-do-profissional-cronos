import { expect, it } from "vitest";
import { extrairImagensEmbutidas, imagemAvisoPermitida } from "@/lib/aviso-imagens";
import { limparTextoFormatado } from "@/lib/rich-text";

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

it("troca imagens Base64 do e-mail por links do portal e unifica repetidas", async () => {
  const r = await extrairImagensEmbutidas(`<div><img width="600" style="x" src="data:image/png;base64,${PNG}"><p>Olá</p><img src='data:image/png;base64,${PNG}' alt="b"></div>`);
  if ("erro" in r) throw new Error(r.erro);
  expect(r.imagens).toHaveLength(1);
  expect(r.imagens[0]!.tipo).toBe("image/png");
  const link = `/api/public/aviso-imagem/${r.imagens[0]!.arquivo}`;
  expect(r.html).toBe(`<div><img src="${link}" alt="Imagem"><p>Olá</p><img src="${link}" alt="Imagem"></div>`);
});

it("não aceita imagens SVG nem imagens de outros endereços", async () => {
  const r = await extrairImagensEmbutidas('<img src="data:image/svg+xml;base64,PHN2Zz4=">');
  if ("erro" in r) throw new Error(r.erro);
  expect(r.imagens).toHaveLength(0);
  expect(imagemAvisoPermitida("https://evil.test/a.png")).toBe(false);
  expect(imagemAvisoPermitida(`/api/public/aviso-imagem/${"a".repeat(64)}.svg`)).toBe(false);
  expect(limparTextoFormatado('<img src="data:image/png;base64,AAAA"><img src="https://evil.test/a.png">')).toBe("");
});

it("mantém no editor as imagens servidas pelo portal", () => {
  const link = `/api/public/aviso-imagem/${"a".repeat(64)}.png`;
  expect(limparTextoFormatado(`<img src="${link}" alt="Imagem">`)).toBe(`<img src="${link}" alt="Imagem" />`);
});

it("recusa imagem acima de 5 MB", async () => {
  const grande = "A".repeat(Math.ceil((5 * 1024 * 1024 + 10) / 3) * 4);
  const r = await extrairImagensEmbutidas(`<img src="data:image/jpeg;base64,${grande}">`);
  expect(r).toEqual({ erro: "Cada imagem pode ter no máximo 5 MB" });
});
