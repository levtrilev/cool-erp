import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ShieldCheck, Users, Factory, Database } from "lucide-react";
import { useGetCurrentUserAuthUserGet } from "@/api/generated/authentication/authentication";
import { Link } from "react-router-dom";

export const SuperAdminPage = () => {
  const { data: userData } = useGetCurrentUserAuthUserGet();

  return (
    <div className="container mx-auto px-3 py-4 md:px-4 md:py-8">
      <div className="mb-6 md:mb-8">
        <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-2 md:gap-3">
          <ShieldCheck className="h-6 w-6 md:h-8 md:w-8 text-primary" />
          Панель супер-администратора
        </h1>
        <p className="text-sm md:text-base text-muted-foreground mt-2">
          Добро пожаловать, {userData?.data?.name}! Пока здесь все то же, что и в Админ-панели.
        </p>
      </div>

      <div className="grid gap-4 md:gap-6 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
        {/* Карточка 1: Пользователи */}
        <Card className="hover:shadow-md transition-shadow cursor-pointer">
          <Link to="/admin/users" className="block p-4 md:p-6">
            <CardHeader className="p-0 mb-3 md:mb-4">
              <CardTitle className="flex items-center gap-2 text-lg md:text-xl">
                <Users className="h-5 w-5" />
                Пользователи
              </CardTitle>
              <CardDescription className="text-sm">
                Управление пользователями системы
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <p className="text-sm text-muted-foreground">
                Просмотр, поиск и удаление пользователей
              </p>
            </CardContent>
          </Link>
        </Card>

        {/* Карточка 2: Организации */}
        <Card className="hover:shadow-md transition-shadow cursor-pointer">
          <Link to="/admin/tenants" className="block p-4 md:p-6">
            <CardHeader className="p-0 mb-3 md:mb-4">
              <CardTitle className="flex items-center gap-2 text-lg md:text-xl">
                <Database className="h-5 w-5" />
                Организации
              </CardTitle>
              <CardDescription className="text-sm">Настройки доступа</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <p className="text-sm text-muted-foreground">Конфигурация приложения</p>
            </CardContent>
          </Link>
        </Card>

        {/* Карточка 3: Разделы */}
        <Card className="hover:shadow-md transition-shadow cursor-pointer">
          <Link to="/admin/sections" className="block p-4 md:p-6">
            <CardHeader className="p-0 mb-3 md:mb-4">
              <CardTitle className="flex items-center gap-2 text-lg md:text-xl">
                <Factory className="h-5 w-5" />
                Разделы
              </CardTitle>
              <CardDescription className="text-sm">Настройки доступа</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <p className="text-sm text-muted-foreground">Конфигурация приложения</p>
            </CardContent>
          </Link>
        </Card>

        {/* Карточка 4: Домены */}
        <Card className="hover:shadow-md transition-shadow cursor-pointer">
          <Link to="/admin/domains" className="block p-4 md:p-6">
            <CardHeader className="p-0 mb-3 md:mb-4">
              <CardTitle className="flex items-center gap-2 text-lg md:text-xl">
                <Factory className="h-5 w-5" />
                Домены
              </CardTitle>
              <CardDescription className="text-sm">Настройки доступа</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <p className="text-sm text-muted-foreground">Конфигурация приложения</p>
            </CardContent>
          </Link>
        </Card>

        {/* Карточка 5: Типы документов */}
        <Card className="hover:shadow-md transition-shadow cursor-pointer">
          <Link to="/admin/doctypes" className="block p-4 md:p-6">
            <CardHeader className="p-0 mb-3 md:mb-4">
              <CardTitle className="flex items-center gap-2 text-lg md:text-xl">
                <Factory className="h-5 w-5" />
                Типы документов
              </CardTitle>
              <CardDescription className="text-sm">Настройки доступа</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <p className="text-sm text-muted-foreground">Конфигурация приложения</p>
            </CardContent>
          </Link>
        </Card>
      </div>
    </div>
  );
};