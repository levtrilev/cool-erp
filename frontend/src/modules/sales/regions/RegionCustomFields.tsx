// frontend/src/modules/sales/regions/RegionCustomFields.tsx
import { Controller, type Control, type FieldErrors } from "react-hook-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SingleDatePicker } from "@/lib/reusable/SingleDatePicker";
import type { RegionFormData } from "./schemas";
import { COMMON_SECTION_NAME } from "./regions.constants";

interface RegionCustomFieldsProps {
    control: Control<RegionFormData>;
    errors: FieldErrors<RegionFormData>;
    readOnly: boolean;
    hasBasicsChanges: boolean;
    hasDocumentChanges: boolean;
}

export const RegionCustomFields = ({
    control,
    errors,
    readOnly,
    hasBasicsChanges,
    hasDocumentChanges,
}: RegionCustomFieldsProps) => {
    return (
        <Tabs defaultValue="main" className="w-full">
            <TabsList className="grid w-full grid-cols-2 h-auto gap-1 p-1">
                <TabsTrigger
                    value="main"
                    className="relative text-xs sm:text-sm px-1 sm:px-3 py-2 h-full whitespace-normal leading-tight"
                >
                    Реквизиты
                    {hasBasicsChanges && (
                        <span className="absolute -top-1 -right-1 text-amber-500 text-xl font-bold leading-none">
                            *
                        </span>
                    )}
                </TabsTrigger>
                <TabsTrigger
                    value="document"
                    className="relative text-xs sm:text-sm px-1 sm:px-3 py-2 h-full whitespace-normal leading-tight"
                >
                    Документ
                    {hasDocumentChanges && (
                        <span className="absolute -top-1 -right-1 text-amber-500 text-xl font-bold leading-none">
                            *
                        </span>
                    )}
                </TabsTrigger>
            </TabsList>

            {/* ВКЛАДКА 1: РЕКВИЗИТЫ */}
            <TabsContent value="main" className="space-y-4 mt-4 min-h-[250px]">
                <div className="space-y-2">
                    <Label htmlFor="region-name">
                        Название региона <span className="text-destructive">*</span>
                    </Label>
                    <Controller
                        name="name"
                        control={control}
                        render={({ field }) => (
                            <Input
                                id="region-name"
                                {...field}
                                placeholder="Например: Сибирь"
                                disabled={readOnly}
                            />
                        )}
                    />
                    {errors.name && (
                        <p className="text-xs text-destructive">{errors.name.message}</p>
                    )}
                </div>

                <div className="space-y-2">
                    <Label htmlFor="region-capital">Административный центр</Label>
                    <Controller
                        name="capital"
                        control={control}
                        render={({ field }) => (
                            <Input
                                id="region-capital"
                                {...field}
                                placeholder="Например: Новосибирск"
                                disabled={readOnly}
                            />
                        )}
                    />
                    {errors.capital && (
                        <p className="text-xs text-destructive">{errors.capital.message}</p>
                    )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                        <Label htmlFor="region-code">Код региона</Label>
                        <Controller
                            name="code"
                            control={control}
                            render={({ field }) => (
                                <Input
                                    id="region-code"
                                    {...field}
                                    placeholder="Например: RU-SIB"
                                    disabled={readOnly}
                                />
                            )}
                        />
                        {errors.code && (
                            <p className="text-xs text-destructive">{errors.code.message}</p>
                        )}
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="region-area">Область / округ</Label>
                        <Controller
                            name="area"
                            control={control}
                            render={({ field }) => (
                                <Input
                                    id="region-area"
                                    {...field}
                                    placeholder="Например: Сибирский ФО"
                                    disabled={readOnly}
                                />
                            )}
                        />
                        {errors.area && (
                            <p className="text-xs text-destructive">{errors.area.message}</p>
                        )}
                    </div>
                </div>
            </TabsContent>

            {/* ВКЛАДКА 2: ДОКУМЕНТ */}
            <TabsContent value="document" className="space-y-4 mt-4 min-h-[250px]">
                {/* Раздел доступа: только чтение, фиксирован */}
                <div className="space-y-2">
                    <Label className="text-sm font-medium">Раздел доступа</Label>
                    <div className="px-3 py-2 rounded-md border bg-muted/50 text-sm">
                        {COMMON_SECTION_NAME}
                    </div>
                    <p className="text-xs text-muted-foreground">
                        Раздел фиксирован: регионы видны всем организациям (ТЗ §4.3)
                    </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                        <Label htmlFor="region-doc-number">Номер документа</Label>
                        <Controller
                            name="doc_number"
                            control={control}
                            render={({ field }) => (
                                <Input
                                    id="region-doc-number"
                                    {...field}
                                    placeholder="Например: РГН-001"
                                    disabled={readOnly}
                                />
                            )}
                        />
                        {errors.doc_number && (
                            <p className="text-xs text-destructive">
                                {errors.doc_number.message}
                            </p>
                        )}
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="region-doc-date">Дата документа</Label>
                        <Controller
                            name="doc_date"
                            control={control}
                            render={({ field }) => (
                                <SingleDatePicker
                                    id="region-doc-date"
                                    value={field.value}
                                    onChange={field.onChange}
                                    placeholder="Выберите дату"
                                    disabled={readOnly}
                                />
                            )}
                        />
                        {errors.doc_date && (
                            <p className="text-xs text-destructive">
                                {errors.doc_date.message}
                            </p>
                        )}
                    </div>
                </div>
            </TabsContent>
        </Tabs>
    );
};