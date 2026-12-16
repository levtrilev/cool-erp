// frontend/src/modules/sales/orders/EditSalesOrderModal.tsx
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  useCreateSalesOrderSalesOrdersPost,
  useUpdateSalesOrderSalesOrdersOrderIdPut,
} from "@/api/generated/sales-orders/sales-orders";
import {
  SalesOrderResponseSchema,
  SalesOrderCreateSchemaDocStatus,
  SalesOrderUpdateSchemaDocStatus,
} from "@/api/generated/coolERP.schemas";
import {
  DocumentFormShell,
  type DocumentDialogSize,
} from "@/lib/document-form/DocumentFormShell";
import { useDocumentSave } from "@/lib/document-form/useDocumentSave";
import { mapEnumByValue } from "@/lib/document-form/documentFormHelpers";
// ✅ Единый импорт из @/lib/form-blocks (гайд п.20)
import { FormTabs, FormTabPanel } from "@/lib/form-blocks";
import { SalesOrderMainTab } from "@/modules/sales/orders/SalesOrderMainTab";
import { SalesOrderDeliveryTab } from "@/modules/sales/orders/SalesOrderDeliveryTab";
// ✅ Хук текущего пользователя (authentication.ts).
//    Ответ: ApiResponseUserResponseSchema → данные в .data.
//    UserResponseSchema.tenant_id — string (coolERP.schemas.ts).
import { useGetCurrentUserAuthUserGet } from "@/api/generated/authentication/authentication";
import {
  salesOrderFormSchema,
  SALES_ORDER_CREATE_DEFAULTS,
  type SalesOrderFormData,
  type OrderLineFormData,
} from "./schemas";
import type { SalesOrderResponseWithNames } from "./orders.utils";

/** Строка спецификации, пришедшая с бэкенда (тип выводится из ответа заказа). */
type SalesOrderLineResponse = NonNullable<SalesOrderResponseSchema["lines"]>[number];

/** Геометрия окна заказа продажи — широкая форма со спецификацией. */
const SALES_ORDER_DIALOG_SIZE: DocumentDialogSize = {
  width: 1100,
  minWidth: 0,
  minHeight: 0,
  maxWidth: "92vw",
  maxHeight: "90vh",
};

/** Стабильная пустая ссылка: не создаёт новый массив на каждом рендере. */
const EMPTY_LINES: OrderLineFormData[] = [];

/** Бизнес-поля строки для сравнения черновика с источником (без id и флагов). */
type ComparableLine = {
  line_no: number;
  goods_id: string;
  quantity: number;
  price_with_vat: number;
  discount_percent: number;
  vat_rate_percent: number;
};

const toComparableLine = (line: OrderLineFormData): ComparableLine => ({
  line_no: line.line_no,
  goods_id: line.goods_id,
  quantity: Number(line.quantity),
  price_with_vat: Number(line.price_with_vat),
  discount_percent: Number(line.discount_percent ?? 0),
  vat_rate_percent: Number(line.vat_rate_percent),
});

/**
 * Преобразование строки ответа в черновик формы.
 * При копировании id обнуляется — это новые записи (strip_ids_in: [lines]).
 * Номер строки сохраняется из источника: перенумерация существующих строк
 * недопустима — нарушит uq_sales_order_line_order_line_no при UPDATE.
 */
const toLineDraft = (
  line: SalesOrderLineResponse,
  stripId: boolean,
): OrderLineFormData => ({
  id: stripId ? undefined : line.id,
  line_no: line.line_no,
  goods_id: line.goods_id,
  quantity: Number(line.quantity),
  price_with_vat: Number(line.price_with_vat),
  discount_percent: Number(line.discount_percent),
  vat_rate_percent: Number(line.vat_rate_percent),
  markedForDeletion: false,
});

interface EditSalesOrderModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialData: SalesOrderResponseSchema | null;
  /** ✅ Единая сигнатура (гайд п.14): (id, name?) */
  onSaved: (id: string, name?: string) => Promise<void>;
  readOnly?: boolean;
  readOnlyReason?: string;
  copyFromOrder?: SalesOrderResponseSchema | null;
  /** ✅ Проброс мобилки в спецификацию (гайд п.3) */
  isMobile?: boolean;
}

/** Модалка создания / редактирования / копирования заказа продажи. */
export const EditSalesOrderModal = ({
  open,
  onOpenChange,
  initialData,
  onSaved,
  readOnly = false,
  readOnlyReason,
  copyFromOrder = null,
  isMobile,
}: EditSalesOrderModalProps) => {
  const createMutation = useCreateSalesOrderSalesOrdersPost();
  const updateMutation = useUpdateSalesOrderSalesOrdersOrderIdPut();

  // ✅ Текущая организация (гайд п.8, п.19, п.22).
  //    UserResponseSchema.tenant_id — string (coolERP.schemas.ts).
  //    Явная проверка на undefined, не `!`.
  const { data: currentUser } = useGetCurrentUserAuthUserGet();
  const currentTenantId = currentUser?.data?.tenant_id;

  // ✅ Единый источник истины для префилла: копирование ИЛИ редактирование
  const isCopy: boolean = copyFromOrder !== null && initialData === null;
  const sourceOrder: SalesOrderResponseSchema | null =
    copyFromOrder ?? initialData ?? null;

  // ✅ buildCopyTitle — обязателен (гайд п.19), единый формат `${name} (копия)`.
  //    У заказа name = doc_number, fallback — «Копия заказа».
  const buildCopyTitle = useCallback((source: SalesOrderResponseSchema): string => {
    return source.doc_number ? `${source.doc_number} (копия)` : "Копия заказа";
  }, []);

  // ── Черновик строк спецификации (Правило №46) ────────────────────
  const [orderLinesDraft, setOrderLinesDraft] =
    useState<OrderLineFormData[]>(EMPTY_LINES);

  // Ключ инициализации учитывает режим: одна и та же сущность в edit и copy —
  // разные черновики (в copy id строк обнуляются).
  const linesInitKey: string =
    sourceOrder === null
      ? "create"
      : `${isCopy ? "copy" : "edit"}:${sourceOrder.id}`;

  const lastInitializedLinesKey = useRef<string | null>(null);

  const initialLinesDraft: OrderLineFormData[] = useMemo(() => {
    const sourceLines: SalesOrderLineResponse[] = sourceOrder?.lines ?? [];
    return sourceLines.map((line) => toLineDraft(line, isCopy));
  }, [sourceOrder, isCopy]);

  // ✅ Инициализация от sourceOrder, а не от initialData (Правило №38).
  // Строки приходят вместе с сущностью — отдельной загрузки нет,
  // поэтому гейт isLoading не требуется; защита — по ключу в useRef.
  useEffect(() => {
    if (!open) {
      lastInitializedLinesKey.current = null;
      return;
    }
    if (lastInitializedLinesKey.current === linesInitKey) return;
    lastInitializedLinesKey.current = linesInitKey;
    setOrderLinesDraft(initialLinesDraft);
  }, [open, linesInitKey, initialLinesDraft]);

  // ── Признак изменений в спецификации для подтверждения выхода ────
  const linesSnapshot: string = useMemo(
    () => JSON.stringify(initialLinesDraft.map(toComparableLine)),
    [initialLinesDraft],
  );

  const hasLineChanges: boolean = useMemo(() => {
    const current: string = JSON.stringify(
      orderLinesDraft
        .filter((line) => !line.markedForDeletion)
        .map(toComparableLine),
    );
    return current !== linesSnapshot;
  }, [orderLinesDraft, linesSnapshot]);

  // ✅ Сброс черновика в обработчике события, не в useEffect (Правило №46, п. 4.5)
  const handleOpenChange = useCallback(
    (nextOpen: boolean): void => {
      if (!nextOpen) {
        lastInitializedLinesKey.current = null;
        setOrderLinesDraft(EMPTY_LINES);
      }
      onOpenChange(nextOpen);
    },
    [onOpenChange],
  );

  // ✅ Ошибка «нет организации» в формате, который понимает useDocumentSave:
  //    хук в catch читает err.response.data.detail и показывает его в тосте.
  //    Это локальная проверка в модалке — общий хук не меняем (гайд п.8).
  const throwNoTenantError = (): never => {
    const error = new Error("Не определена текущая организация") as Error & {
      response?: { data?: { detail?: string } };
    };
    error.response = { data: { detail: "Не определена текущая организация" } };
    throw error;
  };

  const docForm = useDocumentSave<
    SalesOrderFormData,
    SalesOrderResponseSchema,
    Parameters<typeof createMutation.mutateAsync>[0]["data"],
    Parameters<typeof updateMutation.mutateAsync>[0]["data"]
  >({
    entityLabel: "заказ",
    formSchema: salesOrderFormSchema,
    createDefaults: SALES_ORDER_CREATE_DEFAULTS,
    initialData,
    copySource: copyFromOrder,
    readOnly,
    open,
    onOpenChange: handleOpenChange,
    onSaved,
    queryKey: ["sales-orders"],
    formId: "sales-order-form",
    createStatusEnum: SalesOrderCreateSchemaDocStatus,
    // ✅ buildCopyTitle — обязателен (гайд п.19)
    buildCopyTitle,
    buildEditDefaults: (source, isCopyMode, defaults) => ({
      ...defaults,
      section_id: source.section_id,
      doc_status: isCopyMode
        ? SalesOrderUpdateSchemaDocStatus.draft
        : (source.doc_status as SalesOrderUpdateSchemaDocStatus),
      doc_number: isCopyMode ? "" : (source.doc_number ?? ""),
      doc_date: isCopyMode ? "" : (source.doc_date ?? ""),
      supplier_id: source.supplier_id,
      customer_id: source.customer_id,
      contact: source.contact,
      manager_id: source.manager_id,
      delivery_due_date: source.delivery_due_date,
      payment_scheme: source.payment_scheme ?? "",
      currency_id: source.currency_id,
      delivery_address: source.delivery_address ?? "",
      delivery_method: source.delivery_method ?? "",
    }),
    buildCreatePayload: (formData) => ({
      section_id: formData.section_id,
      doc_status: mapEnumByValue(
        formData.doc_status,
        SalesOrderCreateSchemaDocStatus,
      ),
      doc_number: formData.doc_number || null,
      doc_date: formData.doc_date || null,
      supplier_id: formData.supplier_id,
      customer_id: formData.customer_id,
      contact: formData.contact,
      manager_id: formData.manager_id,
      delivery_due_date: formData.delivery_due_date,
      payment_scheme: formData.payment_scheme || null,
      currency_id: formData.currency_id,
      delivery_address: formData.delivery_address || null,
      delivery_method: formData.delivery_method || null,
      // ✅ Копия создаётся мутацией создания — строки уходят вместе с заказом
      lines: orderLinesDraft
        .filter((line) => !line.markedForDeletion && line.goods_id)
        .map((line) => ({
          line_no: line.line_no,
          goods_id: line.goods_id,
          quantity: line.quantity,
          price_with_vat: line.price_with_vat,
          discount_percent: line.discount_percent ?? 0,
          vat_rate_percent: line.vat_rate_percent,
        })),
    }),
    buildUpdatePayload: (formData, source) => ({
      section_id: formData.section_id,
      doc_status: formData.doc_status,
      doc_number: formData.doc_number || null,
      doc_date: formData.doc_date || null,
      supplier_id: formData.supplier_id,
      customer_id: formData.customer_id,
      contact: formData.contact,
      manager_id: formData.manager_id,
      delivery_due_date: formData.delivery_due_date,
      payment_scheme: formData.payment_scheme || null,
      currency_id: formData.currency_id,
      delivery_address: formData.delivery_address || null,
      delivery_method: formData.delivery_method || null,
      version: source.version ?? 0,
      // ✅ undefined → ключ не сериализуется → бэкенд не трогает спецификацию.
      // Пустой [] отправляется только осознанно (черновик инициализирован).
      lines:
        lastInitializedLinesKey.current === null
          ? undefined
          : orderLinesDraft
            .filter((line) => !line.markedForDeletion && line.goods_id)
            .map((line) => ({
              id: line.id,
              line_no: line.line_no,
              goods_id: line.goods_id,
              quantity: line.quantity,
              price_with_vat: line.price_with_vat,
              discount_percent: line.discount_percent ?? 0,
              vat_rate_percent: line.vat_rate_percent,
            })),
    }),
    // ✅ Проверка currentTenantId перед мутацией (гайд п.8, п.19, п.22).
    //    Не `currentTenantId!` — явная проверка на undefined.
    //    Ошибка пробрасывается в формате { response.data.detail },
    //    чтобы useDocumentSave показал её в тосте без двойных тостов.
    callCreate: async (payload) => {
      if (!currentTenantId) throwNoTenantError();
      return createMutation.mutateAsync({ data: payload });
    },
    callUpdate: async (id, payload) => {
      if (!currentTenantId) throwNoTenantError();
      return updateMutation.mutateAsync({ orderId: id, data: payload });
    },
    getEntityId: (entity) => entity.id,
    getEntityName: (entity) => entity.doc_number ?? undefined,
    getEntityVersion: (entity) => entity.version,
  });

  // Сумма заказа из черновика строк
  const totalAmount: number = useMemo(() => {
    let total = 0;
    for (const line of orderLinesDraft) {
      if (line.markedForDeletion) continue;
      const lineTotal = line.quantity * line.price_with_vat;
      total += lineTotal * (1 - (line.discount_percent ?? 0) / 100);
    }
    return total;
  }, [orderLinesDraft]);

  // ✅ Заголовок создания/копирования — через buildCopyTitle (гайд п.19)
  const titleCreate: string = isCopy && copyFromOrder
    ? buildCopyTitle(copyFromOrder)
    : "Новый заказ продажи";

  // ✅ Заголовок редактирования — с номером (гайд п.8)
  const titleEdit: string = isCopy
    ? titleCreate
    : `Редактировать заказ: ${initialData?.doc_number ?? ""}`;

  // ✅ Единый тип-расширение (гайд п.10, п.22) — без 4 кастов в MainTab
  const sourceOrderWithNames = sourceOrder as SalesOrderResponseWithNames | null;

  return (
    <DocumentFormShell
      docForm={docForm}
      open={open}
      dialogSize={SALES_ORDER_DIALOG_SIZE}
      hasDraftChanges={hasLineChanges}
      titleCreate={titleCreate}
      titleEdit={titleEdit}
      titleView="Просмотр заказа (только чтение)"
      readOnlyReason={readOnlyReason}
      version={initialData?.version}
      isEditingLocked={initialData?.is_editing_locked}
      sectionName={sourceOrderWithNames?.section_name}
      visibility={{ hideTags: true }}
    >
      <FormTabs defaultValue="main">
        <FormTabPanel value="main" label="Заказ">
          <SalesOrderMainTab
            control={docForm.control}
            errors={docForm.errors}
            readOnly={readOnly}
            initialData={sourceOrderWithNames}
            orderLinesDraft={orderLinesDraft}
            setOrderLinesDraft={setOrderLinesDraft}
            totalAmount={totalAmount}
            isMobile={isMobile}
          />
        </FormTabPanel>
        <FormTabPanel value="delivery" label="Доставка">
          <SalesOrderDeliveryTab
            control={docForm.control}
            errors={docForm.errors}
            readOnly={readOnly}
          />
        </FormTabPanel>
      </FormTabs>
    </DocumentFormShell>
  );
};