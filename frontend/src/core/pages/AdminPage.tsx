import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Shield, Users, Factory, ShieldCheck, Tag } from "lucide-react";
import { useGetCurrentUserAuthUserGet } from "@/api/generated/authentication/authentication";
import { Link } from "react-router-dom";

export const AdminPage = () => {
  const { data: userData } = useGetCurrentUserAuthUserGet();

  return (
    <div className="container mx-auto px-3 py-4 md:px-4 md:py-8">
      <div className="mb-6 md:mb-8">
        <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-2 md:gap-3">
          <Shield className="h-6 w-6 md:h-8 md:w-8 text-primary" />
          Админ-панель
        </h1>
        <p className="text-sm md:text-base text-muted-foreground mt-2">
          Добро пожаловать, {userData?.data?.name}!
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
                <Factory className="h-5 w-5" />
                Организации
              </CardTitle>
              <CardDescription className="text-sm">Управление тенантами</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <p className="text-sm text-muted-foreground">
                Создание и настройка организаций
              </p>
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
              <CardDescription className="text-sm">Структура системы</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <p className="text-sm text-muted-foreground">
                Управление разделами внутри организаций
              </p>
            </CardContent>
          </Link>
        </Card>

        {/* Карточка 4: Роли */}
        <Card className="hover:shadow-md transition-shadow cursor-pointer">
          <Link to="/admin/roles" className="block p-4 md:p-6">
            <CardHeader className="p-0 mb-3 md:mb-4">
              <CardTitle className="flex items-center gap-2 text-lg md:text-xl">
                <ShieldCheck className="h-5 w-5" />
                Роли
              </CardTitle>
              <CardDescription className="text-sm">Управление доступом (RBAC)</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <p className="text-sm text-muted-foreground">
                Настройка матрицы прав, разделов и пользователей
              </p>
            </CardContent>
          </Link>
        </Card>

        {/* Карточка 5: Теги доступа */}
        <Card className="hover:shadow-md transition-shadow cursor-pointer">
          <Link to="/admin/tags" className="block p-4 md:p-6">
            <CardHeader className="p-0 mb-3 md:mb-4">
              <CardTitle className="flex items-center gap-2 text-lg md:text-xl">
                <Tag className="h-5 w-5" />
                Теги доступа
              </CardTitle>
              <CardDescription className="text-sm">
                Управление ABAC-тегами пользователей
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <p className="text-sm text-muted-foreground">
                Список тегов и пользователей с доступом к редактированию
              </p>
            </CardContent>
          </Link>
        </Card>
      </div>
    </div>
  );
};