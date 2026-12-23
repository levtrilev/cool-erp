-- backend/alembic или ручной DDL: inv_sales_item_types_replica
-- Реплика типов номенклатуры из домена sales в домен inventory.
-- Без ForeignKey на sales_item_types.id — изоляция доменов.
CREATE TABLE public.inv_sales_item_types_replica (
    item_type_id       UUID PRIMARY KEY,
    name               VARCHAR(255) NOT NULL,
    -- Контракт доступа (§3.3)
    tenant_id          UUID NOT NULL,
    section_id         UUID NOT NULL REFERENCES public.sections(id),
    author_id          UUID NOT NULL REFERENCES public.users(id),
    or_tags            VARCHAR(128)[],
    and_tags           VARCHAR(128)[],
    -- Метаданные синхронизации
    replica_version    INTEGER NOT NULL DEFAULT 1,
    replica_synced_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    is_deleted         BOOLEAN NOT NULL DEFAULT false
);

CREATE INDEX idx_inv_sales_item_types_replica_tenant   ON public.inv_sales_item_types_replica (tenant_id);
CREATE INDEX idx_inv_sales_item_types_replica_section  ON public.inv_sales_item_types_replica (section_id);
CREATE INDEX idx_inv_sales_item_types_replica_or_tags  ON public.inv_sales_item_types_replica USING GIN (or_tags);
CREATE INDEX idx_inv_sales_item_types_replica_and_tags ON public.inv_sales_item_types_replica USING GIN (and_tags);
CREATE INDEX idx_inv_sales_item_types_replica_active   ON public.inv_sales_item_types_replica (tenant_id)
    WHERE is_deleted = false;

COMMENT ON TABLE public.inv_sales_item_types_replica IS
    'Реплика типов номенклатуры из домена sales (агрегат sales_item_type). Заполняется фоновым репликатором через SalesItemTypeReplicaHandler.';