// frontend/src/core/notes/notes.constants.ts
import { NoteSortField } from "@/api/generated/coolERP.schemas";
import type { ColumnDef, ColumnStates } from "@/lib/reusable/DocumentTable/ColumnHeaderMenu";
import { DOC_STATUS_LABELS } from "../schemas";

export const SORT_FIELD_BY_COLUMN: Record<string, NoteSortField> = {
    title: NoteSortField.title,
    author_name: NoteSortField.author_name,
    doc_number: NoteSortField.doc_number,
    doc_date: NoteSortField.doc_date,
    doc_status: NoteSortField.doc_status,
    section_name: NoteSortField.section_name,
    updated_at: NoteSortField.updated_at,
};

export const COLUMNS = [
    { id: "title",        initialWidth: 300, minWidth: 200 },
    { id: "author_name",  initialWidth: 160, minWidth: 120 },
    { id: "doc_number",   initialWidth: 100, minWidth: 80  },
    { id: "doc_date",     initialWidth: 110, minWidth: 80  },
    { id: "doc_status",   initialWidth: 120, minWidth: 100 },
    { id: "section_name", initialWidth: 180, minWidth: 120 },
    { id: "updated_at",   initialWidth: 150, minWidth: 120 },
    { id: "actions",      initialWidth: 90,  minWidth: 80  },
] as const;

export const SORT_FILTER_COLUMNS = [
    { id: NoteSortField.title, label: "Название", type: "string" },
    { id: NoteSortField.author_name, label: "Автор", type: "string" },
    { id: NoteSortField.doc_number, label: "Номер", type: "string" },
    { id: NoteSortField.doc_date, label: "Дата", type: "date" },
    {
        id: NoteSortField.doc_status,
        label: "Статус",
        type: "select",
        options: Object.entries(DOC_STATUS_LABELS).map(([value, label]) => ({
            value,
            label,
        })),
    },
    { id: NoteSortField.section_name, label: "Раздел", type: "string" },
    { id: NoteSortField.updated_at, label: "Обновлено", type: "date" },
] as const satisfies readonly ColumnDef[];

export type ColumnId = (typeof SORT_FILTER_COLUMNS)[number]["id"];
export type TableColumnId = (typeof COLUMNS)[number]["id"];

export const buildInitialColumnStates = (): ColumnStates<ColumnId> =>
    Object.fromEntries(
        SORT_FILTER_COLUMNS.map((c) => [c.id, { sort: null, filter: null }]),
    ) as ColumnStates<ColumnId>;