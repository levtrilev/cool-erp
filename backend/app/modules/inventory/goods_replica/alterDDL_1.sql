-- Миграция: полный контракт доступа (§3.3 ТЗ репликации) для реплики товаров.
-- Добавляет в inv_sales_goods_replica: section_id, author_id, or_tags, and_tags.
--
-- ⚠️ Для СУЩЕСТВУЮЩИХ строк реплики: section_id/author_id в целевой схеме NOT NULL.
-- Перед раскомментированным SET NOT NULL внизу — выполните бэкфилл из оригинала
-- (sales_goods) либо TRUNCATE таблицы и ре-репликацию
-- (строки реплики не являются источником истины).

ALTER TABLE public.inv_sales_goods_replica
    ADD COLUMN IF NOT EXISTS section_id UUID NULL;

ALTER TABLE public.inv_sales_goods_replica
    ADD CONSTRAINT fk_inv_sales_goods_replica_section
    FOREIGN KEY (section_id) REFERENCES public.sections (id);

CREATE INDEX IF NOT EXISTS idx_inv_sales_goods_replica_section
    ON public.inv_sales_goods_replica (section_id);

ALTER TABLE public.inv_sales_goods_replica
    ADD COLUMN IF NOT EXISTS author_id UUID NULL;

ALTER TABLE public.inv_sales_goods_replica
    ADD CONSTRAINT fk_inv_sales_goods_replica_author
    FOREIGN KEY (author_id) REFERENCES public.users (id);

ALTER TABLE public.inv_sales_goods_replica
    ADD COLUMN IF NOT EXISTS or_tags VARCHAR(128)[] NULL;

ALTER TABLE public.inv_sales_goods_replica
    ADD COLUMN IF NOT EXISTS and_tags VARCHAR(128)[] NULL;

CREATE INDEX IF NOT EXISTS idx_inv_sales_goods_replica_or_tags
    ON public.inv_sales_goods_replica USING GIN (or_tags);

CREATE INDEX IF NOT EXISTS idx_inv_sales_goods_replica_and_tags
    ON public.inv_sales_goods_replica USING GIN (and_tags);

COMMENT ON COLUMN public.inv_sales_goods_replica.section_id IS
    'Контракт доступа §3.3: слой 2 — видимость по разделам роли';
COMMENT ON COLUMN public.inv_sales_goods_replica.author_id IS
    'Контракт доступа §3.3: слой 5 — автор (уровень «автор»)';
COMMENT ON COLUMN public.inv_sales_goods_replica.or_tags IS
    'Контракт доступа §3.3: слой 4 — разрешающие теги (ИЛИ)';
COMMENT ON COLUMN public.inv_sales_goods_replica.and_tags IS
    'Контракт доступа §3.3: слой 4 — обязательные теги (И)';

-- После бэкфилла существующих строк:
-- ALTER TABLE public.inv_sales_goods_replica
--     ALTER COLUMN section_id SET NOT NULL,
--     ALTER COLUMN author_id SET NOT NULL;
