import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { atualizarPessoasInsider, montarConteudoInsider, type ProfissionalInsider } from "@/lib/insider.rules";
import { atualizarPessoasEdicao } from "@/lib/insider-atualizacao.server";
import { lerProfissionaisInsider } from "@/lib/insider.server";

vi.mock("@/lib/insider.server", () => ({ lerProfissionaisInsider: vi.fn() }));
const id = "20000000-0000-0000-0000-000000000001";
const foto = `${id}/30000000-0000-0000-0000-000000000001.png`;
const profissional = (idPessoa: string, nascimento: string, admissao = "2020-12-10", status = "ATIVO"): ProfissionalInsider => ({
  id: idPessoa, fields: { Title: idPessoa, DATADENASC_x002e_: nascimento, field_4: admissao, field_1: status },
});
const base = () => {
  const conteudo = montarConteudoInsider([profissional("1", "1990-12-01")], "2026-12");
  return { ...conteudo, abertura: "<p>Texto do RH</p>", bannerMes: foto, eventos: [{ id: "evento", titulo: "Encontro", data: "2026-12-10", descricao: "Descrição", imagem: foto }], aniversariantes: conteudo.aniversariantes.map(p => ({ ...p, foto })) };
};
describe("atualização das pessoas do Insider", () => {
  it("corrige o dia de aniversário sem perder foto, textos, banners e eventos", () => {
    const anterior = base();
    const novo = atualizarPessoasInsider(anterior, [profissional("1", "1990-12-23")], "2026-12");
    expect(novo.aniversariantes).toMatchObject([{ id: "1", dia: 23, foto }]);
    const { aniversariantes: _a, tempoCasa: _t, ...editorial } = novo;
    const { aniversariantes: _aa, tempoCasa: _tt, ...editorialAnterior } = anterior;
    expect(editorial).toEqual(editorialAnterior);
    expect(anterior.aniversariantes[0]?.dia).toBe(1);
  });
  it("inclui novos aniversariantes, remove os de outro mês e os inativos", () => {
    const novo = atualizarPessoasInsider(base(), [profissional("1", "1990-11-01"), profissional("2", "1990-12-05"), profissional("3", "1990-12-06", "2020-01-01", "DESLIGADO")], "2026-12");
    expect(novo.aniversariantes.map(p => [p.id, p.foto])).toEqual([["2", ""]]);
  });
  it("corrige dia e anos de tempo de casa e reaproveita a foto da mesma pessoa", () => {
    const novo = atualizarPessoasInsider(base(), [profissional("1", "1990-12-01", "2024-12-20")], "2026-12");
    expect(novo.tempoCasa).toMatchObject([{ id: "1", dia: 20, anos: 2, foto }]);
  });
  it("não confunde fotos entre os IDs do Brasil e EUA", () => {
    const novo = atualizarPessoasInsider(base(), [profissional("1", "1990-12-01"), profissional("eua-1", "1990-12-02")], "2026-12");
    expect(novo.aniversariantes.map(p => [p.id, p.foto])).toEqual([["1", foto], ["eua-1", ""]]);
  });
});

function contexto(admin = true, ativo = true, revisao = 3) {
  const rpc = vi.fn(async (nome: string) => ({ data: nome === "has_role" ? admin : nome === "is_active_user" ? ativo : { revisao: 4 }, error: null as { message: string } | null }));
  const maybeSingle = vi.fn(async () => ({ data: { mes_ano: "2026-12", revisao }, error: null }));
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  return { rpc, from, context: { supabase: { rpc, from } as unknown as SupabaseClient<Database>, userId: "00000000-0000-0000-0000-000000000001" } };
}
const entrada = () => ({ id, revisao: 3, titulo: "Cronos Insider", conteudo: base() });
beforeEach(() => { vi.resetAllMocks(); vi.mocked(lerProfissionaisInsider).mockResolvedValue([profissional("1", "1990-12-23")]); });
describe("autorização e salvamento da atualização", () => {
  it("bloqueia quem não é administrador antes de consultar SharePoint ou a edição", async () => {
    const ctx = contexto(false);
    await expect(atualizarPessoasEdicao(ctx.context, entrada())).rejects.toThrow("Somente administradores");
    expect(ctx.from).not.toHaveBeenCalled();
    expect(lerProfissionaisInsider).not.toHaveBeenCalled();
    expect(ctx.rpc).toHaveBeenCalledTimes(1);
  });
  it("bloqueia administrador inativo", async () => {
    const ctx = contexto(true, false);
    await expect(atualizarPessoasEdicao(ctx.context, entrada())).rejects.toThrow("não está ativo");
    expect(lerProfissionaisInsider).not.toHaveBeenCalled();
  });
  it("salva a correção e as alterações editoriais na mesma RPC, usando o mês da edição", async () => {
    const ctx = contexto();
    const resultado = await atualizarPessoasEdicao(ctx.context, entrada());
    expect(resultado.revisao).toBe(4);
    expect(resultado.conteudo.aniversariantes[0]).toMatchObject({ dia: 23, foto });
    expect(ctx.rpc).toHaveBeenLastCalledWith("salvar_edicao_insider", { _id: id, _revisao: 3, _titulo: "Cronos Insider", _conteudo: resultado.conteudo });
  });
  it("não salva nada se a leitura do SharePoint falhar", async () => {
    const ctx = contexto();
    vi.mocked(lerProfissionaisInsider).mockRejectedValue(new Error("Falha Profissionais EUA"));
    await expect(atualizarPessoasEdicao(ctx.context, entrada())).rejects.toThrow("Falha Profissionais EUA");
    expect(ctx.rpc).toHaveBeenCalledTimes(2);
  });
  it("não sobrescreve uma edição alterada por outra pessoa", async () => {
    const ctx = contexto(true, true, 5);
    await expect(atualizarPessoasEdicao(ctx.context, entrada())).rejects.toThrow("alterada por outra pessoa");
    expect(lerProfissionaisInsider).not.toHaveBeenCalled();
  });
  it("não anuncia sucesso se a RPC detectar conflito durante a consulta", async () => {
    const ctx = contexto();
    ctx.rpc.mockResolvedValueOnce({ data: true, error: null }).mockResolvedValueOnce({ data: true, error: null }).mockResolvedValueOnce({ data: false, error: { message: "A edição foi alterada" } });
    await expect(atualizarPessoasEdicao(ctx.context, entrada())).rejects.toThrow("A edição foi alterada");
  });
  it("recusa fotos de outra edição", async () => {
    const ctx = contexto();
    const dados = entrada();
    dados.conteudo.bannerMes = "40000000-0000-0000-0000-000000000001/30000000-0000-0000-0000-000000000001.png";
    await expect(atualizarPessoasEdicao(ctx.context, dados)).rejects.toThrow("Imagem de outra edição");
    expect(lerProfissionaisInsider).not.toHaveBeenCalled();
  });
});