// frontend/src/lib/reusable/TenantReferenceMultiSelect.tsx
import { ReferenceMultiSelectChips } from "@/lib/reusable/ReferenceMultiSelectChips";
import { useReadTenantsTenantsGet } from "@/api/generated/tenants/tenants";

interface TenantReferenceMultiSelectProps {
    value?: string[];
    onChange: (value: string[]) => void;
    readOnly?: boolean;
    placeholder?: string;
    heading?: string;
}

/**
 * Общий виджет выбора организаций (тенантов).
 * Живёт в lib/reusable, потому что это переиспользуемый reference-компонент,
 * а не часть фичи "Тенанты". Импортируется из core/* без горизонтальных связей.
 */
export function TenantReferenceMultiSelect({
    value = [],
    onChange,
    readOnly = false,
    placeholder = "Доступно организациям",
    heading = "Выбор организаций",
}: TenantReferenceMultiSelectProps) {
    const { data } = useReadTenantsTenantsGet({ limit: 1000 });
    const tenants = data?.data?.items ?? [];

    return (
        <ReferenceMultiSelectChips
            fetchFn={async (params) => {
                const search = (params.search ?? "").toLowerCase();
                const filtered = tenants.filter((t) => {
                    const name = (t.name ?? "").toLowerCase();
                    return !search || name.includes(search);
                });
                return { items: filtered, total: filtered.length };
            }}
            queryKey={["tenants", "multi-select"]}
            value={value}
            onValueChange={onChange}
            allItems={tenants}
            placeholder={placeholder}
            heading={heading}
            readOnly={readOnly}
        />
    );
}