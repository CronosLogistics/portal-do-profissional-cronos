import { describe, expect, it } from "vitest";
import { MESAS_TI, mesaParaFiltro, mesasDoFiltro } from "../lib/tickets.rules";
import { CAMPO_TICKET, IDS_COM_ACESSO_TICKETS, abertoNoIntervalo, diaBrasil, intervaloDoPeriodo, nivelPrioridade, somarDias, camposParaGravar, colunasDoQuadro, estruturarDescricao, htmlParaTexto, limparDescricao, normalizarTicket, pendenciaParaStatus, podeAcessarTickets, resumirTicket, textoParaHtml, type OpcoesTickets } from "../lib/tickets.rules";

const pessoas = new Map([["23", { id: "23", nome: "Julia Solano", email: "julia.solano@cronoslogistics.com.br" }]]);
const opcoes: OpcoesTickets = {
  status: ["Novo", "Atendendo", "Concluído", "Cancelado"],
  mesas: ["Adm", "BI e Inovação"],
  categorias: ["Software - Instalar"],
  categories: ["N/A"],
  pessoas: [...pessoas.values()],
};
const item = { id: "1716", fields: { Title: "Erro no fluxo", Description: '<p>Veja <a href="/sites/ITTeamGroup/x">aqui</a><script>alert(1)</script></p>', Status: "Novo", Assignedto0LookupId: "23", Solu_x00e7__x00e3_o: "<div><p>Linha 1<br>Linha 2</p></div>", Assunto: "#1716", MesadeTrabalho: "Adm" } };
const ticket = normalizarTicket(item, pessoas);

describe("Agrupamento de mesas no filtro", () => {
  it("reúne as cinco mesas circuladas em uma única opção TI", () => {
    expect(mesasDoFiltro(["Adm", "BI e Inovação", "Sales intelligence", ...MESAS_TI])).toEqual(["Adm", "BI e Inovação", "Sales intelligence", "TI"]);
    for (const mesa of MESAS_TI) expect(mesaParaFiltro(mesa)).toBe("TI");
  });
  it("preserva outras mesas e não modifica as opções oficiais de edição", () => {
    const mesas = ["BI e Inovação", ...MESAS_TI, "TI - Outra mesa"];
    const anteriores = [...mesas];
    expect(mesasDoFiltro(mesas)).toEqual(["BI e Inovação", "TI", "TI - Outra mesa"]);
    expect(mesaParaFiltro("BI e Inovação")).toBe("BI e Inovação");
    expect(mesaParaFiltro("TI - Outra mesa")).toBe("TI - Outra mesa");
    expect(mesas).toEqual(anteriores);
  });
});

describe("Acesso ao Kanban de tickets", () => {
  it("libera Administrativo, Tecnologia, TI e administradores", () => {
    expect(podeAcessarTickets({ admin: false, departamento: "ADMINISTRATIVO" })).toBe(true);
    expect(podeAcessarTickets({ admin: false, departamento: "Tecnologia" })).toBe(true);
    expect(podeAcessarTickets({ admin: false, departamento: "TI" })).toBe(true);
    expect(podeAcessarTickets({ admin: true, departamento: null })).toBe(true);
  });
  it("libera Gabrielle Rossato por e-mail ou UUID nominal", () => {
    expect(podeAcessarTickets({ admin: false, departamento: "ADMINISTRATIVO E GESTÃO DE PESSOAS", email: "gabrielle.rossato@cronoslogistics.com.br" })).toBe(true);
    expect(podeAcessarTickets({ admin: false, departamento: "ADMINISTRATIVO E GESTÃO DE PESSOAS", email: " Gabrielle.Rossato@cronoslogistics.com.br " })).toBe(true);
    expect(podeAcessarTickets({ admin: false, departamento: null, userId: IDS_COM_ACESSO_TICKETS[0] })).toBe(true);
  });
  it("bloqueia os demais setores e quem não tem setor", () => {
    expect(podeAcessarTickets({ admin: false, departamento: "COMERCIAL SC" })).toBe(false);
    expect(podeAcessarTickets({ admin: false, departamento: "ADMINISTRATIVO E GESTÃO DE PESSOAS" })).toBe(false);
    expect(podeAcessarTickets({ admin: false, departamento: null })).toBe(false);
  });
});

describe("Leitura do ticket", () => {
  it("resolve quem abriu o chamado separadamente de quem atende e mantém o autor no quadro", () => {
    const diretorio = new Map([...pessoas, ["9", { id: "9", nome: "Autor do chamado", email: "autor@cronoslogistics.com.br" }] as const]);
    const lido = normalizarTicket({ ...item, fields: { ...item.fields, AuthorLookupId: 9 } }, diretorio);
    expect(lido.autorNome).toBe("Autor do chamado");
    expect(lido.atribuidoNome).toBe("Julia Solano");
    expect(resumirTicket(lido).autorNome).toBe("Autor do chamado");
  });
  it("não inventa um autor quando o SharePoint não o informa ou o usuário não é encontrado", () => {
    expect(ticket.autorNome).toBe("");
    expect(normalizarTicket({ ...item, fields: { ...item.fields, AuthorLookupId: "999" } }, pessoas).autorNome).toBe("");
  });
  it("retira apenas a descrição extensa do quadro, mantendo campos e todos os cartões", () => {
    const completo = { ...ticket, descricaoHtml: "x".repeat(50_000) };
    const quadro = Array.from({ length: 1648 }, (_, i) => resumirTicket({ ...completo, id: String(i) }));
    expect(quadro).toHaveLength(1648);
    expect(quadro[0]).not.toHaveProperty("descricaoHtml");
    expect(quadro[0]).toMatchObject({ solucao: ticket.solucao, status: ticket.status, numero: ticket.numero });
    expect(JSON.stringify(quadro).length).toBeLessThan(2_000_000);
    expect(completo.descricaoHtml).toHaveLength(50_000);
  });
  it("normaliza campos, responsável e solução em texto simples", () => {
    expect(ticket).toMatchObject({ id: "1716", numero: "#1716", status: "Novo", atribuidoId: "23", atribuidoNome: "Julia Solano", solucao: "Linha 1\nLinha 2", mesa: "Adm" });
  });
  it("limpa a descrição e aponta links relativos para o SharePoint", () => {
    expect(ticket.descricaoHtml).not.toContain("script");
    expect(ticket.descricaoHtml).toContain('href="https://cronoslogisticscombr.sharepoint.com/sites/ITTeamGroup/x"');
    expect(limparDescricao('<a href="javascript:alert(1)">x</a>')).not.toContain("javascript");
  });
  it("converte texto e HTML nos dois sentidos", () => {
    expect(textoParaHtml("a <b>\nb\n\nc")).toBe("<p>a &lt;b&gt;<br>b</p><p>c</p>");
    expect(htmlParaTexto(textoParaHtml("a <b>\nb\n\nc"))).toBe("a <b>\nb\n\nc");
  });
  it("mantém os status oficiais como colunas e acrescenta status fora das opções", () => {
    expect(colunasDoQuadro(["Novo", "Concluído"], [{ status: "Novo" }, { status: "Em espera" }])).toEqual(["Novo", "Concluído", "Em espera"]);
  });
  it("estrutura a descrição de erro e isola o link da Central de Falhas", () => {
    const html = limparDescricao('<p><strong>O que aconteceu:</strong> O fluxo tentou dar acesso.</p><p><strong>O que fazer:</strong> Abrir a execução.</p><p><strong>Fluxo:</strong> ONBOARDING</p><p><strong>Etapa que falhou:</strong> Permitir acesso</p><p><strong>Item:</strong> Item 65</p><p><a href="https://cronoslogisticscombr.sharepoint.com/sites/ITTeamGroup/falha">Ver o erro completo na Central de Falhas (acesso da equipe)</a></p>');
    expect(estruturarDescricao(html)).toEqual({
      campos: [
        { rotulo: "O que aconteceu", valor: "O fluxo tentou dar acesso." },
        { rotulo: "O que fazer", valor: "Abrir a execução." },
        { rotulo: "Fluxo", valor: "ONBOARDING" },
        { rotulo: "Etapa que falhou", valor: "Permitir acesso" },
        { rotulo: "Item", valor: "65" },
      ],
      linkFalha: { href: "https://cronoslogisticscombr.sharepoint.com/sites/ITTeamGroup/falha", texto: "Ver o erro completo na Central de Falhas" },
      texto: "O que aconteceu: O fluxo tentou dar acesso.\n\nO que fazer: Abrir a execução.\n\nFluxo: ONBOARDING\n\nEtapa que falhou: Permitir acesso\n\nItem: Item 65",
    });
  });
  it("mantém descrição livre quando não há rótulos", () => {
    expect(estruturarDescricao("<p>Preciso de acesso ao sistema.</p>")).toEqual({ campos: [], linkFalha: null, texto: "Preciso de acesso ao sistema." });
  });
});

describe("Prioridade e filtro de data", () => {
  it("reconhece os níveis de prioridade", () => {
    expect(nivelPrioridade("Alto/ High")).toBe("alta");
    expect(nivelPrioridade("Alta")).toBe("alta");
    expect(nivelPrioridade("Médio/ Medium")).toBe("media");
    expect(nivelPrioridade("Média")).toBe("media");
    expect(nivelPrioridade("Baixo/ Low")).toBe("baixa");
    expect(nivelPrioridade("Baixa")).toBe("baixa");
    expect(nivelPrioridade("Outro")).toBeNull();
  });
  it("usa o dia de Brasília da abertura", () => {
    expect(diaBrasil("2026-12-29T02:59:00Z")).toBe("2026-12-28");
    expect(diaBrasil("2026-12-29T03:00:00Z")).toBe("2026-12-29");
    expect(diaBrasil("")).toBe("");
  });
  it("filtra um dia ou a semana de segunda a domingo", () => {
    expect(intervaloDoPeriodo("todos", "2026-12-29")).toBeNull();
    expect(intervaloDoPeriodo("dia", "")).toBeNull();
    const dia = intervaloDoPeriodo("dia", "2026-12-28");
    expect(abertoNoIntervalo("2026-12-28T11:30:00Z", dia)).toBe(true);
    expect(abertoNoIntervalo("2026-12-29T11:30:00Z", dia)).toBe(false);
    const semana = intervaloDoPeriodo("semana", "2026-12-29");
    expect(semana).toEqual({ inicio: "2026-12-28", fim: "2027-01-03" });
    expect(intervaloDoPeriodo("semana", "2027-01-03")).toEqual(semana);
    expect(abertoNoIntervalo("2027-01-04T02:00:00Z", semana)).toBe(true);
    expect(abertoNoIntervalo("2026-12-27T12:00:00Z", semana)).toBe(false);
    expect(abertoNoIntervalo("", semana)).toBe(false);
    expect(abertoNoIntervalo("", null)).toBe(true);
    expect(somarDias("2026-12-29", 7)).toBe("2027-01-05");
  });
});

describe("Gravação do ticket", () => {
  it("envia só os campos alterados", () => {
    expect(camposParaGravar(ticket, { status: "Atendendo", assunto: "Erro no fluxo", mesa: "Adm" }, opcoes)).toEqual({ [CAMPO_TICKET.status]: "Atendendo" });
    expect(camposParaGravar(ticket, { status: "Novo", solucao: "Linha 1\nLinha 2" }, opcoes)).toEqual({});
  });
  it("grava a solução no campo do SharePoint que dispara a automação", () => {
    expect(camposParaGravar(ticket, { solucao: "Reinstalado" }, opcoes)).toEqual({ Solu_x00e7__x00e3_o: "<p>Reinstalado</p>" });
  });
  it("nunca grava a Descrição", () => {
    const campos = camposParaGravar(ticket, { descricao: "outra", status: "Atendendo" } as never, opcoes);
    expect(Object.keys(campos)).toEqual([CAMPO_TICKET.status]);
  });
  it("grava responsável como número e permite limpar", () => {
    const semResp = { ...ticket, atribuidoId: null };
    expect(camposParaGravar(semResp, { atribuidoId: "23" }, opcoes)).toEqual({ [CAMPO_TICKET.atribuido]: 23 });
    expect(camposParaGravar(ticket, { atribuidoId: null }, opcoes)).toEqual({ [CAMPO_TICKET.atribuido]: null });
    expect(() => camposParaGravar(ticket, { atribuidoId: "999" }, opcoes)).toThrow("Responsável inválido");
  });
  it("recusa valores fora das opções da lista e assunto vazio", () => {
    expect(() => camposParaGravar(ticket, { status: "Inventado" }, opcoes)).toThrow("não existe na lista");
    expect(() => camposParaGravar(ticket, { mesa: "Outra" }, opcoes)).toThrow("não existe na lista");
    expect(() => camposParaGravar(ticket, { assunto: "  " }, opcoes)).toThrow("obrigatório");
    expect(camposParaGravar(ticket, { mesa: "" }, opcoes)).toEqual({ [CAMPO_TICKET.mesa]: null });
  });
  it("exige motivo para cancelar e solução para concluir", () => {
    const semSolucao = { ...ticket, solucao: "" };
    expect(() => camposParaGravar(ticket, { status: "Cancelado" }, opcoes)).toThrow("Motivo do Cancelamento");
    expect(() => camposParaGravar(semSolucao, { status: "Concluído" }, opcoes)).toThrow("Solução / Sugestão");
    expect(camposParaGravar(ticket, { status: "Cancelado", motivoCancelamento: "Duplicado" }, opcoes)).toEqual({ [CAMPO_TICKET.status]: "Cancelado", [CAMPO_TICKET.motivoCancelamento]: "Duplicado" });
    expect(camposParaGravar(semSolucao, { status: "Concluído", solucao: "Feito" }, opcoes)).toEqual({ [CAMPO_TICKET.status]: "Concluído", [CAMPO_TICKET.solucao]: "<p>Feito</p>" });
    expect(pendenciaParaStatus("Atendendo", { solucao: "", motivoCancelamento: "" })).toBeNull();
  });
});
