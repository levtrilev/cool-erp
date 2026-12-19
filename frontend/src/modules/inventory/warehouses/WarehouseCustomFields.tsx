// frontend/src/modules/inventory/warehouses/WarehouseCustomFields.tsx
import { Controller } from "react-hook-form";
import type { Control, FieldErrors } from "react-hook-form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FieldBlock, FieldsGrid } from "@/lib/form-blocks";
import type { WarehouseFormData } from "./schemas";

interface WarehouseCustomFieldsProps {
    control: Control<WarehouseFormData>;
    errors: FieldErrors<WarehouseFormData>;
    readOnly: boolean;
}

export const WarehouseCustomFields = ({
    control,
    errors,
    readOnly,
}: WarehouseCustomFieldsProps) => (
    <FieldsGrid cols={1}>
        <FieldBlock
            label="Название"
            required
            htmlFor="wh-name"
            error={errors.name?.message as string | undefined}
        >
            <Controller
                name="name"
                control={control}
                render={({ field }) => (
                    <Input
                        id="wh-name"
                        {...field}
                        placeholder="Например: Центральный склад"
                        disabled={readOnly}
                    />
                )}
            />
        </FieldBlock>

        <FieldBlock
            label="Описание"
            htmlFor="wh-description"
            error={errors.description?.message as string | undefined}
        >
            <Controller
                name="description"
                control={control}
                render={({ field }) => (
                    <Textarea
                        id="wh-description"
                        {...field}
                        value={field.value ?? ""}
                        placeholder="Описание склада..."
                        rows={3}
                        disabled={readOnly}
                    />
                )}
            />
        </FieldBlock>
    </FieldsGrid>
);