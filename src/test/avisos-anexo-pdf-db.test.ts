// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";

let db: PGlite;
const PDF = `/api/public/aviso-anexo/${"b".repeat(64)}.pdf`;

async function limpar(html: string) {
  return (await db.query<{ r: string }>("SELECT public.limpar_html_aviso($1) r", [html])).rows[0]!.r;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`CREATE ROLE authenticated; CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    CREATE FUNCTION public.is_active_user(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
    CREATE FUNCTION public.tem_permissao(text) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
    CREATE FUNCTION public.administra_avisos() RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets(id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    CREATE TABLE storage.objects(id uuid DEFAULT gen_random_uuid(), bucket_id text, name text);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    GRANT ALL ON storage.objects, storage.buckets TO authenticated;`);
  await db.exec(readFileSync("drizzle/migrations/0070_avisos_imagens_do_portal.sql", "utf8"));
  await db.exec(readFileSync("drizzle/migrations/0080_avisos_anexo_pdf.sql", "utf8"));
}, 30000);

afterAll(async () => { await db?.close(); });

it("mantém links de PDF do portal e remove anexos inválidos", async () => {
  expect(await limpar(`<p>Veja <a href="${PDF}" class="x" onclick="y">Tabela RH.pdf</a></p>`))
    .toBe(`<p>Veja <a href="${PDF}">Tabela RH.pdf</a></p>`);
  expect(await limpar('<a href="/api/public/aviso-anexo/curto.pdf">x</a>')).toBe("<a>x</a>");
  expect(await limpar('<a href="https://evil.test/a.pdf">x</a>')).toBe('<a href="https://evil.test/a.pdf">x</a>');
});

it("cria o bucket privado de anexos", async () => {
  const row = (await db.query<{ id: string; public: boolean }>("SELECT id, public FROM storage.buckets WHERE id = 'avisos-anexos'")).rows[0];
  expect(row).toEqual({ id: "avisos-anexos", public: false });
});
