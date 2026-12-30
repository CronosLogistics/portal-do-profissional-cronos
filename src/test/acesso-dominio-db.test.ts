// @vitest-environment node
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

let db: PGlite;
const corporativo = "10000000-0000-0000-0000-000000000001";
const externo = "10000000-0000-0000-0000-000000000002";

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE TABLE public.profiles(
      id uuid PRIMARY KEY,
      email text NOT NULL UNIQUE,
      full_name text NOT NULL DEFAULT '',
      employee_id text,
      is_active boolean NOT NULL DEFAULT true
    );
    CREATE TABLE public.user_roles(user_id uuid, role text, UNIQUE (user_id, role));
    CREATE FUNCTION public.is_active_user(_user_id uuid) RETURNS boolean LANGUAGE sql AS $$
      SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = _user_id AND is_active);
    $$;
    CREATE FUNCTION public.handle_new_user() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END; $$;
    CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb);
    INSERT INTO public.profiles(id, email, is_active) VALUES
      ('${corporativo}', 'ana@cronoslogistics.com.br', true),
      ('${externo}', 'externo@consultoria.com', true);
  `);
  await db.exec(readFileSync("drizzle/migrations/0106_acesso_dominio_corporativo.sql", "utf8"));
  await db.exec(`CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();`);
}, 30000);

afterAll(async () => {
  await db.close();
});

it("inativa cadastro ativo fora do domínio e recusa is_active_user", async () => {
  const rows = await db.query<{ id: string; is_active: boolean }>("SELECT id, is_active FROM profiles ORDER BY email");
  expect(rows.rows).toEqual([
    { id: corporativo, is_active: true },
    { id: externo, is_active: false },
  ]);
  expect((await db.query<{ ok: boolean }>(`SELECT public.is_active_user('${corporativo}') AS ok`)).rows[0]?.ok).toBe(true);
  expect((await db.query<{ ok: boolean }>(`SELECT public.is_active_user('${externo}') AS ok`)).rows[0]?.ok).toBe(false);
});

it("novo usuário Microsoft só nasce ativo com e-mail corporativo", async () => {
  await db.exec(`
    INSERT INTO auth.users VALUES
      ('10000000-0000-0000-0000-000000000003', 'novo@cronoslogistics.com.br', '{}'),
      ('10000000-0000-0000-0000-000000000004', 'fora@consultoria.com', '{}');
  `);
  const rows = await db.query<{ email: string; is_active: boolean }>("SELECT email, is_active FROM profiles WHERE email IN ('novo@cronoslogistics.com.br','fora@consultoria.com') ORDER BY email");
  expect(rows.rows).toEqual([
    { email: "fora@consultoria.com", is_active: false },
    { email: "novo@cronoslogistics.com.br", is_active: true },
  ]);
});

it("está registrada no journal", () => {
  const journal = JSON.parse(readFileSync("drizzle/migrations/meta/_journal.json", "utf8")) as { entries: { idx: number; tag: string }[] };
  expect(journal.entries.find((entry) => entry.idx === 106)).toMatchObject({ idx: 106, tag: "0106_acesso_dominio_corporativo" });
});
