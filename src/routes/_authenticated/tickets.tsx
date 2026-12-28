import { useMemo, useState, type DragEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { quadroTickets, salvarTicket } from "@/lib/tickets.functions";
import { colunasDoQuadro, pendenciaParaStatus, statusEncerrado, type EdicaoTicket, type OpcoesTickets, type Ticket } from "@/lib/tickets.rules";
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
const dataHora = (iso: string) => {
  const d = new Date(iso);
  return iso && !Number.isNaN(d.getTime()) ? d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "-";
};
const iniciais = (nome: string) => nome.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("");
const mensagemErro = (e: unknown) => (e instanceof Error && e.message ? e.message : "Não foi possível salvar o ticket.");

function TicketsPage() {
  const { data, isFetching, refetch } = useSuspenseQuery(quadroQuery);
  const queryClient = useQueryClient();
  const salvar = useServerFn(salvarTicket);
  const [busca, setBusca] = useState("");
  const [responsavel, setResponsavel] = useState(TODOS);
  const [mesa, setMesa] = useState(TODOS);
  const [aberto, setAberto] = useState<{ id: string; statusInicial?: string } | null>(null);
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);
  const [expandidas, setExpandidas] = useState<string[]>([]);

  const aplicar = (ticket: Ticket) => queryClient.setQueryData<Quadro>(CHAVE, (q) => (q ? { ...q, tickets: q.tickets.map((t) => (t.id === ticket.id ? ticket : t)) } : q));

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
  const filtrados = useMemo(() => data.tickets.filter((t) =>
    (responsavel === TODOS || (responsavel === NENHUM ? !t.atribuidoId : t.atribuidoId === responsavel)) &&
    (mesa === TODOS || t.mesa === mesa) &&
    (!termo || normalizar(`${t.numero} ${t.assunto} ${t.atribuidoNome} ${t.categoria} ${t.setor}`).includes(termo)),
  ), [data.tickets, responsavel, mesa, termo]);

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
    <div className="space-y-4 p-4 md:p-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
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

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative w-full sm:max-w-xs">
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
            {data.opcoes.mesas.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div className="overflow-x-auto pb-3">
        <div className="flex min-w-max items-start gap-3">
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
                className={`flex w-72 shrink-0 flex-col rounded-lg border bg-muted/40 transition-colors ${sobre === status ? "border-accent bg-accent/10" : ""}`}
              >
                <header className="flex items-center justify-between gap-2 border-b px-3 py-2">
                  <h2 className="min-w-0 truncate text-sm font-semibold text-secondary">{status}</h2>
                  <Badge variant="secondary">{daColuna.length}</Badge>
                </header>
                <div className="flex max-h-[70vh] min-h-24 flex-col gap-2 overflow-y-auto p-2">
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
                        {t.prioridade && <span className="truncate">{t.prioridade.split("/")[0]?.trim()}</span>}
                      </div>
                      <p className="mt-1 line-clamp-3 text-sm font-medium text-foreground">{t.assunto}</p>
                      {t.mesa && <p className="mt-2 truncate text-xs text-muted-foreground">{t.mesa}</p>}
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
        <CartaoTicket
          key={`${ticketAberto.id}-${aberto.statusInicial ?? ""}`}
          ticket={ticketAberto}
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

function Escolha({ id, rotulo, valor, opcoes, onChange, vazio }: { id: string; rotulo: string; valor: string; opcoes: string[]; onChange: (v: string) => void; vazio?: string }) {
  const lista = valor && !opcoes.includes(valor) ? [valor, ...opcoes] : opcoes;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{rotulo}</Label>
      <Select value={valor || NENHUM} onValueChange={(v) => onChange(v === NENHUM ? "" : v)}>
        <SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger>
        <SelectContent className="max-h-72">
          {vazio && <SelectItem value={NENHUM}>{vazio}</SelectItem>}
          {lista.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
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

  return (
    <Dialog open onOpenChange={(o) => { if (!o && !salvando) onFechar(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="text-primary">Ticket {ticket.numero}</DialogTitle>
          <DialogDescription>
            Aberto em {dataHora(ticket.criadoEm)}{ticket.setor ? ` · ${ticket.setor}` : ""}{ticket.prioridade ? ` · Prioridade ${ticket.prioridade}` : ""}{ticket.tipo ? ` · ${ticket.tipo}` : ""}{ticket.situacaoSla ? ` · ${ticket.situacaoSla}` : ""}
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!erro) onSalvar({ ...f, atribuidoId: f.atribuidoId || null }); }}>
          <div className="space-y-1.5">
            <Label htmlFor="ticket-assunto">Assunto</Label>
            <Input id="ticket-assunto" value={f.assunto} maxLength={255} onChange={(e) => campo("assunto")(e.target.value)} />
          </div>

          <div className="space-y-1.5">
            <p className="text-sm font-medium">Descrição <span className="font-normal text-muted-foreground">(texto de quem abriu o ticket, não pode ser alterado)</span></p>
            {ticket.descricaoHtml
              ? <div className="max-h-64 overflow-y-auto rounded-md border bg-muted/40 p-3 text-sm [&_a]:text-accent [&_a]:underline [&_li]:ml-5 [&_ol]:list-decimal [&_p]:mb-2 [&_ul]:list-disc" dangerouslySetInnerHTML={{ __html: ticket.descricaoHtml }} />
              : <p className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">Sem descrição.</p>}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Escolha id="ticket-status" rotulo="Status" valor={f.status} opcoes={colunas} onChange={campo("status")} />
            <div className="space-y-1.5">
              <Label htmlFor="ticket-atribuido">Atribuído a</Label>
              <Select value={f.atribuidoId || NENHUM} onValueChange={(v) => campo("atribuidoId")(v === NENHUM ? "" : v)}>
                <SelectTrigger id="ticket-atribuido" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NENHUM}>Sem responsável</SelectItem>
                  {pessoas.map((p) => <SelectItem key={p.id} value={p.id}>{p.nome}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <Escolha id="ticket-mesa" rotulo="Mesa de trabalho" valor={f.mesa} opcoes={opcoes.mesas} onChange={campo("mesa")} vazio="Não informada" />
            <Escolha id="ticket-categoria" rotulo="Categoria" valor={f.categoria} opcoes={opcoes.categorias} onChange={campo("categoria")} vazio="Não informada" />
            <Escolha id="ticket-category" rotulo="Category" valor={f.category} opcoes={opcoes.categories} onChange={campo("category")} vazio="Não informada" />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ticket-solucao">Solução / Sugestão</Label>
            <Textarea id="ticket-solucao" rows={5} value={f.solucao} onChange={(e) => campo("solucao")(e.target.value)} placeholder="Descreva o que foi feito ou qual era o problema." />
            <p className="text-xs text-muted-foreground">Ao salvar, este texto vai para o campo Solução do SharePoint, que aciona o e-mail automático para quem abriu o ticket.</p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ticket-motivo">Motivo do Cancelamento</Label>
            <Textarea id="ticket-motivo" rows={2} value={f.motivoCancelamento} onChange={(e) => campo("motivoCancelamento")(e.target.value)} />
          </div>

          {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}

          <DialogFooter className="gap-2 sm:justify-between">
            <Button asChild variant="ghost" size="sm">
              <a href={ticket.link} target="_blank" rel="noopener noreferrer"><ExternalLink /> Abrir no SharePoint</a>
            </Button>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onFechar} disabled={salvando}>Cancelar</Button>
              <Button type="submit" disabled={salvando || !!erro}>{salvando ? "Salvando…" : "Salvar"}</Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
