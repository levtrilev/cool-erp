// frontend/src/core/tenants/TenantCustomFields.tsx
import { Controller } from "react-hook-form";
import type { Control, FieldErrors } from "react-hook-form";
import { CheckCircle2, PauseCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import type { TenantFormData } from "./schemas";

interface TenantCustomFieldsProps {
    control: Control<TenantFormData>;
    errors: FieldErrors<TenantFormData>;
    readOnly: boolean;
    formId: string;
}

export const TenantCustomFields = ({
    control,
    errors,
    readOnly,
    formId,
}: TenantCustomFieldsProps) => {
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
                            placeholder="Например: ООО «Ромашка»"
                            maxLength={128}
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
                            placeholder="Описание организации..."
                            rows={3}
                            disabled={readOnly}
                        />
                    )}
                />
                {errors.description && (
                    <p className="text-xs text-destructive">
                        {errors.description.message}
                    </p>
                )}
            </div>

            {/* ✅ Switch + Label в обёртке (гайд п.8) */}
            <Controller
                name="active"
                control={control}
                render={({ field }) => (
                    <div className="flex items-center gap-2">
                        <Switch
                            id={`${formId}-active`}
                            checked={field.value ?? false}
                            onCheckedChange={field.onChange}
                            disabled={readOnly}
                        />
                        <Label
                            htmlFor={`${formId}-active`}
                            className={`flex items-center gap-2 cursor-pointer font-medium transition-colors ${field.value
                                    ? "text-green-600 dark:text-green-400"
                                    : "text-muted-foreground"
                                }`}
                        >
                            {field.value ? (
                                <CheckCircle2 className="h-4 w-4 shrink-0" />
                            ) : (
                                <PauseCircle className="h-4 w-4 shrink-0" />
                            )}
                            {field.value
                                ? "Организация активна"
                                : "Организация приостановлена"}
                        </Label>
                    </div>
                )}
            />
        </div>
    );
};