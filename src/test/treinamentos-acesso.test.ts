import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { exigirAdminTreinamentos } from "@/lib/treinamentos-acesso.server";

function cliente(usuarios: boolean, perfis: boolean, erro = false) {
  const rpc = vi.fn(async (_nome: string, args: { _permissao: string }) => ({
    data: args._permissao === "admin.usuarios" ? usuarios : perfis,
    error: erro ? { message: "Falha" } : null,
  }));
  return { supabase: { rpc } as unknown as SupabaseClient<Database>, rpc };
}

describe("liberação temporária dos Treinamentos", () => {
  it.each([[true, false], [false, true], [true, true]])("permite administrador real (%s, %s)", async (usuarios, perfis) => {
    const { supabase, rpc } = cliente(usuarios, perfis);
    await expect(exigirAdminTreinamentos(supabase)).resolves.toBeUndefined();
    expect(rpc).toHaveBeenCalledWith("tem_permissao", { _permissao: "admin.usuarios" });
    expect(rpc).toHaveBeenCalledWith("tem_permissao", { _permissao: "admin.perfis" });
  });
  it("bloqueia profissional, responsável ou GP sem administração", async () => {
    await expect(exigirAdminTreinamentos(cliente(false, false).supabase)).rejects.toThrow("apenas para administradores");
  });
  it("não libera acesso se a verificação falhar mesmo com resultado positivo", async () => {
    await expect(exigirAdminTreinamentos(cliente(true, true, true).supabase)).rejects.toThrow("verificar seu acesso");
  });
});