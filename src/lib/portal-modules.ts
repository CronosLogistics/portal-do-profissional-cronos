/**
 * Módulos do Portal do Profissional exibidos na navegação principal.
 * Para incluir um novo módulo: crie a rota em src/routes/_authenticated/
 * e adicione uma linha aqui. Login, menu e permissões são reaproveitados.
 */
export type PortalRole = "admin" | "rh" | "funcionario";

export type PortalNavGroup = "beneficios" | "feedbacks" | "avisos" | "formularios" | "documentos" | "relatorios" | "treinamentos" | "feriasAusencias";

export type PortalModule = {
  to: "/avisos" | "/ferias" | "/mural" | "/beneficios" | "/parceiros" | "/recompensas" | "/treinamentos/meus" | "/treinamentos/gerenciar" | "/treinamentos/gestao" | "/treinamentos/como-funciona" | "/formularios" | "/formularios-internos" | "/documentos" | "/feedback" | "/feedback-gestor" | "/pendencias" | "/inventario-brindes" | "/tickets" | "/organograma" | "/calendario-2027" | "/acessos-e-sistemas" | "/solicitar-ferias" | "/saldos-ferias" | "/solicitar-ausencia" | "/ponto" | "/relatorios-acessos" | "/relatorios-humor";
  label: string;
  /** Texto do item quando o módulo aparece como submenu. */
  menuLabel?: string;
  /** Agrupa o módulo sob um menu principal da barra lateral. */
  group?: PortalNavGroup;
  /** Perfis que veem o módulo. Vazio = todos os usuários autenticados. */
  roles?: PortalRole[];
};

export const PORTAL_NAV_GROUPS: Record<PortalNavGroup, { label: string }> = {
  avisos: { label: "Avisos" },
  beneficios: { label: "Benefícios" },
  feedbacks: { label: "Feedbacks" },
  formularios: { label: "Formulários" },
  documentos: { label: "Documentos Cronos" },
  relatorios: { label: "Relatórios" },
  treinamentos: { label: "Treinamentos" },
  feriasAusencias: { label: "Férias e Ausências" },
};

export const PORTAL_MODULES: PortalModule[] = [
  { to: "/avisos", label: "Avisos", group: "avisos" },
  { to: "/ferias", label: "Férias Programadas", group: "avisos" },
  { to: "/pendencias", label: "Pendências" },
  { to: "/solicitar-ferias", label: "Solicitar Férias", group: "feriasAusencias" },
  { to: "/saldos-ferias", label: "Saldos de férias", group: "feriasAusencias" },
  { to: "/solicitar-ausencia", label: "Solicitar Ausência", group: "feriasAusencias" },
  { to: "/ponto", label: "Consulta de Ponto", menuLabel: "Ponto", group: "feriasAusencias" },
  { to: "/mural", label: "Conexões e Celebrações" },
  { to: "/beneficios", label: "Benefícios", group: "beneficios" },
  { to: "/parceiros", label: "Parceiros e descontos", menuLabel: "Parceiros", group: "beneficios" },
  { to: "/recompensas", label: "Programas de Recompensas" },
  // Seções do módulo Treinamentos (a visibilidade por perfil vem de treinamentos-navegacao.ts via `ocultar`).
  { to: "/treinamentos/meus", label: "Meus treinamentos", group: "treinamentos" },
  { to: "/treinamentos/gerenciar", label: "Gerenciar treinamentos", group: "treinamentos" },
  { to: "/treinamentos/gestao", label: "Gestão de Pessoas", group: "treinamentos" },
  { to: "/treinamentos/como-funciona", label: "Como funciona", group: "treinamentos" },
  { to: "/formularios-internos", label: "Pesquisas", group: "formularios" },
  { to: "/formularios", label: "Central de Formulários Internos", group: "formularios" },
  { to: "/acessos-e-sistemas", label: "Acessos e Sistemas", group: "documentos" },
  { to: "/documentos", label: "Documentos Cronos", menuLabel: "Documentos", group: "documentos" },
  { to: "/organograma", label: "DR-02-02: Organograma", group: "documentos" },
  { to: "/calendario-2027", label: "Calendário 2027", group: "documentos" },
  { to: "/inventario-brindes", label: "Inventário de Brindes (Comercial)", menuLabel: "Inventário de Brindes" },
  { to: "/tickets", label: "Tickets (Kanban)", menuLabel: "Tickets" },
  { to: "/feedback", label: "Elogios", menuLabel: "Elogios", group: "feedbacks" },
  { to: "/feedback-gestor", label: "Feedback do gestor", group: "feedbacks" },
  { to: "/relatorios-acessos", label: "Relatórios de acesso", menuLabel: "Acessos ao Portal", group: "relatorios" },
  { to: "/relatorios-humor", label: "Felizômetro (Pulso Semanal)", menuLabel: "Felizômetro", group: "relatorios" },
];

export type PrincipalNavLink = {
  type: "link";
  to: "/" | PortalModule["to"];
  label: string;
};

export type PrincipalNavChild = {
  to: PortalModule["to"];
  label: string;
  /** Nome do menu e nome completo da página, para a busca da barra lateral. */
  busca: string;
  hash?: string;
};

export const HASH_PONTO_EQUIPE = "ponto-equipe";

export function ajustarMenuPonto(
  entries: PrincipalNavEntry[],
  mostrarMenuPonto: boolean,
): PrincipalNavEntry[] {
  return entries.flatMap((entry) => {
    if (entry.type !== "group" || entry.id !== "feriasAusencias") return [entry];
    const children = entry.children.flatMap((child) => {
      if (child.to !== "/ponto") return [child];
      if (!mostrarMenuPonto) return [];
      return [
        { ...child, label: "Meu ponto", busca: "Meu ponto Ponto" },
        {
          ...child,
          label: "Ponto da equipe",
          busca: "Ponto da equipe Ponto",
          hash: HASH_PONTO_EQUIPE,
        },
      ];
    });
    return children.length ? [{ ...entry, children }] : [];
  });
}

export type PrincipalNavGroup = {
  type: "group";
  id: PortalNavGroup;
  label: string;
  children: PrincipalNavChild[];
};

export type PrincipalNavEntry = PrincipalNavLink | PrincipalNavGroup;

export function visibleModules(roles: PortalRole[], ocultar: PortalModule["to"][] = []) {
  return PORTAL_MODULES.filter((m) => !ocultar.includes(m.to) && (!m.roles?.length || m.roles.some((r) => roles.includes(r))));
}

/** Menu principal: Início e os módulos visíveis, com grupos (Avisos, Benefícios, Formulários, Feedbacks) nos submenus. */
export function principalNav(roles: PortalRole[], ocultar: PortalModule["to"][] = []): PrincipalNavEntry[] {
  const entries: PrincipalNavEntry[] = [{ type: "link", to: "/", label: "Início" }];
  for (const mod of visibleModules(roles, ocultar)) {
    if (!mod.group) {
      entries.push({ type: "link", to: mod.to, label: mod.label });
      continue;
    }
    const nomes = [mod.label, mod.menuLabel].filter((parte): parte is string => Boolean(parte));
    const child = {
      to: mod.to,
      label: mod.menuLabel ?? mod.label,
      busca: [...new Set(nomes)].join(" "),
    };
    const group = entries.find(
      (entry): entry is PrincipalNavGroup => entry.type === "group" && entry.id === mod.group,
    );
    if (group) group.children.push(child);
    else {
      entries.push({
        type: "group",
        id: mod.group,
        label: PORTAL_NAV_GROUPS[mod.group].label,
        children: [child],
      });
    }
  }
  return entries;
}

type EntradaBuscaMenu = {
  type: "link" | "group";
  label: string;
  children?: readonly { label: string; busca?: string }[];
};

function normalizarBuscaMenu(texto: string) {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

/** Filtra menus e submenus pelo texto digitado, ignorando acentos. Grupo encontrado pelo nome mantém os submenus. */
export function filtrarNav<T extends EntradaBuscaMenu>(entries: readonly T[], termo: string): T[] {
  const q = normalizarBuscaMenu(termo);
  if (!q) return [...entries];
  const saida: T[] = [];
  for (const entry of entries) {
    if (entry.type === "link") {
      if (normalizarBuscaMenu(entry.label).includes(q)) saida.push(entry);
      continue;
    }
    if (normalizarBuscaMenu(entry.label).includes(q)) {
      saida.push(entry);
      continue;
    }
    const children = (entry.children ?? []).filter((child) => normalizarBuscaMenu(child.busca ?? child.label).includes(q));
    if (children.length) saida.push({ ...entry, children } as T);
  }
  return saida;
}
