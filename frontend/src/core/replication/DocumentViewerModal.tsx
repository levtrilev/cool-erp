// frontend/src/core/replication/DocumentViewerModal.tsx
// Переход «задача → документ» (ТЗ replication_admin_ui_1.0 §6.5) выполняется
// на месте: карточка документа открывается модалкой поверх страницы репликации,
// без перехода на страницу домена-мастера. После закрытия пользователь
// остаётся в интерфейсе администратора репликации.
// Режим открытия — по обычным правилам доступа (правило №39, ТЗ RBAC §5.4):
// захват блокировки через useDocumentModal; 403 → только чтение, 423 → только
// чтение + причина (handleDocumentError внутри useDocumentModal).
import { useEffect, useRef, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/components/ui/use-toast";
import { useDocumentModal } from "@/lib/document-form/useDocumentModal";
import { useReleaseLockOnUnload } from "@/lib/document-form/useReleaseLockOnUnload";
import type { TaskItemSchema } from "@/api/generated/coolERP.schemas";
import {
  SalesGoodsResponseSchema,
  InvWarehouseResponseSchema,
  BpCompanyResponseSchema,
  SalesRegionResponseSchema,
  SalesOrderResponseSchema,
} from "@/api/generated/coolERP.schemas";
import {
  getGoodsSalesGoodsGoodsIdGet,
  useAcquireGoodsLockSalesGoodsGoodsIdLockPost,
  useReleaseGoodsLockSalesGoodsGoodsIdLockDelete,
} from "@/api/generated/sales-goods/sales-goods";
import {
  getWarehouseInventoryWarehousesWarehouseIdGet,
  useAcquireWarehouseLockInventoryWarehousesWarehouseIdLockPost,
  useReleaseWarehouseLockInventoryWarehousesWarehouseIdLockDelete,
} from "@/api/generated/inventory-warehouses/inventory-warehouses";
import {
  getCompanyBusinessPartnersCompaniesCompanyIdGet,
  useAcquireCompanyLockBusinessPartnersCompaniesCompanyIdLockPost,
  useReleaseCompanyLockBusinessPartnersCompaniesCompanyIdLockDelete,
} from "@/api/generated/business-partners-companies/business-partners-companies";
import {
  getRegionSalesRegionsRegionIdGet,
  useAcquireRegionLockSalesRegionsRegionIdLockPost,
  useReleaseRegionLockSalesRegionsRegionIdLockDelete,
} from "@/api/generated/sales-regions/sales-regions";
import {
  getSalesOrderSalesOrdersOrderIdGet,
  useAcquireSalesOrderLockSalesOrdersOrderIdLockPost,
  useReleaseSalesOrderLockSalesOrdersOrderIdLockDelete,
} from "@/api/generated/sales-orders/sales-orders";
import { EditGoodModal } from "@/modules/sales/goods/EditGoodModal";
import { EditWarehouseModal } from "@/modules/inventory/warehouses/EditWarehouseModal";
import { EditCompanyModal } from "@/modules/business_partners/EditCompanyModal";
import { EditRegionModal } from "@/modules/sales/regions/EditRegionModal";
import { EditSalesOrderModal } from "@/modules/sales/orders/EditSalesOrderModal";
import { VIEWABLE_DOCUMENTS } from "./replication.constants";
import { invalidateReplicationQueries } from "./replicationCache";

interface DocumentViewerProps {
  task: TaskItemSchema | null;
  onClose: () => void;
}

/** Общий проп-набор модалок документов (надмножество контрактов Edit*Modal). */
interface DocumentModalCommonProps<TEntity> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialData: TEntity | null;
  onSaved: () => Promise<void>;
  readOnly: boolean;
  readOnlyReason: string;
}

interface DocumentViewerInnerProps<TEntity extends { id: string }> {
  task: TaskItemSchema;
  onClose: () => void;
  /** Название сущности для сообщений о блокировке ("Склад", "Заказ"). */
  entityName: string;
  /** Базовый URL домена для снятия блокировки при F5/закрытии вкладки. */
  apiBaseUrl: string;
  fetchById: (id: string) => Promise<TEntity | null>;
  acquireLockFn: (args: { id: string }) => Promise<unknown>;
  releaseLockFn: (args: { id: string }) => Promise<unknown>;
  renderModal: (props: DocumentModalCommonProps<TEntity>) => ReactNode;
}

/**
 * Generic-ядро открытия документа: загрузка по id → захват блокировки (или
 * режим только чтения) → модалка. Эффект зависит от примитивов задачи, а не
 * от объекта задачи: фоновый рефетч списка задач не переоткрывает модалку,
 * при смене задачи незавершённый запрос отменяется.
 */
const DocumentViewerInner = <TEntity extends { id: string }>({
  task,
  onClose,
  entityName,
  apiBaseUrl,
  fetchById,
  acquireLockFn,
  releaseLockFn,
  renderModal,
}: DocumentViewerInnerProps<TEntity>) => {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const dm = useDocumentModal<TEntity>({
    entityName,
    acquireLockFn,
    releaseLockFn,
  });

  // Снятие блокировки при F5/закрытии вкладки, пока модалка открыта.
  useReleaseLockOnUnload({
    isOpen: dm.isModalOpen && !dm.readOnly,
    docId: dm.editingItem?.id,
    readOnly: dm.readOnly,
    apiBaseUrl,
  });

  // Колбэки и объекты с нестабильной идентичностью (инлайн-функции, свежий
  // объект useDocumentModal на каждый рендер) храним в ref — иначе основной
  // эффект перезапускался бы на каждый рендер и отменял незавершённый запрос.
  const ctxRef = useRef({ fetchById, dm, toast, onClose });
  useEffect(() => {
    ctxRef.current = { fetchById, dm, toast, onClose };
  });

  const taskId = task.id;
  const aggregateId = task.aggregate_id;

  useEffect(() => {
    if (!taskId || !aggregateId) return;
    let cancelled = false;

    const fail = (title: string, description: string) => {
      if (cancelled) return;
      ctxRef.current.toast({ variant: "destructive", title, description });
      ctxRef.current.onClose();
    };

    ctxRef.current
      .fetchById(aggregateId)
      .then((item) => {
        if (cancelled) return;
        if (!item) {
          fail(
            "Документ не найден",
            "Документ не существует или недоступен вам.",
          );
          return;
        }
        return ctxRef.current.dm.openEdit(item);
      })
      .catch(() => {
        fail(
          "Ошибка загрузки",
          `Не удалось загрузить ${entityName.toLowerCase()}.`,
        );
      });

    return () => {
      cancelled = true;
    };
  }, [taskId, aggregateId, entityName]);

  const handleSaved = async (): Promise<void> => {
    // Сохранение исходного документа создаёт новую задачу репликации —
    // обновляем список задач; карточку закрываем (мы в мониторе, не в форме).
    await invalidateReplicationQueries(queryClient);
    await dm.handleModalClose(false);
  };

  return (
    <>
      {renderModal({
        open: dm.isModalOpen,
        onOpenChange: (open) => void dm.handleModalClose(open),
        initialData: dm.editingItem,
        onSaved: handleSaved,
        readOnly: dm.readOnly,
        readOnlyReason: dm.readOnlyReason,
      })}
    </>
  );
};

interface WrapperProps {
  task: TaskItemSchema;
  onClose: () => void;
}

const GoodsDocumentViewer = ({ task, onClose }: WrapperProps) => {
  const acquireLock = useAcquireGoodsLockSalesGoodsGoodsIdLockPost();
  const releaseLock = useReleaseGoodsLockSalesGoodsGoodsIdLockDelete();
  const meta = VIEWABLE_DOCUMENTS["sales_goods"];
  return (
    <DocumentViewerInner<SalesGoodsResponseSchema>
      task={task}
      onClose={onClose}
      entityName={meta.entityName}
      apiBaseUrl={meta.apiBaseUrl}
      fetchById={async (id) =>
        (await getGoodsSalesGoodsGoodsIdGet(id)).data ?? null
      }
      acquireLockFn={(args) => acquireLock.mutateAsync({ goodsId: args.id })}
      releaseLockFn={(args) => releaseLock.mutateAsync({ goodsId: args.id })}
      renderModal={(props) => <EditGoodModal {...props} />}
    />
  );
};

const WarehouseDocumentViewer = ({ task, onClose }: WrapperProps) => {
  const acquireLock =
    useAcquireWarehouseLockInventoryWarehousesWarehouseIdLockPost();
  const releaseLock =
    useReleaseWarehouseLockInventoryWarehousesWarehouseIdLockDelete();
  const meta = VIEWABLE_DOCUMENTS["inv_warehouses"];
  return (
    <DocumentViewerInner<InvWarehouseResponseSchema>
      task={task}
      onClose={onClose}
      entityName={meta.entityName}
      apiBaseUrl={meta.apiBaseUrl}
      fetchById={async (id) =>
        (await getWarehouseInventoryWarehousesWarehouseIdGet(id)).data ?? null
      }
      acquireLockFn={(args) =>
        acquireLock.mutateAsync({ warehouseId: args.id })
      }
      releaseLockFn={(args) =>
        releaseLock.mutateAsync({ warehouseId: args.id })
      }
      renderModal={(props) => <EditWarehouseModal {...props} />}
    />
  );
};

const CompanyDocumentViewer = ({ task, onClose }: WrapperProps) => {
  const acquireLock =
    useAcquireCompanyLockBusinessPartnersCompaniesCompanyIdLockPost();
  const releaseLock =
    useReleaseCompanyLockBusinessPartnersCompaniesCompanyIdLockDelete();
  const meta = VIEWABLE_DOCUMENTS["bp_companies"];
  return (
    <DocumentViewerInner<BpCompanyResponseSchema>
      task={task}
      onClose={onClose}
      entityName={meta.entityName}
      apiBaseUrl={meta.apiBaseUrl}
      fetchById={async (id) =>
        (await getCompanyBusinessPartnersCompaniesCompanyIdGet(id)).data ?? null
      }
      acquireLockFn={(args) =>
        acquireLock.mutateAsync({ companyId: args.id })
      }
      releaseLockFn={(args) =>
        releaseLock.mutateAsync({ companyId: args.id })
      }
      // EditCompanyModal не имеет пропа readOnlyReason — передаём пропа явно.
      renderModal={(props) => (
        <EditCompanyModal
          open={props.open}
          onOpenChange={props.onOpenChange}
          initialData={props.initialData}
          onSaved={props.onSaved}
          readOnly={props.readOnly}
        />
      )}
    />
  );
};

const RegionDocumentViewer = ({ task, onClose }: WrapperProps) => {
  const acquireLock = useAcquireRegionLockSalesRegionsRegionIdLockPost();
  const releaseLock = useReleaseRegionLockSalesRegionsRegionIdLockDelete();
  const meta = VIEWABLE_DOCUMENTS["sales_regions"];
  return (
    <DocumentViewerInner<SalesRegionResponseSchema>
      task={task}
      onClose={onClose}
      entityName={meta.entityName}
      apiBaseUrl={meta.apiBaseUrl}
      fetchById={async (id) =>
        (await getRegionSalesRegionsRegionIdGet(id)).data ?? null
      }
      acquireLockFn={(args) =>
        acquireLock.mutateAsync({ regionId: args.id })
      }
      releaseLockFn={(args) =>
        releaseLock.mutateAsync({ regionId: args.id })
      }
      renderModal={(props) => <EditRegionModal {...props} />}
    />
  );
};

const OrderDocumentViewer = ({ task, onClose }: WrapperProps) => {
  const acquireLock = useAcquireSalesOrderLockSalesOrdersOrderIdLockPost();
  const releaseLock = useReleaseSalesOrderLockSalesOrdersOrderIdLockDelete();
  const meta = VIEWABLE_DOCUMENTS["sales_orders"];
  return (
    <DocumentViewerInner<SalesOrderResponseSchema>
      task={task}
      onClose={onClose}
      entityName={meta.entityName}
      apiBaseUrl={meta.apiBaseUrl}
      fetchById={async (id) =>
        (await getSalesOrderSalesOrdersOrderIdGet(id)).data ?? null
      }
      acquireLockFn={(args) =>
        acquireLock.mutateAsync({ orderId: args.id })
      }
      releaseLockFn={(args) =>
        releaseLock.mutateAsync({ orderId: args.id })
      }
      renderModal={(props) => <EditSalesOrderModal {...props} />}
    />
  );
};

/**
 * Просмотрщик документов страницы репликации: открывает карточку документа
 * по типу задачи (aggregate_type). null, если задача не задана, нет
 * aggregate_id или тип документа не просматривается.
 */
export const DocumentViewerModal = ({ task, onClose }: DocumentViewerProps) => {
  if (!task || !task.aggregate_id) return null;
  switch (task.aggregate_type) {
    case "sales_goods":
      return <GoodsDocumentViewer task={task} onClose={onClose} />;
    case "inv_warehouses":
      return <WarehouseDocumentViewer task={task} onClose={onClose} />;
    case "bp_companies":
      return <CompanyDocumentViewer task={task} onClose={onClose} />;
    case "sales_regions":
      return <RegionDocumentViewer task={task} onClose={onClose} />;
    case "sales_orders":
      return <OrderDocumentViewer task={task} onClose={onClose} />;
    default:
      return null;
  }
};