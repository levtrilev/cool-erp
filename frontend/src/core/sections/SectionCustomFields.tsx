// frontend/src/core/sections/SectionCustomFields.tsx
import { Controller } from "react-hook-form";
import type { Control, FieldErrors } from "react-hook-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ReferenceSelect } from "@/lib/reusable/ReferenceSelect";
import { readTenantsTenantsGet } from "@/api/generated/tenants/tenants";
import type { SectionFormData } from "./schemas";
import type { SectionResponseSchema } from "@/api/generated/coolERP.schemas";

interface SectionCustomFieldsProps {
    control: Control<SectionFormData>;
    errors: FieldErrors<SectionFormData>;
    readOnly: boolean;
    formId: string;
    initialData: SectionResponseSchema | null;
}

export const SectionCustomFields = ({
    control,
    errors,
    readOnly,
    formId,
    initialData,
}: SectionCustomFieldsProps) => {
    return (
        <div className="space-y-4">
            <div className="space-y-2">
                <Label htmlFor={`${formId}-name`}>
                    Название <span className="text-destructive">*</span>
                </Label>
                <Controller
                    name="name"
                    control={control}
                    render={({ field }) => (
                        <Input
                            id={`${formId}-name`}
                            {...field}
                            placeholder="Введите название раздела"
                            maxLength={255}
                            disabled={readOnly}
                        />
                    )}
                />
                {errors.name && (
                    <p className="text-xs text-destructive">{errors.name.message}</p>
                )}
            </div>

            <div className="space-y-2">
                <Label htmlFor={`${formId}-description`}>Описание</Label>
                <Controller
                    name="description"
                    control={control}
                    render={({ field }) => (
                        <Textarea
                            id={`${formId}-description`}
                            {...field}
                            value={field.value ?? ""}
                            rows={3}
                            placeholder="Введите описание..."
                            disabled={readOnly}
                        />
                    )}
                />
            </div>

            {initialData && (
                <div className="space-y-2">
                    <Label>Организация</Label>
                    <Controller
                        name="tenant_id"
                        control={control}
                        render={({ field }) => (
                            <ReferenceSelect
                                fetchFn={async (params) => {
                                    const response = await readTenantsTenantsGet(params);
                                    return {
                                        items: response?.data?.items ?? [],
                                        total: response?.data?.total ?? 0,
                                    };
                                }}
                                queryKey={["tenants", "active"]}
                                value={field.value ?? ""}
                                onValueChange={field.onChange}
                                placeholder="Организация"
                                selectedLabel={initialData?.tenant_name ?? "Организация"}
                                heading="Организации"
                                limit={50}
                                disabled
                            />
                        )}
                    />
                    <p className="text-xs text-muted-foreground">
                        Организацию раздела изменить нельзя
                    </p>
                </div>
            )}
        </div>
    );
};