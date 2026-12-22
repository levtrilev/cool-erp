# План реализации: интерфейс администратора репликации

Основание: утверждённое ТЗ `doc/Rules/replication_admin_ui_1.0.md` (все решения §12 согласованы). Коммиты — самостоятельно пользователем; этапы разделены для удобной нарезки.

## Этап 1. БД и модели
- **Новый файл** `backend/app/core/events/alterDDL_replication_admin.sql` (применяется пользователем вручную, как `alterDDL_1.sql`):
  - `core_replication_subscriptions` (уникальная тройка source_domain/aggregate_type/target_domain, target_table, is_active) + индекс;
  - `core_replication_pauses` (уникальная тройка tenant_id/aggregate_type/target_domain) + индекс;
  - `ALTER core_replication_tasks ADD COLUMN tenant_id UUID NULL` + бэкфилл из `payload->>'tenant_id'` + индекс `(tenant_id, aggregate_type, status)`;
  - seed трёх существующих пар (sales_goods→inventory, inv_warehouses→sales, sales_regions→business_partners);
  - в шапке файла — порядок развёртывания: SQL сначала, код потом (иначе сработает fail-open защита этапа 2).
- `core/events/models.py`: `CoreReplicationSubscriptionModel`, `CoreReplicationPauseModel`; в `CoreReplicationTaskModel` — `tenant_id: Mapped[uuid.UUID | None]` (обычная колонка без relationship — пища для MappedAnnotationError не создаётся).
- `core/config.py`: `REPLICATION_STUCK_MINUTES: int = 60`, `REPLICATION_BACKFILL_BATCH: int = 500`.

## Этап 2. Ядро репликации (core/events)
- **`handlers.py`**: добавить `HANDLER_CATALOG` (все实例, регистрируемые существующим `register_handler` без изменения его API), `unregister_handler(key)`, `sync_registry(active_pairs: set[tuple[str, str]]) -> SyncReport` (что зарегистрировано/снято; подписки без обработчика; обработчики без подписки).
- **`replicator.py`** (два минимальных включения, алгоритм не меняется):
  - `_create_replication_tasks`: заполнять `task.tenant_id = uuid.UUID(payload["tenant_id"])` при наличии (coercion на границе, как в обработчиках реплик);
  - `_apply_task_by_id`: перед применением — проверка паузы `(task.tenant_id, task.aggregate_type, task.target_domain)`; при паузе задача остаётся `pending`, `next_retry_at = now()+30s`, attempts НЕ инкрементируется (не «зависшая», строгий порядок группы сохраняется).
- **`main.py` lifespan**: после `register_all_replication_handlers()` — чтение активных подписок → `sync_registry`. Пустая таблица подписок (защита перехода): CRITICAL-лог + fail-open (регистрируется весь каталог) + признак `configuration_error` в API-сводке.
- **Новый `core/events/backfill.py`**: `BackfillProvider` (Protocol: `iter_rows(db, tenant_id, batch) -> AsyncIterator[(aggregate_id, updated_at, payload)]`) + реестр `register_backfill_provider`; `run_backfill(db, aggregate_type, target_domain, tenant_id=None)` — diff «исходник ↔ реплика» (протокол обработчика расширяется методом `get_replicated_state(db, tenant_id) -> dict[UUID, datetime]`), публикация только недостающих/устаревших через существующий `outbox.publish` (event_type `*.snapshot`, ordering_key как у живых событий — порядок и идемпотентность сохраняются), батчами `REPLICATION_BACKFILL_BATCH`.

## Этап 3. Доменная часть (провайдеры и diff-состояние)
- `ReplicaHandler` Protocol += `get_replicated_state`; реализация в 3 обработчиках (`SELECT <pk>, replica_synced_at FROM <replica_table> [WHERE tenant_id=...]`).
- Провайдеры (чдают только свои таблицы — изоляция доменов соблюдается): `sales/goods/backfill.py`, `sales/regions/backfill.py`, `inventory/warehouses/backfill.py` — payload в формате существующих `_publish_event` (полный §3.3).
- `app/modules/__init__.py`: `register_all_backfill_providers()` (вызов в main.py рядом с хендлерами).

## Этап 4. API
- `core/auth/dependencies.py`: `AdminOrSuperUser` — явная проверка `bool(is_admin) or bool(is_superadmin)` (существующие `require_admin/require_superadmin` не трогаем).
- **Новые** `core/events/schemas.py` + `core/events/admin_service.py` + `core/events/router.py` (prefix `/replication`, tag `Replication admin`; обёртка `ApiResponse` как в core-роутерах):
  - `GET /summary` — свёртка + иерархия L1(домен-мастер через `doctypes.domain_id → domains`)→L2(aggregate_type) с количествами по 5 статусам и «зависшими» (failed ИЛИ pending/waiting старше `REPLICATION_STUCK_MINUTES` без паузы); неизвестные aggregate_type → группа «Не распознанные» (только суперадмину); админ — принудительный фильтр `tasks.tenant_id = session.tenant_id`;
  - `GET /tasks`, `GET /tasks/{id}` — фильтры: aggregate_type, target_domain, status, период по created_at (from/to), `incomplete_only` (status <> completed; комбинируется с периодом), пагинация;
  - `GET/POST /subscriptions`, `PATCH /subscriptions/{id}`, `DELETE /subscriptions/{id}` (суперадмин): валидация против реестров domains/doctypes + наличия класса обработчика; уникальная тройка (409); stop = FK-проверка входящих ссылок через `pg_constraint` → **409 со списком зависимостей** либо батч-удаление строк реплики (ctid-батчи) + удаление незавершённых задач пары + `is_active=false` + sync_registry; PATCH = вкл/выкл без удаления строк (выключение — по тому же правилу удаления незавершённых задач, ТЗ §4.3);
  - `GET/POST /pastes`→`/pauses`, `DELETE /pauses/{id}`: админ — tenant из сессии (чужой tenant_id → 403), суперадмин — любой; пауза без активной подписки → 409;
  - `POST /catch-up`: сброс failed-задач скоупа в pending (attempts=0, last_error сохранён для разбора) + diff-догон через `run_backfill`;
  - audit: все мутации — через существующий `core/audit` (log_access); commit в роутере (правило №31).
- `main.py`: `include_router(replication_router)`.

## Этап 5. Бэкенд-тесты (tests/test_replication/)
- Новые файлы: `test_admin_permissions.py` (403 для рядового; админ — только свой tenant, чужой tenant_id → 403; суперадмин — всё), `test_subscriptions.py` (жизненный цикл, 409 дубль/нет обработчика, 422 валидация), `test_stop_fk_block.py` (создать FK-зависимость на реплику → 409 + список + ничего не удалено; чистый случай → строки и незавершённые задачи удалены, completed остались), `test_pause_resume.py` (удержание pending, attempts не растёт, не «зависшая»; resume — применение в строгом порядке), `test_catch_up.py`, `test_summary.py` (соответствие количеств, stuck-порог, tenant-скоуп), `test_registry_sync.py` (активные→зарегистрированы, выключенные→сняты, fail-open при пустой таблице).
- Соглашения: запуск с CWD=`backend/`, `@pytest.mark.asyncio`, инвариантные утверждения (данные фикстур текут), переиспользование platform-section (не создавать дублей).
- Baseline: существующие 201 тест + smoke test_replication остаются зелёными.

## Этап 6. Фронтенд
- Генерация клиента: запустить backend (uvicorn, фон) → `npm run api:gen` (orval, tags-split) → хуки `src/api/generated/replication-admin/` → остановить backend.
- **Новая страница** `frontend/src/core/replication/ReplicationAdminPage.tsx` + компоненты (`ReplicationSummaryCards`, `ReplicationHierarchy`, `TaskTable`, `SubscriptionModal`, `StopModal` с结果显示… — без вставок, список зависимостей при 409, `PauseControls`):
  - свёрнуто — карточки сводки (всего/выполнено/не выполнено/зависло, подписки, паузы); развёрнуто — иерархия L1→L2→L3;
  - фильтры: period-range + тумблер «все невыполненные» (комбинируются);
  - строка задачи → «Открыть документ» (маршрут по типу документа; доступ проверяют существующие эндпоинты);
  - controls по ролям: `user.is_superadmin` — start/stop/PATCH + пауза с выбором tenant; админ — pause/resume/catch-up по своему tenant.
- `App.tsx`: маршрут `/replication` под `ProtectedRoute requiredRole="admin"`.
- `AppLayout_1.tsx`: ссылка в админ-секцию (рядом с `/admin`).

## Этап 7. Верификация и закрытие
- `pyright backend/app` → 0 errors/0 warnings (baseline держится; новые модули сразу с полными аннотациями, без ignore/cast).
- `pytest` с CWD=`C:\21\coolerp\backend` → весь suite зелёный (201 + новые).
- Frontend: `npm run build` (tsc -b) и `npm run lint` — зелёные.
- Ручной smoke (пользователь): применить `alterDDL_replication_admin.sql` → запустить сервер → страница `/replication`: сводка, пауза/возобновление, start/stop с проверкой FK.
- После реализации: отметить ТЗ как исполненный (краткая запись статуса), обновить память проекта.

## явные ограничения
- Алгоритм репликатора (строгий порядок, идемпотентность, outbox/inbox) и схемы таблиц реплик не меняются.
- DROP TABLE не выполняется (решение пользователя); удаление строк — только по команде stop.
- Код не создаётся до утверждения этого плана.

---

## Отчёт: план выполнен полностью

План `doc/plan/replication_ui_plan.md` — все 7 этапов закрыты (коммит остаётся за вами).

| Этап | Результат |
|---|---|
| 1. БД и модели | `alterDDL_replication_admin.sql` (идемпотентный), модели `CoreReplicationSubscriptionModel`/`CoreReplicationPauseModel`, `tasks.tenant_id`, конфиг `REPLICATION_STUCK_MINUTES=60` / `REPLICATION_BACKFILL_BATCH=500` |
| 2. Ядро | `HANDLER_CATALOG` + `sync_registry` + `unregister_handler`; в репликаторе — `task.tenant_id` из payload и удержание paused-задач (pending, attempts не растёт); lifespan-синхронизация с fail-open (CRITICAL-лог + `configuration_error`) |
| 3. Домен | `get_replicated_state` в 3 обработчиках; backfill-провайдеры goods/warehouses/regions; `register_all_backfill_providers()` |
| 4. API | `AdminOrSuperUser`; `router.py` (`/replication`: summary, tasks, subscriptions, pauses, catch-up) + `admin_service.py` + `schemas.py`; роутер подключён в `main.py` (8 путей в OpenAPI) |
| 5. Тесты | 7 файлов, 25 новых тестов в `tests/test_replication/` |
| 6. Фронтенд | orval-клиент, страница `/replication` (карточки сводки, иерархия L1→L2, таблица задач с комбинируемыми фильтрами, SubscriptionModal, StopModal с зависимостями при 409, PauseControls), маршрут + пункт меню «Репликация» + карточка в админ-панели. Отклонение: пункт меню добавлен в `menuConfig.ts`/`AdminPage.tsx`, а не в `AppLayout_1.tsx` — последний не используется (`App.tsx` рендерит `AppLayout.tsx`) |
| 7. Верификация | pyright `backend/app`: **0 errors/0 warnings**; pytest: **226 passed** (201 baseline + 25); `npm run build`: зелёный; `npm run lint`: только pre-existing ошибки (AuditPage.tsx, ui-копии), новые файлы чистые |

ТЗ `doc/Rules/replication_admin_ui_1.0.md` отмечен как исполненный; память проекта обновлена.

---

## Инструкция: применение DDL

Файл: `backend/app/core/events/alterDDL_replication_admin.sql`. Применяется вручную (как `alterDDL_1.sql`), **идемпотентен** — повторный запуск безопасен (IF NOT EXISTS / DO-блок / ON CONFLICT).

**1. Подготовка**
- Резервная копия затрагиваемых таблиц (рекомендуется):
  ```
  pg_dump -U postgres -d <ВАША_БОЕВАЯ_БД> -t public.core_replication_tasks -t public.core_replication_subscriptions -t public.core_replication_pauses > replication_admin_backup.sql
  ```
  (таблиц subscriptions/pauses ещё не существует — дамп просто их пропустит; главное — tasks).
- Убедитесь, чтоextension `uuid-ossp` включён (уже требуется предыдущими миграциями): `CREATE EXTENSION IF NOT EXISTS "uuid-ossp";`

**2. Применение** (подставить имя боевой БД вместо `cool_erp`):
```
psql -U postgres -d cool_erp -f backend\app\core\events\alterDDL_replication_admin.sql
```
или выполнить содержимое файла в DBeaver/pgAdmin одной транзакцией.

Что делает миграция:
1. Создаёт `core_replication_subscriptions` (уникальная тройка source/aggregate/target, индекс по `is_active`).
2. Создаёт `core_replication_pauses` (уникальная тройка tenant/aggregate/target).
3. `core_replication_tasks`: добавляет колонку `tenant_id UUID NULL` + FK на `tenants` + индекс `(tenant_id, aggregate_type, status)`; **бэкфилл** `tenant_id` из `payload->>'tenant_id'` для существующих задач.
4. Seed трёх активных подписок: sales_goods→inventory, inv_warehouses→sales, sales_regions→business_partners.

**3. Порядок развёртывания — важно**
- SQL применяется **до/одновременно** с запуском нового кода. Репликатор при старте читает активные подписки; если таблица пуста или отсутствует — сработает **fail-open** (CRITICAL-лог в консоли, зарегистрируется весь каталог обработчиков, на странице `/replication` появится красный баннер «Ошибка конфигурации»). Это защита перехода, а не поломка — но seed из шага 4 убрать не должен: примените SQL целиком.

**4. Проверка после применения**
```sql
-- таблицы и seed
SELECT source_domain, aggregate_type, target_domain, is_active
  FROM core_replication_subscriptions;          -- ожидаем 3 строки, is_active = true

-- колонка и бэкфилл
SELECT count(*) FILTER (WHERE tenant_id IS NULL) AS without_tenant,
       count(*) AS total
  FROM core_replication_tasks;                  -- without_tenant: только задачи без tenant_id в payload (обычно 0)

-- индексы
SELECT indexname FROM pg_indexes
 WHERE tablename IN ('core_replication_subscriptions','core_replication_pauses','core_replication_tasks');
```

**5. Smoke (после кода)**
1. Запустить backend → в логе **не должно** быть CRITICAL «Таблица core_replication_subscriptions пуста…».
2. Фронтенд → `/replication` (или меню «Администрирование → Репликация»): карточки сводки без баннера ошибки конфигурации, иерархия по доменам, таблица задач.
3. Суперадмин: «Начать репликацию» → «Остановить» (проверить 409 при созданной FK-зависимости и чистый сценарий); пауза/возобновление; «Догнать».

**6. Откат** (только вместе с откатом кода — API `/replication` работает поверх этих таблиц):
```sql
DROP TABLE IF EXISTS public.core_replication_pauses;
DROP TABLE IF EXISTS public.core_replication_subscriptions;
ALTER TABLE public.core_replication_tasks DROP COLUMN IF EXISTS tenant_id;
```
Бэкфилл `tenant_id` при откате теряется (данные есть в `payload`, колонку можно вернуть повторным `UPDATE` из payload).

Напоминание по смежному долгу (не этот DDL): по репликам goods/warehouses остаются backfill существующих строк §3.3-полей и `SET NOT NULL` (из `alterDDL_1.sql`) — это отдельная задача.
