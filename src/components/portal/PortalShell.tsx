import { useMinhaFoto } from "@/hooks/use-minha-foto";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { Children, useState } from "react";
import { Award, BarChart3, CalendarDays, ChevronDown, Clock, ListChecks, MessageSquareHeart, Building2, ClipboardList, FolderOpen, PartyPopper, ChevronLeft, ChevronRight, Gift, GraduationCap, Home, LogOut, Megaphone, Menu, MonitorUp, Search, Settings, Tag, UserRound, X } from "lucide-react";
import { TourBoasVindas } from "@/components/portal/TourBoasVindas";
import { AvisosBell } from "@/components/avisos/AvisosBell";
import { BuscaColegas } from "@/components/portal/BuscaColegas";
import { Felizometro } from "@/components/portal/Felizometro";
import { acessoFelizometro } from "@/lib/felizometro-client";
import { useAvisosAoVivo, useNaoLidos } from "@/hooks/useAvisos";
import { useAlertaPendenciasLogin, useTotalPendencias } from "@/hooks/usePendencias";
import { useQuestionariosPendentes } from "@/hooks/useQuestionarios";
import { usePendenciasTreinamento } from "@/hooks/useTreinamentosColaborador";
import { useAcessoTreinamentos, usePerfilTreinamento } from "@/hooks/useTreinamentosPerfil";
import { rotaDeMenuTreinamentos, secoesOcultas, tituloTreinamentos } from "@/lib/treinamentos-navegacao";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCurrentUser, useMeuDepartamento, useSignOut } from "@/hooks/useAuth";
import { ajustarMenuPonto, filtrarNav, HASH_PONTO_EQUIPE, principalNav, visibleModules, type PortalModule, type PortalNavGroup } from "@/lib/portal-modules";
import { acessoSaldosFeriasQuery } from "@/lib/ferias-solicitacoes-query";
import { cargoLiderancaPontoQuery } from "@/lib/ponto-consulta-query";
import { deveCarregarEscopoPontoLiderados } from "@/lib/ponto-proprio-acesso";
import { useQuery } from "@tanstack/react-query";
import { Kanban, Package } from "lucide-react";
import { acessoTickets } from "@/lib/tickets.functions";
import { acessoInventario } from "@/lib/inventario.functions";
import { useOffice } from "@/components/clube/OfficeContext";
import logo from "@/assets/cronos-full-logo.png.asset.json";

function ContadorNav({ valor }: { valor: number }) {
  if (valor <= 0) return null;
  return <span className="portal-count-badge portal-nav-badge">{valor > 99 ? "99+" : valor}</span>;
}

const moduleIcons: Record<PortalModule["to"], LucideIcon> = {
  "/avisos": Megaphone,
  "/ferias": CalendarDays,
  "/mural": PartyPopper,
  "/beneficios": Gift,
  "/parceiros": Tag,
  "/recompensas": Award,
  "/treinamentos/meus": GraduationCap,
  "/treinamentos/gerenciar": GraduationCap,
  "/treinamentos/gestao": GraduationCap,
  "/treinamentos/como-funciona": GraduationCap,
  "/formularios": ClipboardList,
  "/formularios-internos": ClipboardList,
  "/documentos": FolderOpen,
  "/feedback": MessageSquareHeart,
  "/feedback-gestor": MessageSquareHeart,
  "/pendencias": ListChecks,
  "/inventario-brindes": Package,
  "/tickets": Kanban,
  "/organograma": FolderOpen,
  "/calendario-2027": CalendarDays,
  "/acessos-e-sistemas": MonitorUp,
  "/solicitar-ferias": CalendarDays,
  "/saldos-ferias": CalendarDays,
  "/solicitar-ausencia": CalendarDays,
  "/ponto": Clock,
  "/relatorios-acessos": BarChart3,
  "/relatorios-humor": MessageSquareHeart,
};

const groupIcons: Record<PortalNavGroup, LucideIcon> = { beneficios: Gift, feedbacks: MessageSquareHeart, avisos: Megaphone, formularios: ClipboardList, documentos: FolderOpen, relatorios: BarChart3, treinamentos: GraduationCap, feriasAusencias: CalendarDays };

type NavTarget = "/" | PortalModule["to"] | "/admin" | "/admin/usuarios";

function matchesPath(pathname: string, to: string) {
  return pathname === to || pathname.startsWith(`${to}/`);
}

function SidebarBranch({
  label,
  icon: Icon,
  parentTo,
  sectionActive,
  parentActive,
  open,
  onOpenChange,
  iconOnly,
  buscaAtiva,
  onNavigate,
  badge,
  children,
}: {
  label: string;
  icon: LucideIcon;
  parentTo: NavTarget;
  sectionActive: boolean;
  parentActive: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  iconOnly: boolean;
  buscaAtiva?: boolean;
  onNavigate: () => void;
  badge?: number;
  children: ReactNode;
}) {
  if (iconOnly) {
    return (
      <Button asChild variant="ghost" className={`portal-nav-item ${sectionActive ? "is-active" : ""}`}>
        <Link to={parentTo} title={label} onClick={onNavigate}>
          <Icon />
          <ContadorNav valor={badge ?? 0} />
      </Link>
    </Button>
  );
  }
  if (buscaAtiva) {
    return (
      <div className="portal-nav-group is-open">
        <Button asChild variant="ghost" className={`portal-nav-item ${sectionActive ? "is-active" : ""}`}>
          <Link to={parentTo} title={label} onClick={onNavigate}>
            <Icon />
            <span className="sidebar-label">{label}</span>
            <ContadorNav valor={badge ?? 0} />
          </Link>
        </Button>
        {Children.count(children) > 0 && (
          <div className="portal-submenu">
            <div className="portal-submenu-inner">
              <div className="portal-submenu-content">{children}</div>
            </div>
          </div>
        )}
      </div>
    );
  }
  const rowActive = parentActive;
  return (
    <div className={`portal-nav-group ${open ? "is-open" : ""}`}>
      <button
        type="button"
        className={`portal-nav-item portal-nav-parent ${rowActive ? "is-active" : ""} ${sectionActive && !rowActive ? "is-current" : ""}`}
        aria-expanded={open}
        onClick={() => onOpenChange(!open)}
      >
        <Icon />
        <span className="sidebar-label">{label}</span>
        <ContadorNav valor={badge ?? 0} />
        <ChevronRight className="portal-nav-chevron-icon" aria-hidden="true" />
      </button>
      <div className="portal-submenu" inert={!open} aria-hidden={!open}>
        <div className="portal-submenu-inner">
          <div className="portal-submenu-content">{children}</div>
        </div>
      </div>
    </div>
  );
}

function BuscaMenu({ valor, onChange, onConfirmar }: { valor: string; onChange: (valor: string) => void; onConfirmar: () => void }) {
  return (
    <div className="portal-menu-busca" role="search">
      <Search aria-hidden="true" />
      <input
        type="text"
        value={valor}
        placeholder="Buscar"
        aria-label="Buscar no menu"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="search"
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            onChange("");
            event.currentTarget.blur();
          }
          if (event.key === "Enter") {
            event.preventDefault();
            onConfirmar();
          }
        }}
      />
      {valor && (
        <button type="button" className="portal-menu-busca-limpar" onClick={() => onChange("")} aria-label="Limpar busca">
          <X />
        </button>
      )}
    </div>
  );
}

export function PortalShell({ children }: { children: ReactNode }) {
  const foto = useMinhaFoto();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openMenus, setOpenMenus] = useState<Record<PortalNavGroup | "admin", boolean>>({ beneficios: false, feedbacks: false, avisos: false, formularios: false, documentos: false, relatorios: false, treinamentos: false, feriasAusencias: false, admin: false });
  const [buscaMenu, setBuscaMenu] = useState("");
  const me = useCurrentUser();
  const departamento = useMeuDepartamento(me.data?.id).data ?? null;
  const navigate = useNavigate();
  const signOut = useSignOut();
  const naoLidos = useNaoLidos().data ?? 0;
  const pesquisasPendentes = useQuestionariosPendentes(me.data?.id).data ?? 0;
  const { total: totalPendencias, pronto: pendenciasProntas } = useTotalPendencias(me.data?.id);
  useAlertaPendenciasLogin(me.data?.id, totalPendencias, pendenciasProntas);
  useAvisosAoVivo(me.data?.id, naoLidos);
  const { office } = useOffice();
  const { pathname: pathnameReal, hash } = useLocation();
  // As telas de ação (confirmar presença, vídeo aula, avaliação) ficam sob "Meus treinamentos" no menu.
  const pathname = rotaDeMenuTreinamentos(pathnameReal);
  const acessoTreinamentos = useAcessoTreinamentos(me.data?.id).data === true;
  const usuarioTreinamentos = acessoTreinamentos ? me.data?.id : undefined;
  const perfilTreinamento = usePerfilTreinamento(usuarioTreinamentos).data;
  const pendenciasTreinamento = usePendenciasTreinamento(usuarioTreinamentos);
  const roles = me.data?.roles ?? [];
  const inventario = useQuery({ queryKey: ["inventario-acesso", me.data?.id], queryFn: () => acessoInventario(), enabled: !!me.data?.id, staleTime: 5 * 60_000 });
  const tickets = useQuery({ queryKey: ["tickets-acesso", me.data?.id], queryFn: () => acessoTickets(), enabled: !!me.data?.id, staleTime: 5 * 60_000 });
  const humor = useQuery({ queryKey: ["felizometro-acesso", me.data?.id], queryFn: acessoFelizometro, enabled: !!me.data?.id, staleTime: 5 * 60_000 });
  const saldosFerias = useQuery({ ...acessoSaldosFeriasQuery, queryKey: [...acessoSaldosFeriasQuery.queryKey, me.data?.id ?? ""], enabled: !!me.data?.id });
  const ocultar: PortalModule["to"][] = inventario.data?.permitido ? [] : ["/inventario-brindes"];
  if (!tickets.data?.permitido) ocultar.push("/tickets");
  if (!saldosFerias.data?.liderados && !saldosFerias.data?.empresa && !saldosFerias.data?.acompanhamento) ocultar.push("/saldos-ferias");
  if (!me.data?.can("acessos.relatorios")) ocultar.push("/relatorios-acessos");
  if (!humor.data) ocultar.push("/relatorios-humor");
  ocultar.push(...secoesOcultas(perfilTreinamento));
  if (!acessoTreinamentos) ocultar.push("/treinamentos/meus", "/treinamentos/gerenciar", "/treinamentos/gestao", "/treinamentos/como-funciona");
  const cargoLideranca = useQuery(cargoLiderancaPontoQuery(me.data?.id));
  const mostrarMenuPonto = deveCarregarEscopoPontoLiderados(
    !!me.data?.can("ponto.liderados"),
    cargoLideranca.data === true,
  );
  const modules = visibleModules(roles, ocultar);
  const entries = ajustarMenuPonto(principalNav(roles, ocultar), mostrarMenuPonto);
  const relatorios = entries.find(entry => entry.type === "group" && entry.id === "relatorios");
  const iconOnly = collapsed && !mobileOpen;
  const termoBusca = iconOnly ? "" : buscaMenu;
  const buscando = termoBusca.trim().length > 0;
  const menuPrincipal = filtrarNav(entries.filter((entry) => entry.type !== "group" || entry.id !== "relatorios"), termoBusca);
  const relatoriosGrupo = relatorios?.type === "group" ? relatorios : undefined;
  const relatoriosVisivel = relatoriosGrupo ? filtrarNav([relatoriosGrupo], termoBusca)[0] : undefined;
  const adminBase = me.data?.isAdmin
    ? [{
        type: "group" as const,
        label: "Administração",
        children: [
          ...(me.data.can("admin.usuarios") ? [{ to: "/admin/usuarios" as const, label: "Usuários e acessos" }] : []),
          ...(me.data.can("admin.perfis") ? [{ to: "/admin/perfis" as const, label: "Perfis" }] : []),
        ],
      }]
    : [];
  const adminVisivel = filtrarNav(adminBase, termoBusca)[0];
  const semResultado = buscando && menuPrincipal.length === 0 && !relatoriosVisivel && !adminVisivel;
  const closeMobile = () => {
    setMobileOpen(false);
    setBuscaMenu("");
  };
  const confirmarBusca = () => {
    if (!buscando) return;
    const principal = menuPrincipal[0];
    const filho = principal?.type === "group" ? principal.children[0] : undefined;
    const alvo =
      principal?.type === "link" ? principal.to
      : filho?.to
      ?? relatoriosVisivel?.children[0]?.to
      ?? adminVisivel?.children[0]?.to
      ?? (adminVisivel ? "/admin" as const : undefined);
    if (!alvo) return;
    void navigate(filho?.hash ? { to: alvo, hash: filho.hash } : { to: alvo });
    setBuscaMenu("");
    setMobileOpen(false);
  };
  const activeModule = modules.find((mod) => matchesPath(pathname, mod.to));
  const title =
    tituloTreinamentos(pathnameReal)
    ?? (pathname === "/perfil" || pathname.startsWith("/perfil/")
      ? "Meu perfil"
      : pathname === "/admin/usuarios" || pathname.startsWith("/admin/usuarios/")
        ? "Usuários e acessos"
        : pathname.startsWith("/admin")
          ? "Administração"
          : (activeModule?.label ?? "Início"));

  const name = me.data?.fullName || "Profissional";
  const initials = name.split(" ").filter(Boolean).slice(0, 2).map(n => n[0]).join("");
  return (
    <div className={`portal-shell ${collapsed ? "is-collapsed" : ""}`}>
      {mobileOpen && <div className="portal-scrim" onClick={() => setMobileOpen(false)} aria-hidden="true" />}
      <aside className={`portal-sidebar ${mobileOpen ? "is-open" : ""}`} aria-label="Navegação principal">
        <Link to="/" className="portal-brand" aria-label="Portal do Profissional Cronos" onClick={closeMobile}>
          <img src={logo.url} alt="Cronos Logistics" className="portal-logo" />
          <span className="sidebar-label">Portal do<br /><strong>Profissional</strong></span>
        </Link>
        <Button className="sidebar-mobile-close" variant="ghost" size="icon" onClick={() => setMobileOpen(false)} aria-label="Fechar menu"><X /></Button>
        <BuscaMenu valor={buscaMenu} onChange={setBuscaMenu} onConfirmar={confirmarBusca} />
        {semResultado ? <p className="portal-menu-vazio" role="status">Nenhum menu encontrado</p> : <>
        {menuPrincipal.length > 0 && <div className="portal-nav-heading sidebar-label">PRINCIPAL</div>}
        <nav className="portal-nav">
          {menuPrincipal.map((entry) => {
            if (entry.type === "link") {
              const Icon = entry.to === "/" ? Home : moduleIcons[entry.to];
              const active = entry.to === "/" ? pathname === "/" : matchesPath(pathname, entry.to);
              return (
                <Button asChild variant="ghost" key={entry.to} className={`portal-nav-item ${active ? "is-active" : ""}`}>
                  <Link to={entry.to} title={entry.label} onClick={closeMobile}>
                    <Icon />
                    <span className="sidebar-label">{entry.label}</span>
                    {entry.to === "/avisos" && <ContadorNav valor={naoLidos} />}
                    {entry.to === "/pendencias" && <ContadorNav valor={totalPendencias} />}
                    {entry.to === "/formularios-internos" && <ContadorNav valor={pesquisasPendentes} />}
                  </Link>
                </Button>
              );
            }
            const parent = entry.children[0];
            if (!parent) return null;
            const activeChild = entry.children.find((child) => matchesPath(pathname, child.to));
            return (
              <SidebarBranch
                key={entry.id}
                label={entry.label}
                icon={groupIcons[entry.id]}
                parentTo={parent.to}
                sectionActive={Boolean(activeChild)}
                parentActive={false}
                open={openMenus[entry.id]}
                onOpenChange={(open) => setOpenMenus((state) => ({ ...state, [entry.id]: open }))}
                iconOnly={iconOnly}
                buscaAtiva={buscando}
                onNavigate={closeMobile}
                badge={
                  !buscando && (iconOnly || !openMenus[entry.id])
                    ? entry.id === "formularios" ? pesquisasPendentes : entry.id === "treinamentos" ? pendenciasTreinamento : 0
                    : 0
                }
              >
                {entry.children.map((child) => {
                  const ativo = child.to === "/ponto"
                    ? pathname === "/ponto" && (child.hash === HASH_PONTO_EQUIPE
                      ? hash === HASH_PONTO_EQUIPE || hash === `#${HASH_PONTO_EQUIPE}`
                      : hash !== HASH_PONTO_EQUIPE && hash !== `#${HASH_PONTO_EQUIPE}`)
                    : matchesPath(pathname, child.to);
                  return (
                  <Link
                    key={`${child.to}-${child.hash ?? child.label}`}
                    to={child.to}
                    {...(child.hash ? { hash: child.hash } : {})}
                    className={`portal-subnav ${ativo ? "is-active" : ""}`}
                    aria-current={ativo ? "page" : undefined}
                    onClick={closeMobile}
                  >
                    <span className="min-w-0">{child.label}</span>
                    {child.to === "/avisos" && <ContadorNav valor={naoLidos} />}
                    {child.to === "/formularios-internos" && <ContadorNav valor={pesquisasPendentes} />}
                    {child.to === "/treinamentos/meus" && <ContadorNav valor={pendenciasTreinamento} />}
                  </Link>
                  );
                })}
              </SidebarBranch>
            );
          })}
        </nav>
        {(relatoriosVisivel || adminVisivel) && <div className="portal-admin-nav">
          <div className="portal-nav-heading sidebar-label">GESTÃO</div>
          {relatoriosVisivel?.children[0] && <SidebarBranch label="Relatórios" icon={BarChart3} parentTo={relatoriosVisivel.children[0].to} sectionActive={relatoriosVisivel.children.some(child => matchesPath(pathname, child.to))} parentActive={false} open={openMenus.relatorios} onOpenChange={open => setOpenMenus(state => ({ ...state, relatorios: open }))} iconOnly={iconOnly} buscaAtiva={buscando} onNavigate={closeMobile}>
            {relatoriosVisivel.children.map(child => <Link key={child.to} to={child.to} className={`portal-subnav ${matchesPath(pathname, child.to) ? "is-active" : ""}`} aria-current={matchesPath(pathname, child.to) ? "page" : undefined} onClick={closeMobile}>{child.label}</Link>)}
          </SidebarBranch>}
          {adminVisivel && (
            <SidebarBranch
              label="Administração"
              icon={Settings}
              parentTo="/admin"
              sectionActive={matchesPath(pathname, "/admin")}
              parentActive={matchesPath(pathname, "/admin") && !matchesPath(pathname, "/admin/usuarios") && !matchesPath(pathname, "/admin/perfis")}
              open={openMenus.admin}
              onOpenChange={(next) => {
                setOpenMenus((state) => ({ ...state, admin: next }));
                if (next && !matchesPath(pathname, "/admin")) {
                  void navigate({ to: "/admin" });
                  closeMobile();
                }
              }}
              iconOnly={iconOnly}
              buscaAtiva={buscando}
              onNavigate={closeMobile}
            >
              {adminVisivel.children.some((child) => child.to === "/admin/usuarios") && <Link
                to="/admin/usuarios"
                className={`portal-subnav ${matchesPath(pathname, "/admin/usuarios") ? "is-active" : ""}`}
                aria-current={matchesPath(pathname, "/admin/usuarios") ? "page" : undefined}
                onClick={closeMobile}
              >
                Usuários e acessos
              </Link>}
              {adminVisivel.children.some((child) => child.to === "/admin/perfis") && <Link
                to="/admin/perfis"
                className={`portal-subnav ${matchesPath(pathname, "/admin/perfis") ? "is-active" : ""}`}
                aria-current={matchesPath(pathname, "/admin/perfis") ? "page" : undefined}
                onClick={closeMobile}
              >
                Perfis
              </Link>}
            </SidebarBranch>
          )}
        </div>}
        </>}
        <div className="portal-sidebar-bottom">
          <Button variant="ghost" className="portal-collapse" onClick={() => setCollapsed(v => !v)} title={collapsed ? "Expandir menu" : "Recolher menu"} aria-label={collapsed ? "Expandir menu" : "Recolher menu"}>{collapsed ? <ChevronRight /> : <ChevronLeft />}<span className="sidebar-label">Recolher menu</span></Button>
        </div>
      </aside>
      <div className="portal-workspace">
        <header className="portal-topbar">
          <div className="flex min-w-0 items-center gap-3"><Button variant="ghost" size="icon" className="portal-mobile-toggle" onClick={() => setMobileOpen(true)} aria-label="Abrir menu"><Menu /></Button><span className="text-sm text-muted-foreground">{title}</span></div>
          <div className="flex min-w-0 items-center gap-4">
            <span className="hidden items-center gap-2 text-sm text-muted-foreground sm:flex"><Building2 className="size-4" /><span>{office?.name || "Escritório não identificado"}</span></span>
            <BuscaColegas />
            <AvisosBell naoLidos={naoLidos} />
            <Felizometro userId={me.data?.id} inicio={pathname === "/"}>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="portal-user max-w-64 rounded-md px-1 py-0.5 text-left outline-offset-2 hover:bg-muted/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
                  aria-label={`Conta de ${name}`}
                >
                  <span className="portal-avatar overflow-hidden">{foto ? <img src={foto} alt="" className="size-full object-cover" /> : initials}</span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold">{name}</p>
                    <p className="max-w-48 truncate text-xs text-muted-foreground" title={departamento ?? me.data?.email}>{departamento ?? me.data?.email}</p>
                  </div>
                  <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-44">
                <DropdownMenuItem asChild>
                  <Link to="/perfil" onClick={closeMobile}>
                    <UserRound />
                    Perfil
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={() => {
                    closeMobile();
                    void signOut();
                  }}
                >
                  <LogOut />
                  Sair
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            </Felizometro>
          </div>
        </header>
        <div className="portal-canvas">
          {me.isError && <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 border border-destructive p-4 text-sm text-destructive">
            <span>{me.error.message}</span><Button variant="outline" size="sm" onClick={() => void me.refetch()}>Tentar novamente</Button>
          </div>}
          {children}
        </div>
        <TourBoasVindas userId={me.data?.id} />
      </div>
    </div>
  );
}