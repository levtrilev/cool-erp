// frontend/src/modules/sales/orders/components/OrderLinesTable.tsx
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useMediaQuery } from "@/components/hooks/useMediaQuery"
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
    Table,
    TableBody,
    TableCell,
    TableFooter,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";
import { ReferenceSelect } from "@/lib/reusable/ReferenceSelect";
import { listGoodsSalesGoodsGet } from "@/api/generated/sales-goods/sales-goods";
import { OrderLinesCards } from "./OrderLinesCards";
import type { OrderLineFormData } from "../schemas";

interface OrderLinesTableProps {
    lines: OrderLineFormData[];
    onChange: (lines: OrderLineFormData[]) => void;
    readOnly: boolean;
    /** ✅ Проброс мобилки из Page; если не передан — fallback на useMediaQuery */
    isMobile?: boolean;
}

type GoodsOption = {
    id: string;
    name: string;
};

const nextLineNo = (lines: OrderLineFormData[]): number =>
    lines.reduce((max, line) => Math.max(max, line.line_no), 0) + 1;

/** ✅ Стабильный fetchFn для товаров (гайд п.4, v2.6) */
async function fetchGoods(params: { skip: number; limit: number; search?: string }) {
    const response = await listGoodsSalesGoodsGet({
        skip: params.skip,
        limit: params.limit,
        search: params.search,
    });
    const items: GoodsOption[] = (response?.data?.items ?? []).map((item) => ({
        id: item.id,
        name: item.name,
    }));
    return { items, total: response?.data?.total ?? 0 };
}

/** Таблица строк спецификации заказа (черновик, Правило №46). */
export const OrderLinesTable = ({
    lines,
    onChange,
    readOnly,
    isMobile: isMobileProp,
}: OrderLinesTableProps) => {
    // ✅ Если Page передал isMobile — используем его, иначе fallback
    const isMobileDetected = useMediaQuery("(max-width: 1023px)");
    const isMobile = isMobileProp ?? isMobileDetected;

    const [goodsLabels, setGoodsLabels] = useState<Readonly<Record<string, string>>>({});
    const lastAddedLineNoRef = useRef<number | null>(null);

    const rememberGoodsLabels = useCallback((items: GoodsOption[]): void => {
        setGoodsLabels((prev) => {
            let changed = false;
            const next: Record<string, string> = { ...prev };
            for (const item of items) {
                if (next[item.id] !== item.name) {
                    next[item.id] = item.name;
                    changed = true;
                }
            }
            // Bail-out: та же ссылка, если новых наименований нет — без ререндера
            return changed ? next : prev;
        });
    }, []);

    const addLine = (): void => {
        const newLineNo = nextLineNo(lines);
        lastAddedLineNoRef.current = newLineNo;
        onChange([
            ...lines,
            {
                line_no: newLineNo,
                goods_id: "",
                quantity: 1,
                price_with_vat: 0,
                discount_percent: 0,
                vat_rate_percent: 20,
                markedForDeletion: false,
            },
        ]);
    };

    const removeLine = (index: number): void => {
        onChange(lines.filter((_, i) => i !== index));
    };

    const updateLine = (
        index: number,
        patch: Partial<OrderLineFormData>,
    ): void => {
        onChange(lines.map((line, i) => (i === index ? { ...line, ...patch } : line)));
    };

    const totals = useMemo(() => {
        let totalGross = 0;
        let totalDiscount = 0;
        let totalNet = 0;
        let totalVat = 0;
        let positionCount = 0;

        for (const line of lines) {
            if (line.markedForDeletion) continue;
            const lineTotal = line.quantity * line.price_with_vat;
            const amountWithDisc = lineTotal * (1 - (line.discount_percent ?? 0) / 100);
            const vatAmount =
                line.vat_rate_percent === 0
                    ? 0
                    : (amountWithDisc * line.vat_rate_percent) / (100 + line.vat_rate_percent);

            totalGross += lineTotal;
            totalDiscount += lineTotal - amountWithDisc;
            totalNet += amountWithDisc;
            totalVat += vatAmount;
            positionCount += 1;
        }

        return { positionCount, totalGross, totalDiscount, totalNet, totalVat };
    }, [lines]);

    // ✅ Автоскролл к новой строке (гайд п.8) — и в Table, и в Cards
    useEffect(() => {
        if (lastAddedLineNoRef.current === null) return;
        const timer = setTimeout(() => {
            const el = document.getElementById(`order-line-${lastAddedLineNoRef.current}`);
            if (el) {
                el.scrollIntoView({ behavior: "smooth", block: "center" });
                const input = el.querySelector('button[role="combobox"]') as HTMLElement;
                if (input) input.focus();
            }
            lastAddedLineNoRef.current = null;
        }, 100);
        return () => clearTimeout(timer);
    }, [lines]);

    // ✅ На мобилке — карточки
    if (isMobile) {
        return <OrderLinesCards lines={lines} onChange={onChange} readOnly={readOnly} />;
    }

    // ✅ Десктоп — таблица
    return (
        <div className="space-y-2">
            {!readOnly && (
                <div className="flex justify-end">
                    <Button variant="outline" size="sm" onClick={addLine} type="button">
                        <Plus className="h-4 w-4 mr-1" /> Добавить строку
                    </Button>
                </div>
            )}

            <div className="rounded-md border overflow-x-auto overflow-y-auto max-h-[400px] w-full">
                <Table className="table-fixed min-w-[1040px] w-full">
                    <TableHeader className="sticky top-0 bg-background z-10 shadow-sm">
                        <TableRow className="h-10">
                            <TableHead style={{ width: 48 }}>№</TableHead>
                            <TableHead style={{ width: 200 }}>Товар *</TableHead>
                            <TableHead style={{ width: 100 }}>Кол-во *</TableHead>
                            <TableHead style={{ width: 120 }}>Цена с НДС *</TableHead>
                            <TableHead style={{ width: 120 }}>Сумма</TableHead>
                            <TableHead style={{ width: 90 }}>Скидка %</TableHead>
                            <TableHead style={{ width: 120 }}>Со скидкой</TableHead>
                            <TableHead style={{ width: 80 }}>НДС % *</TableHead>
                            <TableHead style={{ width: 100 }}>НДС</TableHead>
                            {!readOnly && <TableHead style={{ width: 60 }} />}
                        </TableRow>
                    </TableHeader>

                    <TableBody>
                        {lines.length === 0 ? (
                            <TableRow>
                                <TableCell
                                    colSpan={readOnly ? 9 : 10}
                                    className="text-center py-8 text-muted-foreground"
                                >
                                    Строки спецификации не добавлены
                                </TableCell>
                            </TableRow>
                        ) : (
                            lines.map((line, index) => {
                                const lineTotal = line.quantity * line.price_with_vat;
                                const amountWithDisc =
                                    lineTotal * (1 - (line.discount_percent ?? 0) / 100);
                                const vatAmount =
                                    line.vat_rate_percent === 0
                                        ? 0
                                        : (amountWithDisc * line.vat_rate_percent) /
                                        (100 + line.vat_rate_percent);

                                return (
                                    // ✅ line_no стабильнее index при удалении из середины
                                    // ✅ id + scroll-mt-4 для автоскролла (гайд п.8)
                                    <TableRow
                                        key={line.id ?? `new-${line.line_no}`}
                                        id={`order-line-${line.line_no}`}
                                        className="scroll-mt-4"
                                    >
                                        <TableCell className="py-1 align-top">{index + 1}</TableCell>

                                        <TableCell className="py-1 align-top">
                                            <ReferenceSelect
                                                fetchFn={async (params) => {
                                                    const result = await fetchGoods(params);
                                                    rememberGoodsLabels(result.items);
                                                    return result;
                                                }}
                                                queryKey={["goods"]}
                                                value={line.goods_id}
                                                onValueChange={(v) => updateLine(index, { goods_id: v })}
                                                placeholder="Выберите товар..."
                                                selectedLabel={goodsLabels[line.goods_id]}
                                                heading="Товары"
                                                limit={50}
                                                disabled={readOnly}
                                                triggerClassName="h-9 w-full"
                                            />
                                        </TableCell>

                                        <TableCell className="py-1 align-top">
                                            <Input
                                                type="number"
                                                min={0}
                                                step="any"
                                                value={line.quantity}
                                                onChange={(e) => updateLine(index, { quantity: Number(e.target.value) || 0 })}
                                                disabled={readOnly}
                                                className="h-8"
                                            />
                                        </TableCell>

                                        <TableCell className="py-1 align-top">
                                            <Input
                                                type="number"
                                                min={0}
                                                step="0.01"
                                                value={line.price_with_vat}
                                                onChange={(e) => updateLine(index, { price_with_vat: Number(e.target.value) || 0 })}
                                                disabled={readOnly}
                                                className="h-8"
                                            />
                                        </TableCell>

                                        <TableCell className="py-1 align-top text-right">
                                            {lineTotal.toFixed(2)}
                                        </TableCell>

                                        <TableCell className="py-1 align-top">
                                            <Input
                                                type="number"
                                                min={0}
                                                max={100}
                                                step="0.01"
                                                value={line.discount_percent ?? 0}
                                                onChange={(e) => updateLine(index, { discount_percent: Number(e.target.value) || 0 })}
                                                disabled={readOnly}
                                                className="h-8"
                                            />
                                        </TableCell>

                                        <TableCell className="py-1 align-top text-right">
                                            {amountWithDisc.toFixed(2)}
                                        </TableCell>

                                        <TableCell className="py-1 align-top">
                                            <Input
                                                type="number"
                                                min={0}
                                                max={100}
                                                step="0.01"
                                                value={line.vat_rate_percent}
                                                onChange={(e) => updateLine(index, { vat_rate_percent: Number(e.target.value) || 0 })}
                                                disabled={readOnly}
                                                className="h-8"
                                            />
                                        </TableCell>

                                        <TableCell className="py-1 align-top text-right">
                                            {vatAmount.toFixed(2)}
                                        </TableCell>

                                        {!readOnly && (
                                            <TableCell className="py-1 align-top">
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-7 w-7 text-destructive hover:text-destructive"
                                                    onClick={() => removeLine(index)}
                                                    type="button"
                                                    title="Удалить строку"
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </Button>
                                            </TableCell>
                                        )}
                                    </TableRow>
                                );
                            })
                        )}
                    </TableBody>

                    <TableFooter>
                        <TableRow>
                            <TableCell colSpan={3} className="text-right font-medium">
                                Итого: {totals.positionCount} поз.
                            </TableCell>
                            <TableCell />
                            <TableCell className="text-right tabular-nums">{totals.totalGross.toFixed(2)}</TableCell>
                            <TableCell className="text-right tabular-nums">{totals.totalDiscount.toFixed(2)}</TableCell>
                            <TableCell className="text-right tabular-nums">{totals.totalNet.toFixed(2)}</TableCell>
                            <TableCell />
                            <TableCell className="text-right tabular-nums">{totals.totalVat.toFixed(2)}</TableCell>
                            {!readOnly && <TableCell />}
                        </TableRow>
                    </TableFooter>
                </Table>
            </div>
        </div>
    );
};