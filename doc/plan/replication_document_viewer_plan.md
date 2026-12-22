# План доработки: открытие документов из интерфейса репликации на месте

Дата: 2026-12-22. Связанная задача: переход «задача → документ» на `/replication`.
Статус: реализовано 23.12.2026; ТЗ `doc/Rules/replication_admin_ui_1.0.md` (§6.5, §8, §11) синхронизировано с on-site-переходом; `npm run build` и адресный ESLint — зелёные.

## Проблема

Кнопка «Открыть» в таблице задач (`frontend/src/core/replication/TaskTable.tsx`) — это
`Link` на страницу домена-мастера с query-параметром `?id=` (маршруты — `DOCUMENT_ROUTES`
в `replication.constants.ts`). Результат:

1. пользователь уходит со страницы `/replication` на страницу домена;
2. загружается список документов и модалка документа;
3. после закрытия модалки пользователь остаётся в списке документов домена, а не
   в интерфейсе администратора репликации.

## Цель

Из интерфейса репликации: открыть документ → закрыть → остаться на `/replication`
с сохранёнными фильтрами/пагинацией. Список документов домена не загружается.

## Решение

Переход «задача → документ» (ТЗ `replication_admin_ui_1.0` §6.5) выполняется **на месте**:
страница репликации рендерит модалку документа домена поверх себя. Режим открытия —
по обычным правилам доступа (правило №39, ТЗ RBAC §5.4): захват блокировки через
`useDocumentModal` (403 → только чтение; 423 → только чтение + причина; успех →
редактирование). Бэкенд не меняется.

## Изменения по файлам

### 1. `frontend/src/core/replication/replication.constants.ts`

- Удалить `DOCUMENT_ROUTES` и `documentRouteFor` (переход по ссылке больше не нужен;
  других потребителей нет — проверено grep).
- Добавить реестр просматриваемых типов `VIEWABLE_DOCUMENTS`
  (тип → `{ entityName, apiBaseUrl }`) и `isViewableDocumentType()`:

| aggregate_type | entityName | apiBaseUrl (релиз блокировки при F5/закрытии вкладки) |
|---|---|---|
| sales_goods | Товар | /api/v1/sales/goods |
| inv_warehouses | Склад | /api/v1/inventory/warehouses |
| bp_companies | Компания | /api/v1/business-partners/companies |
| sales_regions | Регион | /api/v1/sales/regions |
| sales_orders | Заказ | **/api/v1/sales-orders** (дефис! lock-роут заказов — `/sales-orders/{id}/lock`, проверено по generated API) |

### 2. `frontend/src/core/replication/DocumentViewerModal.tsx` (новый)

- `DocumentViewerModal({ task, onClose })` — диспетчер по `aggregate_type`;
  `null`, если задача не задана, нет `aggregate_id` или тип неизвестен.
- Generic-ядро `DocumentViewerInner<TEntity>`:
  - загрузка документа по id (orval GET-by-id);
  - открытие через `useDocumentModal` (`lib/document-form`): захват блокировки,
    403/423 → `readOnly` + причина через `handleDocumentError`;
  - `useReleaseLockOnUnload` — снятие блокировки при F5/закрытии вкладки;
  - эффект зависит от примитивов задачи (`task.id`, `aggregate_id`, `aggregate_type`),
    а не от объекта задачи: фоновый рефетч списка задач не переоткрывает модалку;
    при смене задачи старый запрос отменяется;
  - колбэки с нестабильной идентичностью (инлайн-функции, свежий объект
    `useDocumentModal` на каждый рендер) хранятся в ref, обновляемом эффектом без
    зависимостей (иначе основной эффект перезапускался бы и отменял запрос);
  - `onSaved` → инвалидация запросов `["/replication"]` (сохранение исходного
    документа создаёт новую задачу репликации) + закрытие карточки.
- Пять обёрток (Goods/Warehouse/Company/Region/Order): каждая даёт свои
  GET-функцию и lock-мутации и рендерит свою модалку:
  `EditGoodModal`, `EditWarehouseModal`, `EditCompanyModal`, `EditRegionModal`,
  `EditSalesOrderModal`. `EditCompanyModal` не имеет пропа `readOnlyReason` —
  пропа передаются явно, без spread.

### 3. `frontend/src/core/replication/TaskTable.tsx`

- Кнопка «Открыть»: вместо `Link` — `Button` с `onClick={() => onOpenDocument(task)}`
  (иконка `Eye` вместо `ExternalLink`); показывается при наличии `aggregate_id`
  и `isViewableDocumentType(aggregate_type)`, иначе «—».
- Новый проп `onOpenDocument: (task: TaskItemSchema) => void`.

### 4. `frontend/src/core/replication/ReplicationAdminPage.tsx`

- Состояние `docTask: TaskItemSchema | null`; проп `onOpenDocument={setDocTask}`
  в `TaskTable`; рендер `<DocumentViewerModal task={docTask} onClose={...} />`
  рядом с остальными модалками.

## Что не меняется

- Механизм `useOpenDocumentFromQuery` (открытие документа по `?id=` на страницах
  доменов, добавленный ранее) — поток репликации больше не генерирует такие ссылки,
  но механизм остаётся как общая поддержка deep-link'ов. Удаление — отдельное решение.
- Бэкенд, страницы доменов, lock-контракты — без изменений.
- ТЗ `replication_admin_ui_1.0` §6.5, §8 и чек-лист §11 актуализированы 23.12.2026:
  on-site-переход закреплён как текущее требование; deep-link `?id=` оставлен
  отдельной общей поддержкой прямых ссылок.

## Проверка

1. `npm run build` (tsc -b + vite build) и `npx eslint` по изменённым файлам.
2. Ручной E2E:
   - `/replication` → «Открыть» у задачи (товар/склад/регион/заказ) → модалка
     документа поверх страницы репликации, список домена не загружается;
   - закрыть модалку → остаться на `/replication`, фильтры/пагинация сохранены;
   - документ, занятый другим пользователем (423) → режим только чтения + тост;
   - несуществующий id → тост «Документ не найден», модалка не открывается;
   - F5 при открытой модалке → блокировка снимается (keepalive DELETE).