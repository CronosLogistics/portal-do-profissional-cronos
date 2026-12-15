import { EditorTexto } from "@/components/portal/EditorTexto";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Eye, Pencil, User } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { useCurrentUser } from "@/hooks/useAuth";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  avisoPermiteInteracao,
  avisosKey,
  destinatariosSelecaoAvisos,
  perfisRemetentes,
  resolverDestinatariosAviso,
  salvarAviso,
  type AvisoEnviado,
  type DestinatarioAviso,
} from "@/lib/avisos-client";
import { brasiliaParaUtc, statusAviso, TITULO_MAX, utcParaBrasilia } from "@/lib/avisos-rules";
import { AvisoEtiqueta } from "./AvisoEtiqueta";
import { AvisoHtml } from "./AvisoLeitura";
import { formatarDataBrasilia } from "@/lib/avisos-rules";

export function AvisoForm({ open, onClose, aviso }: { open: boolean; onClose: () => void; aviso?: AvisoEnviado | null }) {
  const qc = useQueryClient();
  const perfis = useQuery({ queryKey: [...avisosKey, "remetentes"], queryFn: perfisRemetentes, enabled: open });
  const [destino, setDestino] = useState<"todos" | "selecionados">("todos");
  const [selecionados, setSelecionados] = useState<DestinatarioAviso[]>([]);
  const [buscaDestinatario, setBuscaDestinatario] = useState("");
  const [buscaDebounce, setBuscaDebounce] = useState("");
  const publicado = aviso ? statusAviso(aviso) !== "Agendado" : false;
  const [perfilId, setPerfilId] = useState("");
  const [titulo, setTitulo] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [, setInicial] = useState("");
  const [quando, setQuando] = useState<"agora" | "agendar">("agora");
  const [agendarEm, setAgendarEm] = useState("");
  const [expiraEm, setExpiraEm] = useState("");
  const [preview, setPreview] = useState(false);
  const [exigeConfirmacao, setExigeConfirmacao] = useState(false);
  const [importante, setImportante] = useState(false);
  const me = useCurrentUser();
  const podeConfirmacao = Boolean(me.data?.can("avisos.confirmacao"));
  const podeInteracao = Boolean(me.data?.can("avisos.interacao"));
  const [permiteInteracao, setPermiteInteracao] = useState(false);
  const [interacaoOriginal, setInteracaoOriginal] = useState(false);
  useEffect(() => {
    if (!open) return;
    setPermiteInteracao(false); setInteracaoOriginal(false);
    if (aviso?.id) void avisoPermiteInteracao(aviso.id).then((v) => { setPermiteInteracao(v); setInteracaoOriginal(v); });
  }, [open, aviso?.id]);

  useEffect(() => {
    if (!open) return;
    setPreview(false);
    const departamentosIds = aviso?.departamentos_ids ?? [];
    const usuariosIds = aviso?.usuarios_ids ?? [];
    setDestino(departamentosIds.length || usuariosIds.length ? "selecionados" : "todos");
    setSelecionados(aviso?.destinatarios ?? []);
    setBuscaDestinatario("");
    setBuscaDebounce("");
    setExigeConfirmacao(aviso?.exige_confirmacao ?? false);
    setImportante(aviso?.importante ?? false);
    setPerfilId(aviso?.perfil_id ?? "");
    setTitulo(aviso?.titulo ?? "");
    setMensagem(aviso?.mensagem ?? "");
    setInicial(aviso?.mensagem ?? "");
    setQuando(aviso && statusAviso(aviso) === "Agendado" ? "agendar" : "agora");
    setAgendarEm(aviso ? utcParaBrasilia(aviso.publicar_em) : "");
    setExpiraEm(aviso?.expira_em ? utcParaBrasilia(aviso.expira_em) : "");
  }, [open, aviso]);

  useEffect(() => {
    if (!open || !aviso) return;
    if (aviso.destinatarios?.length) return;
    const departamentosIds = aviso.departamentos_ids ?? [];
    const usuariosIds = aviso.usuarios_ids ?? [];
    if (!departamentosIds.length && !usuariosIds.length) return;
    void resolverDestinatariosAviso(departamentosIds, usuariosIds).then(setSelecionados).catch(() => undefined);
  }, [open, aviso]);

  useEffect(() => {
    if (!aviso && !perfilId && perfis.data?.length === 1 && perfis.data[0]) setPerfilId(perfis.data[0].id);
  }, [perfis.data, perfilId, aviso]);

  useEffect(() => {
    const t = window.setTimeout(() => setBuscaDebounce(buscaDestinatario.trim()), 200);
    return () => window.clearTimeout(t);
  }, [buscaDestinatario]);

  const catalogo = useQuery({
    queryKey: [...avisosKey, "selecao-destinatarios", buscaDebounce],
    queryFn: () => destinatariosSelecaoAvisos(buscaDebounce),
    enabled: open && destino === "selecionados" && !publicado,
  });

  const departamentosIds = destino === "todos" ? [] : selecionados.filter((d) => d.tipo === "departamento").map((d) => d.id);
  const usuariosIds = destino === "todos" ? [] : selecionados.filter((d) => d.tipo === "pessoa").map((d) => d.id);
  const destinoInvalido = destino === "selecionados" && (selecionados.length === 0 || (!publicado && catalogo.isError));
  const rotuloDestino = destino === "todos"
    ? "Todos os profissionais ativos"
    : selecionados.map((d) => d.nome).join(", ") || `${selecionados.length} destinatário(s)`;

  const alternarDestinatario = (item: DestinatarioAviso, marcado: boolean) => {
    setSelecionados((atual) => marcado
      ? (atual.some((d) => d.tipo === item.tipo && d.id === item.id) ? atual : [...atual, item])
      : atual.filter((d) => !(d.tipo === item.tipo && d.id === item.id)));
  };

  const salvar = useMutation({
    mutationFn: async () => {
      if (destino === "selecionados" && selecionados.length === 0) throw new Error("Selecione pelo menos uma pessoa ou departamento.");
      if (quando === "agendar" && !agendarEm && !publicado) throw new Error("Informe a data e hora do agendamento.");
      const publicarEm = publicado && aviso ? aviso.publicar_em : quando === "agora" ? new Date().toISOString() : brasiliaParaUtc(agendarEm);
      await salvarAviso({
        perfil_id: perfilId,
        titulo,
        mensagem,
        publicar_em: publicarEm,
        expira_em: expiraEm ? brasiliaParaUtc(expiraEm) : null,
        tipo: aviso?.tipo ?? "comum",
        exige_confirmacao: exigeConfirmacao,
        importante,
        ...(permiteInteracao !== interacaoOriginal ? { permite_interacao: permiteInteracao } : {}),
        departamentos_ids: departamentosIds,
        usuarios_ids: usuariosIds,
      }, aviso?.id);
    },
    onSuccess: async () => {
      toast.success(aviso ? "Aviso atualizado." : quando === "agora" ? "Aviso publicado." : "Aviso agendado.");
      await qc.invalidateQueries({ queryKey: avisosKey });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const nomePerfil = perfis.data?.find((p) => p.id === perfilId)?.nome ?? aviso?.perfil_nome ?? "Perfil";
  const remetentes = perfis.data ?? [];
  const remetenteFixo = publicado || (aviso && !remetentes.some((p) => p.id === aviso.perfil_id));
  const destinoBloqueado = publicado || Boolean(aviso && aviso.tipo !== "comum");

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{aviso ? (publicado ? "Corrigir aviso publicado" : "Editar aviso agendado") : "Novo aviso"}</DialogTitle>
        </DialogHeader>
        {preview ? (
          <div className="rounded-lg border p-5">
            <p className="text-xs font-bold uppercase tracking-wide text-accent">{nomePerfil}</p>
            {(exigeConfirmacao || importante) && <AvisoEtiqueta importante={importante} />}
            <h3 className="mt-1 text-xl font-bold">{titulo || "Sem título"}</h3>
            <p className="mb-3 text-sm text-muted-foreground">
              {formatarDataBrasilia(quando === "agendar" && agendarEm ? brasiliaParaUtc(agendarEm) : new Date().toISOString())}
            </p>
            <AvisoHtml html={mensagem} />
            <p className="mt-4 text-sm text-muted-foreground">Para: {rotuloDestino}</p>
          </div>
        ) : (
          <div className="grid gap-4">
            {publicado && <p className="rounded-md bg-muted p-3 text-sm">O aviso já foi publicado: a correção recebe a marca “editado” e ninguém é notificado de novo.</p>}
            <div className="grid gap-2">
              <Label>Enviar como</Label>
              {remetenteFixo ? (
                <Input value={nomePerfil} disabled />
              ) : (
                <Select value={perfilId} onValueChange={setPerfilId}>
                  <SelectTrigger><SelectValue placeholder={perfis.isLoading ? "Carregando..." : "Escolha o perfil"} /></SelectTrigger>
                  <SelectContent>{remetentes.map((p) => <SelectItem key={p.id} value={p.id}>{p.nome}</SelectItem>)}</SelectContent>
                </Select>
              )}
              {!perfis.isLoading && !remetentes.length && !aviso && <p className="text-xs text-destructive">Você não faz parte de nenhum perfil que pode publicar avisos.</p>}
            </div>
            {(!aviso || aviso.tipo === "comum") && (podeConfirmacao || exigeConfirmacao || podeInteracao || permiteInteracao) && (
              <div className="grid gap-3 sm:grid-cols-2">
                {(podeConfirmacao || exigeConfirmacao) && (
                  <label className="flex items-center gap-3 rounded-md border p-3 text-sm">
                    <Checkbox checked={exigeConfirmacao} disabled={publicado || !podeConfirmacao} onCheckedChange={(v) => setExigeConfirmacao(v === true)} />
                    <strong>Exigir confirmação de leitura?</strong>
                  </label>
                )}
                {(podeInteracao || permiteInteracao) && (
                  <label className="flex items-center gap-3 rounded-md border p-3 text-sm">
                    <Checkbox checked={permiteInteracao} disabled={!podeInteracao} onCheckedChange={(v) => setPermiteInteracao(v === true)} />
                    <strong>Permitir interação?</strong>
                  </label>
                )}
                {(podeConfirmacao || importante) && (
                  <label className={`flex items-center gap-3 rounded-md border p-3 text-sm ${(podeInteracao || permiteInteracao) ? "sm:col-span-2" : ""}`}>
                    <Checkbox checked={importante} disabled={publicado || !podeConfirmacao} onCheckedChange={(v) => setImportante(v === true)} />
                    <strong>Aviso importante?</strong>
                  </label>
                )}
              </div>
            )}
            {aviso?.tipo === "insider" && <p className="rounded-md bg-muted p-3 text-sm">Edição do <strong>Cronos Insider</strong>. Corrigir o texto atualiza a mesma edição no carrossel.</p>}
            <div className="grid gap-2">
              <div className="flex justify-between"><Label htmlFor="aviso-titulo">Título</Label><span className="text-xs text-muted-foreground">{titulo.length}/{TITULO_MAX}</span></div>
              <Input id="aviso-titulo" value={titulo} maxLength={TITULO_MAX} onChange={(e) => setTitulo(e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label>Mensagem</Label>
              <EditorTexto initial={mensagem} onChange={setMensagem} permitirGif permitirMencao />
            </div>
            {!publicado && (
              <div className="grid gap-2">
                <Label>Publicação</Label>
                <RadioGroup value={quando} onValueChange={(v) => setQuando(v as "agora" | "agendar")} className="flex gap-6">
                  <label className="flex items-center gap-2 text-sm"><RadioGroupItem value="agora" />Publicar agora</label>
                  <label className="flex items-center gap-2 text-sm"><RadioGroupItem value="agendar" />Agendar</label>
                </RadioGroup>
                {quando === "agendar" && <Input type="datetime-local" value={agendarEm} onChange={(e) => setAgendarEm(e.target.value)} aria-label="Data e hora da publicação" />}
              </div>
            )}
            <div className="grid gap-2">
              <Label htmlFor="aviso-expira">Expira em (opcional, horário de Brasília)</Label>
              <Input id="aviso-expira" type="datetime-local" value={expiraEm} onChange={(e) => setExpiraEm(e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label>Para</Label>
              {destinoBloqueado && destino === "selecionados" ? (
                <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">Destinatários fixos após a publicação: {rotuloDestino}</p>
              ) : (
                <>
                  <RadioGroup value={destino} disabled={destinoBloqueado} onValueChange={(v) => setDestino(v as "todos" | "selecionados")} className="grid gap-2 sm:grid-cols-2">
                    <label className="flex items-center gap-2 text-sm"><RadioGroupItem value="todos" />Todos os profissionais ativos</label>
                    <label className="flex items-center gap-2 text-sm"><RadioGroupItem value="selecionados" />Selecionar pessoas ou departamentos</label>
                  </RadioGroup>
                  {destino === "selecionados" && (
                    <div className="grid gap-2 rounded-md border p-3">
                      <Input
                        aria-label="Buscar pessoa ou departamento"
                        placeholder="Buscar pessoa ou departamento"
                        value={buscaDestinatario}
                        onChange={(e) => setBuscaDestinatario(e.target.value)}
                        disabled={destinoBloqueado}
                      />
                      {catalogo.isError ? (
                        <p role="alert" className="text-sm text-destructive">{catalogo.error.message}</p>
                      ) : catalogo.isLoading ? (
                        <p className="text-sm text-muted-foreground">Carregando destinatários...</p>
                      ) : (
                        <div className="grid max-h-44 gap-2 overflow-y-auto">
                          {(catalogo.data ?? []).map((d) => {
                            const marcado = selecionados.some((s) => s.tipo === d.tipo && s.id === d.id);
                            return (
                              <label key={`${d.tipo}:${d.id}`} className="flex items-start gap-2 text-sm">
                                <Checkbox
                                  className="mt-0.5 shrink-0"
                                  checked={marcado}
                                  disabled={destinoBloqueado}
                                  onCheckedChange={(v) => alternarDestinatario(d, v === true)}
                                />
                                {d.tipo === "pessoa" ? <User className="mt-0.5 size-3.5 shrink-0 text-accent" /> : <Building2 className="mt-0.5 size-3.5 shrink-0 text-accent" />}
                                <span className="min-w-0 break-words">{d.nome}</span>
                                {d.tipo === "departamento" && <span className="ml-auto shrink-0 text-xs text-muted-foreground">Departamento</span>}
                              </label>
                            );
                          })}
                          {!catalogo.data?.length && <p className="text-sm text-muted-foreground">Nenhuma pessoa ou departamento encontrado.</p>}
                        </div>
                      )}
                      <p className="text-xs text-muted-foreground">{selecionados.length} destinatário(s) selecionado(s)</p>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
        <DialogFooter className="gap-2 sm:justify-between">
          <Button type="button" variant="outline" onClick={() => setPreview((v) => !v)}>
            {preview ? <><Pencil />Voltar a editar</> : <><Eye />Pré-visualizar</>}
          </Button>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button type="button" disabled={salvar.isPending || !perfilId || !titulo.trim() || destinoInvalido || (!publicado && destino === "selecionados" && catalogo.isLoading)} onClick={() => salvar.mutate()}>
              {salvar.isPending ? "Salvando..." : aviso ? "Salvar" : quando === "agora" ? "Publicar" : "Agendar"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
