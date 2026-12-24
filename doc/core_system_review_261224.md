# Ревью ядра системы CoolERP

**Дата:** 24.12.2026
**Область:** backend-ядро (auth, users, access, roles, permissions, sections, tenants, doctypes, audit, events/replication), frontend-инфраструктура (lib/document-form, lib/form-blocks, lib/reusable, lib/ui-preferences, core/auth), прикладные модули (sales, inventory, business_partners, notes), репозиторий и процессы.
**Метод:** чтение кода ключевых файлов + перекрёстная проверка гипотез grep'ами и git ls-files. Все утверждения ниже снабжены ссылкой на файл (и строку, где возможно).
**Формат:** находки с ID и severity (🔴 критично / 🟠 высоко / 🟡 средне / 🟢 низко), план исправлений по приоритетам, «прожарка» — по отдельному запросу автора ревью.

---

## 0. Вердикт (scorecard)

| Область | Оценка | Комментарий одной строкой |
|---|---|---|
| Архитектура системы прав | 7/10 | Сильный проект (уровни 0–4, секции, теги, frozen-контракт), но две параллельные реализации и ловушки для суперадмина. |
| Безопасность (auth) | 3/10 | Привилегия-эскалация через создание пользователя, fail-open зависимости, мёртвая инвалидация сессий. |
| Надёжность / хрупкость | 4/10 | Сломанный кластер `/api/v1` (экспорт аудита, снятие локов), alembic-театр, replicator без надзора. |
| Однородность / компактность | 3/10 | ~5200 строк CRUD-копипасты в 6 модулях, ~85 tracked copy/bak/old файлов. |
| Инфраструктура для прикладных решений | 5/10 | Outbox, реестр doctype'ов, flush-only дисциплина — хорошо; но нет DI, есть инверсия слоёв core→module. |
| Reusable-компоненты форм | 6/10 | form-blocks и DocumentTable хороши, но нет шаблонного слоя страницы списка — 8 страниц × ~400 строк обвязки. |
| Гигиена репозитория | 2/10 | Копии файлов в git, пароль в conftest, CLAUDE.md с путями E:\. |
| Тесты | backend 6/10, frontend 0/10 | Матричные тесты доступа — отлично; фронтенд без единого теста и без test-скрипта. |
| Документация / процессы | 4/10 | 49+ файлов правил при нулевых тестах фронтенда и сломанных базовых сценариях. |

**Итог:** ядро спроектировано сильнее, чем «обслужено». Архитектура прав и событийная репликация — зрелые решения. Но базовые пользовательские сценарии (регистрация по ссылке из формы логина, экспорт аудита, снятие блокировки при F5) сломаны, в пути создания пользователя есть эскалация привилегий, а репозиторий содержит ~85 файлов-копий. Это не «плохой проект» — это проект с сильным скелетом и рыхлой плотью.

---

## 1. Регистрация и авторизация пользователей

### 1.1 Что есть сейчас

- Сессии в БД (`UserSession`, cookie `session_token`, 7 дней), bcrypt через `asyncio.to_thread`, аудит входа/выхода в той же транзакции.
- Публичная регистрация (`/users/public-register`): существующий tenant → простой пользователь; новый tenant → полная структура (tenant + секции + admin-роль + permissions на все активные doctypes + админ-пользователь), flush-only, аудит в той же транзакции.
- Админ-регистрация (`/users/register`) и управление пользователями с проверками оператора.
- Frontend: `ProtectedRoute` (клиентская роль — косметика), `AppLayout` с редиректом при `isAuthError`, `LoginModal`, `RegisterModal` (публичный endpoint — корректный).

### 1.2 Находки

| ID | Sev | Файл | Суть |
|---|---|---|---|
| AUTH-1 | 🔴 | `backend/app/core/users/service.py:32-35` vs `:86` | **Привилегия-эскалация.** `update()` содержит проверку «нельзя назначить `is_superadmin` без суперадмина» (стр. 86), а `create_by_admin()` — НЕТ. `UserRegisterSchema`公开 отдаёт клиенту поля `is_superadmin`, `is_admin`, `password`.Tenant-админ может отправить POST `/users/register` с `is_superadmin: true` и создать суперадмина. Код в `update()` знает правильную проверку — в `create()` её просто забыли. |
| AUTH-2 | 🟠 | `backend/app/core/auth/dependencies.py` | **Fail-open зависимости.** `require_admin`/`require_superadmin` используют `getattr(current_user, "is_admin", True)` — при отсутствии атрибута доступ **разрешается**. Обе функции не используются нигде (мёртвый код с опасным дефолтом). `CurrentUser`/`SuperAdminUser` — рабочие, но `dependencies.py` реэкспортит `get_db` из `auth.security` (цепочка импортов, ломается при рефакторинге). |
| AUTH-3 | 🟠 | `backend/app/core/users/crud.py` + `backend/app/main.py` | **Мёртвая инвалидация сессий.** `clear_user_sessions()` работает с in-memory dict `sessions_storage`, который **никогда не пишется** (grep: ноль записей; сессии живут в таблице `user_sessions`). Следствие: смена пароля (`trigger_logout`) и удаление пользователя **не сбрасывают** живые сессии из БД. Удаление спасает только FK `ondelete=CASCADE`; смена пароля — нет. Утекший токен после смены пароля остаётся валиден 7 дней. |
| AUTH-4 | 🟠 | `backend/app/core/users/schemas.py` | **Противоречие схемы и комментария.** В `UserUpdateSchema` объявлено поле `role_names` — буквально под большим комментарием «role_names здесь НЕТ и быть не должно». CRUD-апдейт делает `setattr` по всем полям схемы → клиент может подделать `role_names` (подмена отображаемых имён = искажение аудита/UI). Пароль в `UserRegisterSchema` (`password: str`) — **без минимальной длины** (в отличие от `PublicRegisterSchema`, где `min_length=8`): админ может создать пользователя с пустым паролем. |
| AUTH-5 | 🔴 | `frontend/src/App.tsx:80` + `frontend/src/core/auth/UserLoginForm.tsx:111` | **Сломанная регистрация.** Маршрут объявлен как `/auth/register__` (двойное подчёркивание), а ссылка из формы логина ведёт на `/auth/register` → промах в `*` → редирект на `/`. Ссылка «Зарегистрироваться» не работает. Хуже: `RegisterPage`/`UserRegisterForm` вызывают **админский** endpoint `useRegisterUsersRegisterPost` с `tenant_id: ""` → для гостя 401/422. Публичный и рабочий вариант (`RegisterModal` с `usePublicRegisterUsersPublicRegisterPost`) существует рядом — и это мёртвая ветка. |
| AUTH-6 | 🟡 | `backend/app/core/users/router.py` | `public_register` при ошибке отдаёт 500 с `str(e)` — утечка внутреннего текста клиенту. Регистрация в существующий tenant создаёт пользователя `role_ids=[]` — он не может **ничего** сделать, и нет сценария «запросить доступ». Регистрация нового tenant — перечислимый перебор: по флагу `is_new_tenant` любой может проверять, существует ли tenant_name. Нет верификации email, нет rate limit. |
| AUTH-7 | 🟡 | `backend/app/core/auth/router.py` | Cookie `secure=False` захардкожен (для prod нужен env-флаг); нет rate limiting/lockout на логин (только аудит неудач); `samesite="lax"` + JSON API — приемлемая CSRF-posizione, но токен CSRF отсутствует. |
| AUTH-8 | 🟡 | `backend/app/core/auth/security.py` | `get_current_session` делает 2 запроса на **каждый** защищённый endpoint: `selectin` уже подгружает `session.user`, потом код явно выбирает `User` ещё раз. Плюс `UserSession`/`UserModel` — двусторонний `lazy="selectin"`: загрузка любого пользователя тянет все его сессии. |
| AUTH-9 | 🟡 | `frontend/src/App.tsx` | Бизнес-маршруты (`/notes`, `/sales/goods`, …) **не** обёрнуты в `ProtectedRoute` — защита размазана между двумя механизмами (`ProtectedRoute` для admin-ветки + редирект `AppLayout`). Модель защиты неединоородна: у гостя на `/sales/goods` будет 401-шторм от API, а не чистый редирект. |
| AUTH-10 | 🟢 | `backend/app/main.py` | Bootstrap суперадмина: жёстко зашитый email `superadmin@yandex.ru`, пароль из env, `role_ids=[]` (см. ACCESS-1 — этот суперадмин не увидит ни одного документа). CORS захардкожен на localhost. Префикс `/api/v1` **закомментирован** (см. REL-1). Мёртвый `sessions_storage` dict на уровне модуля. |

### 1.3 Рекомендации ((auth-блок плана — см. §9))

1. **AUTH-1 (P0):** в `create_by_admin` добавить зеркало проверки из `update()`: не-суперадмин не может создавать `is_superadmin`/`is_admin`; `password` в `UserRegisterSchema` → `min_length=8`; `role_names` убрать из `UserUpdateSchema` + `model_config = ConfigDict(extra="forbid")`.
2. **AUTH-3 (P0):** `clear_user_sessions` → реальный `DELETE FROM user_sessions WHERE user_id=...`; удалить мёртвый dict из `crud.py` и `main.py`.
3. **AUTH-5 (P0):** исправить маршрут на `/auth/register` (или ссылку); `RegisterPage` должен звать публичный endpoint — либо удалить `RegisterPage`/`UserRegisterForm` целиком, оставив рабочий `RegisterModal`.
4. **AUTH-2:** удалить мёртвые `require_admin`/`require_superadmin` или исправить дефолт на `False`.
5. **AUTH-8:** убрать дублирующий select `User`; оставить один `selectin` (или явный `joinedload`).
6. **AUTH-6/7:** rate limit на логин/регистрацию, `secure` из env, не раскрывать `str(e)`, сценарий «пользователь без ролей» — экран «запросите доступ у администратора».

---

## 2. Система управления правами и её применение в прикладных объектах

### 2.1 Что есть сейчас

Гибрид RBAC+ABAC: `tenants → sections (platform/tenant_default/custom) → roles (section_ids ARRAY) → permissions (флаги по doctype) → users (role_ids ARRAY, tags ARRAY)`. Уровни доступа 0–4 (`NONE/READER/EDITOR/AUTHOR/FULL`). Контракт входа `resolve_access()` — frozen dataclass `DocumentAccessView` (重构 18.12.2026 — удачное решение). Для списков — параллельная SQL-реализация `build_access_filter`. Теги: `<@` / `&&` в SQL, `_check_tags` в Python. apply-точка в прикладных модулях: `_access_view(...)` адаптер + `save_with_version` (403/409/423) + `build_access_filter` в списках.

**Сильные стороны (честно):** уровневая модель с AUTHOR — редко где встретишь; платформенные секции с капом «не суперадмин → максимум READER»; frozen-контракт убирает класс ошибок «забыл поле в字典»; матричные тесты (`test_goods_access_matrix`, `test_company_access_matrix`, SQL-pinning) — то, что обычно отсутствует.

### 2.2 Находки

| ID | Sev | Файл | Суть |
|---|---|---|---|
| ACCESS-1 | 🟠 | `backend/app/core/access/service.py` (`_load_candidates`) + `backend/app/main.py` (bootstrap) | **Ловушка суперадмина.** `_load_candidates` при `role_ids=[]` возвращает `[]` → `build_access_filter` возвращает `None` → **пустой список**; `resolve_access` отказывает. Bootstrap-суперадмин создаётся с `role_ids=[]` → он **не видит ни одного документа** ни в одном списке. Формально «суперадмин управляет инфраструктурой», но фактически это операционная мина: первый же запуск системы даёт аккаунт, которому закрыты все прикладные данные, и nowhere documented. |
| ACCESS-2 | 🟠 | `backend/app/core/access/service.py` (666 строк) | **Две реализации одних правил.** `resolve_access` (Python, точка записи) и `build_access_filter` (SQL, точки списков) — параллельные версии: тег-логика продублирована (`_check_tags` vs SQL `<@`/`&&`), платформенный кап (platform-секция → не суперадмин ≤ READER) применён только в Python-ветке. Любое изменение правила доступа требует правки двух мест + тестов — дрейф гарантирован временем. |
| ACCESS-3 | 🟡 | `backend/app/core/access/schemas.py` / `service.py` | **Идентификатор документа = `__tablename__`.** Renaming таблицы молча ломает доступ (`doctype_model is None` → отказ/пусто). Спасает только реестр doctypes + тесты, но конвенция «Переименуй таблицу — не забудь doctype» — это мина долгосрочности. |
| ACCESS-4 | 🟡 | `backend/app/core/roles/models.py`, `users/models.py`, `permissions/models.py` | **Денормализация без полного sync.** `role_names`/`section_names`/`tenant_name`/`doctype_name`/`role_name` — ARRAY/строки-дубликаты. `_sync_role_names` вызывается только при обновлении `role_ids`; при переименовании роли `user.role_names` устарает. Каждый денормализованный Name — будущий баг «в UI одно, в БД другое». |
| ACCESS-5 | 🟡 | `backend/app/core/permissions/models.py` | **Мёртвые поля схемы.** `access_by_tags`, `or_tags`, `and_tags`, `no_tags` в `PermissionModel` не используются логикой доступа нигде. Схема врёт о возможностях системы. |
| ACCESS-6 | 🟢 | ~40 мест по модулям | **Нет DI для AccessService.** `AccessService(db)` инстанцируется ad-hoc в ~40 точках; фабрика `get_access_service` определена, но не используется. Не ошибка, но不一致 с FastAPI-стилем `Depends` и усложняет подмену/тесты. |
| ACCESS-7 | 🟢 | `backend/app/core/access/service.py` | `can_delete = флаг OR level≥EDITOR` — семантика «уровень даёт право» зашита в сервисах; ок, но не задокументировано в одном месте (知识散 по коду). |

### 2.3 Применение в прикладных объектах

Паттерн в модулях единакодный и в целом правильный: `_access_view(...)` → `crud.save_with_version` (version WHERE → 409; lock → 423; `level<2` → 403) → списки через `build_access_filter`. Это **хорошо**. Но см. HOMO-1: сама реализация этого паттерна скопипащена в 6 модулях почти дословно — единство достигнуто копированием, а не абстракцией.

### 2.4 Рекомендации

1. **ACCESS-1 (P1):** bootstrap суперадмину выдавать роль с полным доступом (или документировать ловушку + добавить тест «суперадмин видит список goods»).
2. **ACCESS-2 (P1):** стратегия на будущее — одна реализация. Минимум: тест-паритет «resolve_access vs build_access_filter на одном наборе данных» (частично уже есть SQL-pinning — расширить на платформенный кап и теги).
3. **ACCESS-3:** зафиксировать `doctype` как стабильный код (не tablename) в реестре; миграция переименований через alias.
4. **ACCESS-4:** одноуровневый sync при переименовании ролей/секций/tenant'ов (или хранить только ID + join-таблицы, если ARRAY не даёт выигрыша).
5. **ACCESS-5:** удалить мёртвые поля `PermissionModel` (или реализовать — но выбрать одно).

---

## 3. Хрупкость / надёжность применённых решений

| ID | Sev | Файл | Суть |
|---|---|---|---|
| REL-1 | 🔴 | `backend/app/main.py` (префикс закомментирован) vs frontend | **Кластер `/api/v1`.** Backend **не имеет** префикса `/api/v1`, frontend в ~3 местах хардкодит его: (a) экспорт аудита `AuditAccessTab.tsx:130`, `AuditDataTab.tsx:165` → `http://localhost:8000/api/v1/audit/export/...` → **404, кнопка экспорта мертва**; (b) `useReleaseLockOnUnload` → относительный `fetch("/api/v1/sales/goods/...")` бьёт в Vite (5173), где нет ни прокси, ни backend, ни cookie → **лок не снимается при F5**, документ остаётся заблокированным на 30 минут (`EDITING_LOCK_TIMEOUT_MINUTES`); (c) `replication.constants.ts` — тот же мусорный префикс. Одновременно `custom-instance.ts` имеет `baseURL: "http://localhost:8000"` — prod-сборка сломана. |
| REL-2 | 🟠 | `frontend/src/api/custom-instance.ts` | `baseURL` хардкод localhost — не env-конфиг. Любая не-dev среда развалится. |
| REL-3 | 🔴 | `backend/alembic/versions/` (3 миграции) vs ~28 таблиц | **Alembic-театр.** Реальная схема (~28 таблиц: tenants, sections, roles, permissions, doctypes, domains, users, user_sessions, audit×2, ui_preferences, outbox, replication×4, sequence counters, goods, item_types, regions, orders, warehouses, companies, реплики×4, notes, currencies…) создавалась вручную: `ddl.md`, `ddl.sql`, `alterDDL_*.sql`, `backfill.py` — 20+ tracked файлов по модулям. Новая среда **не может** быть поднята миграциями. Плюс миграция `20261113_01_user_ui_preferences.py` лежит **внутри пакета app**, а не в alembic/versions. |
| REL-4 | 🟠 | `backend/app/main.py` (lifespan) | `asyncio.create_task(replicator.run())` — без надзора: исключение в `run()` убивает задачу, репликация **молча** встаёт. Нет restart-цикла, нет health-эндпоинта, нет алёрта. |
| REL-5 | 🟠 | `useDocumentSave.ts:183,196` + ~56 мест `queryKey: ["sales-goods"]` и т.п. | **Инвалидация по коротким именам — silent no-op.** Ключи orval — это URL-пути/имена операций; `invalidateQueries({queryKey:["sales-goods"]})` не совпадает ни с чем. Списки обновляются только потому, что код **явно** зовёт `refetch()` (GoodsPage.tsx:257-258). Половина invalidation-вызовов в кодовой базе — мёртвый декоративный код, создающий ложное чувство свежести данных. Контрпример правильного паттерна уже есть в репо: `replicationCache.ts` (предикат по префиксу) и `ProfilePage` (`["getUserAuthUserGet"]`). |
| REL-6 | 🟡 | `UiPreferencesProvider` | `void flush()` в `beforeunload` — асинхронный fetch при выгрузке страницы **не гарантированно** завершится (нужен `sendBeacon`/`keepalive`). Последние изменения предпочтений теряются. |
| REL-7 | 🟡 | `useTablePreferences` (сервер) vs `useTableFilters` (localStorage `filters-${storageKey}`) vs `useResizableColumns` (ширины) | **Три хранилища одного состояния таблицы.** Колонки/поиск — на сервере (`user_ui_preferences`), фильтры — в localStorage, ширины — отдельно. Разная семантика, разная надёжность, рассинхрон между устройствами. |
| REL-8 | 🔴 | `backend/tests/conftest.py` | `TEST_DATABASE_URL` с паролем `"lev43856"` **закоммичен в репозиторий**. Даже если это тестовая БД — это утечка шаблона пароля и нарушение гигиены; пароль следует отозвать и вынести в env. |
| REL-9 | 🟡 | `backend/app/core/tenants/crud.py` (`delete`) | Проверяются только пользователи; секции/роли/permissions не проверяются → удаление tenant'а без пользователей, но с секциями → FK-ошибка → 500. Также `get_multi` и `get_multi_paginated` — почти дубли (первый, похоже, легаси). |
| REL-10 | 🟡 | `backend/app/core/audit/service.py` (397 строк) | `log_data_create/update` **молча пропускает** поля со значением `None`/`[]` — дыры в аудите («поле было пустым» ≠ «поля не было»). Резолверы (`get_goods_string`, `get_tenant_string`, …) — ядро аудита знает конкретные сущности домена: каждый новый entity требует правки core. `AccessAuditLog.tenant_id` NOT NULL без FK + хаки с `uuid(int=0)` для неудачных логинов. |
| REL-11 | 🟠 | `backend/app/core/crud/base.py` | **Инверсия слоёв.** `CRUDBase.update` импортирует `WarehouseVersionConflictError` из `app.modules.inventory.warehouses.crud` — core зависит от конкретного прикладного модуля, и сообщение «Склад изменён другим пользователем» полетит **любому** объекту с version. Плюс декоратор `with_db_error_handling` поднимает `HTTPException` прямо из CRUD-слоя (слойное нарушение), а роутеры всё равно ловят `except Exception → 400 «Ошибка создания товара»`, перетирая осмысленные сообщения декоратора. Двойная, конфликтующая обработка ошибок. |
| REL-12 | 🟡 | auth | Нет очистки просроченных `UserSession` (удаляются только при обращении — осиротевшие строки копятся), нет rate limit на логин (см. AUTH-7). |
| REL-13 | 🟢 | `registration_service.py` | Гонка: два параллельных registrar'а с одинаковым `tenant_name` → оба проходят проверку `get_by_name` → unique violation → 500. Низкая вероятность, но публичный endpoint. |
| REL-14 | 🟢 | `backend/pyrightconfig.json` | `venv: "venv"` (каталога нет — реальный `.venv`), `pythonVersion: 3.12` при фактическом 3.10.11. Инструментальная регрессия после правок 19.12. |
| REL-15 | 🟢 | `backend/app/core/auth/router.py` | Аудит неудачных логинов пишется с `_SYSTEM_TENANT_ID = uuid(int=0)` — суррогатный tenant без FK; для аналитики «кто ломился» это мусорный ключ. |

---

## 4. Однородность, компактность, понятность, долгосрочная поддержка

### 4.1 Количественная картина дублирования

```
crud.py по модулям (строк):
  sales/orders      1145
  sales/item_types   901
  sales/goods        853
  business_partners/companies 800
  inventory/warehouses        756
  sales/regions               733
  ------------------------------
  итого                 5188   ← при том, что ~60-70% это копипаста
```

`save_with_version` (лок + version + access + аудит) продублирована в 6 модулях: `goods/crud.py:709`, `orders/crud.py:979`, `regions/crud.py:636`, `warehouses/crud.py:630`, `companies/crud.py:660`, `item_types/crud.py:769`. junto — `_list_conditions`, `_before_predicate`, `get_position`, `_apply_order`, `_access_view` — в каждом модуле заново.

### 4.2 Находки

| ID | Sev | Суть |
|---|---|---|
| HOMO-1 | 🔴 | `save_with_version` ×6 + пер-модульные `_list_conditions`/`_before_predicate`/`get_position` — главный кандидат на `DocumentCRUDBase` mixin. Оценка экономии: ~3000 строк. |
| HOMO-2 | 🟠 | `tableColumnStates.ts` vs `tableColumnStates_d.ts` (файл из запроса): `_d` — надмножество (добавляет generic `columnStatesToStored/FromStored`), модули импортируют `_d`, `NotesPage` — базу. Два файла с одинаковым заголовком и перекрёстные импорты. Плюс каждый модуль пишет свои `toStored/fromStored` в `utils.ts`, дублируя generic-функции из `_d`. См. §7.6. |
| HOMO-3 | 🟡 | `notes` vs `notes_gl` — две параллельные реализации страниц/модалок/схем (`NotesPage` vs `NotesPageGL`, `EditNoteModal` vs `EditNoteModalLite`). `ColumnHeaderMenu` продублирован в `core/notes/` и `lib/reusable/DocumentTable/`. |
| HOMO-4 | 🟡 | `ReferenceSelect` — 8 вариантов: базовый, `copy`, `_copy`, `_GRID`, `Desktop`, `Mobile`, `MultiSelect`, `MultiSelectChips`. Справочники — самая частая сущность UI; расхождение вариантов = расхождение багов. |
| HOMO-5 | 🔴 | ~85 tracked файлов `copy/bak/old/todelete/example` (проверено `git ls-files`): `service copy.py` (старая версия access-сервиса!), `main copy 2.py`, 4 копии goods-модуля, `DocumentFormShell copy` ×2, `AppLayout_old`, `menuConfig_old`, `orval.config copy`, `package-lock copy`, `index copy.html`, `EditDoctypeModal copy` ×2… Git-история разбавлена, риск «править не тот файл» — реальный. |
| HOMO-6 | 🟡 | Мёртвый код: `useTableSortFilter.ts` (не используется), `sessions_storage` ×2 (crud + main), `require_admin`/`require_superadmin`, `authQueryOptions` (импорты закомментированы), `get_access_service`, теги `PermissionModel`. |
| HOMO-7 | 🟢 | Стилевой разнобой typing: `Any`/`Optional`/`List` в `users/crud.py` (нарушение собственного правила «без ANY») vs builtin-union в новом коде; `is_superadmin: bool | None` (nullable) vs `is_admin` (не nullable). |
| HOMO-8 | 🟢 | Границы домена: `notes`, `currencies`, `domains` живут в `app/core` (инфраструктурный пакет содержит бизнес-сущности), `goods` — в `modules`. Классификация непоследовательна. |

### 4.3 Понятность и поддержка

- **CLAUDE.md** ссылается на `E:\ClaudeCode\projects\cool-erp\doc\Rules` — проект лежит в `C:\21\coolerp`. Инструкции для AI-агентов ведут в пустоту. Упоминает `npm run api:gen` в корне — скрипт есть только во frontend.
- **49+ файлов правил** в `doc/Rules` (+ `bak/`, сводки, `backend_rules_261219.md` на 2110 строк). Бюрократия(process) высокая, а точность低: правила описывают идеал, но не ловят сломанные базовые сценарии (AUTH-1, AUTH-5, REL-1 — всё это прошло сквозь «правила»).
- Именование файлов-_d/_old/_copy/_bak/_2 — без konventions: `_d` ничем не отличается по смыслу от base; `_260907` — дата в имени вместо git-истории.

---

## 5. Инфраструктура для прикладных решений

### 5.1 Что хорошо (признать честно)

- **Transactional outbox + replicator** (`core/events`): правильный паттерн для репликации, sequence counters через upsert, pause-таблица.
- **Реестр doctypes** (`core/doctypes`): единая точка регистрации типов документов, суперadmin-only удаление с аудитом-снимком.
- **Flush-only дисциплина CRUD** (Правило №40): роутер коммитит, сервис flush'ит, аудит в той же транзакции — соблюдается последовательно, это редкость.
- **`ApiResponse`/`PaginatedResponse`** — единообразный контракт ответа.
- **orval end-to-end typing** — типы запросов/ответов из OpenAPI; сильная сторона, но см. INFRA-2.
- **`DocumentAccessView` frozen-контракт** — удачный рефакторинг.

### 5.2 Слабые места

| ID | Sev | Суть |
|---|---|---|
| INFRA-1 | 🟠 | Нет DI для `AccessService`/сервисов вообще: ad-hoc инстанциация ×40 (ACCESS-6), фабрика мертва. |
| INFRA-2 | 🟡 | `api:gen` скачивает openapi.json с **запущенного** сервера (memory: stale-spec pitfall) — сгенерированные типы могут отражать спецификацию, отстающую от кода. `frontend/openapi.json` закоммичен. |
| INFRA-3 | 🟠 | Инверсия слоёв core→module (REL-11) и HTTPException из CRUD. |
| INFRA-4 | 🔴 | Нет единого источника схемы БД (REL-3): alembic не покрывает ~25 таблиц, DDL-культура в .md/.sql файлах. |
| INFRA-5 | 🟡 | Нет контракт-тестов «frontend key ↔ backend path»: именно это позволило `/api/v1` разъехаться (REL-1). Один smoke-тест на baseURL + префикс поймал бы всё. |
| INFRA-6 | 🟢 | Ручные `operation_ids` в роутерах модулей + per-route try/except/rollback — единакодный, но очень многословный паттерн; кандидат на декоратор/зависимость. |

---

## 6. Reusable-компоненты: списочные формы и формы редактирования

### 6.1 Списочные формы

**Хорошо:** `DocumentTable` — generic, memoized, column states, сортировка, подсветка; `useTablePreferences` — optimistic overlay + debounced server write + latestRef (грамотно); `UiPreferencesProvider` — revision-tracking; `replicationCache.ts` — эталонный предикат-инвалидация.

**Проблема (UI-1, 🟠):** нет шаблонного слоя **страницы**. Каждая из ~8 страниц (`GoodsPage`, `OrdersPage`, `RegionsPage`, `WarehousesPage`, `CompaniesPage`, `ItemTypesPage`, `NotesPage`, `NotesPageGL`) заново собирает 350–450 строк: дебаунс поиска, пагинация, delete-диалог, copy-модалка, acquisition лока, мобильный switch, empty state, wiring `widths/handleMouseDown/columnStates/handleColumnChange/highlightedId/refetch`. `DocumentTable` — это «таблица», но не «страница списка». Отсутствуют `useDocumentListPage` / `DocumentListPage` shell / `ListPageToolbar`. Это главный резерв компактности фронтенда (~2500+ строк).

**Прочее:** `useTableSortFilter.ts` — мёртв (HOMO-6). Фильтры в localStorage vs предпочтения на сервере (REL-7) — для списка одно состояние должно жить в одном месте.

### 6.2 Формы редактирования

**Хорошо:** `form-blocks` (`FieldBlock`, `FieldsGrid`, `TableSection`, `FormTabs`, `FormSection`, `ReadOnlyField`, `ReadOnlyGroup`) — зрелые примитивы; `useDocumentModal` (lock-before-open, 403/423→readOnly) — правильный паттерн UX; `handleDocumentError` — единая маппинг ошибок; `useDocumentSave` — generic save с 12 callback'ами (тяжело, но явно).

**Проблемы:**
- UI-2 (🟡): `DocumentFormShell` — 609-строчный monolith (drag/resize логика внутри компонента). Работает, но это god-component.
- UI-3 (🟠): `useDocumentSave` — инвалидация по коротким именам (REL-5) + 12 callback'ов конфигурации; часть из них выводима из схемы.
- UI-4 (🟢): `createDocumentResolver` — двойной cast через `unknown` (zod4 hack), задокументирован — ок, но хрупкий при обновлении zod.

### 6.3 tableColumnStates_d.ts (файл из запроса)

Существо файла: дубликат `tableColumnStates.ts`, добавляющий две generic-функции (`columnStatesToStored`, `columnStatesFromStored`). Итоговая картина:
- `NotesPage` импортирует **базу**, остальные модули — `_d`;
- generic-функции из `_d` не покрывают пер-модульные `toStored/fromStored` в `utils.ts` (HOMO-2);
- два файла с одинаковым JSDoc-заголовком «tableColumnStates.ts» — источник путаницы.

**Решение:** слить `_d` в base (добавить generic-функции туда), удалить `_d`, пер-модульные `toStored/fromStored` заменить вызовами generic. Один файл, один источник правды.

---

## 7. Гигиена репозитория и процессы

| ID | Sev | Суть |
|---|---|---|
| HYGIENE-1 | 🔴 | ~85 tracked copy/bak/old/todelete файлов (список в §4.2 HOMO-5). Добавить в `.gitignore` (`* copy*`, `*_bak*`, `*_old*`, `*_todelete*`), вычистить из индекса, pre-commit hook. |
| HYGIENE-2 | 🟠 | Пароль БД в `conftest.py` (REL-8) — отозвать, вынести в env. |
| HYGIENE-3 | 🟡 | `CLAUDE.md` — устаревшие пути E:\, несуществующий скрипт (см. §4.3). Переписать под реальное состояние. |
| HYGIENE-4 | 🟡 | 20+ DDL/backfill файлов по модулям (см. REL-3) — после alembic-baseline удалить. |
| HYGIENE-5 | 🟢 | `console.log("🔍 Retry check")` в production retry-логике `App.tsx`; `Структура.txt`, `api_test.http`, `check_models.py`, `table-*.csv`, `EditRoleModal.yaml` — ад-hoc артефакты в дереве исходников. |
| HYGIENE-6 | 🟢 | `requirements.txt` + `requirements1.txt` + `requirements_bak.txt`; `package-lock copy.json`; `openapi.json` закоммичен. |
| HYGIENE-7 | 🟢 | Frontend: **нет ни одного теста** и нет `test`-скрипта в `package.json`. |

---

## 8. Приоритизированный план исправлений

### P0 — безопасность и сломанное (неделя)

| # | Действие | Находки |
|---|---|---|
| 1 | `create_by_admin`: запрет не-суперадмину ставить `is_superadmin`/`is_admin`; `password min_length=8`; убрать `role_names` из `UserUpdateSchema` + `extra="forbid"` | AUTH-1, AUTH-4 |
| 2 | `clear_user_sessions` → реальный DELETE по `user_id` в `user_sessions`; удалить мёртвый `sessions_storage` | AUTH-3 |
| 3 | Унифицировать `/api/v1`: либо раскомментировать префикс в `main.py` и привести frontend, либо убрать `/api/v1` из frontend-констант. `useReleaseLockOnUnload` → через `AXIOS_INSTANCE` (baseURL + credentials). Добавить vite-proxy для dev | REL-1, REL-2 |
| 4 | Починить регистрацию: маршрут `/auth/register`; `RegisterPage` → публичный endpoint или удалить мёртвую ветку | AUTH-5 |
| 5 | `TEST_DATABASE_URL` в env, пароль `lev43856` отозвать | REL-8, HYGIENE-2 |
| 6 | Удалить/исправить fail-open `require_admin`/`require_superadmin` | AUTH-2 |

### P1 — надёжность и компактность (2–4 недели)

| # | Действие | Находки |
|---|---|---|
| 7 | Alembic baseline: autogenerate всех ~28 таблиц, перенести misplaced-миграцию, один источник схемы; удалить ddl/backfill файлы | REL-3, INFRA-4, HYGIENE-4 |
| 8 | `DocumentCRUDBase` mixin (save_with_version, _list_conditions, _before_predicate, get_position) → −3000 строк | HOMO-1 |
| 9 | Заменить короткоименные инвалидации на ключи orval/предикаты (паттерн `replicationCache`); smoke-тест «FE baseURL ↔ BE path» | REL-5, INFRA-5 |
| 10 | Replicator: supervise (restart on crash) + health-эндпоинт | REL-4 |
| 11 | Bootstrap суперадмину — роль с полным доступом + тест «суперадмин видит список» | ACCESS-1 |
| 12 | Вычистить ~85 copy-файлов + .gitignore + pre-commit | HOMO-5, HYGIENE-1 |
| 13 | `baseURL`/CORS из env | REL-2 |
| 14 | Ошибки: `WarehouseVersionConflictError` в core (или generic `VersionConflictError`); CRUD поднимает доменные ошибки, не HTTPException; роутер не затирает сообщения в generic 400 | REL-11, INFRA-3 |

### P2 — однородность и поддержка (месяц+)

| # | Действие | Находки |
|---|---|---|
| 15 | Слить `tableColumnStates_d` в base; generic `toStored/fromStored` вместо пер-модульных | HOMO-2, §6.3 |
| 16 | `useDocumentListPage` / `DocumentListPage` shell — template для 8 страниц | UI-1 |
| 17 | Объединить notes/notes_gl; дедуп `ColumnHeaderMenu`; консолидировать `ReferenceSelect` | HOMO-3, HOMO-4 |
| 18 | `pyrightconfig`: venv `.venv`, pythonVersion 3.10; `CLAUDE.md` переписать; сократить 49 правил до актуального ядра | REL-14, HYGIENE-3 |
| 19 | Sync денормализованных имён при переименовании ролей/секций/tenant | ACCESS-4 |
| 20 | Удалить мёртвые поля `PermissionModel` (теги) | ACCESS-5 |
| 21 | Audit: логировать `None`/`[]` как «пусто» (не пропускать); резолверы через registry, не per-entity | REL-10 |
| 22 | Tenant delete: проверять sections/roles/permissions; удалить легаси `get_multi` | REL-9 |
| 23 | Frontend-тесты: vitest на `useDocumentSave`/`handleDocumentError`/`UiPreferencesProvider`; e2e smoke (регистрация→логин→список→save→лок) | HYGIENE-7 |
| 24 | Сессии: cleanup просроченных, rate limit логина, `secure` из env | AUTH-7, REL-12 |
| 25 | Удалить мёртвый код: `useTableSortFilter`, `authQueryOptions`-импорты, `get_access_service` (или внедрить DI), теги permissions | HOMO-6 |

---

## 9. «Прожарка»

Ты попросил без сахарных кубиков. Держи.

**Ты построил систему на 49 правил — и назвал её «прожарь меня».** Это как написать 2110 строк регламентов и удивляться, что в проде сломана ссылка «Зарегистрироваться». Два подчёркивания в `/auth/register__` — единственная опечатка, которая «protected» тем, что nobody кликает. Твоя же форма логина ведёт на маршрут, которого нет. Публичная страница регистрации зовёт админский endpoint. Клиент, который попытается зарегистрироваться, получит 401 и думает, что сломан интернет.

**Ты знаешь про privilege escalation — и оставил её.** В `update()` у тебя висит правильная проверка «нельзя назначить суперадмина». В `create_by_admin()` — нет. Ты не забыл: ты **написал** проверку в одном месте и **не написал** в другом, рядом, в том же файле. Tenant-админ создаёт суперадмина одним POST-запросом. Твоя система многоtenant'ная, а эскалация внутри неё — одна строка `if`.

**Ты написал комментарий «role_names здесь НЕТ и быть не должно» — и оставил поле `role_names` в схеме.** Комментарий — это не защита. Это признание. Клиент шлёт `role_names` — CRUD делает `setattr`. Твой аудит можно подделать из DevTools, и ты сам об этом написал в комментарии.

**Экспорт аудита — декорация.** Кнопка бьёт в `/api/v1/audit/export/...`, которого не существует, потому что ты закомментировал префикс в `main.py` и написал «добавить позднее». «Позднее» не наступило. Полжурнала аудита — это HTML-страница Vite с 404. А блок-релиз при F5 не работает вообще: `fetch` бьёт в dev-сервер без cookie и без прокси. Пользователь нажал F5 в открытой форме — и его документ заблокирован на 30 минут. Твой lock-before-open UX — отличный; снятие лока — сломанное. Ты построил замок и забыл ключ.

**Alembic у тебя — театр.** Три миграции на ~28 таблиц. Схема поднимается вручную: `ddl.md`, `ddl.sql`, `alterDDL_*.sql`, `backfill.py` — это не миграции, это археология. Миграция лежит внутри пакета `app` — то есть даже твой alembic не знает про свою же миграцию. Новая среда не поднимается. Это не «tech debt», это «без бампера».

**85 файлов-копий в git.** `service copy.py` — старая версия access-сервиса, которая лежит рядом с настоящей и ждёт, когда кто-то (ты, агент, новый разработчик) откроет не ту. `main copy 2.py`. `DocumentFormShell copy 2.tsx`. `package-lock copy.json`. `index copy.html`. Ты используешь git как «папку с резервными копиями». Git для этого не существует.

**Ты написал `getattr(current_user, "is_admin", True)` — fail-open.** В системе доступа дефолт должен быть «отказать». У тебя дефолт — «пропустить». И обе функции с этим дефолтом — мёртвый код. Ты написал опасную вещь и не использовал её. Идеальный мета-форрmall: опасный код, который никто не вызывает.

**Суперадмин не видит товары.** Bootstrap создаёт суперадмина с `role_ids=[]`, а твой `_load_candidates` при пустых ролях возвращает пустоту. Первый аккаунт системы — тот, которому закрыты все данные. Ты построил RBAC так аккуратно, что заблокировал самого администратора.

**Инвалидация по коротким именам — 56 вызовов в пустоту.** `invalidateQueries({queryKey:["sales-goods"]})` не совпадает ни с одним ключом orval. Списки обновляются только потому, что ты вручную зовёшь `refetch()`. Половина твоего кода «обновления данных» — декорация. И при этом `replicationCache.ts` рядом делает правильно (предикат по префиксу) — ты знаешь как, просто не применил к остальному.

**5200 строк CRUD-копипасты.** `save_with_version` в шести модулях почти дословно. `_list_conditions`, `_before_predicate`, `get_position` — в каждом заново. Ты достиг «однородности» копированием. Это не однородность, это клонирование: когда баг находится в оригинале, шесть копий нужно править шесть раз — и ты будешь править их шесть раз.

**Пароль `lev43856` в conftest.py — в git.** Даже тестовый. Это не «секрет», это шаблон: следующая утечка будет уже боевым.

**Frontend: ноль тестов.** Package.json без test-скрипта. При этом 49 правил. Ты тестируешь процесс, а не код. Матричные тесты доступа на backend — это сильно, и это единственное, что удерживает AccessService от дрейфа. На frontend — ничто: сломанная регистрация, мёртвый экспорт, сломанный unload — всё это поймал бы один e2e smoke.

**И главное.** Всё это — неbecause ты плохой инженер. Наоборот: outbox+replicator, frozen `DocumentAccessView`, form-blocks, flush-only дисциплина, матричные тесты — это решения уровня «я знаю, что делаю». Проблема в том, что ты **знаешь, что делаешь, и не проверяешь, что это работает**. Правила есть — тестов нет. Контракт есть — реализации две. Замок есть — ключ сломан. Документация есть — она врёт (E:\ пути, api:gen). Ты строишь фасад лучше, чем фундамент.

**Вердикт прожарки:** системаspроектирована на «потом». «Потом» добавим префикс /api/v1. «Потом» вычистим копии. «Потом» напишем тесты. «Потом» починим alembic. «Позднее» не наступает. Начни с P0 из §8 — это неделя работы, и она вернёт тебе регистрацию, экспорт и лока. Всё остальное — уже вопрос дисциплины, а не talenta.

---

## 10. Что на самом деле хорошо (справедливости ради)

1. **Transactional outbox + replicator** — зрелый паттерн, правильная декомпозиция (subscriptions/pauses/tasks/counters).
2. **`DocumentAccessView` frozen-контракт** — удалённый рефакторинг 18.12 — лучшее архитектурное решение в кодовой базе.
3. **Матричные тесты доступа** (`test_goods_access_matrix`, `test_company_access_matrix`, SQL-pinning) — то, чего нет у 90% проектов с RBAC.
4. **form-blocks** — примитивы форм уровня shadcn-качества, готовые к переиспользованию.
5. **`useDocumentModal`** (lock-before-open, 403/423→readOnly) — правильный UX-паттерн оптимистичной блокировки.
6. **`UiPreferencesProvider`** — optimistic overlay + revision tracking + debounce: грамотно.
7. **`replicationCache.ts`** — эталон предикат-инвалидации; Apply этот паттерн везде.
8. **Flush-only дисциплина** (Правило №40) соблюдена последовательно — аудит в той же транзакции, коммит в роутере.
9. **orval end-to-end typing** — сильный шаг, который при починке ключей (REL-5) окупится полностью.
10. **Уровневая модель 0–4 с AUTHOR** — нетривиальное и правильное решение для ERP-подобной доменной модели.

---

*Конец отчёта. Все находки воспроизводимы: ID → файл → строка. PLAN §8 — рабочий чек-лист;推荐 начинать строго с P0.*
