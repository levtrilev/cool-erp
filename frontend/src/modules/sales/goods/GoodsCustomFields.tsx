// frontend/src/modules/sales/goods/GoodsCustomFields.tsx
import { useCallback } from "react";
import type { Control, FieldErrors, UseFormSetValue } from "react-hook-form";
import { Controller } from "react-hook-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ReferenceSelect } from "@/lib/reusable/ReferenceSelect";
import {
  getSalesItemTypesSalesItemTypesGet,
  getSalesItemTypeSalesItemTypesItemTypeIdGet,
} from "@/api/generated/sales-item-types/sales-item-types";
import type { GoodFormData } from "./schemas";

interface GoodsCustomFieldsProps {
  control: Control<GoodFormData>;
  errors: FieldErrors<GoodFormData>;
  readOnly: boolean;
  setValue: UseFormSetValue<GoodFormData>;
  itemTypeName?: string;
}

export const GoodsCustomFields = ({
  control,
  errors,
  readOnly,
  setValue,
  itemTypeName,
}: GoodsCustomFieldsProps) => {
  const syncBaseUom = useCallback(
    (itemTypeId: string): void => {
      if (!itemTypeId) {
        setValue("base_uom", "");
        return;
      }
      void (async () => {
        try {
          const response =
            await getSalesItemTypeSalesItemTypesItemTypeIdGet(itemTypeId);
          setValue("base_uom", response?.data?.base_uom ?? "");
        } catch {
          // Тип недоступен — base_uom остаётся прежним
        }
      })();
    },
    [setValue],
  );

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="good-name">
          Название <span className="text-destructive">*</span>
        </Label>
        <Controller
          name="name"
          control={control}
          render={({ field }) => (
            <Input
              id="good-name"
              {...field}
              placeholder="Например: Ноутбук Dell XPS 15"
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
        <Label htmlFor="good-description">Описание</Label>
        <Controller
          name="description"
          control={control}
          render={({ field }) => (
            <Textarea
              id="good-description"
              {...field}
              value={field.value ?? ""}
              placeholder="Описание товара..."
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

      {/* ✅ Изменено на grid-cols-1 (на мобилке) и sm:grid-cols-2 (на десктопе) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Тип номенклатуры</Label>
          <Controller
            name="item_type_id"
            control={control}
            render={({ field }) => (
              <ReferenceSelect
                fetchFn={async (params) => {
                  const response = await getSalesItemTypesSalesItemTypesGet({
                    skip: params.skip,
                    limit: params.limit,
                    search: params.search,
                  });
                  const items = (response?.data?.items ?? []).map((item) => ({
                    id: item.id,
                    name: item.name,
                  }));
                  return { items, total: response?.data?.total ?? 0 };
                }}
                queryKey={["sales-item-types"]}
                value={field.value ?? ""}
                onValueChange={(value) => {
                  field.onChange(value);
                  syncBaseUom(value);
                }}
                placeholder="Выберите тип номенклатуры..."
                selectedLabel={itemTypeName ?? "Выберите тип номенклатуры..."}
                heading="Типы номенклатуры"
                limit={50}
                disabled={readOnly}
              />
            )}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="good-base-uom">Единица измерения основная</Label>
          <Controller
            name="base_uom"
            control={control}
            render={({ field }) => (
              <Input
                id="good-base-uom"
                {...field}
                value={field.value ?? ""}
                placeholder="—"
                maxLength={64}
                disabled
              />
            )}
          />
          <p className="text-xs text-muted-foreground">
            Заполняется автоматически из выбранного типа номенклатуры
          </p>
        </div>
      </div>
    </div>
  );
};