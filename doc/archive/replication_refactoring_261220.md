section_id/author_id/or_tags/and_tags - этих полей нет в репликах. Это надо исправить. в репликах должны быть эти поля, чтобы на реплики распространялась полностью логика прав доступа

26.12.20

Задача завершена полностью. Итоговый отчёт:

## Реплики: полный контракт доступа — готово

**Что сделано** (по approved-плану «Полный + фильтр доступа в crud + контракты handler-ов»):

| Слой | Изменения |
|---|---|
| **models** | `goods_replica` и `warehouses_replica`: +`section_id` (FK `sections`, NOT NULL, index), +`author_id` (FK `users`, NOT NULL), +`or_tags`/`and_tags` (`ARRAY(String(128))`) |
| **handlers** | копируют все 5 полей контракта §3.3 в create и update-ветках; UUID-поля приводятся через `uuid.UUID(payload[...])` на границе payload→модель (payload из JSONB outbox — строки) |
| **crud** | переписаны по эталону `regions_replica`: `build_replica_access_filter(user, model, doctype=...)` (`"sales_goods"` / `"inv_warehouses"`), ранний выход при `None`, фильтр `is_deleted`; сломанные импорты `replica/*` → фактические пакеты |
| **миграции** | `alterDDL_1.sql` в обоих модулях: ADD COLUMN + FK + индексы + GIN по тегам + COMMENT; backfill и `SET NOT NULL` закомментированы |
| **тесты** | новый набор `tests/test_replication`: 2 smoke-импорта (страж broken-import) + 2 контракта handler-ов |
| **ТЗ** | `domains_architecture_replication_1.2.md` §7.6 переписан (два паттерна видимости реплик) + строка 1.3 в таблице изменений |

**Верификация:**
- pytest полный прогон: **200 passed** (196 базовых + 4 новых), 4:20
- pyright `backend/app`: **143 → 66** (ровно −77 на replica-блоке, ноль новых); все изменённые файлы — 0 diagnostics

**Важно для развёртывания:** оба `alterDDL_1.sql` применяются вручную (конвенция проекта). Для существующих строк реплик сначала backfill — `SET NOT NULL` в скриптах закомментирован до заполнения.

**Наблюдения (не трогал, вне scope):**
- `regions_replica/handlers.py` — тот же raw-str паттерн присваивания UUID из payload (БД корректна за счёт bind-time coercion, но in-memory значения остаются строками) — кандидат на приведение;
- остаток pyright-долга ~66: роутеры `bool | None` (~25), демо `app/docs` (~36), `reportPrivateUsage` ×3, overrides в doctypes/domains — по плану пункт 7, продолжаю только по твоей команде.

Документ `pyright_mode_revision.md` и память проекта обновлены.