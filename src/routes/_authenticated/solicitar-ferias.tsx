import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarDays, CalendarPlus, Info, RefreshCw, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { feriasEmpresa, feriasLiderados, minhasFerias, type MinhasFerias } from "@/lib/saldo-ferias.functions";
import { cancelarSolicitacaoFerias, solicitarFerias } from "@/lib/ferias-solicitacoes.functions";
import { acompanhamentoFeriasQuery, chavesSolicitacoesFerias, minhasSolicitacoesQuery, pendenciasFeriasQuery } from "@/lib/ferias-solicitacoes-query";
import { ROTULO_STATUS, type MinhaSolicitacaoFerias } from "@/lib/ferias-solicitacoes.rules";
import { SolicitacoesParaAprovar } from "@/components/ferias-aprovacao";
import { AcompanhamentoSolicitacoes } from "@/components/ferias-acompanhamento";
import { dataTermino, formatarDataBr, liberacaoPeriodo, motivosPedidoInvalido, opcoesDias, periodoAnteriorPendente, type PeriodoFerias } from "@/lib/saldo-ferias.rules";
import { MUDANCA_DSR } from "@/lib/ferias-inicio.rules";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FeriasDosLiderados } from "@/components/ferias-liderados";
import { FeriasDaEmpresa } from "@/components/ferias-empresa";

const feriasQuery = queryOptions({ queryKey: ["minhas-ferias"], queryFn: () => minhasFerias(), staleTime: 60_000 });
const lideradosQuery = queryOptions({ queryKey: ["ferias-liderados"], queryFn: () => feriasLiderados(), staleTime: 60_000 });
const empresaQuery = queryOptions({ queryKey: ["ferias-empresa"], queryFn: () => feriasEmpresa(), staleTime: 60_000 });

export const Route = createFileRoute("/_authenticated/solicitar-ferias")({
  loader: ({ context }) => Promise.all([
    context.queryClient.ensureQueryData(feriasQuery),
    context.queryClient.ensureQueryData(lideradosQuery),
    context.queryClient.ensureQueryData(empresaQuery),
    // Fluxo do gestor: falhas aqui não devem derrubar a página de saldos.
    context.queryClient.prefetchQuery(minhasSolicitacoesQuery),
    context.queryClient.prefetchQuery(pendenciasFeriasQuery),
    context.queryClient.prefetchQuery(acompanhamentoFeriasQuery),
  ]),
  pendingComponent: () => <p className="p-8 text-sm text-muted-foreground">Carregando seus saldos de férias…</p>,
  head: () => ({ meta: [
    { title: "Solicitar Férias | Portal do Profissional Cronos" },
    { name: "description", content: "Consulte seus períodos aquisitivos e solicite o agendamento de férias à Gestão de Pessoas." },
    { property: "og:title", content: "Solicitar Férias | Portal do Profissional Cronos" },
    { property: "og:description", content: "Saldos de férias e solicitação de agendamento na Cronos Logistics." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: SolicitarFeriasPage,
});

function Situacao({ valor }: { valor: string }) {
  const v = valor.toLocaleLowerCase("pt-BR");
  const cor = v.includes("vencido") ? "bg-destructive/10 text-destructive" : v.includes("vencer") ? "bg-secondary/10 text-secondary" : "bg-primary/10 text-primary";
  return <span className={`inline-block whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${cor}`}>{valor || "-"}</span>;
}

function Metrica({ valor, rotulo, destaque }: { valor: number; rotulo: string; destaque?: boolean }) {
  return <div className="rounded-md border border-border bg-muted/40 p-3">
    <p className={`text-2xl font-bold leading-tight ${destaque ? "text-primary" : "text-foreground"}`}>{valor}</p>
    <p className="mt-1 text-xs text-muted-foreground">{rotulo}</p>
  </div>;
}

function CartaoPeriodo({ p, liberaEm, periodoLiberaEm, aguardando, periodoAnterior, onSolicitar }: { p: PeriodoFerias; liberaEm: string | null; periodoLiberaEm: string | null; aguardando: boolean; periodoAnterior: PeriodoFerias | null; onSolicitar: () => void }) {
  return <article className="rounded-lg border border-border bg-card p-5">
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
      <div className="min-w-0">
        <h3 className="text-base font-bold text-foreground">Período {p.anoDireito} ({formatarDataBr(p.periodo)} a {formatarDataBr(p.dataDireito)})</h3>
        <p className="mt-1 text-xs text-muted-foreground">Limite para gozo: <strong>{formatarDataBr(p.limiteGozo)}</strong></p>
      </div>
      <Situacao valor={p.situacao} />
    </div>
    <div className="mb-5 grid grid-cols-3 gap-3">
      <Metrica valor={p.diasRestantes} rotulo="Dias disponíveis" destaque />
      <Metrica valor={p.diasGozados} rotulo="Dias gozados" />
      <Metrica valor={p.diasConcedidos} rotulo="Dias concedidos" />
    </div>
    {!liberaEm && periodoLiberaEm && <p className="mb-3 flex gap-2 text-xs text-muted-foreground">
      <Info className="size-4 shrink-0 text-secondary" aria-hidden="true" />
      <span>Período aquisitivo em andamento (conclui em {formatarDataBr(p.dataDireito)}). A solicitação é liberada após completar os 12 meses.</span>
    </p>}
    {!liberaEm && !periodoLiberaEm && periodoAnterior && <p className="mb-3 flex gap-2 text-xs text-muted-foreground">
      <Info className="size-4 shrink-0 text-secondary" aria-hidden="true" />
      <span>Solicite primeiro o período {periodoAnterior.anoDireito || formatarDataBr(periodoAnterior.periodo)}, que é o mais antigo em aberto, para não deixá-lo vencer.</span>
    </p>}
    {liberaEm || periodoLiberaEm
      ? <Button className="w-full" disabled><CalendarPlus aria-hidden="true" /> Disponível a partir de {formatarDataBr(liberaEm ?? periodoLiberaEm)}</Button>
      : periodoAnterior
      ? <Button className="w-full" disabled><CalendarPlus aria-hidden="true" /> Solicite primeiro o período {periodoAnterior.anoDireito || formatarDataBr(periodoAnterior.periodo)}</Button>
      : aguardando
      ? <Button className="w-full" disabled><CalendarPlus aria-hidden="true" /> Aguardando aprovação do gestor</Button>
      : <Button className="w-full" onClick={onSolicitar}><CalendarPlus aria-hidden="true" /> Solicitar férias</Button>}
  </article>;
}

function ModalSolicitacao({ periodo, dados, onClose }: { periodo: PeriodoFerias; dados: MinhasFerias; onClose: () => void }) {
  const opcoes = opcoesDias(periodo.diasRestantes);
  const [inicio, setInicio] = useState("");
  const [dias, setDias] = useState(opcoes[0] ?? 0);
  const [abono, setAbono] = useState(false);
  const [obs, setObs] = useState("");
  const termino = inicio ? dataTermino(inicio, dias) : null;
  const permiteAbono = /clt/i.test(periodo.regime);
  const motivosData = inicio ? motivosPedidoInvalido(periodo, { inicio, dias }, dados) : [];
  const [motivosServidor, setMotivosServidor] = useState<string[]>([]);
  const solicitar = useServerFn(solicitarFerias);
  const qc = useQueryClient();
  const envio = useMutation({
    mutationFn: solicitar,
    onSuccess: async (r) => {
      if (!r.ok) { setMotivosServidor(r.motivos); return; }
      onClose();
      if (r.fluxo === "direto") { window.location.href = r.mailto; return; }
      toast.success(`Solicitação enviada para aprovação de ${r.gestorNome}.`);
      await Promise.all(chavesSolicitacoesFerias.map((queryKey) => qc.invalidateQueries({ queryKey })));
    },
    onError: () => setMotivosServidor(["Não foi possível validar a solicitação agora. Tente novamente."]),
  });
  const motivos = motivosData.length ? motivosData : motivosServidor;
  const [confirmando, setConfirmando] = useState(false);

  function continuar(e: React.FormEvent) {
    e.preventDefault();
    if (!inicio || !dias || motivosData.length) return;
    if (!dados.solicitaDiretoGP && !dados.gestor) { setMotivosServidor(["Não identificamos seu gestor direto no portal. Procure a Gestão de Pessoas para registrar o pedido."]); return; }
    setConfirmando(true);
  }

  function enviar() {
    setConfirmando(false);
    envio.mutate({ data: { periodoId: periodo.id, inicio, dias, abono: permiteAbono && abono, observacoes: obs } });
  }

  return <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
    <DialogContent className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>Solicitar Férias</DialogTitle>
        <DialogDescription>{dados.solicitaDiretoGP
          ? "Como líder, você tem autonomia: o Outlook será aberto com o e-mail para a Gestão de Pessoas já preenchido."
          : "Seu gestor direto receberá o pedido no portal. Depois da aprovação dele, a Gestão de Pessoas é avisada por e-mail."}</DialogDescription>
      </DialogHeader>
      <form onSubmit={continuar} className="space-y-4">
        <div className="space-y-1.5">
          <Label>Período Aquisitivo Selecionado</Label>
          <Input readOnly value={`${periodo.anoDireito} (${formatarDataBr(periodo.periodo)} - ${formatarDataBr(periodo.dataDireito)})`} className="bg-muted text-muted-foreground" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="inicio-ferias">Data de Início *</Label>
            <Input id="inicio-ferias" type="date" required value={inicio} aria-invalid={motivosData.length > 0} aria-describedby="regras-inicio" onChange={(e) => { setInicio(e.target.value); setMotivosServidor([]); }} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dias-ferias">Quantidade de Dias *</Label>
            <select id="dias-ferias" required value={dias} onChange={(e) => { setDias(Number(e.target.value)); setMotivosServidor([]); }}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {opcoes.map((d) => <option key={d} value={d}>{d} dias</option>)}
            </select>
          </div>
        </div>
        {dados.aplicaRegras && <p id="regras-inicio" className="text-xs text-muted-foreground">
          As férias não podem começar nos dois dias que antecedem um feriado ou o descanso semanal remunerado
          ({inicio && inicio >= MUDANCA_DSR ? "sábado e domingo" : inicio ? "domingo" : `domingo até ${formatarDataBr("2026-12-15")}; sábado e domingo a partir de ${formatarDataBr(MUDANCA_DSR)}`}).
        </p>}
        {motivos.length > 0 && <div role="alert" className="flex gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
          <div className="min-w-0">
            <p className="font-semibold text-destructive">Não é possível solicitar com esses dados</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">{motivos.map((m) => <li key={m}>{m}</li>)}</ul>
          </div>
        </div>}
        <div className="space-y-1.5">
          <Label>Previsão de Retorno / Término</Label>
          <Input readOnly value={termino ? `Último dia de férias: ${formatarDataBr(termino)}` : ""} placeholder="Selecione a data de início" className="bg-muted text-muted-foreground" />
        </div>
        {permiteAbono && <label className="flex cursor-pointer items-center gap-2 text-sm">
          <Checkbox checked={abono} onCheckedChange={(v) => setAbono(v === true)} />
          Desejo solicitar abono pecuniário (venda de 1/3 das férias)
        </label>}
        <div className="space-y-1.5">
          <Label htmlFor="obs-ferias">Observações (opcional)</Label>
          <Textarea id="obs-ferias" rows={2} maxLength={500} value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex: Período combinado com a equipe..." />
        </div>
        <DialogFooter className="gap-2 border-t border-border pt-4">
          <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
          <Button type="submit" disabled={!inicio || !dias || motivosData.length > 0 || envio.isPending}>{envio.isPending ? "Enviando…" : dados.solicitaDiretoGP ? "Continuar para E-mail" : "Enviar para aprovação do gestor"}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
    <AlertDialog open={confirmando} onOpenChange={setConfirmando}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Confirmar solicitação de férias</AlertDialogTitle>
          <AlertDialogDescription>
            Confirma o período de <strong className="text-foreground">{formatarDataBr(inicio)} a {formatarDataBr(termino)}</strong> ({dias} {dias === 1 ? "dia" : "dias"}{permiteAbono && abono ? ", com abono pecuniário" : ""}) {dados.solicitaDiretoGP
              ? <>para ser solicitado diretamente à <strong className="text-foreground">Gestão de Pessoas</strong>? O Outlook será aberto com o e-mail já preenchido, sem aprovação do gestor.</>
              : <>para ser solicitado ao gestor <strong className="text-foreground">{dados.gestor}</strong>? Ele receberá uma pendência para aprovar ou recusar. Você poderá cancelar enquanto ele não responder.</>}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Voltar</AlertDialogCancel>
          <AlertDialogAction onClick={enviar}>Confirmar e enviar</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </Dialog>;
}

const DIAS_DESTAQUE_RESPOSTA = 30;

/** Pedidos em andamento e a resposta mais recente (nos últimos 30 dias) do próprio colaborador. */
function solicitacoesEmDestaque(lista: MinhaSolicitacaoFerias[], agora = Date.now()): MinhaSolicitacaoFerias[] {
  const pendentes = lista.filter((s) => s.status === "pendente_gestor");
  const respondida = lista.find((s) => (s.status === "aprovada_gestor" || s.status === "recusada_gestor") && s.respondidaEm
    && agora - Date.parse(s.respondidaEm) <= DIAS_DESTAQUE_RESPOSTA * 86_400_000);
  return respondida ? [...pendentes, respondida] : pendentes;
}

function CartaoSolicitacao({ s }: { s: MinhaSolicitacaoFerias }) {
  const qc = useQueryClient();
  const cancelar = useServerFn(cancelarSolicitacaoFerias);
  const [cancelando, setCancelando] = useState(false);
  const cancelamento = useMutation({
    mutationFn: () => cancelar({ data: { id: s.id } }),
    onSuccess: async (r) => {
      if (r.ok) toast.success("Solicitação cancelada."); else toast.error(r.erro);
      await Promise.all(chavesSolicitacoesFerias.map((queryKey) => qc.invalidateQueries({ queryKey })));
    },
    onError: () => toast.error("Não foi possível cancelar agora. Tente novamente."),
  });
  const periodo = `${formatarDataBr(s.inicio)} a ${formatarDataBr(s.termino)}`;
  const gestor = s.gestorNome ?? "sua liderança direta";
  const cor = s.status === "recusada_gestor" ? "border-destructive/30 bg-destructive/5" : s.status === "aprovada_gestor" ? "border-primary/30 bg-primary/5" : "border-secondary/30 bg-secondary/5";
  const titulo = s.status === "recusada_gestor" ? "text-destructive" : s.status === "aprovada_gestor" ? "text-primary" : "text-secondary";
  return <div role="status" className={`mb-4 flex gap-3 rounded-lg border p-4 text-sm text-foreground ${cor}`}>
    <Info className={`mt-0.5 size-5 shrink-0 ${titulo}`} aria-hidden="true" />
    <div className="min-w-0">
      <p className={`font-semibold ${titulo}`}>{ROTULO_STATUS[s.status]}</p>
      <p className="mt-1 text-muted-foreground">
        {s.status === "pendente_gestor" && <>Sua solicitação de férias de <strong className="text-foreground">{periodo}</strong> está aguardando aprovação de <strong className="text-foreground">{gestor}</strong>.</>}
        {s.status === "aprovada_gestor" && <>Sua solicitação de férias de <strong className="text-foreground">{periodo}</strong> foi aprovada por <strong className="text-foreground">{gestor}</strong> e encaminhada à Gestão de Pessoas para o agendamento.</>}
        {s.status === "recusada_gestor" && <>Sua solicitação de férias de <strong className="text-foreground">{periodo}</strong> foi recusada por <strong className="text-foreground">{gestor}</strong>.{s.motivoRecusa ? <> Justificativa: {s.motivoRecusa}</> : null}</>}
      </p>
      {s.status === "pendente_gestor" && <Button type="button" variant="outline" size="sm" className="mt-3" disabled={cancelamento.isPending} onClick={() => setCancelando(true)}>{cancelamento.isPending ? "Cancelando…" : "Cancelar solicitação"}</Button>}
    </div>
    <AlertDialog open={cancelando} onOpenChange={setCancelando}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Cancelar solicitação de férias?</AlertDialogTitle>
          <AlertDialogDescription>O pedido de {periodo} deixará de aparecer nas pendências de {gestor}. Para tirar férias nesse período, será preciso fazer uma nova solicitação.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Manter solicitação</AlertDialogCancel>
          <AlertDialogAction onClick={() => cancelamento.mutate()}>Cancelar solicitação</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>;
}

function SolicitarFeriasPage() {
  const q = useSuspenseQuery(feriasQuery);
  const equipe = useSuspenseQuery(lideradosQuery);
  const empresa = useSuspenseQuery(empresaQuery);
  const solicitacoes = useQuery(minhasSolicitacoesQuery);
  const aprovacoes = useQuery(pendenciasFeriasQuery);
  const acompanhamento = useQuery(acompanhamentoFeriasQuery);
  const minhas = solicitacoes.data ?? [];
  const periodosAguardando = new Set(minhas.filter((s) => s.status === "pendente_gestor").map((s) => s.periodoId));
  const paraAprovar = aprovacoes.data ?? [];
  const mostrarLiderados = equipe.data.temLiderados || paraAprovar.length > 0;
  const [selecionado, setSelecionado] = useState<PeriodoFerias | null>(null);
  const abertos = q.data.periodos.filter((p) => p.podeSolicitar);
  const historico = q.data.periodos.filter((p) => !p.podeSolicitar);
  const { carencia } = q.data;
  const bloqueio = carencia.bloqueado ? carencia.liberaEm : null;
  const carregando = q.isFetching || equipe.isFetching || empresa.isFetching || solicitacoes.isFetching || aprovacoes.isFetching || acompanhamento.isFetching;

  return <main className="mx-auto w-full max-w-6xl px-2 py-8 sm:px-4 sm:py-10">
    <header className="mb-8 flex items-start justify-between gap-4">
      <div className="flex min-w-0 items-center gap-5">
        <CalendarDays className="hidden size-16 shrink-0 text-primary sm:block" strokeWidth={1.6} aria-hidden="true" />
        <div className="min-w-0 border-l-2 border-primary pl-5">
          <h1 className="font-bold text-foreground">Solicitar Férias</h1>
          <p className="mt-2 text-sm text-muted-foreground">Consulte seu saldo e, após alinhar as datas com sua liderança direta, envie a solicitação para aprovação do seu gestor; depois da aprovação, a Gestão de Pessoas agenda as férias.</p>
        </div>
      </div>
      <Button variant="outline" size="icon" className="shrink-0" title="Atualizar" aria-label="Atualizar saldos" disabled={carregando} onClick={() => { void q.refetch(); void equipe.refetch(); void empresa.refetch(); void solicitacoes.refetch(); void aprovacoes.refetch(); void acompanhamento.refetch(); }}>
        <RefreshCw className={carregando ? "animate-spin" : ""} />
      </Button>
    </header>

    <Tabs defaultValue="meu-saldo">
      <TabsList aria-label="Saldos de férias" className="mb-6 flex h-auto w-full justify-start gap-1 rounded-none border-b border-border bg-transparent p-0">
        <TabsTrigger value="meu-saldo" className="min-h-12 whitespace-normal rounded-none border-b-2 border-transparent px-4 data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:shadow-none">Meu saldo de férias</TabsTrigger>
        {mostrarLiderados && <TabsTrigger value="liderados" className="min-h-12 whitespace-normal rounded-none border-b-2 border-transparent px-4 data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:shadow-none">Saldo de férias dos liderados{paraAprovar.length > 0 ? ` (${paraAprovar.length} para aprovar)` : ""}</TabsTrigger>}
        {empresa.data.permitido && <TabsTrigger value="empresa" className="min-h-12 whitespace-normal rounded-none border-b-2 border-transparent px-4 data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:shadow-none">Saldo de férias da empresa</TabsTrigger>}
        {acompanhamento.data?.permitido && <TabsTrigger value="acompanhamento" className="min-h-12 whitespace-normal rounded-none border-b-2 border-transparent px-4 data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:shadow-none">Acompanhamento de solicitações</TabsTrigger>}
      </TabsList>
      <TabsContent value="meu-saldo">
    {solicitacoesEmDestaque(minhas).map((s) => <CartaoSolicitacao key={s.id} s={s} />)}
    {q.data.erro ? <p role="alert" className="border-l-2 border-destructive p-4 text-sm text-destructive">{q.data.erro}</p> : <>
      <div className="mb-10">
      <section aria-labelledby="abertos" className="min-w-0">
        <h2 id="abertos" className="mb-4 border-l-4 border-primary pl-2 text-lg font-bold text-foreground">Períodos em aberto</h2>
        {bloqueio && <div role="alert" className="mb-4 flex gap-3 rounded-lg border border-secondary/30 bg-secondary/5 p-4 text-sm text-foreground">
          <Info className="mt-0.5 size-5 shrink-0 text-secondary" aria-hidden="true" />
          <div>
            <p className="font-semibold text-secondary">Você ainda não pode solicitar férias</p>
            <p className="mt-1 text-muted-foreground">Pela CLT, as férias só podem ser solicitadas depois de 12 meses de empresa (período aquisitivo completo). Sua admissão foi em <strong className="text-foreground">{formatarDataBr(carencia.admissao)}</strong>, então a solicitação fica disponível a partir de <strong className="text-foreground">{formatarDataBr(bloqueio)}</strong>.</p>
          </div>
        </div>}
        {abertos.length === 0
          ? bloqueio ? null : <p role="status" className="text-sm text-muted-foreground">Nenhum período de férias disponível para solicitação no momento.</p>
          : <div className="grid gap-4 lg:grid-cols-2">{abertos.map((p) => <CartaoPeriodo key={p.id} p={p} liberaEm={bloqueio} periodoLiberaEm={q.data.aplicaRegras ? liberacaoPeriodo(p, q.data.hoje) : null} aguardando={periodosAguardando.has(p.id)} periodoAnterior={periodoAnteriorPendente(p, q.data.periodos)} onSolicitar={() => setSelecionado(p)} />)}</div>}
      </section>

      </div>

      <section aria-labelledby="historico">
        <h2 id="historico" className="mb-4 border-l-4 border-primary pl-2 text-lg font-bold text-foreground">Histórico de férias</h2>
        {historico.length === 0
          ? <p role="status" className="text-sm text-muted-foreground">Nenhum histórico encontrado.</p>
          : <div className="overflow-x-auto rounded-lg border border-border bg-card"><Table>
            <TableHeader><TableRow>
              {["Status", "Situação", "Ano Direito", "Dias Concedidos", "Dias Gozados", "Dias Restantes", "Período", "Data de Direito", "Limite do Gozo"].map((c) => <TableHead key={c} className="whitespace-nowrap">{c}</TableHead>)}
            </TableRow></TableHeader>
            <TableBody>{historico.map((p) => <TableRow key={p.id}>
              <TableCell className="whitespace-nowrap">{p.status || "-"}</TableCell>
              <TableCell><Situacao valor={p.situacao} /></TableCell>
              <TableCell className="font-semibold">{p.anoDireito || "-"}</TableCell>
              <TableCell>{p.diasConcedidos}</TableCell>
              <TableCell>{p.diasGozados}</TableCell>
              <TableCell>{p.diasRestantes}</TableCell>
              <TableCell className="whitespace-nowrap">{formatarDataBr(p.periodo)}</TableCell>
              <TableCell className="whitespace-nowrap">{formatarDataBr(p.dataDireito)}</TableCell>
              <TableCell className="whitespace-nowrap">{formatarDataBr(p.limiteGozo)}</TableCell>
            </TableRow>)}</TableBody>
          </Table></div>}
      </section>
    </>}
      </TabsContent>
      {mostrarLiderados && <TabsContent value="liderados">
        <section aria-labelledby="ferias-aprovar" className="mb-10">
          <h2 id="ferias-aprovar" className="mb-2 border-l-4 border-primary pl-2 text-lg font-bold text-foreground">Solicitações aguardando sua aprovação</h2>
          <div className="rounded-lg border border-border bg-card px-5"><SolicitacoesParaAprovar itens={paraAprovar} /></div>
        </section>
        {equipe.data.temLiderados && <FeriasDosLiderados dados={equipe.data} />}
      </TabsContent>}
      {empresa.data.permitido && <TabsContent value="empresa"><FeriasDaEmpresa dados={empresa.data} /></TabsContent>}
      {acompanhamento.data?.permitido && <TabsContent value="acompanhamento"><AcompanhamentoSolicitacoes dados={acompanhamento.data} /></TabsContent>}
    </Tabs>
    {selecionado && !bloqueio && <ModalSolicitacao periodo={selecionado} dados={q.data} onClose={() => setSelecionado(null)} />}
  </main>;
}
