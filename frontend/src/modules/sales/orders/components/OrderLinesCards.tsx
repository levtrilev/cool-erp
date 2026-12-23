// frontend/src/modules/sales/orders/components/OrderLinesCards.tsx
import { useCallback, useMemo, useState, useRef, useEffect } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ReferenceSelect } from "@/lib/reusable/ReferenceSelect";
import { listGoodsSalesGoodsGet } from "@/api/generated/sales-goods/sales-goods";
import type { OrderLineFormData } from "../schemas";

interface OrderLinesCardsProps {
    lines: OrderLineFormData[];
    onChange: (lines: OrderLineFormData[]) => void;
    readOnly: boolean;
}

type GoodsOption = { id: string; name: string };

// ✅ Стабильная пустая ссылка вне компонента (гайд п.25)
const EMPTY_LINES: OrderLineFormData[] = [];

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

// ✅ Обязательно export const OrderLinesCards
export const OrderLinesCards = ({ lines = EMPTY_LINES, onChange, readOnly }: OrderLinesCardsProps) => {
    const [goodsLabels, setGoodsLabels] = useState<Readonly<Record<string, string>>>({});
    const lastAddedLineNoRef = useRef<number | null>(null);

    const rememberGoodsLabels = useCallback((items: GoodsOption[]) => {
        setGoodsLabels((prev) => {
            let changed = false;
            const next = { ...prev };
            for (const item of items) {
                if (next[item.id] !== item.name) {
                    next[item.id] = item.name;
                    changed = true;
                }
            }
            return changed ? next : prev;
        });
    }, []);

    const addLine = () => {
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

    const removeLine = (index: number) => onChange(lines.filter((_, i) => i !== index));

    const updateLine = (index: number, patch: Partial<OrderLineFormData>) =>
        onChange(lines.map((line, i) => (i === index ? { ...line, ...patch } : line)));

    // ✅ Единые имена (гайд п.25)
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
            const vatAmount = line.vat_rate_percent === 0 ? 0 : (amountWithDisc * line.vat_rate_percent) / (100 + line.vat_rate_percent);
            totalGross += lineTotal;
            totalDiscount += lineTotal - amountWithDisc;
            totalNet += amountWithDisc;
            totalVat += vatAmount;
            positionCount += 1;
        }
        return { totalGross, totalDiscount, totalNet, totalVat, positionCount };
    }, [lines]);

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

    return (
        <div className="space-y-3">
            {!readOnly && (
                <Button variant="outline" size="sm" onClick={addLine} className="w-full" type="button">
                    <Plus className="h-4 w-4 mr-1" /> Добавить строку
                </Button>
            )}

            <div className="space-y-3">
                {lines.length === 0 ? (
                    <div className="text-center py-6 text-sm text-muted-foreground border rounded-md">
                        Строки спецификации не добавлены
                    </div>
                ) : (
                    lines.map((line, index) => {
                        const lineTotal = line.quantity * line.price_with_vat;
                        const amountWithDisc = lineTotal * (1 - (line.discount_percent ?? 0) / 100);
                        const vatAmount = line.vat_rate_percent === 0 ? 0 : (amountWithDisc * line.vat_rate_percent) / (100 + line.vat_rate_percent);

                        return (
                            <div key={line.id ?? `new-${line.line_no}`} id={`order-line-${line.line_no}`} className="bg-card border rounded-lg p-3 shadow-sm scroll-mt-4">
                                <div className="flex items-center gap-2 mb-3">
                                    <span className="font-semibold text-sm shrink-0 text-muted-foreground whitespace-nowrap">№ {index + 1}</span>
                                    <div className="flex-1 min-w-0">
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
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-2 mb-3">
                                    <div className="space-y-1">
                                        <label className="text-xs text-muted-foreground">Кол-во</label>
                                        <Input type="number" min={0} step="any" value={line.quantity} onChange={(e) => updateLine(index, { quantity: Number(e.target.value) || 0 })} disabled={readOnly} className="h-8" />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-xs text-muted-foreground">Цена с НДС</label>
                                        <Input type="number" min={0} step="0.01" value={line.price_with_vat} onChange={(e) => updateLine(index, { price_with_vat: Number(e.target.value) || 0 })} disabled={readOnly} className="h-8" />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-xs text-muted-foreground">Скидка %</label>
                                        <Input type="number" min={0} max={100} step="0.01" value={line.discount_percent ?? 0} onChange={(e) => updateLine(index, { discount_percent: Number(e.target.value) || 0 })} disabled={readOnly} className="h-8" />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-xs text-muted-foreground">НДС %</label>
                                        <Input type="number" min={0} max={100} step="0.01" value={line.vat_rate_percent} onChange={(e) => updateLine(index, { vat_rate_percent: Number(e.target.value) || 0 })} disabled={readOnly} className="h-8" />
                                    </div>
                                </div>

                                <div className="flex justify-between items-end border-t pt-2 mt-2">
                                    <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                                        <span>Сумма: <span className="font-medium text-foreground">{lineTotal.toFixed(2)}</span></span>
                                        <span>Со скидкой: <span className="font-medium text-foreground">{amountWithDisc.toFixed(2)}</span></span>
                                        <span>НДС: <span className="font-medium text-foreground">{vatAmount.toFixed(2)}</span></span>
                                    </div>
                                    {!readOnly && (
                                        <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive shrink-0" onClick={() => removeLine(index)} title="Удалить строку">
                                            <Trash2 className="h-4 w-4" />
                                        </Button>
                                    )}
                                </div>
                            </div>
                        );
                    })
                )}
            </div>

            <div className="bg-muted/50 p-3 rounded-lg border border-dashed flex flex-col gap-1 text-sm mt-4">
                <div className="flex justify-between"><span>Позиций:</span><span className="font-medium">{totals.positionCount}</span></div>
                <div className="flex justify-between"><span>Общая сумма:</span><span className="font-medium">{totals.totalGross.toFixed(2)}</span></div>
                <div className="flex justify-between"><span>Сумма со скидкой:</span><span className="font-medium">{totals.totalNet.toFixed(2)}</span></div>
                <div className="flex justify-between"><span>В том числе НДС:</span><span className="font-medium">{totals.totalVat.toFixed(2)}</span></div>
            </div>
        </div>
    );
};