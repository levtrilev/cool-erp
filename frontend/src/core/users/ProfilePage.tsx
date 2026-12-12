// frontend/src/core/users/ProfilePage.tsx

import { useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/components/ui/use-toast";

import { useGetCurrentUserAuthUserGet } from "@/api/generated/authentication/authentication";
import { useUpdateUserUsersUserIdPut } from "@/api/generated/users/users";
import { profileSchema, type ProfileFormData } from "./schemas";

export const ProfilePage = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: userData, isLoading: isLoadingUser } = useGetCurrentUserAuthUserGet();
  const updateUserMutation = useUpdateUserUsersUserIdPut();

  const {
    register,
    handleSubmit,
    formState: { errors, isDirty },
    reset,
  } = useForm<ProfileFormData>({
    resolver: zodResolver(profileSchema),
    values: {
      name: userData?.data?.name || "",
      email: userData?.data?.email || "",
      password: "",
    },
  });

  const onSubmit = (data: ProfileFormData) => {
    if (!userData?.data?.id) {
      toast({
        variant: "destructive",
        title: "Ошибка",
        description: "Не удалось получить ID пользователя",
      });
      return;
    }

    const updateData = {
      name: data.name,
      email: data.email,
      ...(data.password ? { password: data.password } : {}),
    };

    updateUserMutation.mutate(
      {
        userId: userData.data.id,
        data: updateData,
      },
      {
        onSuccess: () => {
          toast({
            title: "Профиль обновлен",
            description: "Ваши изменения успешно сохранены",
          });

          queryClient.invalidateQueries({ queryKey: ["getUserAuthUserGet"] });

          reset({
            name: data.name,
            email: data.email,
            password: "",
          });
        },
        onError: (error: unknown) => {
          let message = "Ошибка обновления профиля";

          if (error && typeof error === "object" && "response" in error) {
            const response = (error as { response?: { data?: { detail?: string } } }).response;
            if (response?.data?.detail) {
              message = response.data.detail;
            }
          }

          toast({
            variant: "destructive",
            title: "Ошибка",
            description: message,
          });
        },
      }
    );
  };

  if (isLoadingUser) {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="text-muted-foreground animate-pulse">Загрузка профиля...</div>
      </div>
    );
  }

  if (!userData?.data) {
    return (
      <div className="container mx-auto px-4 py-8">
        <Card>
          <CardContent className="pt-6">
            <p className="text-destructive">Не удалось загрузить данные профиля</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-8 max-w-2xl">
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">Мой профиль</CardTitle>
          <CardDescription>
            Обновите информацию о вашем аккаунте
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="name">Имя</Label>
              <Input
                id="name"
                type="text"
                placeholder="Введите ваше имя"
                {...register("name")}
              />
              {errors.name && (
                <p className="text-sm text-destructive">{errors.name.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="your@email.com"
                {...register("email")}
              />
              {errors.email && (
                <p className="text-sm text-destructive">{errors.email.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">
                Новый пароль <span className="text-muted-foreground text-xs">(оставьте пустым, если не хотите менять)</span>
              </Label>
              <Input
                id="password"
                type="password"
                placeholder="••••••••"
                {...register("password")}
              />
              {errors.password && (
                <p className="text-sm text-destructive">{errors.password.message}</p>
              )}
            </div>

            <div className="rounded-lg bg-muted p-4 space-y-2">
              <h3 className="font-semibold text-sm">Информация об аккаунте</h3>
              <div className="text-sm space-y-1">
                <p>
                  <span className="text-muted-foreground">ID:</span>{" "}
                  <span className="font-mono text-xs">{userData.data.id}</span>
                </p>
                <p>
                  <span className="text-muted-foreground">Организация:</span>{" "}
                  <span className="font-mono text-xs">{userData.data.tenant_name}</span>
                </p>
                <p>
                  <span className="text-muted-foreground">Роль:</span>{" "}
                  {userData.data.is_superadmin
                    ? "Супер-администратор"
                    : userData.data.is_admin
                      ? "Администратор"
                      : "Пользователь"}
                </p>
              </div>
            </div>

            <div className="flex gap-4">
              <Button
                type="submit"
                disabled={updateUserMutation.isPending || !isDirty}
              >
                {updateUserMutation.isPending ? "Сохранение..." : "Сохранить изменения"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => navigate(-1)}
              >
                Отмена
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
};