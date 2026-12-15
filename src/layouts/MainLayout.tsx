import React, { useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { BrandLockup } from "../components/InteractiveLogo";
import { GlobalSearch } from "../components/GlobalSearch";
import { Icon, IconName } from "../components/Icon";
import { NotificationsBell } from "../components/NotificationsBell";
import { ThemeToggle } from "../components/ThemeToggle";
import { useAuth } from "../hooks/useAuth";
import { useAppearance } from "../contexts/AppearanceContext";
import { AuthService } from "../services/AuthService";
import { ModuleKey, ROLE_LABELS } from "../types";

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  group: string;
  moduleKey?: ModuleKey;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Dashboard", icon: "dashboard", group: "Operação", moduleKey: "dashboard" },
  { to: "/agenda", label: "Agenda", icon: "calendar", group: "Operação", moduleKey: "calendar" },
  { to: "/clientes", label: "Clientes", icon: "users", group: "Operação", moduleKey: "clients" },
  { to: "/estoque", label: "Estoque", icon: "package", group: "Operação", moduleKey: "products" },
  { to: "/pedidos", label: "Pedidos", icon: "bag", group: "Operação", moduleKey: "orders" },
  { to: "/financeiro", label: "Financeiro", icon: "coins", group: "Dinheiro", moduleKey: "financial" },
  { to: "/caixa", label: "Caixa", icon: "cash", group: "Dinheiro", moduleKey: "cashFlow" },
  { to: "/despesas", label: "Despesas", icon: "trendDown", group: "Dinheiro", moduleKey: "expenses" },
  { to: "/relatorios", label: "Relatórios", icon: "chart", group: "Dinheiro", moduleKey: "reports" },
  { to: "/notas-fiscais", label: "Notas Fiscais", icon: "receipt", group: "Dinheiro", moduleKey: "invoices" },
  { to: "/lista-separacao", label: "Lista de separação", icon: "clipboard", group: "Ferramentas" },
  { to: "/ajuda-medidas", label: "Ajuda com medidas", icon: "ruler", group: "Ferramentas" },
  { to: "/configuracoes", label: "Configurações", icon: "settings", group: "Sistema", moduleKey: "settings" },
  { to: "/banco-de-dados", label: "Banco de dados", icon: "database", group: "Sistema", adminOnly: true },
  { to: "/logs", label: "Logs", icon: "fileText", group: "Sistema", adminOnly: true },
];

// Breakpoint em que o menu deixa de ser uma gaveta e passa a ficar sempre
// visível. Usamos "lg" (1024px) de propósito — em vez de "md" (768px) —
// porque celulares na horizontal costumam ficar entre 650 e 930px de
// largura, e continuar tratando essa faixa como "gaveta" evita o menu
// disputar espaço com o conteúdo justamente na orientação que mais dava
// problema.
export function MainLayout() {
  const { user, can, isAdmin } = useAuth();
  const navigate = useNavigate();
  const appearance = useAppearance();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleNavItems = NAV_ITEMS.filter((item) => {
    if (item.adminOnly) return isAdmin;
    if (item.moduleKey) return can(item.moduleKey, "view");
    return true;
  });

  // Agrupa os itens visíveis, mantendo a ordem; grupos vazios somem.
  const groups: { name: string; items: NavItem[] }[] = [];
  visibleNavItems.forEach((item) => {
    const last = groups[groups.length - 1];
    if (last && last.name === item.group) last.items.push(item);
    else groups.push({ name: item.group, items: [item] });
  });

  async function handleLogout() {
    await AuthService.logout(user);
    navigate("/login");
  }

  const initial = (user?.name || "?").trim().charAt(0).toUpperCase();

  return (
    <div className="min-h-screen">
      {/* Fundo escurecido atrás do menu, só quando ele está aberto como gaveta */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-[2px] z-30 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* O menu usa position:fixed com inset-y-0 em vez de uma altura calculada
          (h-screen / 100dvh) — assim ele fica preso à janela de verdade em
          qualquer navegador, sem depender de recálculo de altura durante a
          rolagem (que é o que travava no Safari do iPhone, na horizontal). */}
      <aside
        className={`
          side fixed inset-y-0 left-0 z-40 flex flex-col
          ${collapsed ? "lg:w-[76px]" : "lg:w-64"} w-64
          ${mobileOpen ? "translate-x-0" : "-translate-x-full"} lg:translate-x-0
          border-r border-ink-600
          transition-transform lg:transition-[width] duration-200
        `}
      >
        {/* Faixa escura de marca: o logotipo é prata sobre preto, então o topo
            do menu fica escuro nos dois temas. Clique na logo para ver o brilho. */}
        <div className="brand-strip relative z-10 flex items-center px-4 h-16 shrink-0">
          {appearance.panelName || appearance.logoUrl ? (
            <div className="flex items-center gap-3 min-w-0">
              {appearance.logoUrl ? (
                <img src={appearance.logoUrl} alt="" className="h-9 w-9 shrink-0 rounded-lg bg-white object-contain p-0.5" />
              ) : (
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-steel text-sm font-extrabold text-white">
                  {appearance.panelName.trim().charAt(0).toUpperCase()}
                </span>
              )}
              <span className={`truncate text-sm font-bold text-white ${collapsed ? "lg:hidden" : ""}`}>{appearance.panelName}</span>
            </div>
          ) : (
            <BrandLockup markHeight={26} wordmarkWidth={124} wordmarkClassName={collapsed ? "lg:hidden" : ""} />
          )}
        </div>

        <nav className="flex-1 py-3 px-2 overflow-y-auto overscroll-contain">
          {groups.map((g, gi) => (
            <div key={g.name} className={gi > 0 ? "mt-4" : ""}>
              <p
                className={`px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-mist-700 ${
                  collapsed ? "lg:hidden" : ""
                }`}
              >
                {g.name}
              </p>
              {collapsed && gi > 0 && <div className="hidden lg:block mx-3 mb-2 h-px bg-ink-600" />}
              <div className="space-y-0.5">
                {g.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === "/"}
                    onClick={() => setMobileOpen(false)}
                    title={collapsed ? item.label : undefined}
                    className={({ isActive }) => `nav-link ${isActive ? "nav-link-active" : ""}`}
                  >
                    <span className="icon-chip">
                      <Icon name={item.icon} size={17} />
                    </span>
                    <span className={`truncate ${collapsed ? "lg:hidden" : ""}`}>{item.label}</span>
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-ink-600 shrink-0">
          {/* Só no desktop. O "hidden" fica no wrapper porque .btn-ghost (fora do
              @layer) sobrescreve o display do próprio botão e o fazia aparecer
              no celular, onde o menu é gaveta e não recolhe. */}
          <div className="hidden lg:block">
            <button
              onClick={() => setCollapsed((c) => !c)}
              className="btn-ghost w-full !justify-start text-xs mb-3"
              aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
            >
              <Icon name={collapsed ? "chevronsRight" : "chevronsLeft"} size={16} />
              <span className={collapsed ? "hidden" : ""}>Recolher menu</span>
            </button>
          </div>
          <div className={`flex items-center gap-3 ${collapsed ? "lg:flex-col" : ""}`}>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-steel/15 text-sm font-bold text-steel ring-1 ring-steel/30">
              {initial}
            </span>
            <div className={`min-w-0 flex-1 ${collapsed ? "lg:hidden" : ""}`}>
              <p className="text-sm font-semibold text-mist-100 truncate">{user?.name}</p>
              <p className="text-xs text-mist-500 truncate">{user?.role ? ROLE_LABELS[user.role] || user.role : ""}</p>
            </div>
            <button
              onClick={handleLogout}
              className="btn-ghost !px-2.5 !py-2 shrink-0"
              aria-label="Sair"
              title="Sair"
            >
              <Icon name="logout" size={16} />
            </button>
          </div>
        </div>
      </aside>

      {/* Deixa espaço pro menu fixo em telas grandes; no celular o menu fica
          fora da tela, então não precisa de margem nenhuma aqui. */}
      <div className={`min-h-screen flex flex-col ${collapsed ? "lg:pl-[76px]" : "lg:pl-64"} transition-[padding] duration-200`}>
        <header className="sticky top-0 z-20 h-16 border-b border-ink-600 bg-ink-800/80 backdrop-blur-xl flex items-center px-3 md:px-6 gap-2 md:gap-4 shrink-0">
          <button
            className="lg:hidden btn-ghost !px-2.5 !py-2 shrink-0"
            onClick={() => {
              setCollapsed(false);
              setMobileOpen(true);
            }}
            aria-label="Abrir menu"
          >
            <Icon name="menu" size={18} />
          </button>
          <GlobalSearch />
          <div className="ml-auto flex items-center gap-2 md:gap-3 shrink-0">
            <div className="hidden md:block rounded-full border border-ink-600 bg-ink-700/70 px-3 py-1.5 text-xs text-mist-500 first-letter:uppercase">
              {new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })}
            </div>
            <ThemeToggle />
            <NotificationsBell />
          </div>
        </header>
        <main className="flex-1 p-3 md:p-6 min-w-0">
          {/* key = rota: a cada troca de página o conteúdo entra com um fade suave */}
          <div key={location.pathname} className="page-enter">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
