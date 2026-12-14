// frontend/src/core/doctypes/DoctypesCustomFields.tsx
import type { Control, FieldErrors } from "react-hook-form";
import { Controller } from "react-hook-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CheckCircle2, PauseCircle } from "lucide-react";
import { ReferenceSelect } from "@/lib/reusable/ReferenceSelect";
import { TenantReferenceMultiSelect } from "@/lib/reusable/TenantReferenceMultiSelect";
import { getDomainsDomainsGet } from "@/api/generated/domains/domains";
import { FieldBlock } from "@/lib/form-blocks";
import type { DoctypeFormData } from "./schemas";

interface DoctypesCustomFieldsProps {
    control: Control<DoctypeFormData>;
    errors: FieldErrors<DoctypeFormData>;
    readOnly: boolean;
    formId: string;
    initialDomainName?: string;
    isEdit: boolean;
}

export const DoctypesCustomFields = ({
    control, errors, readOnly, formId, initialDomainName, isEdit,
}: DoctypesCustomFieldsProps) => {
    // Компонент для отображения иконки и текста
    const switchLabel = (value: boolean, onText: string, offText: string) => (
        <Label
            className={`flex items-center gap-2 cursor-pointer font-medium transition-colors text-xs ${value ? "text-green-600 dark:text-green-400" : "text-muted-foreground"
                }`}
        >
            {value ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <PauseCircle className="h-4 w-4 shrink-0" />}
            {value ? onText : offText}
        </Label>
    );

    return (
        <div className="space-y-4">
            {/* ✅ Код + Название */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FieldBlock label="Код (системное имя)" error={errors.doctype?.message as string | undefined}>
                    <Controller
                        name="doctype"
                        control={control}
                        render={({ field }) => (
                            <Input
                                {...field}
                                id={`${formId}-doctype`}
                                placeholder="например, invoices"
                                maxLength={64}
                                disabled={readOnly || isEdit}
                            />
                        )}
                    />
                </FieldBlock>
                <FieldBlock label="Название" error={errors.doctype_name?.message as string | undefined}>
                    <Controller
                        name="doctype_name"
                        control={control}
                        render={({ field }) => (
                            <Input
                                {...field}
                                id={`${formId}-doctype_name`}
                                placeholder="например, Счета-фактуры"
                                maxLength={255}
                                disabled={readOnly}
                            />
                        )}
                    />
                </FieldBlock>
            </div>

            {/* ✅ Домен + Активен (без тумблера) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <FieldBlock label="Домен" error={errors.domain_id?.message as string | undefined}>
                    <Controller
                        name="domain_id"
                        control={control}
                        render={({ field }) => (
                            <ReferenceSelect
                                fetchFn={async (params) => {
                                    const response = await getDomainsDomainsGet(params);
                                    return {
                                        items: response?.data?.items ?? [],
                                        total: response?.data?.total ?? 0,
                                    };
                                }}
                                queryKey={["domains"]}
                                value={field.value}
                                onValueChange={field.onChange}
                                placeholder="Выберите домен..."
                                selectedLabel={initialDomainName ?? "Выберите домен..."}
                                limit={50}
                                heading="Домены"
                                columns={[{ column: "description", label: "Описание" }]}
                                disabled={readOnly}
                            />
                        )}
                    />
                </FieldBlock>
                <div className="flex items-center gap-2 pb-2.5">
                    <Controller
                        name="is_active"
                        control={control}
                        render={({ field }) => (
                            <div
                                className={`flex items-center gap-2 ${readOnly ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
                                onClick={() => !readOnly && field.onChange(!(field.value ?? true))}
                            >
                                {switchLabel(field.value ?? true, "Активен", "Неактивен")}
                            </div>
                        )}
                    />
                </div>
            </div>

            <FieldBlock label="Описание">
                <Controller
                    name="description"
                    control={control}
                    render={({ field }) => (
                        <Input {...field} id={`${formId}-description`} value={field.value ?? ""} disabled={readOnly} />
                    )}
                />
            </FieldBlock>

            <FieldBlock label="Доступно организациям (Tenant)">
                <Controller
                    name="tenant_ids"
                    control={control}
                    render={({ field }) => (
                        <TenantReferenceMultiSelect value={field.value ?? []} onChange={field.onChange} />
                    )}
                />
            </FieldBlock>

            <div className="space-y-4 p-4 border rounded-md bg-muted/30">
                <Label className="text-sm font-semibold">Доступ на основе тэгов (ABAC)</Label>
                <p className="text-xs text-muted-foreground">
                    Глобальные настройки для всех документов данного типа.
                </p>

                {/* ✅ Разрешающие тэги */}
                <div className="flex items-center justify-between gap-4">
                    <div className="flex-1">
                        <Label className="text-sm font-normal">Разрешающие тэги</Label>
                        <p className="text-xs text-muted-foreground">
                            Документ доступен пользователям с хотя бы одним тегом из списка
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <Controller
                            name="apply_or_tags"
                            control={control}
                            render={({ field }) => (
                                <div
                                    className={`flex items-center gap-2 ${readOnly ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
                                    onClick={() => !readOnly && field.onChange(!(field.value ?? false))}
                                >
                                    {switchLabel(field.value ?? false, "Применён", "Выключен")}
                                </div>
                            )}
                        />
                    </div>
                </div>

                {/* ✅ Обязательные теги */}
                <div className="flex items-center justify-between gap-4">
                    <div className="flex-1">
                        <Label className="text-sm font-normal">Обязательные теги</Label>
                        <p className="text-xs text-muted-foreground">
                            Документ доступен только пользователям, имеющим все указанные теги
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <Controller
                            name="apply_and_tags"
                            control={control}
                            render={({ field }) => (
                                <div
                                    className={`flex items-center gap-2 ${readOnly ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
                                    onClick={() => !readOnly && field.onChange(!(field.value ?? false))}
                                >
                                    {switchLabel(field.value ?? false, "Применён", "Выключен")}
                                </div>
                            )}
                        />
                    </div>
                </div>

                {/* ✅ Аудит чтения */}
                <div className="flex items-center justify-between gap-4">
                    <div className="flex-1">
                        <Label className="text-sm font-normal">Аудит чтения</Label>
                        <p className="text-xs text-muted-foreground">
                            Регистрировать события чтения документов данного типа
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <Controller
                            name="audit_read"
                            control={control}
                            render={({ field }) => (
                                <div
                                    className={`flex items-center gap-2 ${readOnly ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
                                    onClick={() => !readOnly && field.onChange(!(field.value ?? false))}
                                >
                                    {switchLabel(field.value ?? false, "Включён", "Выключен")}
                                </div>
                            )}
                        />
                    </div>
                </div>
            </div>
        </div>
    );
};