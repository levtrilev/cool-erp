// frontend/src/core/roles/EditRoleModal.tsx
import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import {
  useForm,
  Controller,
  type FieldErrors,
  useWatch,
} from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Check, Landmark } from "lucide-react";
import { useToast } from "@/components/ui/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSaveRoleRolesSavePost } from "@/api/generated/roles/roles";
import {
  getSectionsSectionsGet,
  useGetSectionsSectionsGet,
} from "@/api/generated/sections/sections";
import { useReadUsersUsersGet } from "@/api/generated/users/users";
import { useGetCurrentUserAuthUserGet } from "@/api/generated/authentication/authentication";
import {
  readTenantsTenantsGet,
  useReadTenantsTenantsGet,
} from "@/api/generated/tenants/tenants";
import type { RoleResponseSchema } from "@/api/generated/coolERP.schemas";
import { PermissionsTab, type PermissionDraft } from "./PermissionsTab";
import { UsersTab, type UserDraft } from "./UsersTab";
import {
  ReferenceSelect,
  type ReferenceItem,
} from "@/lib/reusable/ReferenceSelect";
import { ReferenceMultiSelectChips } from "@/lib/reusable/ReferenceMultiSelectChips";
// ✅ Импорт из ./schemas (гайд п.9, без дублирования)
import { roleSchema, CREATE_DEFAULTS, type RoleFormData } from "./schemas";

interface EditRoleModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  role?: RoleResponseSchema | null;
  onRoleSaved: (id: string, name: string) => void;
  copyFromRole?: RoleResponseSchema | null;
}

interface UserWithRoles {
  id: string;
  name: string;
  email?: string | null;
  role_ids?: string[];
}

export function EditRoleModal({
  open,
  onOpenChange,
  role,
  onRoleSaved,
  copyFromRole,
}: EditRoleModalProps) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { data: userData } = useGetCurrentUserAuthUserGet();
  const currentTenantId = userData?.data?.tenant_id;
  const isSuperadmin = userData?.data?.is_superadmin === true;
  const isEdit = !!role;

  const isCopy = !!copyFromRole && !isEdit;
  const sourceRole = copyFromRole ?? role ?? null;

  const { control, handleSubmit, reset } = useForm<RoleFormData>({
    resolver: zodResolver(roleSchema),
    defaultValues: CREATE_DEFAULTS,
  });

  const [sessionKey, setSessionKey] = useState(0);
  const [savedRoleOverride, setSavedRoleOverride] =
    useState<RoleResponseSchema | null>(null);
  const effectiveRole: RoleResponseSchema | null =
    savedRoleOverride ?? sourceRole ?? null;
  const [, setUsersResyncKey] = useState(0);

  const { data: tenantsData } = useReadTenantsTenantsGet({
    limit: 1000,
    skip: 0,
  });

  const tenants = useMemo<ReferenceItem[]>(() => {
    const response = tenantsData as unknown as {
      items?: ReferenceItem[];
      data?: { items?: ReferenceItem[] };
    };
    return response?.items ?? response?.data?.items ?? [];
  }, [tenantsData]);

  const [selectedTenantId, setSelectedTenantId] = useState<string>(
    sourceRole?.tenant_id ?? "",
  );
  const [tenantSelectKey, setTenantSelectKey] = useState(0);

  const effectiveTenantId = selectedTenantId || currentTenantId || "";

  const selectedTenantName = useMemo<string>(() => {
    if (effectiveTenantId && effectiveTenantId === currentTenantId) {
      const fromProfile = userData?.data?.tenant_name;
      if (fromProfile) return fromProfile;
    }
    return (
      tenants.find((t) => t.id === effectiveTenantId)?.name ??
      effectiveRole?.tenant_name ??
      ""
    );
  }, [
    tenants,
    effectiveTenantId,
    currentTenantId,
    userData?.data?.tenant_name,
    effectiveRole?.tenant_name,
  ]);

  const canChangeTenant = isSuperadmin;

  const handleTenantChange = (newTenantId: string): void => {
    if (!canChangeTenant || newTenantId === effectiveTenantId) return;

    const hasSections = (sourceRole?.section_ids?.length ?? 0) > 0;
    const hasPermissions = (sourceRole?.permissions?.length ?? 0) > 0;
    const hasUsers = initialUserIds.length > 0;

    if (hasSections || hasPermissions || hasUsers) {
      const assigned: string[] = [];
      if (hasSections) assigned.push("Разделы");
      if (hasPermissions) assigned.push("Полномочия");
      if (hasUsers) assigned.push("Пользователи");

      toast({
        variant: "destructive",
        title: "Нельзя изменить организацию",
        description:
          `Для роли "${effectiveRole?.name}" уже назначены: ${assigned.join(", ")}. ` +
          "Сначала удалите все назначения.",
      });

      setTenantSelectKey((prev) => prev + 1);
      return;
    }

    setSelectedTenantId(newTenantId);
    toast({
      title: "Организация изменена",
      description: "Роль будет сохранена для выбранной организации.",
    });
  };

  const hasTenantChanges = useMemo<boolean>(
    () =>
      canChangeTenant &&
      effectiveTenantId !== (effectiveRole?.tenant_id || currentTenantId || ""),
    [
      canChangeTenant,
      effectiveTenantId,
      effectiveRole?.tenant_id,
      currentTenantId,
    ],
  );

  const { data: usersData, isLoading: isUsersLoading } = useReadUsersUsersGet({
    tenant_id: effectiveTenantId,
    limit: 1000,
    skip: 0,
  });

  const allUsers = useMemo(() => {
    return (usersData?.data?.items ?? []).map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role_ids: (u as unknown as UserWithRoles).role_ids || [],
    }));
  }, [usersData]);

  const sourceRoleId = sourceRole?.id;

  const initialUserIds: string[] = useMemo(() => {
    if (!sourceRoleId || allUsers.length === 0) return [];
    return allUsers
      .filter((u) => u.role_ids?.includes(sourceRoleId))
      .map((u) => u.id);
  }, [sourceRoleId, allUsers]);

  const initialUsersDraft: UserDraft[] = useMemo(() => {
    return allUsers
      .filter((u) => initialUserIds.includes(u.id))
      .map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email || undefined,
        markedForDeletion: false,
      }));
  }, [allUsers, initialUserIds]);

  const [usersDraft, setUsersDraft] = useState<UserDraft[]>([]);
  const lastInitializedRoleId = useRef<string | null>(null);

  const handleOpenChange = useCallback(
    (newOpen: boolean) => {
      if (newOpen && !open) {
        setSessionKey((prev) => prev + 1);
        setSavedRoleOverride(null);
        setUsersDraft([]);
        lastInitializedRoleId.current = null;
      }
      if (!newOpen) {
        reset(CREATE_DEFAULTS);
        setSavedRoleOverride(null);
        setUsersDraft([]);
        lastInitializedRoleId.current = null;
      }
      onOpenChange(newOpen);
    },
    [open, onOpenChange, reset],
  );

  useEffect(() => {
    if (!open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setUsersDraft([]);
      lastInitializedRoleId.current = null;
      return;
    }

    if (sourceRoleId && !isUsersLoading && usersData) {
      const currentKey = `${sourceRoleId}-${sessionKey}`;
      if (lastInitializedRoleId.current !== currentKey) {
        setUsersDraft(initialUsersDraft);
        lastInitializedRoleId.current = currentKey;
      }
    } else if (!sourceRoleId) {
      setUsersDraft([]);
      lastInitializedRoleId.current = null;
    }
  }, [
    open,
    sourceRoleId,
    initialUsersDraft,
    isUsersLoading,
    usersData,
    sessionKey,
  ]);

  const selectedUserIds = useMemo(() => {
    return usersDraft.filter((u) => !u.markedForDeletion).map((u) => u.id);
  }, [usersDraft]);

  const { data: sectionsData } = useGetSectionsSectionsGet({
    target_tenant_id: effectiveTenantId,
    limit: 1000,
    skip: 0,
  });

  const sections = useMemo(
    () => sectionsData?.data?.items ?? [],
    [sectionsData],
  );

  const initialPerms: PermissionDraft[] = sourceRole?.permissions
    ? sourceRole.permissions.map((p) => ({
      id: isCopy ? undefined : p.id,
      doctype: p.doctype,
      doctype_name: p.doctype_name ?? undefined,
      role_name: p.role_name ?? undefined,
      tenant_name: p.tenant_name ?? undefined,
      full_access: p.full_access ?? false,
      author: p.author ?? false,
      reader: p.reader ?? false,
      editor: p.editor ?? false,
      can_delete: p.can_delete ?? false,
      access_by_tags: p.access_by_tags ?? false,
    }))
    : [];

  const [permissions, setPermissions] =
    useState<PermissionDraft[]>(initialPerms);
  const [initialPermissionsSnapshot, setInitialPermissionsSnapshot] =
    useState<string>(JSON.stringify(initialPerms));

  const hasPermissionChanges = useMemo(() => {
    return JSON.stringify(permissions) !== initialPermissionsSnapshot;
  }, [permissions, initialPermissionsSnapshot]);

  const activePermissionsCount = useMemo(
    () => permissions.filter((p) => !p.markedForDeletion).length,
    [permissions],
  );

  const sectionIds = useWatch({
    control,
    name: "section_ids",
    defaultValue: [],
  });

  const watchedName = useWatch({
    control,
    name: "name",
    defaultValue: "",
  });

  const watchedDescription = useWatch({
    control,
    name: "description",
    defaultValue: "",
  });

  const hasSectionChanges = useMemo(() => {
    const initial = (effectiveRole?.section_ids || []).slice().sort();
    const current = (sectionIds || []).slice().sort();
    return JSON.stringify(initial) !== JSON.stringify(current);
  }, [effectiveRole?.section_ids, sectionIds]);

  const hasUserChanges = useMemo(() => {
    const initial = initialUserIds.slice().sort();
    const current = selectedUserIds.slice().sort();
    return JSON.stringify(initial) !== JSON.stringify(current);
  }, [initialUserIds, selectedUserIds]);

  const hasBasicsChanges = useMemo(() => {
    const initialName = effectiveRole?.name || "";
    const initialDescription = effectiveRole?.description || "";
    const currentName = watchedName || "";
    const currentDescription = watchedDescription || "";
    return currentName !== initialName || currentDescription !== initialDescription;
  }, [watchedName, watchedDescription, effectiveRole?.name, effectiveRole?.description]);

  const hasAnyChanges: boolean =
    hasBasicsChanges ||
    hasTenantChanges ||
    hasSectionChanges ||
    hasPermissionChanges ||
    hasUserChanges;

  const saveMutation = useSaveRoleRolesSavePost();

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const onSubmit = async (data: RoleFormData) => {
    if (!effectiveTenantId) {
      toast({
        variant: "destructive",
        title: "Ошибка",
        description: "Не выбрана организация для роли",
      });
      return;
    }

    const payload = {
      name: data.name,
      description: data.description || "",
      tenant_id: effectiveTenantId,
      section_ids: sectionIds,
      section_names: sections
        .filter((s) => (sectionIds || []).includes(s.id))
        .map((s) => s.name),
      permissions: permissions
        .filter((p) => !p.markedForDeletion)
        .map((p) => ({
          doctype: p.doctype,
          doctype_name: p.doctype_name || p.doctype,
          role_name: p.role_name || data.name,
          tenant_name: selectedTenantName,
          tenant_id: effectiveTenantId,
          full_access: p.full_access,
          author: p.author,
          reader: p.reader,
          editor: p.editor,
          can_delete: p.can_delete,
          access_by_tags: p.access_by_tags,
          ...(p.id ? { id: p.id } : {}),
        })),
      user_ids: selectedUserIds,
    };

    const mutationParams =
      isEdit && role?.id
        ? { data: payload, params: { role_id: role.id } }
        : { data: payload };

    saveMutation.mutate(mutationParams, {
      onSuccess: async (res) => {
        if (res.data) {
          const savedRole = res.data;

          await queryClient.invalidateQueries({ queryKey: ["roles"] });
          if (isEdit && role?.id) {
            await queryClient.invalidateQueries({
              queryKey: ["role", role.id],
            });
            await queryClient.invalidateQueries({
              queryKey: ["permissions", role.id],
            });
          }

          await queryClient.refetchQueries({
            predicate: (query) => {
              const key = query.queryKey[0];
              return (
                typeof key === "string" && key.toLowerCase().includes("user")
              );
            },
          });

          setSavedRoleOverride(savedRole);

          const freshPerms: PermissionDraft[] = (
            savedRole.permissions ?? []
          ).map((p) => ({
            id: p.id,
            doctype: p.doctype,
            doctype_name: p.doctype_name ?? undefined,
            role_name: p.role_name ?? undefined,
            tenant_name: p.tenant_name ?? undefined,
            full_access: p.full_access ?? false,
            author: p.author ?? false,
            reader: p.reader ?? false,
            editor: p.editor ?? false,
            can_delete: p.can_delete ?? false,
            access_by_tags: p.access_by_tags ?? false,
          }));
          setPermissions(freshPerms);
          setInitialPermissionsSnapshot(JSON.stringify(freshPerms));

          lastInitializedRoleId.current = null;
          setUsersResyncKey((prev) => prev + 1);

          await onRoleSaved(savedRole.id, savedRole.name);

          onOpenChange(false);

          toast({ title: "Роль сохранена" });
        }
      },
      onError: (error: unknown) => {
        const err = error as { response?: { data?: { detail?: string } } };
        toast({
          variant: "destructive",
          title: "Ошибка сохранения",
          description:
            err?.response?.data?.detail || "Не удалось сохранить роль",
        });
      },
    });
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const onInvalid = (formErrors: FieldErrors<RoleFormData>) => {
    console.warn("Ошибки валидации формы:", formErrors);
    toast({
      variant: "destructive",
      title: "Ошибка заполнения формы",
      description:
        "Пожалуйста, проверьте правильность заполнения полей. Название роли обязательно.",
    });
  };

  useEffect(() => {
    if (open && sourceRole) {
      reset({
        name: isCopy ? `${sourceRole.name} (копия)` : sourceRole.name || "",
        description: sourceRole.description || "",
        section_ids: sourceRole.section_ids || [],
      });
    } else if (open && !sourceRole) {
      reset(CREATE_DEFAULTS);
    }
  }, [open, isCopy, sourceRole, reset]);

  useEffect(() => {
    if (!open) return;

    const sourcePerms = sourceRole?.permissions ?? [];
    const perms: PermissionDraft[] = sourcePerms.map((p) => ({
      id: isCopy ? undefined : p.id,
      doctype: p.doctype,
      doctype_name: p.doctype_name ?? undefined,
      role_name: p.role_name ?? undefined,
      tenant_name: p.tenant_name ?? undefined,
      full_access: p.full_access ?? false,
      author: p.author ?? false,
      reader: p.reader ?? false,
      editor: p.editor ?? false,
      can_delete: p.can_delete ?? false,
      access_by_tags: p.access_by_tags ?? false,
    }));

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPermissions(perms);
    setInitialPermissionsSnapshot(JSON.stringify(perms));
  }, [open, sourceRole, isCopy]);

  const handleFormSubmit: React.FormEventHandler<HTMLFormElement> = useCallback(
    (e) => {
      handleSubmit(onSubmit, onInvalid)(e);
    },
    [handleSubmit, onSubmit, onInvalid],
  );

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        key={
          open
            ? isEdit
              ? `edit-${role?.id}-${sessionKey}`
              : isCopy
                ? `copy-${copyFromRole?.id}-${sessionKey}`
                : `create-${sessionKey}`
            : "closed"
        }
        className="p-4 sm:p-6 w-[95vw] sm:w-[800px] sm:max-w-[800px] max-h-[90dvh] sm:h-[600px] flex flex-col"
      >
        <DialogHeader>
          <DialogTitle>
            {isEdit
              ? `Редактировать роль: ${effectiveRole?.name}`
              : isCopy
                ? `Копирование роли: ${copyFromRole?.name}`
                : "Создание новой роли"}
          </DialogTitle>
        </DialogHeader>

        <form
          key={sourceRole?.id || "new"}
          onSubmit={handleFormSubmit}
          className="flex-1 flex flex-col min-h-0"
        >
          <Tabs defaultValue="main" className="flex-1 flex flex-col min-h-0">
            <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4 h-auto gap-1 p-1 shrink-0">
              <TabsTrigger value="main" className="relative text-xs sm:text-sm px-1 sm:px-3 py-2 h-full whitespace-normal leading-tight">
                Основное
                {(hasTenantChanges || hasBasicsChanges) && (
                  <span className="absolute -top-1 -right-1 text-amber-500 text-xl font-bold leading-none">
                    *
                  </span>
                )}
              </TabsTrigger>

              <TabsTrigger value="sections" className="relative text-xs sm:text-sm px-1 sm:px-3 py-2 h-full whitespace-normal leading-tight">
                Разделы({(sectionIds || []).length})
                {hasSectionChanges && (
                  <span className="absolute -top-1 -right-1 text-amber-500 text-xl font-bold leading-none">
                    *
                  </span>
                )}
              </TabsTrigger>

              <TabsTrigger value="permissions" className="relative text-xs sm:text-sm px-1 sm:px-3 py-2 h-full whitespace-normal leading-tight">
                Полномочия({activePermissionsCount})
                {hasPermissionChanges && (
                  <span className="absolute -top-1 -right-1 text-amber-500 text-xl font-bold leading-none">
                    *
                  </span>
                )}
              </TabsTrigger>

              <TabsTrigger value="users" className="relative text-xs sm:text-sm px-1 sm:px-3 py-2 h-full whitespace-normal leading-tight">
                Пользователи({selectedUserIds.length})
                {hasUserChanges && (
                  <span className="absolute -top-1 -right-1 text-amber-500 text-xl font-bold leading-none">
                    *
                  </span>
                )}
              </TabsTrigger>
            </TabsList>

            <div className="flex-1 overflow-y-auto mt-4 pr-1">
              <TabsContent value="main" className="space-y-4 mt-0">
                {!isSuperadmin && (
                  <div className="space-y-2">
                    <label className="text-sm font-medium flex items-center gap-2">
                      <Landmark className="h-4 w-4 text-muted-foreground" />
                      Организация
                    </label>
                    <div className="px-3 py-2 rounded-md border bg-muted/50 text-sm">
                      {selectedTenantName || effectiveTenantId || "—"}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {isEdit
                        ? "Изменить организацию может только суперадмин."
                        : "Роль будет создана для вашей организации."}
                    </p>
                  </div>
                )}

                {isSuperadmin && (
                  <div className="space-y-2">
                    <label className="text-sm font-medium flex items-center gap-2">
                      <Landmark className="h-4 w-4 text-muted-foreground" />
                      Организация
                    </label>
                    <ReferenceSelect
                      key={tenantSelectKey}
                      fetchFn={async (params) => {
                        const response = await readTenantsTenantsGet({
                          skip: params.skip,
                          limit: params.limit,
                          search: params.search,
                        });
                        const items: ReferenceItem[] = (
                          response?.data?.items ?? []
                        ).map((t) => ({ id: t.id, name: t.name }));
                        return { items, total: response?.data?.total ?? 0 };
                      }}
                      queryKey={["tenants-for-role"]}
                      value={selectedTenantId}
                      onValueChange={handleTenantChange}
                      placeholder="Выберите организацию..."
                      selectedLabel={selectedTenantName || "Выберите организацию..."}
                      heading="Организации"
                    />
                    {hasTenantChanges && (
                      <p className="text-xs text-amber-600">
                        ⚠ Организация изменена. Сохраните роль для применения изменений.
                      </p>
                    )}
                  </div>
                )}

                <div className="space-y-2">
                  <label className="text-sm font-medium">Название роли</label>
                  <Controller
                    name="name"
                    control={control}
                    render={({ field, fieldState }) => (
                      <>
                        <Input {...field} placeholder="Например: Бухгалтер" />
                        {fieldState.error && (
                          <p className="text-xs text-destructive">
                            {fieldState.error.message}
                          </p>
                        )}
                      </>
                    )}
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium">Описание</label>
                  <Controller
                    name="description"
                    control={control}
                    render={({ field }) => (
                      <Textarea {...field} placeholder="Описание роли..." rows={3} />
                    )}
                  />
                </div>
              </TabsContent>

              <TabsContent value="sections" className="space-y-4 mt-0">
                <Controller
                  name="section_ids"
                  control={control}
                  render={({ field }) => (
                    <ReferenceMultiSelectChips
                      fetchFn={async (params) => {
                        const response = await getSectionsSectionsGet({
                          skip: params.skip,
                          limit: params.limit,
                          search: params.search,
                          target_tenant_id: effectiveTenantId,
                        });
                        const items = (response?.data?.items ?? []).map(
                          (item: unknown) => {
                            const typedItem = item as {
                              id: string;
                              name: string;
                              description?: string | null;
                            };
                            return {
                              id: typedItem.id,
                              name: typedItem.name,
                              description: typedItem.description,
                            };
                          },
                        );
                        return { items, total: response?.data?.total ?? 0 };
                      }}
                      queryKey={["sections", effectiveTenantId]}
                      value={field.value ?? []}
                      onValueChange={field.onChange}
                      allItems={sections.map((s) => ({
                        id: s.id,
                        name: s.name,
                      }))}
                      placeholder="Разделы доступа"
                      limit={100}
                      heading="Доступные разделы"
                      columns={[{ column: "description", label: "Описание" }]}
                    />
                  )}
                />
              </TabsContent>

              <TabsContent value="permissions" className="space-y-4 mt-0 h-full">
                <PermissionsTab
                  permissions={permissions}
                  onPermissionsChange={setPermissions}
                  tenantId={effectiveTenantId}
                  // ✅ roleName из формы (гайд п.19)
                  roleName={watchedName || effectiveRole?.name || ""}
                />
              </TabsContent>

              <TabsContent value="users" className="space-y-4 mt-0">
                {isUsersLoading ? (
                  <div className="flex items-center justify-center h-40">
                    <Loader2 className="h-6 w-6 animate-spin" />
                  </div>
                ) : (
                  <UsersTab
                    users={usersDraft}
                    onUsersChange={setUsersDraft}
                    allUsers={
                      allUsers as unknown as import("@/api/generated/coolERP.schemas").UserResponseSchema[]
                    }
                    initialUserIds={initialUserIds}
                  />
                )}
              </TabsContent>
            </div>
          </Tabs>

          <DialogFooter className="px-6 pt-4 pb-6 border-t bg-muted/20 shrink-0">
            <div className="flex flex-col sm:flex-row justify-between items-center w-full gap-4">
              <span className="text-xs text-muted-foreground">
                {hasAnyChanges || isCopy ? "Есть изменения" : ""}
              </span>
              <div className="flex gap-3 items-center w-full sm:w-auto">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1 sm:flex-none sm:min-w-[100px]"
                  onClick={() => handleOpenChange(false)}
                >
                  {hasAnyChanges || isCopy ? "Отмена" : "Закрыть"}
                </Button>
                <Button
                  type="submit"
                  disabled={!hasAnyChanges && !isCopy}
                  className="flex-1 sm:flex-none sm:min-w-[100px]"
                >
                  {saveMutation.isPending && (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  )}
                  <Check className="mr-2 h-4 w-4" />
                  Сохранить
                </Button>
              </div>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}