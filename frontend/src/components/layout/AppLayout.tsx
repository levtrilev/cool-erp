import { useEffect, useMemo, useState } from "react";
import { Outlet, Link, useNavigate } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { TopNav } from "./TopNav";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { UserCircle, LogOut, Loader2, Menu } from "lucide-react";
import {
  useGetCurrentUserAuthUserGet,
  useLogoutAuthLogoutPost,
} from "@/api/generated/authentication/authentication";
import { useQueryClient } from "@tanstack/react-query";
import { NavigationPreferenceSchemaLayout } from "@/api/generated/coolERP.schemas";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { UiPreferencesProvider } from "@/lib/ui-preferences/UiPreferencesProvider";
import { useNavigationPreference } from "@/lib/ui-preferences/useNavigationPreference";
import { readNavigationLayoutCookie } from "@/lib/ui-preferences/browserAppearance";
import type { NavigationLayout } from "@/lib/ui-preferences/types";
import { Sheet, SheetContent, SheetTrigger, SheetTitle, SheetDescription } from "@/components/ui/sheet";

const PositionSwitcher = ({ current, onChange, disabled }: { current: NavigationLayout; onChange: (layout: NavigationLayout) => void; disabled: boolean }) => (
  <div className="hidden lg:block fixed bottom-4 right-4 bg-background border border-border rounded-lg shadow-lg p-2 z-50">
    <div className="flex items-center gap-2">
      <span className="text-xs text-muted-foreground mr-1">Меню:</span>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange(NavigationPreferenceSchemaLayout.sidebar)}
        className={cn("px-2 py-1 text-xs rounded transition-colors disabled:opacity-50", current === NavigationPreferenceSchemaLayout.sidebar ? "bg-primary text-primary-foreground" : "hover:bg-accent")}
      >
        Слева
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange(NavigationPreferenceSchemaLayout.topbar)}
        className={cn("px-2 py-1 text-xs rounded transition-colors disabled:opacity-50", current === NavigationPreferenceSchemaLayout.topbar ? "bg-primary text-primary-foreground" : "hover:bg-accent")}
      >
        Сверху
      </button>
    </div>
  </div>
);

const UserOnLayout = () => {
  const { data: user, isLoading } = useGetCurrentUserAuthUserGet();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const logoutMutation = useLogoutAuthLogoutPost();

  const handleLogout = () => {
    logoutMutation.mutate(undefined, {
      onSuccess: async () => {
        queryClient.clear();
        await new Promise((resolve) => setTimeout(resolve, 50));
        navigate("/auth/login", { replace: true });
      },
      onError: async () => {
        queryClient.clear();
        await new Promise((resolve) => setTimeout(resolve, 50));
        navigate("/auth/login", { replace: true });
      },
    });
  };

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 px-3">
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        <span className="text-sm text-muted-foreground">Загрузка...</span>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-4">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className="relative h-10 w-auto px-3 justify-start gap-2">
            <UserCircle className="h-5 w-5" />
            <span className="hidden md:inline-block font-medium">
              {user?.data?.email || "Пользователь"}
            </span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel className="font-normal">
            <div className="flex flex-col space-y-1">
              <p className="text-sm font-medium leading-none">{user?.data?.name || "Пользователь"}</p>
              <p className="text-xs leading-none text-muted-foreground">{user?.data?.email || "email@example.com"}</p>
            </div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link to="/profile" className="cursor-pointer">Профиль</Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={handleLogout} className="cursor-pointer text-destructive focus:text-destructive">
            <LogOut className="mr-2 h-4 w-4" />
            <span>Выйти</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
};

const AppLayoutInner = () => {
  const navigate = useNavigate();
  const { isError: isAuthError, isLoading: isAuthLoading } = useGetCurrentUserAuthUserGet();
  const { layout, setLayout, isRestored } = useNavigationPreference();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleResize = () => {
      // Если ширина экрана стала больше 1024px (десктоп), закрываем мобильное меню
      if (window.innerWidth >= 1024) {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);
  const cookieLayout: NavigationLayout | null = useMemo(() => readNavigationLayoutCookie(), []);
  const effectiveLayout: NavigationLayout = isRestored ? layout : (cookieLayout ?? NavigationPreferenceSchemaLayout.sidebar);

  useEffect(() => {
    if (isAuthError) {
      navigate("/", { replace: true });
    }
  }, [isAuthError, navigate]);

  if (isAuthLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-muted-foreground animate-pulse flex items-center gap-2">
          <Loader2 className="h-5 w-5 animate-spin" />
          Проверка авторизации...
        </div>
      </div>
    );
  }

  const footer = (
    <footer className="border-t bg-background py-3 mt-auto">
      <div className="container mx-auto px-4 text-center text-xs text-muted-foreground">
        © 2026 Cool ERP. Все права защищены.
      </div>
    </footer>
  );

  const isTopbar = effectiveLayout === NavigationPreferenceSchemaLayout.topbar;

  return (
    <div className="min-h-screen flex flex-col bg-background">

      {/* ✅ ЕДИНАЯ ШАПКА */}
      <header className="border-b bg-card shadow-sm h-14 flex items-center justify-between px-4 shrink-0">

        {/* Левая часть: Бургер + Логотип (ЗДЕСЬ БОЛЬШЕ НЕТ ДУБЛИРОВАНИЯ) */}
        <div className="flex items-center gap-2 w-64 shrink-0">
          {/* Бургер для мобилки */}
          <div className="lg:hidden">
            <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon">
                  <Menu className="h-6 w-6" />
                </Button>
              </SheetTrigger>

              {/* ✅ Красивая, узкая шторка */}
              <SheetContent
                side="left"
                className="!w-[260px] !max-w-[260px] bg-card border-r border-border shadow-xl p-0 flex flex-col"
              >
                <SheetTitle className="sr-only">Меню навигации</SheetTitle>
                <SheetDescription className="sr-only">Список разделов приложения</SheetDescription>
                <Sidebar onNavigate={() => setMobileMenuOpen(false)} />
              </SheetContent>
            </Sheet>
          </div>

          {/* Логотип всегда на одном месте */}
          <Link to="/" className="text-lg font-bold text-primary truncate">
            Cool ERP
          </Link>
        </div>

        {/* Центральная часть: Меню (только для Topbar на ПК) */}
        <div className="flex-1 flex items-center justify-start px-4">
          {isTopbar && (
            <div className="hidden lg:flex w-full">
              <TopNav />
            </div>
          )}
        </div>

        {/* Правая часть: Тема и Профиль */}
        <div className="flex items-center gap-2 shrink-0">
          <ThemeToggle />
          <UserOnLayout />
        </div>
      </header>

      {/* ✅ ОСНОВНОЙ КОНТЕНТ */}
      <div className="flex-1 flex overflow-hidden">

        {/* Меню слева (только для ПК и только если выбран режим Sidebar) */}
        {!isTopbar && (
          <div className="hidden lg:block w-64 shrink-0 border-r border-border bg-card">
            <Sidebar />
          </div>
        )}

        {/* Рабочая область */}
        <main className="flex-1 overflow-auto p-3 md:p-6">
          <Outlet />
        </main>
      </div>

      <PositionSwitcher current={effectiveLayout} onChange={setLayout} disabled={!isRestored} />
      {footer}
    </div>
  );
};

export const AppLayout = () => (
  <UiPreferencesProvider>
    <AppLayoutInner />
  </UiPreferencesProvider>
);