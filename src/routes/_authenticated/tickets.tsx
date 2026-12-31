import { useMemo, useState, type DragEvent, type ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, ChevronLeft, ChevronRight, Lock, Mail, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { detalheTicket, quadroTickets, salvarTicket } from "@/lib/tickets.functions";
import { abertoNoIntervalo, colunasDoQuadro, diaBrasil, estruturarDescricao, intervaloDoPeriodo, mesaParaFiltro, mesasDoFiltro, nivelPrioridade, pendenciaParaStatus, resumirTicket, somarDias, statusEncerrado, type EdicaoTicket, type NivelPrioridade, type OpcoesTickets, type PeriodoTickets, type Ticket } from "@/lib/tickets.rules";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

const CHAVE = ["tickets-quadro"] as const;
const quadroQuery = queryOptions({ queryKey: CHAVE, queryFn: () => quadroTickets({ data: {} }), staleTime: 15_000, refetchInterval: 30_000, refetchOnWindowFocus: true });
type Quadro = Awaited<ReturnType<typeof quadroTickets>>;

const TODOS = "__todos";
const NENHUM = "__nenhum";
const LIMITE_ENCERRADOS = 15;

export const Route = createFileRoute("/_authenticated/tickets")({
  loader: ({ context }) => context.queryClient.ensureQueryData(quadroQuery),
  pendingComponent: () => <p className="p-8 text-sm text-muted-foreground">Carregando tickets…</p>,
  errorComponent: () => <p className="p-8 text-sm text-muted-foreground">Você não tem acesso aos tickets ou a lista do SharePoint está indisponível no momento.</p>,
  notFoundComponent: () => <p className="p-8 text-sm text-muted-foreground">Página não encontrada.</p>,
  head: () => ({ meta: [
    { title: "Tickets (Kanban) | Portal do Profissional Cronos" },
    { name: "description", content: "Quadro Kanban dos tickets de Tecnologia e Administrativo, sincronizado com o SharePoint." },
    { property: "og:title", content: "Tickets (Kanban) | Portal do Profissional Cronos" },
    { property: "og:description", content: "Acompanhe e atualize os tickets por status, direto da lista do SharePoint." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: TicketsPage,
});

const normalizar = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
const curto = (v: string) => v.split("/")[0]?.trim() || v;
const dataHora = (iso: string) => {
  const d = new Date(iso);
  return iso && !Number.isNaN(d.getTime()) ? d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "-";
};
const dataAbertura = (iso: string) => {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return "-";
  const data = d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });
  const hora = d.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
  return `${data} às ${hora}`;
};
const iniciais = (nome: string) => nome.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("");
const mensagemErro = (e: unknown) => (e instanceof Error && e.message ? e.message : "Não foi possível salvar o ticket.");
const diaCurto = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

const COR_PRIORIDADE: Record<NivelPrioridade, string> = {
  alta: "border border-red-300 bg-red-100 text-red-700",
  media: "border border-yellow-300/80 bg-yellow-100/60 text-yellow-800",
  baixa: "border border-green-300 bg-green-100 text-green-800",
};
const corPrioridade = (prioridade: string) => {
  const nivel = nivelPrioridade(prioridade);
  return nivel ? COR_PRIORIDADE[nivel] : "bg-muted text-muted-foreground";
};

function TicketsPage() {
  const { data, isFetching, refetch } = useSuspenseQuery(quadroQuery);
  const queryClient = useQueryClient();
  const salvar = useServerFn(salvarTicket);
  const [busca, setBusca] = useState("");
  const [responsavel, setResponsavel] = useState(TODOS);
  const [mesa, setMesa] = useState("BI e Inovação");
  const [periodo, setPeriodo] = useState<PeriodoTickets>("todos");
  const [dia, setDia] = useState(() => diaBrasil(new Date()));
  const [aberto, setAberto] = useState<{ id: string; statusInicial?: string } | null>(null);
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);
  const [expandidas, setExpandidas] = useState<string[]>([]);

  const aplicar = (ticket: Ticket) => queryClient.setQueryData<Quadro>(CHAVE, (q) => (q ? { ...q, tickets: q.tickets.map((t) => (t.id === ticket.id ? resumirTicket(ticket) : t)) } : q));

  const mutacao = useMutation({
    mutationFn: (v: { id: string; edicao: EdicaoTicket }) => salvar({ data: v }),
    onMutate: async (v) => {
      await queryClient.cancelQueries({ queryKey: CHAVE });
      const anterior = queryClient.getQueryData<Quadro>(CHAVE);
      const novoStatus = v.edicao.status;
      if (anterior && novoStatus) queryClient.setQueryData<Quadro>(CHAVE, { ...anterior, tickets: anterior.tickets.map((t) => (t.id === v.id ? { ...t, status: novoStatus } : t)) });
      return { anterior };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.anterior) queryClient.setQueryData(CHAVE, ctx.anterior);
      toast.error(mensagemErro(e));
    },
    onSuccess: (r) => {
      aplicar(r.ticket);
      toast.success(r.alterado ? "Ticket atualizado no SharePoint." : "Nenhuma alteração para salvar.");
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: CHAVE }),
  });

  const termo = normalizar(busca.trim());
  const intervalo = useMemo(() => intervaloDoPeriodo(periodo, dia), [periodo, dia]);
  const passo = periodo === "semana" ? 7 : 1;
  const filtrados = useMemo(() => data.tickets.filter((t) =>
    (responsavel === TODOS || (responsavel === NENHUM ? !t.atribuidoId : t.atribuidoId === responsavel)) &&
    (mesa === TODOS || mesaParaFiltro(t.mesa) === mesa) &&
    abertoNoIntervalo(t.criadoEm, intervalo) &&
    (!termo || normalizar(`${t.numero} ${t.assunto} ${t.atribuidoNome} ${t.categoria} ${t.setor}`).includes(termo)),
  ), [data.tickets, responsavel, mesa, intervalo, termo]);

  const colunas = useMemo(() => colunasDoQuadro(data.opcoes.status, data.tickets), [data.opcoes.status, data.tickets]);
  const ticketAberto = aberto ? data.tickets.find((t) => t.id === aberto.id) : undefined;

  const soltar = (status: string, e: DragEvent) => {
    e.preventDefault();
    const id = e.dataTransfer.getData("text/plain") || arrastando;
    setArrastando(null);
    setSobre(null);
    const ticket = data.tickets.find((t) => t.id === id);
    if (!ticket || ticket.status === status) return;
    // Concluir pede a solução e cancelar pede o motivo: abre o cartão já no status de destino.
    if (pendenciaParaStatus(status, ticket)) { setAberto({ id: ticket.id, statusInicial: status }); return; }
    mutacao.mutate({ id: ticket.id, edicao: { status } });
  };

  return (
    <div className="tickets-page">
      <div className="flex shrink-0 flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-primary">Tickets</h1>
          <p className="text-sm text-muted-foreground">Quadro ligado à lista de tickets do SharePoint. Arraste um cartão para mudar o status ou abra-o para editar.</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground">Atualizado em {dataHora(data.lidoEm)}</span>
          <Button variant="outline" size="sm" onClick={() => void refetch()} disabled={isFetching}>
            <RefreshCw className={isFetching ? "animate-spin" : ""} /> Atualizar
          </Button>
        </div>
      </div>

      <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
        <div className="relative col-span-2 w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por número, assunto ou pessoa" aria-label="Buscar tickets" className="pl-9" />
        </div>
        <Select value={responsavel} onValueChange={setResponsavel}>
          <SelectTrigger className="w-full sm:w-56" aria-label="Filtrar por responsável"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={TODOS}>Todos os responsáveis</SelectItem>
            <SelectItem value={NENHUM}>Sem responsável</SelectItem>
            {data.opcoes.pessoas.map((p) => <SelectItem key={p.id} value={p.id}>{p.nome}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={mesa} onValueChange={setMesa}>
          <SelectTrigger className="w-full sm:w-64" aria-label="Filtrar por mesa de trabalho"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={TODOS}>Todas as mesas de trabalho</SelectItem>
            {mesasDoFiltro(data.opcoes.mesas).map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
          </SelectContent>
        </Select>
        <div className="col-span-2 flex flex-wrap items-center gap-1.5">
          <Select value={periodo} onValueChange={(v) => setPeriodo(v as PeriodoTickets)}>
            <SelectTrigger className={intervalo ? "w-full sm:w-28" : "w-full sm:w-44"} aria-label="Filtrar por data de abertura" title="Data de abertura do ticket"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todas as datas</SelectItem>
              <SelectItem value="dia">Dia</SelectItem>
              <SelectItem value="semana">Semana</SelectItem>
            </SelectContent>
          </Select>
          {intervalo && (
            <>
              <Button type="button" variant="outline" size="icon" className="shrink-0" aria-label={periodo === "semana" ? "Semana anterior" : "Dia anterior"} onClick={() => setDia((d) => somarDias(d, -passo))}><ChevronLeft /></Button>
              <Input
                type="date"
                value={dia}
                onChange={(e) => { if (intervaloDoPeriodo(periodo, e.target.value)) setDia(e.target.value); }}
                aria-label={periodo === "semana" ? "Escolher um dia da semana" : "Escolher o dia"}
                title="Data de abertura do ticket"
                className="w-40 px-2"
              />
              <Button type="button" variant="outline" size="icon" className="shrink-0" aria-label={periodo === "semana" ? "Próxima semana" : "Próximo dia"} onClick={() => setDia((d) => somarDias(d, passo))}><ChevronRight /></Button>
              {periodo === "semana" && <span className="text-xs text-muted-foreground" aria-live="polite">{diaCurto(intervalo.inicio)} a {diaCurto(intervalo.fim)}</span>}
            </>
          )}
        </div>
      </div>

      <div className="tickets-board">
        <div className="tickets-board-inner">
          {colunas.map((status) => {
            const encerrada = statusEncerrado(status);
            const daColuna = filtrados.filter((t) => t.status === status).sort((a, b) => (encerrada ? b.modificadoEm.localeCompare(a.modificadoEm) : b.criadoEm.localeCompare(a.criadoEm)));
            const tudo = !encerrada || expandidas.includes(status);
            const visiveis = tudo ? daColuna : daColuna.slice(0, LIMITE_ENCERRADOS);
            return (
              <section
                key={status}
                aria-label={`Coluna ${status}`}
                onDragOver={(e) => { e.preventDefault(); setSobre(status); }}
                onDragLeave={() => setSobre((s) => (s === status ? null : s))}
                onDrop={(e) => soltar(status, e)}
                className={`tickets-column rounded-lg border bg-muted/40 transition-colors ${sobre === status ? "border-accent bg-accent/10" : ""}`}
              >
                <header className="flex shrink-0 items-center justify-between gap-2 border-b px-3 py-2">
                  <h2 className="min-w-0 truncate text-sm font-semibold text-secondary">{status}</h2>
                  <Badge variant="secondary">{daColuna.length}</Badge>
                </header>
                <div className="tickets-column-cards">
                  {visiveis.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      draggable
                      onDragStart={(e) => { e.dataTransfer.setData("text/plain", t.id); e.dataTransfer.effectAllowed = "move"; setArrastando(t.id); }}
                      onDragEnd={() => { setArrastando(null); setSobre(null); }}
                      onClick={() => setAberto({ id: t.id })}
                      className={`cursor-grab rounded-md border bg-card p-3 text-left shadow-xs transition hover:border-accent focus-visible:outline-2 focus-visible:outline-ring active:cursor-grabbing ${arrastando === t.id ? "opacity-50" : ""}`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span className="font-semibold text-accent">{t.numero}</span>
                        {t.prioridade && <span className={`truncate rounded-full px-2 py-0.5 font-semibold ${corPrioridade(t.prioridade)}`}>{curto(t.prioridade)}</span>}
                      </div>
                      <p className="mt-1 line-clamp-3 text-sm font-medium text-foreground">{t.assunto}</p>
                      {t.mesa && <p className="mt-2 truncate text-xs text-muted-foreground">{t.mesa}</p>}
                      <p className="mt-2 break-words text-xs text-muted-foreground">Aberto por: {t.autorNome || "Não informado"}</p>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate text-xs text-muted-foreground">{t.atribuidoNome || "Sem responsável"}</span>
                        {t.atribuidoNome && <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">{iniciais(t.atribuidoNome)}</span>}
                      </div>
                    </button>
                  ))}
                  {daColuna.length === 0 && <p className="px-1 py-4 text-center text-xs text-muted-foreground">Nenhum ticket.</p>}
                  {!tudo && daColuna.length > LIMITE_ENCERRADOS && (
                    <Button variant="ghost" size="sm" onClick={() => setExpandidas((x) => [...x, status])}>Mostrar mais {daColuna.length - LIMITE_ENCERRADOS}</Button>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </div>

      {ticketAberto && aberto && (
        <CarregarCartaoTicket
          key={`${ticketAberto.id}-${aberto.statusInicial ?? ""}`}
          id={ticketAberto.id}
          opcoes={data.opcoes}
          colunas={colunas}
          statusInicial={aberto.statusInicial}
          salvando={mutacao.isPending}
          onFechar={() => setAberto(null)}
          onSalvar={(edicao) => mutacao.mutate({ id: ticketAberto.id, edicao }, { onSuccess: () => setAberto(null) })}
        />
      )}
    </div>
  );
}

function CarregarCartaoTicket({ id, ...props }: Omit<Parameters<typeof CartaoTicket>[0], "ticket"> & { id: string }) {
  const consultar = useServerFn(detalheTicket);
  const detalhe = useQuery({ queryKey: ["ticket-detalhe", id], queryFn: () => consultar({ data: { id } }), staleTime: 0, refetchOnWindowFocus: false });
  if (detalhe.data) return <CartaoTicket ticket={detalhe.data} {...props} />;
  return (
    <Dialog open onOpenChange={(aberto) => { if (!aberto) props.onFechar(); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>Carregando ticket</DialogTitle><DialogDescription>A descrição completa é consultada ao abrir o cartão.</DialogDescription></DialogHeader>
        {detalhe.isError ? <><p role="alert">Não foi possível carregar o ticket. Tente novamente.</p><Button onClick={() => void detalhe.refetch()}>Tentar novamente</Button></> : <p role="status">Carregando detalhes…</p>}
      </DialogContent>
    </Dialog>
  );
}

function Escolha({ id, rotulo, valor, opcoes, onChange, vazio }: { id: string; rotulo: string; valor: string; opcoes: string[]; onChange: (v: string) => void; vazio?: string }) {
  const lista = valor && !opcoes.includes(valor) ? [valor, ...opcoes] : opcoes;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs font-medium text-muted-foreground">{rotulo}</Label>
      <Select value={valor || NENHUM} onValueChange={(v) => onChange(v === NENHUM ? "" : v)}>
        <SelectTrigger id={id} className="h-10 w-full bg-background"><SelectValue /></SelectTrigger>
        <SelectContent className="max-h-72">
          {vazio && <SelectItem value={NENHUM}>{vazio}</SelectItem>}
          {lista.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

function Selo({ children, className }: { children: ReactNode; className: string }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${className}`}>{children}</span>;
}

function CartaoTicket({ ticket, opcoes, colunas, statusInicial, salvando, onFechar, onSalvar }: {
  ticket: Ticket; opcoes: OpcoesTickets; colunas: string[]; statusInicial: string | undefined; salvando: boolean; onFechar: () => void; onSalvar: (e: EdicaoTicket) => void;
}) {
  const [f, setF] = useState({
    assunto: ticket.assunto, status: statusInicial ?? ticket.status, atribuidoId: ticket.atribuidoId ?? "", solucao: ticket.solucao,
    motivoCancelamento: ticket.motivoCancelamento, mesa: ticket.mesa, categoria: ticket.categoria, category: ticket.category,
  });
  const campo = <K extends keyof typeof f>(k: K) => (v: (typeof f)[K]) => setF((a) => ({ ...a, [k]: v }));
  const pendencia = f.status !== ticket.status ? pendenciaParaStatus(f.status, f) : null;
  const erro = !f.assunto.trim() ? "O Assunto é obrigatório." : pendencia;
  const pessoas = ticket.atribuidoId && !opcoes.pessoas.some((p) => p.id === ticket.atribuidoId)
    ? [{ id: ticket.atribuidoId, nome: ticket.atribuidoNome || "Responsável atual", email: "" }, ...opcoes.pessoas]
    : opcoes.pessoas;
  const descricao = estruturarDescricao(ticket.descricaoHtml);
  const prioridadeAlta = nivelPrioridade(ticket.prioridade) === "alta";
  const dentroSla = /dentro/i.test(ticket.situacaoSla);

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !salvando) onFechar(); }}>
      <DialogContent className="flex max-h-[92vh] w-[min(1080px,96vw)] max-w-5xl flex-col gap-0 overflow-hidden p-0 sm:rounded-xl [&>button]:text-primary">
        <DialogHeader className="shrink-0 space-y-0 border-b px-6 py-4 pr-12 text-left">
          <DialogTitle className="text-base font-semibold text-primary">
            Ticket {ticket.numero}
            <span className="font-normal text-muted-foreground">
              {ticket.setor ? ` · ${ticket.setor}` : ""} · aberto em {dataAbertura(ticket.criadoEm)}
            </span>
          </DialogTitle>
          <DialogDescription className="sr-only">Detalhes do ticket {ticket.numero}. A descrição permanece somente leitura.</DialogDescription>
          <p className="pt-2 text-sm text-muted-foreground">Aberto por: {ticket.autorNome || "Não informado"}</p>
        </DialogHeader>

        <form className="flex min-h-0 flex-1 flex-col" onSubmit={(e) => { e.preventDefault(); if (!erro) onSalvar({ ...f, atribuidoId: f.atribuidoId || null }); }}>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
            <div className="space-y-1.5">
              <Label htmlFor="ticket-assunto" className="text-xs font-medium text-muted-foreground">Assunto</Label>
              <Textarea id="ticket-assunto" value={f.assunto} maxLength={255} rows={2} onChange={(e) => campo("assunto")(e.target.value)} className="min-h-[64px] resize-none text-sm font-semibold text-foreground" />
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {f.status && <Selo className="bg-sky-50 text-sky-700">{f.status}</Selo>}
              {ticket.prioridade && (
                <Selo className={corPrioridade(ticket.prioridade)}>
                  {prioridadeAlta && <AlertTriangle className="size-3" />}
                  {curto(ticket.prioridade)}
                </Selo>
              )}
              {ticket.tipo && <Selo className="bg-violet-50 text-violet-700">{curto(ticket.tipo)}</Selo>}
              {ticket.situacaoSla && (
                <Selo className={dentroSla ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}>
                  <span className={`size-1.5 rounded-full ${dentroSla ? "bg-emerald-500" : "bg-rose-500"}`} />
                  {ticket.situacaoSla}
                </Selo>
              )}
              {f.mesa && <Selo className="bg-sky-50 text-sky-800">{f.mesa}</Selo>}
            </div>

            <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1fr)_260px]">
              <div className="space-y-4">
                <section className="rounded-lg bg-muted/50 p-4">
                  <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground">
                    Descrição
                    <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground"><Lock className="size-3" /> somente leitura</span>
                  </h3>
                  {descricao.campos.length > 0 ? (
                    <dl className="space-y-3">
                      {descricao.campos.map((c) => (
                        <div key={c.rotulo} className="grid gap-1 sm:grid-cols-[140px_minmax(0,1fr)] sm:gap-4">
                          <dt className="text-sm font-semibold text-foreground">{c.rotulo}</dt>
                          <dd className="text-sm text-foreground">{c.valor}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : ticket.descricaoHtml ? (
                    <div className="ticket-descricao-html text-sm" dangerouslySetInnerHTML={{ __html: ticket.descricaoHtml }} />
                  ) : (
                    <p className="text-sm text-muted-foreground">Sem descrição.</p>
                  )}
                  {descricao.campos.length > 0 && descricao.linkFalha && (
                    <a href={descricao.linkFalha.href} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-sm font-medium text-primary underline">
                      {descricao.linkFalha.texto} →
                    </a>
                  )}
                </section>

                <section className="rounded-xl border-2 border-primary bg-primary/5 p-4">
                  <Label htmlFor="ticket-solucao" className="text-sm font-semibold text-foreground">Solução / Sugestão</Label>
                  <p className="mt-1 flex items-start gap-1.5 text-xs text-muted-foreground">
                    <Mail className="mt-0.5 size-3.5 shrink-0" />
                    Ao salvar, o texto vai para o SharePoint e é enviado por e-mail a quem abriu o ticket.
                  </p>
                  <Textarea id="ticket-solucao" rows={4} value={f.solucao} onChange={(e) => campo("solucao")(e.target.value)} placeholder="Descreva o que foi feito ou qual era o problema." className="mt-3 bg-background" autoFocus={Boolean(statusInicial)} />
                </section>
              </div>

              <aside className="space-y-3 rounded-lg bg-muted/60 p-4">
                <h3 className="text-sm font-semibold text-foreground">Detalhes</h3>
                <Escolha id="ticket-status" rotulo="Status" valor={f.status} opcoes={colunas} onChange={campo("status")} />
                <div className="space-y-1.5">
                  <Label htmlFor="ticket-atribuido" className="text-xs font-medium text-muted-foreground">Atribuído a</Label>
                  <Select value={f.atribuidoId || NENHUM} onValueChange={(v) => campo("atribuidoId")(v === NENHUM ? "" : v)}>
                    <SelectTrigger id="ticket-atribuido" className="h-10 w-full bg-background"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NENHUM}>Sem responsável</SelectItem>
                      {pessoas.map((p) => <SelectItem key={p.id} value={p.id}>{p.nome}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <Escolha id="ticket-mesa" rotulo="Mesa de trabalho" valor={f.mesa} opcoes={opcoes.mesas} onChange={campo("mesa")} vazio="Não informada" />
                <Escolha id="ticket-categoria" rotulo="Categoria" valor={f.categoria} opcoes={opcoes.categorias} onChange={campo("categoria")} vazio="Não informada" />
                <Escolha id="ticket-category" rotulo="Category" valor={f.category} opcoes={opcoes.categories} onChange={campo("category")} vazio="Não informada" />
                <div className="space-y-1.5">
                  <Label htmlFor="ticket-motivo" className="text-xs font-medium text-muted-foreground">Motivo do cancelamento</Label>
                  <Textarea id="ticket-motivo" rows={2} value={f.motivoCancelamento} onChange={(e) => campo("motivoCancelamento")(e.target.value)} placeholder="Preencher se o status for Cancelado" className="min-h-[64px] bg-background" />
                </div>
              </aside>
            </div>

            {erro && <p role="alert" className="mt-3 text-sm text-destructive">{erro}</p>}
          </div>

          <DialogFooter className="shrink-0 gap-2 border-t px-6 py-4 sm:justify-end">
            <Button type="button" variant="outline" onClick={onFechar} disabled={salvando}>Cancelar</Button>
            <Button type="submit" disabled={salvando || !!erro}>{salvando ? "Salvando…" : "Salvar alterações"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
