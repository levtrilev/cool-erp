// frontend/src/modules/business_partners/components/CompaniesTable.tsx
import { useCallback, useMemo } from "react";
import { Copy, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/components/ui/tooltip";
import type { BpCompanyResponseSchema } from "@/api/generated/coolERP.schemas";
import {
    DocumentTable,
    type DocumentTableColumn,
} from "@/lib/reusable/DocumentTable/DocumentTable";
import { DocumentNameCell, NullableTextCell, DateCell } from "@/lib/reusable/DocumentTable/cells";
import {
    SORT_FILTER_COLUMNS,
    type ColumnId,
    type TableColumnId,
} from "../companies.constants";
import {
    getCompanyGroupDate,
    type CompanyResponseWithNames,
} from "../companies.utils";
import type { ColumnState, ColumnStates } from "@/lib/reusable/DocumentTable/ColumnHeaderMenu";

interface CompaniesTableProps {
    items: BpCompanyResponseSchema[];
    isFetching: boolean;
    widths: Record<TableColumnId, number>;
    handleMouseDown: (columnId: TableColumnId, e: React.MouseEvent) => void;
    columnStates: ColumnStates<ColumnId>;
    handleColumnChange: (id: ColumnId, patch: Partial<ColumnState>) => void;
    highlightedId: string | null;
    onEdit: (item: BpCompanyResponseSchema) => void;
    onCopy: (item: BpCompanyResponseSchema) => void;
    onDelete: (id: string) => void;
    sortColumnId: ColumnId | null;
    emptyState?: React.ReactNode;
}

const COLUMN_CLASSNAMES: Partial<Record<ColumnId, string>> = {
    name: "overflow-hidden",
    inn: "overflow-hidden text-muted-foreground",
    section_name: "overflow-hidden text-muted-foreground",
    region_name: "overflow-hidden text-muted-foreground",
    phone: "overflow-hidden text-muted-foreground",
    is_customer: "",
    is_supplier: "",
    updated_at: "text-xs text-muted-foreground",
};

export const CompaniesTable = ({
    items,
    isFetching,
    widths,
    handleMouseDown,
    columnStates,
    handleColumnChange,
    highlightedId,
    onEdit,
    onCopy,
    onDelete,
    sortColumnId,
    emptyState,
}: CompaniesTableProps) => {
    const RENDER_BY_ID = useMemo<
        Record<ColumnId, (item: BpCompanyResponseSchema) => React.ReactNode>
    >(
        () => ({
            name: (item) => (
                <DocumentNameCell
                    value={item.name}
                    isLocked={item.is_editing_locked}
                    onEdit={() => onEdit(item)}
                    fallback="Без названия"
                />
            ),
            inn: (item) => <NullableTextCell value={item.inn} />,
            section_name: (item) => {
                const withNames = item as CompanyResponseWithNames;
                return <NullableTextCell value={withNames.section_name} />;
            },
            region_name: (item) => {
                const withNames = item as CompanyResponseWithNames;
                return <NullableTextCell value={withNames.region_name} />;
            },
            phone: (item) => <NullableTextCell value={item.phone} />,
            is_customer: (item) => (item.is_customer ? "Да" : "—"),
            is_supplier: (item) => (item.is_supplier ? "Да" : "—"),
            updated_at: (item) => <DateCell iso={item.updated_at} withTime />,
        }),
        [onEdit],
    );

    const columns = useMemo<
        DocumentTableColumn<BpCompanyResponseSchema, ColumnId>[]
    >(
        () =>
            SORT_FILTER_COLUMNS.map((def) => ({
                ...def,
                className: COLUMN_CLASSNAMES[def.id],
                renderCell: RENDER_BY_ID[def.id],
            })),
        [RENDER_BY_ID],
    );

    const actions = useCallback(
        (item: BpCompanyResponseSchema) => (
            <>
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => onCopy(item)}
                        >
                            <Copy className="h-4 w-4" />
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                        <p>Копировать</p>
                    </TooltipContent>
                </Tooltip>
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-destructive"
                            onClick={() => onDelete(item.id)}
                        >
                            <Trash2 className="h-4 w-4" />
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                        <p>Удалить</p>
                    </TooltipContent>
                </Tooltip>
            </>
        ),
        [onCopy, onDelete],
    );

    const getGroupDate = useCallback(
        (item: BpCompanyResponseSchema) =>
            getCompanyGroupDate(item, sortColumnId),
        [sortColumnId],
    );

    return (
        <TooltipProvider delayDuration={300}>
            <DocumentTable
                items={items}
                columns={columns}
                widths={widths}
                handleMouseDown={handleMouseDown}
                columnStates={columnStates}
                handleColumnChange={handleColumnChange}
                highlightedId={highlightedId}
                isFetching={isFetching}
                getGroupDate={getGroupDate}
                actions={actions}
                emptyState={emptyState}
            />
        </TooltipProvider>
    );
};