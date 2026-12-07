import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { exigirAcessoTreinamentos } from "@/lib/treinamentos-acesso.server";

function cliente(usuarios: boolean, perfis: boolean, erro = false, gp = false) {
  const rpc = vi.fn(async (nome: string, args?: { _permissao: string }) => ({
    data: nome === "meu_escopo_departamento" ? { gestaoPessoas: gp } : args?._permissao === "admin.usuarios" ? usuarios : perfis,
    error: erro ? { message: "Falha" } : null,
  }));
  return { supabase: { rpc } as unknown as SupabaseClient<Database>, rpc };
}

describe("liberação temporária dos Treinamentos", () => {
  it.each([[true, false], [false, true], [true, true]])("permite administrador real (%s, %s)", async (usuarios, perfis) => {
    const { supabase, rpc } = cliente(usuarios, perfis);
    await expect(exigirAcessoTreinamentos(supabase)).resolves.toBeUndefined();
    expect(rpc).toHaveBeenCalledWith("tem_permissao", { _permissao: "admin.usuarios" });
    expect(rpc).toHaveBeenCalledWith("tem_permissao", { _permissao: "admin.perfis" });
  });
  it("permite Gestão de Pessoas sem administração", async () => {
    await expect(exigirAcessoTreinamentos(cliente(false, false, false, true).supabase)).resolves.toBeUndefined();
  });
  it("bloqueia profissional ou responsável sem administração nem Gestão de Pessoas", async () => {
    await expect(exigirAcessoTreinamentos(cliente(false, false).supabase)).rejects.toThrow("apenas para administradores e Gestão de Pessoas");
  });
  it("não libera acesso se a verificação falhar mesmo com resultado positivo", async () => {
    await expect(exigirAcessoTreinamentos(cliente(true, true, true).supabase)).rejects.toThrow("verificar seu acesso");
  });
});