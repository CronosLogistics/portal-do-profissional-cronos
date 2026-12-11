// @vitest-environment node
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const autora = "00000000-0000-0000-0000-000000000001";
const destinatario = "00000000-0000-0000-0000-000000000002";
const externo = "00000000-0000-0000-0000-000000000003";
const admin = "00000000-0000-0000-0000-000000000004";
const inativo = "00000000-0000-0000-0000-000000000005";
const avisoId = (n: number) => `10000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const caminho = (n: number) => `${avisoId(n)}/20000000-0000-0000-0000-000000000001.pdf`;
let db: PGlite;

async function entrar(id: string, role = "authenticated") {
  await db.exec(`RESET ROLE; SET test.uid='${id}'; SET ROLE ${role};`);
}
async function arquivos() {
  return (await db.query<{ name: string }>("SELECT name FROM storage.objects ORDER BY name")).rows.map((r) => r.name);
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE authenticated; CREATE ROLE anon;
    CREATE SCHEMA auth; CREATE SCHEMA storage;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$
      SELECT nullif(current_setting('test.uid', true), '')::uuid
    $$;
    CREATE TABLE profiles(id uuid PRIMARY KEY, active boolean, admin boolean);
    INSERT INTO profiles VALUES
      ('${autora}',true,false),('${destinatario}',true,false),('${externo}',true,false),
      ('${admin}',true,true),('${inativo}',false,true);
    CREATE TABLE avisos(id uuid PRIMARY KEY, autor_id uuid, perfil_id uuid, disponivel boolean);
    CREATE TABLE destinatarios(aviso_id uuid, usuario_id uuid);
    CREATE FUNCTION is_active_user(u uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
      SELECT coalesce((SELECT active FROM profiles WHERE id=u),false)
    $$;
    CREATE FUNCTION aviso_para_usuario(a uuid,u uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
      SELECT is_active_user(u) AND EXISTS(SELECT 1 FROM destinatarios WHERE aviso_id=a AND usuario_id=u)
    $$;
    CREATE FUNCTION aviso_disponivel(a uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
      SELECT aviso_para_usuario(a,auth.uid()) AND coalesce((SELECT disponivel FROM avisos WHERE id=a),false)
    $$;
    CREATE FUNCTION gere_aviso(autor uuid,perfil uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
      SELECT is_active_user(auth.uid()) AND (autor=auth.uid() OR EXISTS(SELECT 1 FROM profiles WHERE id=auth.uid() AND admin))
    $$;
    ALTER TABLE avisos ENABLE ROW LEVEL SECURITY;
    CREATE POLICY leitura ON avisos FOR SELECT TO authenticated
      USING(aviso_disponivel(id) OR gere_aviso(autor_id,perfil_id));
    CREATE TABLE avisos_anexos(aviso_id uuid, caminho text);
    ALTER TABLE avisos_anexos ENABLE ROW LEVEL SECURITY;
    CREATE POLICY leitura ON avisos_anexos FOR SELECT TO authenticated
      USING(EXISTS(SELECT 1 FROM avisos WHERE id=aviso_id));
    CREATE TABLE storage.objects(bucket_id text, name text, owner_id text);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    CREATE POLICY "Avisos anexos leitura" ON storage.objects FOR SELECT TO authenticated
      USING(bucket_id='avisos-anexos' AND EXISTS(SELECT 1 FROM avisos WHERE id::text=split_part(name,'/',1)));
    GRANT USAGE ON SCHEMA public,auth,storage TO authenticated,anon;
    GRANT SELECT ON avisos,avisos_anexos,storage.objects TO authenticated,anon;
    INSERT INTO avisos VALUES
      ('${avisoId(1)}','${autora}',NULL,true),
      ('${avisoId(2)}','${autora}',NULL,false),
      ('${avisoId(3)}','${autora}',NULL,false),
      ('${avisoId(4)}','${autora}',NULL,false);
    INSERT INTO destinatarios VALUES
      ('${avisoId(1)}','${destinatario}'),('${avisoId(2)}','${destinatario}'),
      ('${avisoId(3)}','${destinatario}'),('${avisoId(4)}','${destinatario}'),
      ('${avisoId(1)}','${inativo}');
    INSERT INTO avisos_anexos VALUES
      ('${avisoId(1)}','${caminho(1)}'),('${avisoId(2)}','${caminho(2)}'),
      ('${avisoId(3)}','${caminho(3)}'),('${avisoId(4)}','${caminho(4)}');
    INSERT INTO storage.objects VALUES
      ('avisos-anexos','${caminho(1)}','${externo}'),
      ('avisos-anexos','${caminho(2)}','${autora}'),
      ('avisos-anexos','${caminho(3)}','${autora}'),
      ('avisos-anexos','${caminho(4)}','${autora}'),
      ('avisos-anexos','${avisoId(1)}/nao-registrado.pdf','${autora}'),
      ('outro-bucket','${caminho(1)}','${autora}'),
      ('avisos-anexos','pasta-invalida/arquivo.pdf','${autora}');
  `);
  await db.exec(readFileSync("drizzle/migrations/0081_avisos_anexos_leitura_destinatario.sql", "utf8"));
}, 30000);
afterAll(async () => { await db?.close(); });

describe("leitura protegida dos PDFs dos avisos", () => {
  it("o destinatário lê o PDF publicado mesmo sem ser dono do arquivo", async () => {
    await entrar(destinatario);
    expect(await arquivos()).toEqual([caminho(1)]);
  });
  it("estar conectado ou ser dono do upload não autoriza ler aviso de outro público", async () => {
    await entrar(externo);
    expect(await arquivos()).toEqual([]);
  });
  it.each([[2, "agendado"], [3, "expirado"], [4, "arquivado"]])("destinatários não leem PDF de aviso indisponível %s (%s)", async (n) => {
    await entrar(destinatario);
    expect(await arquivos()).not.toContain(caminho(n as number));
  });
  it.each([[autora, "autora"], [admin, "administrador"]])("%s (%s) mantém os anexos de avisos gerenciáveis inclusive arquivados", async (id) => {
    await entrar(id);
    expect(await arquivos()).toEqual([1, 2, 3, 4].map(caminho));
  });
  it("não permite arquivos sem anexo registrado, de outra pasta ou outro bucket", async () => {
    await entrar(admin);
    const visiveis = await arquivos();
    expect(visiveis).toHaveLength(4);
    expect(visiveis).not.toContain(`${avisoId(1)}/nao-registrado.pdf`);
    expect(visiveis).not.toContain("pasta-invalida/arquivo.pdf");
  });
  it("conta inativa não lê PDFs mesmo com papel administrativo", async () => {
    await entrar(inativo);
    expect(await arquivos()).toEqual([]);
  });
  it("acesso anônimo não lê PDFs", async () => {
    await entrar("", "anon");
    expect(await arquivos()).toEqual([]);
  });
});