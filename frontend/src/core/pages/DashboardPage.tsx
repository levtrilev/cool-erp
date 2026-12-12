import { useGetCurrentUserAuthUserGet } from "@/api/generated/authentication/authentication";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LayoutDashboard, TrendingUp, Clock } from "lucide-react";

export const DashboardPage = () => {
  const { data: userData } = useGetCurrentUserAuthUserGet();

  return (
    <div className="container mx-auto px-3 py-4 md:px-4 md:py-8">
      <div className="mb-6 md:mb-8">
        <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-2 md:gap-3">
          <LayoutDashboard className="h-6 w-6 md:h-8 md:w-8 text-primary" />
          Панель управления
        </h1>
        <p className="text-sm md:text-base text-muted-foreground mt-2">
          Добро пожаловать, {userData?.data?.name}!
        </p>
      </div>

      <div className="grid gap-4 md:gap-6 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader className="p-4 md:p-6 pb-2 md:pb-4">
            <CardTitle className="flex items-center gap-2 text-lg md:text-xl">
              <TrendingUp className="h-5 w-5" />
              Статистика
            </CardTitle>
            <CardDescription className="text-sm">Обзор вашей активности</CardDescription>
          </CardHeader>
          <CardContent className="p-4 md:p-6 pt-0 md:pt-0">
            <p className="text-2xl md:text-3xl font-bold">0</p>
            <p className="text-sm text-muted-foreground">Активных проектов</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-4 md:p-6 pb-2 md:pb-4">
            <CardTitle className="flex items-center gap-2 text-lg md:text-xl">
              <Clock className="h-5 w-5" />
              Последние действия
            </CardTitle>
            <CardDescription className="text-sm">Ваша недавняя активность</CardDescription>
          </CardHeader>
          <CardContent className="p-4 md:p-6 pt-0 md:pt-0">
            <p className="text-sm text-muted-foreground">Пока нет действий</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};