import { describe, expect, it } from "vitest";
import {
  EMAILS_SALDOS_EMPRESA,
  filtrarSaldosEmpresa,
  IDS_SALDOS_EMPRESA,
  paginarSaldosEmpresa,
  podeVerSaldosEmpresa,
  SALDOS_EMPRESA_POR_PAGINA,
  setoresDosSaldos,
  type SaldoEmpresa,
} from "@/lib/saldo-ferias-empresa.rules";
import { EMAIL_RAYANE_FERIAS } from "@/lib/saldo-ferias.rules";

const base = (parcial: Partial<SaldoEmpresa> & Pick<SaldoEmpresa, "id" | "nome">): SaldoEmpresa => ({
  admissao: null,
  disponiveis: 0,
  emAquisicao: 0,
  programados: [],
  periodos: [],
  departamento: null,
  ...parcial,
});

describe("acesso aos saldos da empresa (GP)", () => {
  it("libera Rayane pelo e-mail já usado nas solicitações de férias", () => {
    expect(EMAILS_SALDOS_EMPRESA).toContain(EMAIL_RAYANE_FERIAS);
    expect(podeVerSaldosEmpresa({ userId: "outro", email: EMAIL_RAYANE_FERIAS, admin: false })).toBe(true);
    expect(podeVerSaldosEmpresa({ userId: "outro", email: EMAIL_RAYANE_FERIAS.toUpperCase(), admin: false })).toBe(true);
  });

  it("libera Gabrielle Rossato pelo UUID do Felizômetro ou pelo e-mail", () => {
    expect(podeVerSaldosEmpresa({ userId: IDS_SALDOS_EMPRESA[0]!, email: null, admin: false })).toBe(true);
    expect(podeVerSaldosEmpresa({ userId: "outro", email: "gabrielle.rossato@cronoslogistics.com.br", admin: false })).toBe(true);
  });

  it("libera administradores de sistema e recusa demais profissionais", () => {
    expect(podeVerSaldosEmpresa({ userId: "admin", email: "admin@cronoslogistics.com.br", admin: true })).toBe(true);
    expect(podeVerSaldosEmpresa({ userId: "qualquer", email: "qualquer@cronoslogistics.com.br", admin: false })).toBe(false);
    expect(podeVerSaldosEmpresa({ userId: "qualquer", email: null, admin: false })).toBe(false);
  });
});

describe("filtro e paginação dos saldos da empresa", () => {
  const lista = [
    base({ id: "1", nome: "Ana", departamento: "Comercial" }),
    base({ id: "2", nome: "Bruno", departamento: "Tecnologia" }),
    base({ id: "3", nome: "Carla", departamento: "Comercial" }),
    base({ id: "4", nome: "Diego", departamento: null }),
  ];

  it("lista setores distintos em ordem e ignora vazios", () => {
    expect(setoresDosSaldos(lista)).toEqual(["Comercial", "Tecnologia"]);
  });

  it("filtra por setor e mantém todos quando o filtro está vazio", () => {
    expect(filtrarSaldosEmpresa(lista, "").map((p) => p.id)).toEqual(["1", "2", "3", "4"]);
    expect(filtrarSaldosEmpresa(lista, "Comercial").map((p) => p.id)).toEqual(["1", "3"]);
    expect(filtrarSaldosEmpresa(lista, "Marketing")).toEqual([]);
  });

  it("pagina de 20 em 20 e corrige páginas fora do intervalo", () => {
    const muitos = Array.from({ length: SALDOS_EMPRESA_POR_PAGINA + 5 }, (_, i) => base({ id: String(i), nome: `P${i}` }));
    const primeira = paginarSaldosEmpresa(muitos, 1);
    expect(primeira.pagina).toBe(1);
    expect(primeira.totalPaginas).toBe(2);
    expect(primeira.itens).toHaveLength(SALDOS_EMPRESA_POR_PAGINA);
    expect(paginarSaldosEmpresa(muitos, 2).itens).toHaveLength(5);
    expect(paginarSaldosEmpresa(muitos, 99).pagina).toBe(2);
    expect(paginarSaldosEmpresa(muitos, 0).pagina).toBe(1);
  });
});
