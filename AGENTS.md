<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history - force pushing, or rebasing/amending/squashing commits
> that are already pushed - as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture rules
- Training podium eligibility and ordering are pure tested rules applied server-side against corporate titles and SharePoint department assignments before choosing three active professionals. Why: leadership exclusions must hold independently of permission flags.
- Local development without privileged database credentials skips login writes and department synchronization, retaining authenticated active-profile checks and RLS reads; hosted execution still requires credentials. Why: Cursor can consult existing data without weakening permissions or fabricating audit records.
- Profile manager selection is shared in a pure tested rule applied server-side using the viewed professional's department memberships, independently of priority permissions. Why: own and colleague profiles must resolve the same corporate manager.
- Profile competencies persist in an owner-scoped table through authenticated server functions; corporate identity fields remain separate. Why: reloads preserve personal edits without permitting edits to other users or Microsoft data.
- Profile privacy toggles persist in owner-scoped `perfil_privacidade` via authenticated server functions; colleague profile assembly applies the saved flags before returning birthday and praise. Why: refresh keeps preferences and colleagues never receive hidden fields.
- Questionnaire choice limits share one browser-safe constant across editing, import and validation, mirrored in database RPCs. Why: saved forms and submitted answers must accept the same bounds.
- Subdirectories have their own `AGENTS.md` (e.g. `src/lib/`); read it before changing files there.
- Browser IDs use `criarIdCliente` (UUID secure-random fallback). Why: browsers lacking `crypto.randomUUID`.
- Portal pages live under `src/routes/_authenticated/`; only `/auth` and `/definir-senha` are public. Why: internal access.
- Main menu modules are declared once in `src/lib/portal-modules.ts`; add a route + one entry there to add a module. Why: new modules without rebuilding navigation or auth.
- Shared vacation consultation uses a dedicated authenticated server function and projected SharePoint scheduling fields, returning only active collaborators' absence data. Why: all professionals can consult absences without receiving unrelated HR records or integration credentials.
- Access uses SharePoint-managed department/level profiles in `perfis` + `perfil_permissoes` + `usuario_perfis`; `usuario_tem_permissao` excludes legacy manual profiles after sync activation, preserving system Administrador. Server-only atomic sync joins corporate person lookups, and DB triggers lock automatic profiles. Why: department permissions are authoritative without allowing browser privilege escalation.
- User administration (invite, edit, activate/deactivate) runs only in `src/lib/users.functions.ts` server functions that call `requireAdmin` before using the admin client; deactivation also bans the auth user. Why: no client can grant itself access.
- Administrative permission codes are effective only for active system-Administrator membership and are excluded from department sync and non-system assignments. Why: departmental permissions must never promote employees to system administrators.
- Benefits/partners/rewards/offices/site texts live only in this portal's database (migrated once from the legacy Espaço do Profissional), are read via `requireSupabaseAuth` server functions and edited in the internal /admin forms. Why: single, fully internal source of content.
- Public sign-up is disabled; accounts originate from admin invites or bounded corporate admission sync, never browser input. Password setup/reset remains `/definir-senha`. Why: controlled corporate access.

- Render portal navigation once through PortalShell in the authenticated parent layout; child pages contain only their content. Why: every existing and future module shares scalable navigation without duplicating the shell.
- Login registration runs once per session via `registrarAcesso` (src/lib/access.functions.ts) in the _authenticated gate; profile identity fields come from Microsoft (Graph /me or the verified auth identity), never from browser input. Why: the professionals table must mirror Entra, not user-editable data.
- The _authenticated gate (`src/lib/auth-gate.ts`) verifies `getUser` + active profile once per page load and reuses it until an auth event; `registrarAcesso` runs in the background and then refreshes the current user, with a `pendingComponent` instead of a blank screen. Route guards reuse `currentUserQuery`. The root auth listener reacts only when `eventoTrocaUsuario` reports a real user change, because supabase-js re-emits `SIGNED_IN` on every tab focus and across tabs. Why: every navigation, search-param modal and window switch re-ran network checks or refetched every query.
- Avisos (announcements) rules live in the database: RLS on `avisos`/`avisos_leituras`, the `avisos_antes_gravar` trigger (HTML sanitizing, "editado" mark, locked sender/date after publishing) and RPCs `listar_avisos`, `contar_nao_lidos`, `avisos_enviados`; the UI only calls them via `src/lib/avisos-client.ts`, and realtime/polling/tab-title run once in PortalShell via `useAvisosAoVivo`. Why: rules can't be bypassed from the browser console.
- Mandatory announcement acknowledgment uses a separate RPC-only confirmation table; automatic/bulk reads and first-access exemptions never confirm it, pending notices remain available after expiry, and reports require acknowledgment permission plus sender scope. Why: acknowledgment must be explicit and personnel reports remain private.
- Announcement recipients are all active professionals or synchronized current department IDs; database recipient predicates govern lists, bell, reads and reports, and audiences lock after publication. Why: department delivery must not depend on sender profiles or browser-only filters.
- HomeCarrossel reads current mural, Insider and compilado RPCs; Insider uses `avisos.insider`, immutable tipo and a three-Brazil-day window. All open in AvisoLeitura. Why: one source for slides, bell and reader.
- Mural RLS gates writes and scheduled posts by `pode_gerir_mural` (admins or GP dept) and comment ownership; private images use signed URLs. Both list and slide derive visibility through `mural_post_vigente`, ending on the next month's first weekday. Why: automatic monthly reset without deletion or manual expiration.
- Forms and documents live in `formularios` and `documentos`, readable by active users and writable via their respective `.gerenciar` permissions (RLS). Why: Qualidade manages links without code changes.
- Insider/compilado share avisos_comentarios, avisos_reacoes and interacoes_compilado; mural uses mural_reacoes and listar_mural_com_reacoes. RLS checks active users, accessible parent and own reactions; triggers lock ownership and parent IDs. Why: consistent protected interactions.
- Welcome tour (F1) is `TourBoasVindas`, mounted once in PortalShell; steps are CSS-anchored and dropped when their element isn't visible, it waits while any `[role=dialog]` is open, and the "seen" state is `profiles.tour_visto_em` read/written only via RPCs `tour_pendente`/`marcar_tour_visto`. Why: once per person across devices, and users can't edit other profile fields.
- Monthly Insider uses structured `insider_edicoes`, permission-checked editing and atomic linking to one aviso, a typed reader and private image paths. Generation reads projected SharePoint fields server-side with a monthly lease. Why: preserve drafts and layout without relaxing sanitization or overwriting RH edits.
- Audit log: DB triggers write insert-only `auditoria_logs`; admins read via RPCs. Why: captures every change path, immutable.
- Questionnaire deadlines are nullable Brazil-local dates enforced by database triggers and permission-checked atomic RPCs; expired forms leave pending feeds while management and previous responses remain accessible. Why: editing or stale open forms cannot bypass expiration or erase submissions.

- Access reports: login rows in `historico_acessos` via permission-checked RPCs; `acessos.relatorios` is derived by `pode_ver_relatorios_acesso`, never assigned to profiles. Why: survives department sync.
- Gift inventory access is computed server-side by a pure tested rule from the SharePoint "Responsáveis pelos Escritórios" list (coordinator lookup → email), admin role and synced department; each responsible row is a separate inventory and lists/columns are resolved dynamically from its link. Why: SharePoint stays the source of truth without hardcoded users.
- Inventory office selection uses a searchable combobox only when multiple authorized inventories are returned. Why: growing office lists must not crowd the table or add controls for single-office viewers.
- Org chart keeps fixed grouping separate from sync, with measured arrows and area-scoped coordinator copies. Why: preserve reporting, counts and unique identities on updates.
