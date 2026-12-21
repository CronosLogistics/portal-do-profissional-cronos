import { describe, expect, it } from "vitest";

import {
  AGENDAMENTOS, AGORA_REFERENCIA_UTC, AVALIACOES, PESSOAS, PONTUACOES, PRESENCAS, TREINAMENTOS, TURMAS,
} from "@/lib/mocks/treinamentos-mock";
import { blocoData, dataCompleta, faixaHorario, horaBrasilia, rotuloAte, rotuloDuracao, rotuloPrazo } from "@/lib/treinamentos-formato";
import {
  FILTRO_TODOS, FILTRO_VIDEO_AULA, ORIGEM_SHAREPOINT_TREINAMENTOS, estadoConfirmacao, extrairLinkVideo, filtrarCatalogo,
  linkVideoDaAula, montarCatalogo, montarDetalheAvaliacao, montarDetalhePresenca, montarHistorico, montarVisaoMeusTreinamentos, normalizarLinkSharePoint, opcoesCatalogo,
  pedidoDoParticipante, prepararMensagemVideo, quando,
  type DadosTreinamentos,
} from "@/lib/treinamentos-colaborador.rules";
import { ehTreinamentoDeCatalogo } from "@/lib/treinamentos.rules";
import type { TreinamentoCatalogo } from "@/lib/treinamentos-types";

const AGORA = AGORA_REFERENCIA_UTC;
const NOMES = Object.fromEntries(Object.values(PESSOAS).map((pessoa) => [pessoa.email.toLowerCase(), pessoa.nome]));
const DADOS: DadosTreinamentos = {
  treinamentos: TREINAMENTOS, agendamentos: AGENDAMENTOS, turmas: TURMAS, presencas: PRESENCAS,
  avaliacoes: AVALIACOES, pontuacoes: PONTUACOES, nomes: NOMES,
};
const ANA = PESSOAS.ana.email;
const BRUNO = PESSOAS.bruno.email;
const CARLA = PESSOAS.carla.email;
const FABIO = PESSOAS.fabio.email;

describe("formatação no horário de Brasília", () => {
  it("formata data, hora e faixa sem depender do fuso da máquina", () => {
    expect(dataCompleta("2026-12-03T16:00:00.000Z")).toBe("03/12/2026");
    expect(horaBrasilia("2026-12-03T16:00:00.000Z")).toBe("13h00");
    expect(faixaHorario("2026-12-03T16:00:00.000Z", "2026-12-03T18:00:00.000Z")).toBe("13h00 às 15h00");
    expect(blocoData("2026-12-10T12:00:00.000Z")).toEqual({ dia: "10", mes: "DEZ" });
  });

  it("a virada do dia usa Brasília, não UTC", () => {
    expect(dataCompleta("2026-12-04T02:30:00.000Z")).toBe("03/12/2026");
    expect(blocoData("2026-12-04T02:30:00.000Z").dia).toBe("03");
  });

  it("rotula o prazo como hoje, amanhã ou data", () => {
    expect(rotuloPrazo("2026-12-04T18:00:00.000Z", AGORA)).toBe("Prazo: hoje, 15h00");
    expect(rotuloPrazo("2026-12-05T13:00:00.000Z", AGORA)).toBe("Prazo: amanhã, 10h00");
    expect(rotuloPrazo("2026-12-09T18:00:00.000Z", AGORA)).toBe("Prazo: 09/12, 15h00");
    expect(rotuloAte("2026-12-13T02:59:00.000Z")).toBe("Até 12/12");
  });

  it("formata a duração", () => {
    expect(rotuloDuracao(2)).toBe("2h");
    expect(rotuloDuracao(1.5)).toBe("1h30");
    expect(rotuloDuracao(0.67)).toBe("40 min");
  });

  it("descreve quando algo aconteceu", () => {
    expect(quando("2026-12-04T12:12:00.000Z", AGORA)).toBe("hoje às 09h12");
    expect(quando("2026-12-03T18:00:00.000Z", AGORA)).toBe("ontem às 15h00");
    expect(quando("2026-11-30T14:00:00.000Z", AGORA)).toBe("em 30/11 às 11h00");
  });
});

describe("T1 · Meus treinamentos", () => {
  const visao = montarVisaoMeusTreinamentos(DADOS, ANA, AGORA);

  it("lista as pendências por prazo: assinatura de hoje e vídeo aula", () => {
    expect(visao.pendencias.map((p) => [p.tipo, p.turmaId])).toEqual([["PRESENCA", "tur-001"], ["VIDEO_AULA", "tur-005"]]);
    expect(visao.pendencias[0]).toMatchObject({ rotulo: "Prazo: hoje, 15h00", urgente: true, titulo: "Assine sua presença" });
    expect(visao.pendencias[0]?.texto).toContain("Excel Avançado · Turma 1. Terminou ontem às 15h00");
    expect(visao.pendencias[1]).toMatchObject({ rotulo: "Até 12/12", urgente: false });
  });

  it("monta a agenda futura em ordem, sem vídeo aula", () => {
    const datas = visao.agenda.map((item) => Date.parse(item.inicioUtc));
    expect(datas).toEqual([...datas].sort((a, b) => a - b));
    expect(visao.agenda.map((item) => item.turmaId)).toEqual(expect.arrayContaining(["tur-002", "tur-003", "tur-004"]));
    expect(visao.agenda.map((item) => item.turmaId)).not.toContain("tur-005");
    expect(visao.agenda.every((item) => Date.parse(item.inicioUtc) > Date.parse(AGORA))).toBe(true);
    const teams = visao.agenda.find((item) => item.turmaId === "tur-004");
    expect(teams?.linkTeams?.startsWith("https://")).toBe(true);
    expect(visao.agenda.find((item) => item.turmaId === "tur-002")?.linkTeams).toBeNull();
  });

  it("Entrar na reunião só aparece em Presencial + Teams e Só online, mesmo se a turma presencial tiver um link residual", () => {
    const presencialComLink: DadosTreinamentos = {
      ...DADOS,
      turmas: TURMAS.map((t) => (t.id === "tur-002" ? { ...t, linkReuniaoTeams: "https://teams.microsoft.com/l/meetup-join/nao-usar" } : t)),
    };
    expect(montarVisaoMeusTreinamentos(presencialComLink, ANA, AGORA).agenda.find((item) => item.turmaId === "tur-002")?.linkTeams).toBeNull();

    const hibrida: DadosTreinamentos = {
      ...DADOS,
      turmas: TURMAS.map((t) => (t.id === "tur-003" ? { ...t, formato: "Híbrido" as const, linkReuniaoTeams: "https://teams.microsoft.com/l/meetup-join/hibrido" } : t)),
    };
    expect(montarVisaoMeusTreinamentos(hibrida, ANA, AGORA).agenda.find((item) => item.turmaId === "tur-003")?.linkTeams).toBe("https://teams.microsoft.com/l/meetup-join/hibrido");
  });

  it("oferece a avaliação só dos treinamentos finalizados, validados e ainda não avaliados", () => {
    // Liderança Situacional e LGPD Básico: Ana compareceu, a GP finalizou e ela não avaliou. Nada de turma aberta ou faltada.
    expect(visao.avaliacoes.map((a) => a.turmaId)).toEqual(["tur-006", "tur-007"]);
    expect(visao.avaliacoes[0]?.texto).toBe("Liderança Situacional foi finalizado. Conte como foi.");
  });

  it("mostra os pontos do semestre corrente e conta o selo do menu", () => {
    expect(visao.pontos).toEqual({ total: 120, semestre: "2º semestre de 2026" });
    expect(visao.totalPendencias).toBe(visao.pendencias.length + visao.avaliacoes.length);
    expect(visao.totalPendencias).toBe(4);
  });

  it("quem não tem treinamento não vê nada nem pontos", () => {
    const vazio = montarVisaoMeusTreinamentos(DADOS, "alguem.sem.treinamento@cronoslogistics.com.br", AGORA);
    expect(vazio).toMatchObject({ pendencias: [], agenda: [], avaliacoes: [], totalPendencias: 0, pontos: { total: 0 } });
  });

  it("ignora diferença de maiúsculas no e-mail", () => {
    expect(montarVisaoMeusTreinamentos(DADOS, ANA.toUpperCase(), AGORA).totalPendencias).toBe(4);
  });

  it("depois do prazo a pendência some", () => {
    const depois = montarVisaoMeusTreinamentos(DADOS, ANA, "2026-12-04T18:00:00.000Z");
    expect(depois.pendencias.map((p) => p.turmaId)).toEqual(["tur-005"]);
  });

  it("quem o responsável marcou como ausente não recebe pedido de assinatura", () => {
    const ausente: DadosTreinamentos = {
      ...DADOS,
      presencas: PRESENCAS.map((p) => (p.id === "pre-001" ? { ...p, marcadoPeloResponsavel: false, presenca: "Faltou" } : p)),
    };
    expect(montarVisaoMeusTreinamentos(ausente, ANA, AGORA).pendencias.map((p) => p.turmaId)).toEqual(["tur-005"]);
  });

  it("a pendência de presença só aparece depois que a turma passou e o responsável enviou a lista", () => {
    // Comunicação Assertiva terminou hoje e ainda aguarda o responsável marcar quem participou.
    expect(montarVisaoMeusTreinamentos(DADOS, CARLA, AGORA).pendencias.some((p) => p.turmaId === "tur-011")).toBe(false);
    expect(montarHistorico(DADOS, CARLA, AGORA).linhas.find((l) => l.turmaId === "tur-011")?.situacao).toBe("aguardando-responsavel");
    const enviada: DadosTreinamentos = {
      ...DADOS,
      turmas: TURMAS.map((t) => (t.id === "tur-011" ? { ...t, statusLista: "Aguardando participantes" as const } : t)),
      presencas: PRESENCAS.map((p) => (p.id === "pre-036" ? { ...p, presenca: "Compareceu" as const, marcadoPeloResponsavel: true } : p)),
    };
    expect(montarVisaoMeusTreinamentos(enviada, CARLA, AGORA).pendencias.find((p) => p.turmaId === "tur-011")).toMatchObject({ titulo: "Assine sua presença" });
  });

  it("turma só online não tem assinatura", () => {
    const soOnline: DadosTreinamentos = { ...DADOS, turmas: TURMAS.map((t) => (t.id === "tur-001" ? { ...t, formato: "Online (Teams)" as const } : t)) };
    expect(montarVisaoMeusTreinamentos(soOnline, ANA, AGORA).pendencias.map((p) => p.turmaId)).toEqual(["tur-005"]);
    expect(montarDetalhePresenca(DADOS, CARLA, "tur-012", AGORA)).toMatchObject({ tipo: "online", estado: "indisponivel" });
  });
});

describe("T4 · Histórico e pontos", () => {
  const historico = montarHistorico(DADOS, ANA, AGORA);

  it("mostra o semestre corrente, com pontos e presenças", () => {
    expect(historico.semestre).toMatchObject({ ano: 2026, semestre: 2, rotulo: "2º semestre de 2026" });
    expect(historico.pontos).toBe(120);
    expect(historico.comPresenca).toBe(2);
  });

  it("ordena do mais recente e só mostra o que já aconteceu", () => {
    expect(historico.linhas[0]).toMatchObject({ titulo: "Excel Avançado", data: "03/12/2026", situacao: "aguardando-resposta", pontos: null });
    const inicios = historico.linhas.map((l) => Date.parse(l.inicioUtc));
    expect(inicios).toEqual([...inicios].sort((a, b) => b - a));
    expect(historico.linhas.every((l) => Date.parse(l.inicioUtc) <= Date.parse(AGORA))).toBe(true);
  });

  it("pontos aparecem só depois da finalização, e só para quem compareceu", () => {
    for (const linha of historico.linhas) {
      if (linha.situacao === "compareceu") expect(linha.pontos).toBeGreaterThan(0);
      if (linha.situacao === "aguardando-finalizacao" || linha.situacao === "aguardando-resposta") expect(linha.pontos).toBeNull();
    }
    const soma = historico.linhas.reduce((total, l) => total + (l.pontos ?? 0), 0);
    expect(soma).toBe(historico.pontos);
  });

  it("falta aparece com zero ponto", () => {
    const bruno = montarHistorico(DADOS, BRUNO, AGORA);
    const faltou = bruno.linhas.find((l) => l.situacao === "faltou");
    expect(faltou?.pontos).toBe(0);
  });

  it("oferece o semestre atual mesmo sem registros e filtra por semestre", () => {
    const outro = montarHistorico(DADOS, ANA, AGORA, { ano: 2026, semestre: 1 });
    expect(outro.linhas).toEqual([]);
    expect(outro.pontos).toBe(0);
    expect(outro.semestres.map((s) => s.rotulo)).toContain("2º semestre de 2026");
  });
});

describe("Catálogo: só treinamento, nunca certificação", () => {
  const cartoes = montarCatalogo(DADOS, AGORA);

  it("lista apenas treinamentos aprovados que já aconteceram", () => {
    expect(cartoes.length).toBeGreaterThan(0);
    for (const cartao of cartoes) {
      const treinamento = TREINAMENTOS.find((t) => t.id === cartao.id);
      expect(treinamento?.status).toBe("Aprovado");
      expect(cartao.vezes).toBeGreaterThanOrEqual(1);
      expect(cartao.ultimaTurma).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    }
  });

  it("deixa de fora certificação, mesmo aprovada e já realizada", () => {
    const base = TREINAMENTOS[0]!;
    const certificacoes: TreinamentoCatalogo[] = [
      { ...base, id: "trn-cert-1", titulo: "MBA em Logística", classificacao: "Pós-graduação / Especialização" },
      { ...base, id: "trn-cert-2", titulo: "Curso externo por conta própria", classificacao: "Curso/Treinamento externo por iniciativa do profissional" },
    ];
    const agendamentos = certificacoes.map((t, i) => ({ ...AGENDAMENTOS[0]!, id: `agd-cert-${i}`, treinamentoId: t.id, statusAprovacao: "Aprovado" as const }));
    const turmas = agendamentos.map((a, i) => ({ ...TURMAS[0]!, id: `tur-cert-${i}`, agendamentoId: a.id }));
    const com = montarCatalogo({ ...DADOS, treinamentos: [...TREINAMENTOS, ...certificacoes], agendamentos: [...AGENDAMENTOS, ...agendamentos], turmas: [...TURMAS, ...turmas] }, AGORA);
    expect(com.map((c) => c.id)).not.toContain("trn-cert-1");
    expect(com.map((c) => c.id)).not.toContain("trn-cert-2");
    expect(com.length).toBe(cartoes.length);
  });

  it("ehTreinamentoDeCatalogo exige status aprovado e classificação de treinamento", () => {
    expect(ehTreinamentoDeCatalogo({ status: "Aprovado", classificacao: "Treinamento Interno (entre setores)" })).toBe(true);
    expect(ehTreinamentoDeCatalogo({ status: "Pendente", classificacao: "Treinamento Interno (entre setores)" })).toBe(false);
    expect(ehTreinamentoDeCatalogo({ status: "Reprovado", classificacao: "Intradepartamental" })).toBe(false);
    expect(ehTreinamentoDeCatalogo({ status: "Aprovado", classificacao: "Pós-graduação / Especialização" })).toBe(false);
  });

  it("não lista treinamento que só tem turma futura", () => {
    const soFuturo: DadosTreinamentos = { ...DADOS, turmas: TURMAS.filter((t) => Date.parse(t.fimUtc) > Date.parse(AGORA)) };
    expect(montarCatalogo(soFuturo, AGORA)).toEqual([]);
  });

  it("filtra por busca sem acento, setor e tipo", () => {
    const { setores, chips } = opcoesCatalogo(cartoes);
    expect(setores[0]).toBe(FILTRO_TODOS);
    expect(chips[0]).toBe(FILTRO_TODOS);
    const primeiro = cartoes[0]!;
    const porNome = filtrarCatalogo(cartoes, { busca: primeiro.titulo.toUpperCase().normalize("NFD").replace(/\p{M}/gu, ""), setor: FILTRO_TODOS, chip: FILTRO_TODOS });
    expect(porNome.map((c) => c.id)).toContain(primeiro.id);
    const porSetor = filtrarCatalogo(cartoes, { busca: "", setor: primeiro.setor, chip: FILTRO_TODOS });
    expect(porSetor.every((c) => c.setor === primeiro.setor)).toBe(true);
    const porTipo = filtrarCatalogo(cartoes, { busca: "", setor: FILTRO_TODOS, chip: primeiro.rotuloClassificacao });
    expect(porTipo.every((c) => c.rotuloClassificacao === primeiro.rotuloClassificacao)).toBe(true);
    expect(filtrarCatalogo(cartoes, { busca: "zzz-inexistente", setor: FILTRO_TODOS, chip: FILTRO_TODOS })).toEqual([]);
    if (cartoes.some((c) => c.formato === "Vídeo aula")) {
      expect(filtrarCatalogo(cartoes, { busca: "", setor: FILTRO_TODOS, chip: FILTRO_VIDEO_AULA }).every((c) => c.formato === "Vídeo aula")).toBe(true);
    }
  });
});

describe("T2/T3 · Confirmar presença e vídeo aula", () => {
  it("presencial pendente mostra os dados da turma e o prazo", () => {
    const detalhe = montarDetalhePresenca(DADOS, ANA, "tur-001", AGORA);
    expect(detalhe).toMatchObject({
      tipo: "presencial", estado: "pendente", titulo: "Excel Avançado", turma: "Turma 1",
      dataHorario: "03/12, 13h00 às 15h00", prazoRotulo: "Prazo: hoje, 15h00",
    });
    expect(detalhe?.responsavel).toBeTruthy();
    expect(detalhe?.responsavel).not.toContain("@");
  });

  it("vídeo aula pendente traz a mensagem e o link do cadastro", () => {
    const detalhe = montarDetalhePresenca(DADOS, ANA, "tur-005", AGORA);
    const linkCadastro = TREINAMENTOS.find((t) => t.id === "trn-004")?.linkVideoValidacao;
    expect(detalhe).toMatchObject({ tipo: "video", estado: "pendente", prazoRotulo: "Até 12/12" });
    expect(detalhe?.linkVideo).toBe(linkCadastro);
    expect(detalhe?.mensagem).toContain("confirme no portal");
  });

  it("vídeo aula sem mensagem ainda devolve o link do cadastro", () => {
    const semMensagem: DadosTreinamentos = {
      ...DADOS,
      agendamentos: AGENDAMENTOS.map((a) => (a.id === "agd-004" ? { ...a, mensagemVideoAula: "" } : a)),
    };
    const linkCadastro = TREINAMENTOS.find((t) => t.id === "trn-004")?.linkVideoValidacao;
    expect(montarDetalhePresenca(semMensagem, ANA, "tur-005", AGORA)).toMatchObject({
      tipo: "video", mensagem: null, linkVideo: linkCadastro,
    });
  });

  it("linkVideoDaAula usa o cadastro, normaliza atalho do SharePoint e só cai na mensagem se o cadastro não servir", () => {
    const doCadastro = "https://cronoslogisticscombr.sharepoint.com/:v:/s/treinamentos-demo/integracao-seguranca";
    const daMensagem = "Assista em https://exemplo.com/v/1";
    expect(linkVideoDaAula(doCadastro, daMensagem)).toBe(doCadastro);
    expect(linkVideoDaAula("/:v:/s/demo", daMensagem)).toBe(`${ORIGEM_SHAREPOINT_TREINAMENTOS}/:v:/s/demo`);
    expect(linkVideoDaAula("http://inseguro.com/v", daMensagem)).toBe("https://exemplo.com/v/1");
    expect(linkVideoDaAula(undefined, undefined)).toBeNull();
  });

  it("reflete respostas já dadas e o prazo encerrado", () => {
    expect(montarDetalhePresenca(DADOS, CARLA, "tur-001", AGORA)?.estado).toBe("sim");
    expect(montarDetalhePresenca(DADOS, BRUNO, "tur-005", AGORA)?.estado).toBe("nao");
    expect(montarDetalhePresenca(DADOS, ANA, "tur-001", "2026-12-04T18:00:00.000Z")?.estado).toBe("encerrado");
    expect(montarDetalhePresenca(DADOS, ANA, "tur-001", "2026-12-04T18:00:00.000Z")?.encerradoEm).toBe("04/12, 15h00");
  });

  it("antes da lista confirmada a resposta fica indisponível", () => {
    expect(montarDetalhePresenca(DADOS, ANA, "tur-003", AGORA)?.estado).toBe("indisponivel");
  });

  it("instrutor da turma não recebe pedido de assinatura", () => {
    expect(montarDetalhePresenca(DADOS, FABIO, "tur-001", AGORA)?.estado).toBe("instrutor");
    expect(montarVisaoMeusTreinamentos(DADOS, FABIO, AGORA).pendencias.some((p) => p.turmaId === "tur-001")).toBe(false);
    expect(pedidoDoParticipante(DADOS, FABIO, "tur-001", "Sim", AGORA)).toEqual({ erro: "Instrutor não confirma presença nem assina a lista desta turma." });
  });

  it("não expõe turma de quem não participa nem turma inexistente", () => {
    expect(montarDetalhePresenca(DADOS, FABIO, "tur-002", AGORA)).toBeNull();
    expect(montarDetalhePresenca(DADOS, ANA, "tur-inexistente", AGORA)).toBeNull();
  });

  it("estadoConfirmacao: assinou prevalece; só quem está como Compareceu assina, na etapa e no prazo", () => {
    const base = { formato: "Presencial", statusLista: "Aguardando participantes", prazoUtc: "2026-12-05T18:00:00.000Z", marcadoPeloResponsavel: true, resposta: "Sem resposta", presenca: "Compareceu" } as const;
    expect(estadoConfirmacao(base, AGORA)).toBe("pendente");
    expect(estadoConfirmacao({ ...base, resposta: "Sim" }, "2027-01-01T00:00:00.000Z")).toBe("sim");
    expect(estadoConfirmacao(base, "2026-12-05T18:00:00.000Z")).toBe("encerrado");
    expect(estadoConfirmacao({ ...base, statusLista: "Aguardando conferência" }, AGORA)).toBe("encerrado");
    expect(estadoConfirmacao({ ...base, presenca: "Faltou", marcadoPeloResponsavel: false }, AGORA)).toBe("indisponivel");
    expect(estadoConfirmacao({ ...base, statusLista: "Aguardando responsável", presenca: "Pendente" }, AGORA)).toBe("indisponivel");
    expect(estadoConfirmacao({ ...base, formato: "Online (Teams)" }, AGORA)).toBe("indisponivel");
    expect(estadoConfirmacao({ ...base, formato: "Vídeo aula", statusLista: "Pendente", marcadoPeloResponsavel: false, presenca: "Pendente" }, AGORA)).toBe("pendente");
  });

  it("assinar vira o pedido ao fluxo de presença com o e-mail da sessão, sem alterar os dados", () => {
    expect(pedidoDoParticipante(DADOS, ` ${ANA.toUpperCase()} `, "tur-001", "Sim", AGORA)).toEqual({
      tipo: "assinar", turmaId: "tur-001", pedido: { acao: "assinar", anexoId: "anx-001", email: ANA },
    });
    expect(pedidoDoParticipante(DADOS, ANA, "tur-001", "Nao", AGORA)).toEqual({ erro: "A lista de presença só aceita a sua assinatura." });
    expect(PRESENCAS.find((p) => p.id === "pre-001")?.respostaParticipante).toBe("Sem resposta");
  });

  it("vídeo aula vira a confirmação ao fluxo, com o título do treinamento", () => {
    expect(pedidoDoParticipante(DADOS, ANA, "tur-005", "Sim", AGORA)).toEqual({
      tipo: "video", turmaId: "tur-005", agendamentoId: "agd-004", email: ANA, assistiu: true, treinamento: "Integração de Segurança",
    });
    expect(pedidoDoParticipante(DADOS, ANA, "tur-005", "Nao", AGORA)).toMatchObject({ tipo: "video", assistiu: false });
  });

  it("recusa assinatura repetida, fora do prazo, sem marcação, sem item em Anexos e de quem não participa", () => {
    expect(pedidoDoParticipante(DADOS, CARLA, "tur-001", "Sim", AGORA)).toEqual({ erro: "Você já assinou esta lista de presença." });
    expect(pedidoDoParticipante(DADOS, BRUNO, "tur-005", "Sim", AGORA)).toEqual({ erro: "Você já respondeu a esta confirmação." });
    expect(pedidoDoParticipante(DADOS, ANA, "tur-001", "Sim", "2026-12-04T18:00:00.000Z")).toEqual({ erro: "O prazo para assinar terminou. O responsável conclui a conferência." });
    const indisponivel = { erro: "A assinatura só abre depois que a turma passa e o responsável marca você como presente." };
    expect(pedidoDoParticipante(DADOS, ANA, "tur-003", "Sim", AGORA)).toEqual(indisponivel);
    expect(pedidoDoParticipante(DADOS, PESSOAS.elisa.email, "tur-001", "Sim", AGORA)).toEqual(indisponivel);
    expect(pedidoDoParticipante(DADOS, FABIO, "tur-002", "Sim", AGORA)).toEqual({ erro: "Treinamento não encontrado para você." });
    const semAnexo: DadosTreinamentos = { ...DADOS, turmas: TURMAS.map((t) => (t.id === "tur-001" ? (({ anexoId: _anexo, ...resto }) => resto)(t) : t)) };
    expect(pedidoDoParticipante(semAnexo, ANA, "tur-001", "Sim", AGORA)).toMatchObject({ erro: expect.stringContaining("ainda não foi criada") });
  });

  it("extrairLinkVideo aceita só https e atalhos relativos do SharePoint", () => {
    expect(extrairLinkVideo("Veja https://exemplo.com/v/1 e confirme")).toBe("https://exemplo.com/v/1");
    expect(extrairLinkVideo("Veja http://exemplo.com/v/1")).toBeNull();
    expect(extrairLinkVideo("javascript:alert(1)")).toBeNull();
    expect(extrairLinkVideo(undefined)).toBeNull();
    expect(extrairLinkVideo('<a href="/&#58;v&#58;/s/CronosLogistics-Principal/IQAy6yjpnTDPSqedDPoAX3vnNAel-qMImo5YKlIwPvCbW6SI?e=DhOTh6">Treinamento_OEA_2026_Rev02.mp4</a>'))
      .toBe(`${ORIGEM_SHAREPOINT_TREINAMENTOS}/:v:/s/CronosLogistics-Principal/IQAy6yjpnTDPSqedDPoAX3vnNAel-qMImo5YKlIwPvCbW6SI?e=DhOTh6`);
    expect(extrairLinkVideo("Assista em /:v:/s/treinamentos/demo?e=1")).toBe(`${ORIGEM_SHAREPOINT_TREINAMENTOS}/:v:/s/treinamentos/demo?e=1`);
  });

  it("normalizarLinkSharePoint e prepararMensagemVideo prefixam caminhos relativos do SharePoint", () => {
    expect(normalizarLinkSharePoint("/:v:/s/demo")).toBe(`${ORIGEM_SHAREPOINT_TREINAMENTOS}/:v:/s/demo`);
    expect(normalizarLinkSharePoint("https://cronoslogisticscombr.sharepoint.com/:v:/s/demo")).toBe("https://cronoslogisticscombr.sharepoint.com/:v:/s/demo");
    expect(normalizarLinkSharePoint("/portal/interno")).toBeNull();
    expect(prepararMensagemVideo('<p>Assista <a href="/&#58;v&#58;/s/demo">aqui</a></p>'))
      .toBe(`<p>Assista <a href="${ORIGEM_SHAREPOINT_TREINAMENTOS}/:v:/s/demo">aqui</a></p>`);
  });
});

describe("T13 · Avaliação", () => {
  it("abre para quem compareceu em turma finalizada e validada", () => {
    expect(montarDetalheAvaliacao(DADOS, ANA, "tur-006")).toMatchObject({ estado: "aberta", respondente: PESSOAS.ana.nome, data: "25/11/2026" });
  });

  it("mostra como respondida quando já existe avaliação", () => {
    expect(montarDetalheAvaliacao(DADOS, BRUNO, "tur-006")?.estado).toBe("respondida");
  });

  it("não abre antes da finalização nem para quem faltou", () => {
    expect(montarDetalheAvaliacao(DADOS, ANA, "tur-001")?.estado).toBe("indisponivel");
    expect(montarDetalheAvaliacao(DADOS, CARLA, "tur-006")?.estado).toBe("indisponivel");
  });

  it("considera avaliação já enviada mesmo que a presença ainda não esteja marcada", () => {
    const enviada: DadosTreinamentos = { ...DADOS, avaliacoes: [...AVALIACOES, { Agendamento: "agd-005", Turma: "T1", Participante: ANA }] };
    expect(montarDetalheAvaliacao(enviada, ANA, "tur-006")?.estado).toBe("respondida");
    expect(montarVisaoMeusTreinamentos(enviada, ANA, AGORA).avaliacoes.map((a) => a.turmaId)).toEqual(["tur-007"]);
  });

  it("não expõe turma de quem não participa", () => {
    expect(montarDetalheAvaliacao(DADOS, FABIO, "tur-006")).toBeNull();
  });
});
