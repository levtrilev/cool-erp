-- ============================================================================
-- Миграция: интерфейс администратора репликации (ТЗ replication_admin_ui_1.0).
--
-- ⚠️ ПОРЯДОК РАЗВЁРТЫВАНИЯ: этот SQL применяется ВПЕРВЫЕ, до кода Этапа 2.
--    Репликатор при старте читает активные подписки из
--    core_replication_subscriptions и синхронизирует реестр обработчиков.
--    Если таблица пуста/отсутствует, сработает fail-open защита (регистрируется
--    весь каталог + CRITICAL-лог).Seed ниже переводит три существующие пары
--    в активные подписки, чтобы fail-open не срабатывал на боевом контуре.
--
-- Применяется вручную (как alterDDL_1.sql). Идемпотентен: повторный запуск
-- не создаёт дублей (IF NOT EXISTS / DO-блок по pg_constraint / ON CONFLICT).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Подписки репликации — источник истины для реестра обработчиков (гибрид).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.core_replication_subscriptions (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    source_domain   VARCHAR(64)  NOT NULL,
    aggregate_type  VARCHAR(128) NOT NULL,
    target_domain   VARCHAR(64)  NOT NULL,
    target_table    VARCHAR(128) NOT NULL,
    is_active       BOOLEAN      NOT NULL DEFAULT true,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by      UUID         REFERENCES public.users (id),
    CONSTRAINT uq_core_replication_subscription
        UNIQUE (source_domain, aggregate_type, target_domain)
);

CREATE INDEX IF NOT EXISTS idx_core_replication_subscriptions_active
    ON public.core_replication_subscriptions (is_active);

COMMENT ON TABLE public.core_replication_subscriptions IS
    'Подписки репликации между доменами: источник истины для реестра обработчиков (гибридный механизм).';

-- ----------------------------------------------------------------------------
-- 2. Паузы репликации — tenant-скоуп. Факт паузы = наличие строки.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.core_replication_pauses (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id       UUID         NOT NULL REFERENCES public.tenants (id),
    aggregate_type  VARCHAR(128) NOT NULL,
    target_domain   VARCHAR(64)  NOT NULL,
    paused_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
    paused_by       UUID         REFERENCES public.users (id),
    note            TEXT,
    CONSTRAINT uq_core_replication_pause
        UNIQUE (tenant_id, aggregate_type, target_domain)
);

CREATE INDEX IF NOT EXISTS idx_core_replication_pauses_tenant
    ON public.core_replication_pauses (tenant_id);

COMMENT ON TABLE public.core_replication_pauses IS
    'Паузы репликации: задачи по (tenant, тип документа, домен-получатель) удерживаются репликатором, не применяясь.';

-- ----------------------------------------------------------------------------
-- 3. Расширение core_replication_tasks — колонка tenant_id + бэкфилл + индекс.
-- ----------------------------------------------------------------------------
ALTER TABLE public.core_replication_tasks
    ADD COLUMN IF NOT EXISTS tenant_id UUID NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'fk_core_replication_tasks_tenant'
    ) THEN
        ALTER TABLE public.core_replication_tasks
            ADD CONSTRAINT fk_core_replication_tasks_tenant
            FOREIGN KEY (tenant_id) REFERENCES public.tenants (id);
    END IF;
END
$$;

-- Бэкфилл из payload для существующих строк.
UPDATE public.core_replication_tasks
   SET tenant_id = (payload->>'tenant_id')::uuid
 WHERE tenant_id IS NULL
   AND payload ? 'tenant_id';

CREATE INDEX IF NOT EXISTS idx_core_replication_tasks_tenant
    ON public.core_replication_tasks (tenant_id, aggregate_type, status);

COMMENT ON COLUMN public.core_replication_tasks.tenant_id IS
    'Tenant задачи (из payload события). NULL — событие без tenant_id в payload (виден только суперадмину).';

-- ----------------------------------------------------------------------------
-- 4. Seed трёх существующих репликаций (стартовые активные подписки).
-- ----------------------------------------------------------------------------
INSERT INTO public.core_replication_subscriptions
    (source_domain, aggregate_type, target_domain, target_table, is_active)
VALUES
    ('sales',     'sales_goods',    'inventory',         'inv_sales_goods_replica',      true),
    ('inventory', 'inv_warehouses', 'sales',             'sales_inv_warehouses_replica', true),
    ('sales',     'sales_regions',  'business_partners', 'bp_sales_regions_replica',     true)
ON CONFLICT (source_domain, aggregate_type, target_domain) DO NOTHING;