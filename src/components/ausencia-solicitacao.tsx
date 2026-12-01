import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarPlus, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ausenciaSchema, emailAusencia, PERIODOS_AUSENCIA } from "@/lib/ausencia.rules";
import { consultarDestinatariosAusencia } from "@/lib/ausencia.functions";
import { useCurrentUser } from "@/hooks/useAuth";

export function AusenciaSolicitacao() {
  const [aberto, setAberto] = useState(false);
  const [data, setData] = useState("");
  const [periodo, setPeriodo] = useState("");
  const [observacao, setObservacao] = useState("");
  const usuario = useCurrentUser();
  const consultar = useServerFn(consultarDestinatariosAusencia);
  const destinatarios = useQuery({ queryKey: ["destinatarios-ausencia"], queryFn: () => consultar(), enabled: aberto, staleTime: 0 });
  const pedido = ausenciaSchema.safeParse({ data, periodo, observacao });
  const podeContinuar = pedido.success && !!usuario.data && !!destinatarios.data && !destinatarios.isFetching && !destinatarios.isError;

  function continuar(evento: React.FormEvent) {
    evento.preventDefault();
    if (!pedido.success || !usuario.data || !destinatarios.data || !podeContinuar) return;
    const mailto = emailAusencia(pedido.data, usuario.data.fullName || usuario.data.email, destinatarios.data.destinatarios);
    fechar();
    window.location.href = mailto;
  }

  function fechar() {
    setAberto(false);
    setData("");
    setPeriodo("");
    setObservacao("");
  }

  return <>
    <section aria-labelledby="titulo-ausencia" className="max-w-2xl py-2">
      <div className="mb-4 flex items-center gap-3">
        <CalendarPlus className="size-6 shrink-0 text-secondary" aria-hidden="true" />
        <h2 id="titulo-ausencia" className="text-lg font-bold text-foreground">Comunicação de ausência</h2>
      </div>
      <div className="mb-6 space-y-3 text-sm leading-relaxed text-muted-foreground">
        <p>Comunique uma ausência pontual, de dia inteiro ou meio período, para Rayane Betin, Gestão de Pessoas e seu coordenador ou supervisor vinculado ao perfil.</p>
        <p>Informe a data, o período e, se desejar, uma observação. O Outlook será aberto com o e-mail preenchido para você revisar e enviar. Nenhum registro será salvo no portal.</p>
      </div>
      <Button onClick={() => setAberto(true)}>
        <Mail aria-hidden="true" /> Informar ausência
      </Button>
    </section>
    <Dialog open={aberto} onOpenChange={(valor) => { if (!valor) fechar(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Informar ausência</DialogTitle>
          <DialogDescription>Comunicação para Rayane Betin, Gestão de Pessoas e seu coordenador ou supervisor.</DialogDescription>
        </DialogHeader>
        <form onSubmit={continuar} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="dia-ausencia">Data da ausência *</Label>
            <Input id="dia-ausencia" type="date" required value={data} onChange={(evento) => setData(evento.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="periodo-ausencia">Período *</Label>
            <Select value={periodo} onValueChange={setPeriodo} required>
              <SelectTrigger id="periodo-ausencia"><SelectValue placeholder="Selecione o período" /></SelectTrigger>
              <SelectContent>{PERIODOS_AUSENCIA.map((opcao) => <SelectItem key={opcao} value={opcao}>{opcao}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="observacao-ausencia">Observação (opcional)</Label>
            <Textarea id="observacao-ausencia" rows={3} value={observacao} onChange={(evento) => setObservacao(evento.target.value)} />
          </div>
          <div className="space-y-1 text-sm text-muted-foreground" aria-live="polite">
            {destinatarios.isPending && <p>Consultando seu gestor…</p>}
            {destinatarios.isError && <p role="alert">Não foi possível consultar os destinatários. Tente abrir novamente.</p>}
            {destinatarios.data && <>
              <p><strong>Gestor:</strong> {destinatarios.data.gestor ?? "Sem gestor vinculado; comunicado apenas para Gestão de Pessoas e Rayane."}</p>
              <p className="break-words"><strong>Para:</strong> {destinatarios.data.destinatarios.join("; ")}</p>
            </>}
          </div>
          {usuario.isError && <p role="alert" className="text-sm text-destructive">Não foi possível consultar seus dados. Tente novamente.</p>}
        <DialogFooter className="gap-2 border-t border-border pt-4">
          <Button type="button" variant="outline" onClick={fechar}>Cancelar</Button>
          <Button type="submit" disabled={!podeContinuar}><Mail aria-hidden="true" /> Continuar para E-mail</Button>
        </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </>;
}