// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";

let db: PGlite;
const IMG = `/api/public/aviso-imagem/${"a".repeat(64)}.png`;
async function rico(html: string) {
  return (await db.query<{ r: string }>("SELECT public.limpar_html_aviso_rico($1) r", [html])).rows[0]!.r;
}
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    CREATE TABLE public.perfis(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nome text, sistema boolean);
    INSERT INTO public.perfis(nome, sistema) VALUES ('Gestão de Pessoas', false);
    CREATE TABLE public.avisos(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), titulo text, mensagem text, perfil_id uuid, autor_id uuid, publicar_em timestamptz, expira_em timestamptz, editado_em timestamptz, arquivado_em timestamptz, criado_em timestamptz, tipo text, exige_confirmacao boolean, importante boolean);
    CREATE FUNCTION public.pode_enviar_como(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
    CREATE FUNCTION public.tem_permissao(text) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;`);
  await db.exec(readFileSync("drizzle/migrations/0070_avisos_imagens_do_portal.sql", "utf8"));
  await db.exec(readFileSync("drizzle/migrations/0071_avisos_automaticos_html_rico.sql", "utf8"));
  await db.exec(`CREATE TRIGGER t BEFORE INSERT OR UPDATE ON public.avisos FOR EACH ROW EXECUTE FUNCTION public.avisos_antes_gravar();`);
}, 30000);
afterAll(async () => { await db?.close(); });

it("mantém estilos, títulos h1-h3 e imagens do portal nos avisos automáticos", async () => {
  expect(await rico(`<div style="background-color:#470C1F;color:#fff;padding:16px 24px;font-family:&quot;Lato&quot;,Arial" class="x"><h2 style="margin:0;font-size:22px">Férias</h2><h1>A</h1><h3>B</h3><img style="width:100%" src="${IMG}"></div>`))
    .toBe(`<div style="background-color:#470C1F;color:#fff;padding:16px 24px;font-family:'Lato',Arial"><h2 style="margin:0;font-size:22px">Férias</h2><h1>A</h1><h3>B</h3><img src="${IMG}" alt="Imagem"></div>`);
});

it("remove estilos perigosos, scripts e tags fora da lista", async () => {
  expect(await rico(`<span style="color:red;position:fixed;top:0">a</span><p style="background:url(https://x.test/a.png)">b</p><p style="color:&#114;ed">c</p><p onclick="x()" style="color:red">d</p><script>alert(1)</script><h4>e</h4><a href="javascript:x" style="color:red">f</a>`))
    .toBe(`<span style="color:red">a</span><p>b</p><p>c</p><p style="color:red">d</p>e<a>f</a>`);
});

it("só os avisos do fluxo automático recebem a limpeza com estilos", async () => {
  await db.exec(`SELECT set_config('test.uid', '', false)`);
  const html = `<h2 style="color:red">T</h2>`;
  const id = (await db.query<{ id: string }>("SELECT public.receber_aviso_automatico('t', $1) id", [html])).rows[0]!.id;
  const auto = (await db.query<{ id: string; mensagem: string }>("SELECT id, mensagem FROM public.avisos WHERE id = $1", [id])).rows[0]!;
  expect(auto.mensagem).toBe(html);
  await db.exec(`SELECT set_config('test.uid', '00000000-0000-4000-8000-000000000001', false)`);
  const manual = (await db.query<{ mensagem: string; html_rico: boolean }>(`INSERT INTO public.avisos(titulo, mensagem, publicar_em, tipo, html_rico) VALUES ('m', $1, now(), 'comum', true) RETURNING mensagem, html_rico`, [html])).rows[0]!;
  expect(manual).toEqual({ mensagem: "T", html_rico: false });
  const editado = (await db.query<{ html_rico: boolean }>(`UPDATE public.avisos SET html_rico = false WHERE id = $1 RETURNING html_rico`, [auto.id])).rows[0]!;
  expect(editado.html_rico).toBe(true);
});
