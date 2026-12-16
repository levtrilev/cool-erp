// frontend/src/core/domains/EditDomainModal.tsx
import { useState } from "react";
import { Controller } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, PauseCircle, Loader2, Check, X } from "lucide-react";
import { useMediaQuery } from "@/components/hooks/useMediaQuery"

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";

import { useCreateDomainDomainsPost, useUpdateDomainDomainsDomainIdPut } from "@/api/generated/domains/domains";
import { useGetDoctypesDoctypesGet } from "@/api/generated/doctypes/doctypes";
import { EditDoctypeModal } from "@/core/doctypes/EditDoctypeModal";
import { DoctypeResponseSchema, DomainResponseSchema } from "@/api/generated/coolERP.schemas";

import { DocumentFormShell, type DocumentDialogSize } from "@/lib/document-form/DocumentFormShell";
import { useDocumentSave } from "@/lib/document-form/useDocumentSave";

import {
  domainFormSchema,
  DOMAIN_CREATE_DEFAULTS,
  type DomainFormData,
} from "./schemas";

const DOMAIN_DIALOG_SIZE: DocumentDialogSize = {
  width: 720,
  minWidth: 0,
  minHeight: 0,
  maxWidth: "92vw",
  maxHeight: "90vh",
};

interface EditDomainModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialData: DomainResponseSchema | null;
  onSaved: (id: string, name?: string) => Promise<void>;
  copyFromDomain?: DomainResponseSchema | null;
}

export const EditDomainModal = ({
  open,
  onOpenChange,
  initialData,
  onSaved,
  copyFromDomain = null,
}: EditDomainModalProps) => {
  const queryClient = useQueryClient();
  const createMutation = useCreateDomainDomainsPost();
  const updateMutation = useUpdateDomainDomainsDomainIdPut();
  const isMobile = useMediaQuery("(max-width: 1023px)");

  const isCopy = copyFromDomain !== null && initialData === null;
  const sourceDomain = copyFromDomain ?? initialData ?? null;

  const docForm = useDocumentSave<
    DomainFormData,
    DomainResponseSchema,
    Parameters<typeof createMutation.mutateAsync>[0]["data"],
    Parameters<typeof updateMutation.mutateAsync>[0]["data"]
  >({
    entityLabel: "домен",
    formSchema: domainFormSchema,          // ✅ без as any
    createDefaults: DOMAIN_CREATE_DEFAULTS, // ✅ без as any
    initialData,
    copySource: copyFromDomain,
    readOnly: false,
    open,
    onOpenChange,
    onSaved,
    queryKey: ["domains"],
    formId: "domain-form",
    createStatusEnum: {},
    buildCopyTitle: (source) => `${source.name} (копия)`,
    buildEditDefaults: (source, isCopyMode, defaults) => ({
      ...defaults,
      name: isCopyMode ? `${source.name} (копия)` : source.name,
      description: source.description ?? "",
      prefix: isCopyMode ? "" : (source.prefix ?? ""),
      is_active: source.is_active,
    }),
    buildCreatePayload: (formData) => ({
      name: formData.name,
      description: formData.description || null,
      prefix: formData.prefix || null,
      is_active: formData.is_active ?? true,
    }),
    buildUpdatePayload: (formData) => ({
      name: formData.name,
      description: formData.description || null,
      prefix: formData.prefix || null,
      is_active: formData.is_active ?? true,
    }),
    callCreate: (payload) => createMutation.mutateAsync({ data: payload }),
    callUpdate: (id, payload) => updateMutation.mutateAsync({ domainId: id, data: payload }),
    getEntityId: (entity) => entity.id,
    getEntityName: (entity) => entity.name,
    getEntityVersion: () => 0,
  });

  // ================================================================
  // ВКЛАДКА «ТИПЫ ДОКУМЕНТОВ»
  // ================================================================
  const { data: doctypesData, isLoading: isDoctypesLoading } =
    useGetDoctypesDoctypesGet(
      { domain_id: sourceDomain?.id, skip: 0, limit: 1000 },
      { query: { enabled: open && !!sourceDomain?.id } },
    );

  const doctypes: DoctypeResponseSchema[] = doctypesData?.data?.items ?? [];

  const [editingDoctype, setEditingDoctype] = useState<DoctypeResponseSchema | null>(null);
  const [isDoctypeModalOpen, setIsDoctypeModalOpen] = useState(false);

  const openDoctypeEdit = (item: DoctypeResponseSchema) => {
    setEditingDoctype(item);
    setIsDoctypeModalOpen(true);
  };

  const handleDoctypeSaved = async () => {
    await queryClient.invalidateQueries({ queryKey: ["doctypes"] });
  };

  return (
    <>
      <DocumentFormShell
        docForm={docForm}
        open={open}
        dialogSize={DOMAIN_DIALOG_SIZE}
        titleCreate={isCopy ? `Копирование домена: ${sourceDomain?.name}` : "Новый домен"}
        titleEdit={`Редактировать домен: ${initialData?.name ?? ""}`}
        titleView="Просмотр домена (только чтение)"
        visibility={{ hideDocStatus: true, hideTags: true, hideDocNumber: true, hideDocDate: true }}
      >
        <Tabs defaultValue="main" className="w-full">
          <TabsList className="grid w-full grid-cols-2 h-auto gap-1 p-1">
            <TabsTrigger
              value="main"
              className="relative text-xs sm:text-sm px-1 sm:px-3 py-2 h-full whitespace-normal leading-tight"
            >
              Основное
            </TabsTrigger>
            <TabsTrigger
              value="doctypes"
              disabled={!sourceDomain}
              className="relative text-xs sm:text-sm px-1 sm:px-3 py-2 h-full whitespace-normal leading-tight"
            >
              Типы документов ({sourceDomain ? doctypes.length : 0})
            </TabsTrigger>
          </TabsList>

          {/* ВКЛАДКА 1: ОСНОВНОЕ */}
          <TabsContent value="main" className="space-y-4 mt-4 min-h-[330px]">
            <div className="space-y-2">
              <Label htmlFor="domain-name">
                Название <span className="text-destructive">*</span>
              </Label>
              <Controller
                name="name"
                control={docForm.control}
                render={({ field }) => (
                  <Input id="domain-name" {...field} placeholder="Например: Бизнес-партнёры" />
                )}
              />
              {docForm.errors.name && (
                <p className="text-xs text-destructive">{docForm.errors.name.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="domain-prefix">Префикс</Label>
              <Controller
                name="prefix"
                control={docForm.control}
                render={({ field }) => (
                  <Input
                    id="domain-prefix"
                    {...field}
                    value={field.value ?? ""}
                    placeholder="Например: bp"
                  />
                )}
              />
              {docForm.errors.prefix && (
                <p className="text-xs text-destructive">{docForm.errors.prefix.message}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="domain-description">Описание</Label>
              <Controller
                name="description"
                control={docForm.control}
                render={({ field }) => (
                  <Input
                    id="domain-description"
                    {...field}
                    value={field.value ?? ""}
                    placeholder="Описание домена"
                  />
                )}
              />
            </div>

            <div className="flex items-center gap-3">
              <Controller
                name="is_active"
                control={docForm.control}
                render={({ field }) => (
                  <>
                    <Switch
                      id="domain-is-active"
                      checked={field.value ?? true}
                      onCheckedChange={field.onChange}
                    />
                    <Label
                      htmlFor="domain-is-active"
                      className={`flex items-center gap-2 cursor-pointer font-medium transition-colors ${field.value
                        ? "text-green-600 dark:text-green-400"
                        : "text-red-500 dark:text-red-400"
                        }`}
                    >
                      {field.value ? (
                        <>
                          <CheckCircle2 className="h-4 w-4" /> Активен
                        </>
                      ) : (
                        <>
                          <PauseCircle className="h-4 w-4" /> Приостановлен
                        </>
                      )}
                    </Label>
                  </>
                )}
              />
            </div>
          </TabsContent>

          {/* ВКЛАДКА 2: ТИПЫ ДОКУМЕНТОВ */}
          <TabsContent value="doctypes" className="pt-4 min-h-[330px]">
            {isDoctypesLoading ? (
              <div className="flex items-center justify-center h-40">
                <Loader2 className="h-6 w-6 animate-spin" />
              </div>
            ) : doctypes.length === 0 ? (
              <div className="py-8 text-center text-muted-foreground">
                В домене нет типов документов
              </div>
            ) : isMobile ? (
              /* МОБИЛЬНАЯ ВЕРСИЯ: Карточки */
              <div className="space-y-3">
                {doctypes.map((item) => (
                  <div
                    key={item.id}
                    className="bg-card border rounded-lg p-3 flex flex-col gap-2 shadow-sm"
                  >
                    <div className="flex justify-between items-start border-b pb-2">
                      <button
                        type="button"
                        onClick={() => openDoctypeEdit(item)}
                        className="text-left text-link hover:underline font-medium truncate"
                      >
                        {item.doctype_name}
                      </button>
                      <span className="text-xs text-muted-foreground font-mono">
                        {item.doctype}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        Активен:{" "}
                        {item.is_active ? (
                          <Check className="h-4 w-4 text-green-600" />
                        ) : (
                          <X className="h-4 w-4 text-red-500" />
                        )}
                      </span>
                      <span className="flex items-center gap-1">
                        Разреш. теги:{" "}
                        {item.apply_or_tags ? (
                          <Check className="h-4 w-4 text-green-600" />
                        ) : (
                          <X className="h-4 w-4 text-muted-foreground" />
                        )}
                      </span>
                      <span className="flex items-center gap-1">
                        Обяз. теги:{" "}
                        {item.apply_and_tags ? (
                          <Check className="h-4 w-4 text-green-600" />
                        ) : (
                          <X className="h-4 w-4 text-muted-foreground" />
                        )}
                      </span>
                      <span className="flex items-center gap-1">
                        Организаций:{" "}
                        <span className="font-medium text-foreground">
                          {item.tenant_ids?.length ?? 0}
                        </span>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              /* ДЕСКТОПНАЯ ВЕРСИЯ: Таблица */
              <div className="overflow-x-auto">
                <Table className="table-fixed w-full">
                  <TableHeader className="sticky top-0 bg-background z-10 shadow-sm">
                    <TableRow className="h-10 hover:bg-transparent">
                      <TableHead>Код</TableHead>
                      <TableHead>Название</TableHead>
                      <TableHead className="text-center">Активен</TableHead>
                      <TableHead className="text-center">Разреш. теги</TableHead>
                      <TableHead className="text-center">Обяз. теги</TableHead>
                      <TableHead className="text-center">Организации</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {doctypes.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell className="py-1 align-top overflow-hidden">
                          <button
                            type="button"
                            onClick={() => openDoctypeEdit(item)}
                            className="text-left text-blue-600 hover:text-blue-800 hover:underline underline-offset-2 font-medium cursor-pointer w-full truncate block focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1 rounded-sm transition-colors"
                            title={item.doctype}
                          >
                            {item.doctype}
                          </button>
                        </TableCell>
                        <TableCell className="py-1 align-top overflow-hidden">
                          <div title={item.doctype_name} className="block w-full truncate">
                            {item.doctype_name}
                          </div>
                        </TableCell>
                        <TableCell className="py-1 align-top text-center">
                          {item.is_active ? (
                            <Check className="h-4 w-4 text-green-600 mx-auto" />
                          ) : (
                            <X className="h-4 w-4 text-red-500 mx-auto" />
                          )}
                        </TableCell>
                        <TableCell className="py-1 align-top text-center">
                          {item.apply_or_tags ? (
                            <Check className="h-4 w-4 text-green-600 mx-auto" />
                          ) : (
                            <X className="h-4 w-4 text-muted-foreground mx-auto" />
                          )}
                        </TableCell>
                        <TableCell className="py-1 align-top text-center">
                          {item.apply_and_tags ? (
                            <Check className="h-4 w-4 text-green-600 mx-auto" />
                          ) : (
                            <X className="h-4 w-4 text-muted-foreground mx-auto" />
                          )}
                        </TableCell>
                        <TableCell className="py-1 align-top text-center">
                          {item.tenant_ids?.length ?? 0}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            <p className="text-xs text-muted-foreground mt-2">
              Добавление и удаление типов документов выполняется на странице
              «Типы документов». Здесь — только просмотр и редактирование.
            </p>
          </TabsContent>
        </Tabs>
      </DocumentFormShell>

      <EditDoctypeModal
        open={isDoctypeModalOpen}
        onOpenChange={setIsDoctypeModalOpen}
        initialData={editingDoctype}
        onSaved={handleDoctypeSaved}
      />
    </>
  );
};