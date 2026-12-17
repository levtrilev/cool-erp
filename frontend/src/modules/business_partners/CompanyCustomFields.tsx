// frontend/src/modules/business_partners/companies/CompanyCustomFields.tsx
import { Controller, type Control, type FieldErrors } from "react-hook-form";
import { CheckCircle2, PauseCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ReferenceSelect, type ReferenceItem } from "@/lib/reusable/ReferenceSelect";
import { SingleDatePicker } from "@/lib/reusable/SingleDatePicker";
import { getSectionsSectionsGet } from "@/api/generated/sections/sections";
import { listRegionsReplicaBusinessPartnersRegionsReplicaGet } from "@/api/generated/business-partners-regions-replica/business-partners-regions-replica";
import type { CompanyFormData } from "./schemas";

interface CompanyCustomFieldsProps {
    control: Control<CompanyFormData>;
    errors: FieldErrors<CompanyFormData>;
    readOnly: boolean;
    hasBasicsChanges: boolean;
    hasContactsChanges: boolean;
    hasDocumentChanges: boolean;
    currentTenantName: string | undefined;
    currentTenantId: string | undefined;
    initialRegionName: string | undefined;
    initialSectionName: string | undefined;
}

export const CompanyCustomFields = ({
    control,
    errors,
    readOnly,
    hasBasicsChanges,
    hasContactsChanges,
    hasDocumentChanges,
    currentTenantName,
    currentTenantId,
    initialRegionName,
    initialSectionName,
}: CompanyCustomFieldsProps) => {
    return (
        <Tabs defaultValue="main" className="w-full">
            <TabsList className="grid w-full grid-cols-3 h-auto gap-1 p-1">
                <TabsTrigger
                    value="main"
                    className="relative text-xs sm:text-sm px-1 sm:px-3 py-2 h-full whitespace-normal leading-tight"
                >
                    Основное
                    {hasBasicsChanges && (
                        <span className="absolute -top-1 -right-1 text-amber-500 text-xl font-bold leading-none">*</span>
                    )}
                </TabsTrigger>
                <TabsTrigger
                    value="contacts"
                    className="relative text-xs sm:text-sm px-1 sm:px-3 py-2 h-full whitespace-normal leading-tight"
                >
                    Адреса и контакты
                    {hasContactsChanges && (
                        <span className="absolute -top-1 -right-1 text-amber-500 text-xl font-bold leading-none">*</span>
                    )}
                </TabsTrigger>
                <TabsTrigger
                    value="document"
                    className="relative text-xs sm:text-sm px-1 sm:px-3 py-2 h-full whitespace-normal leading-tight"
                >
                    Документ
                    {hasDocumentChanges && (
                        <span className="absolute -top-1 -right-1 text-amber-500 text-xl font-bold leading-none">*</span>
                    )}
                </TabsTrigger>
            </TabsList>

            {/* ВКЛАДКА 1: ОСНОВНОЕ */}
            <TabsContent value="main" className="space-y-4 mt-4 min-h-[330px]">
                <div className="space-y-2">
                    <Label>Полное наименование</Label>
                    <Controller
                        name="fullname"
                        control={control}
                        render={({ field }) => (
                            <Textarea
                                {...field}
                                placeholder="Полное юридическое наименование"
                                rows={2}
                                disabled={readOnly}
                            />
                        )}
                    />
                    {errors.fullname && (
                        <p className="text-xs text-destructive">{errors.fullname.message}</p>
                    )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                        <Label>ИНН</Label>
                        <Controller
                            name="inn"
                            control={control}
                            render={({ field }) => (
                                <Input
                                    {...field}
                                    placeholder="10 цифр для юрлица"
                                    disabled={readOnly}
                                />
                            )}
                        />
                        {errors.inn && (
                            <p className="text-xs text-destructive">{errors.inn.message}</p>
                        )}
                    </div>
                    <div className="space-y-2">
                        <Label>КПП</Label>
                        <Controller
                            name="kpp"
                            control={control}
                            render={({ field }) => (
                                <Input {...field} placeholder="9 цифр" disabled={readOnly} />
                            )}
                        />
                        {errors.kpp && (
                            <p className="text-xs text-destructive">{errors.kpp.message}</p>
                        )}
                    </div>
                </div>

                <div className="space-y-2">
                    <Label>Регион</Label>
                    <Controller
                        name="region_id"
                        control={control}
                        render={({ field }) => (
                            <ReferenceSelect
                                fetchFn={async (params) => {
                                    const response =
                                        await listRegionsReplicaBusinessPartnersRegionsReplicaGet({
                                            skip: params.skip,
                                            limit: params.limit,
                                            search: params.search,
                                        });
                                    type ReplicaItem = {
                                        region_id: string;
                                        name: string;
                                        capital?: string | null;
                                        area?: string | null;
                                    };
                                    const items: ReferenceItem[] = (
                                        response?.data?.items ?? []
                                    ).map((item: ReplicaItem) => ({
                                        id: item.region_id,
                                        name: item.name,
                                        description: item.area ?? item.capital ?? undefined,
                                    }));
                                    return { items, total: response?.data?.total ?? 0 };
                                }}
                                queryKey={["business-partners", "regions-replica"]}
                                value={field.value || ""}
                                onValueChange={field.onChange}
                                placeholder="Выберите регион..."
                                selectedLabel={initialRegionName ?? "Выберите регион..."}
                                heading="Регионы"
                                limit={50}
                                columns={[{ column: "description", label: "Область / округ" }]}
                                disabled={readOnly}
                            />
                        )}
                    />
                    {errors.region_id && (
                        <p className="text-xs text-destructive">{errors.region_id.message}</p>
                    )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Controller
                        name="is_customer"
                        control={control}
                        render={({ field }) => (
                            <div className="flex items-center gap-2">
                                <Switch
                                    id="is_customer"
                                    checked={field.value ?? false}
                                    onCheckedChange={field.onChange}
                                    disabled={readOnly}
                                />
                                <Label
                                    htmlFor="is_customer"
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
                                    Клиент
                                </Label>
                            </div>
                        )}
                    />
                    <Controller
                        name="is_supplier"
                        control={control}
                        render={({ field }) => (
                            <div className="flex items-center gap-2">
                                <Switch
                                    id="is_supplier"
                                    checked={field.value ?? false}
                                    onCheckedChange={field.onChange}
                                    disabled={readOnly}
                                />
                                <Label
                                    htmlFor="is_supplier"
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
                                    Поставщик
                                </Label>
                            </div>
                        )}
                    />
                </div>
            </TabsContent>

            {/* ВКЛАДКА 2: АДРЕСА И КОНТАКТЫ */}
            <TabsContent value="contacts" className="space-y-4 mt-4 min-h-[330px]">
                <div className="space-y-2">
                    <Label>Юридический адрес</Label>
                    <Controller
                        name="address_legal"
                        control={control}
                        render={({ field }) => (
                            <Textarea
                                {...field}
                                rows={2}
                                placeholder="Юридический адрес"
                                disabled={readOnly}
                            />
                        )}
                    />
                    {errors.address_legal && (
                        <p className="text-xs text-destructive">{errors.address_legal.message}</p>
                    )}
                </div>

                <div className="space-y-2">
                    <Label>Фактический адрес</Label>
                    <Controller
                        name="address_fact"
                        control={control}
                        render={({ field }) => (
                            <Textarea
                                {...field}
                                rows={2}
                                placeholder="Фактический адрес"
                                disabled={readOnly}
                            />
                        )}
                    />
                    {errors.address_fact && (
                        <p className="text-xs text-destructive">{errors.address_fact.message}</p>
                    )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                        <Label>Телефон</Label>
                        <Controller
                            name="phone"
                            control={control}
                            render={({ field }) => (
                                <Input
                                    {...field}
                                    placeholder="+7 (999) 123-45-67"
                                    disabled={readOnly}
                                />
                            )}
                        />
                        {errors.phone && (
                            <p className="text-xs text-destructive">{errors.phone.message}</p>
                        )}
                    </div>
                    <div className="space-y-2">
                        <Label>Email</Label>
                        <Controller
                            name="email"
                            control={control}
                            render={({ field }) => (
                                <Input
                                    {...field}
                                    placeholder="info@example.com"
                                    disabled={readOnly}
                                />
                            )}
                        />
                        {errors.email && (
                            <p className="text-xs text-destructive">{errors.email.message}</p>
                        )}
                    </div>
                </div>

                <div className="space-y-2">
                    <Label>Контактное лицо</Label>
                    <Controller
                        name="contact"
                        control={control}
                        render={({ field }) => (
                            <Input
                                {...field}
                                placeholder="ФИО, должность"
                                disabled={readOnly}
                            />
                        )}
                    />
                    {errors.contact && (
                        <p className="text-xs text-destructive">{errors.contact.message}</p>
                    )}
                </div>
            </TabsContent>

            {/* ВКЛАДКА 3: ДОКУМЕНТ */}
            <TabsContent value="document" className="space-y-4 mt-4 min-h-[330px]">
                <div className="space-y-2">
                    <Label className="text-sm font-medium">Организация</Label>
                    <div className="px-3 py-2 rounded-md border bg-muted/50 text-sm">
                        {currentTenantName || "—"}
                    </div>
                </div>

                <div className="space-y-2">
                    <Label>
                        Раздел доступа <span className="text-destructive">*</span>
                    </Label>
                    <Controller
                        name="section_id"
                        control={control}
                        render={({ field }) => (
                            <ReferenceSelect
                                fetchFn={async (params) => {
                                    const response = await getSectionsSectionsGet({
                                        skip: params.skip,
                                        limit: params.limit,
                                        search: params.search,
                                        target_tenant_id: currentTenantId,
                                    });
                                    const items: ReferenceItem[] = (
                                        response?.data?.items ?? []
                                    ).map((item: unknown) => {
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
                                    });
                                    return { items, total: response?.data?.total ?? 0 };
                                }}
                                queryKey={["sections", "companies", currentTenantId || ""]}
                                value={field.value}
                                onValueChange={field.onChange}
                                placeholder="Выберите раздел..."
                                selectedLabel={initialSectionName ?? "Выберите раздел..."}
                                heading="Разделы доступа"
                                limit={50}
                                columns={[{ column: "description", label: "Описание" }]}
                                disabled={readOnly}
                            />
                        )}
                    />
                    {errors.section_id && (
                        <p className="text-xs text-destructive">{errors.section_id.message}</p>
                    )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                        <Label>Номер документа</Label>
                        <Controller
                            name="doc_number"
                            control={control}
                            render={({ field }) => (
                                <Input
                                    {...field}
                                    placeholder="Например: КМП-001"
                                    disabled={readOnly}
                                />
                            )}
                        />
                        {errors.doc_number && (
                            <p className="text-xs text-destructive">{errors.doc_number.message}</p>
                        )}
                    </div>
                    <div className="space-y-2">
                        <Label>Дата документа</Label>
                        <Controller
                            name="doc_date"
                            control={control}
                            render={({ field }) => (
                                <SingleDatePicker
                                    value={field.value}
                                    onChange={field.onChange}
                                    placeholder="Выберите дату"
                                    disabled={readOnly}
                                />
                            )}
                        />
                        {errors.doc_date && (
                            <p className="text-xs text-destructive">{errors.doc_date.message}</p>
                        )}
                    </div>
                </div>
            </TabsContent>
        </Tabs>
    );
};