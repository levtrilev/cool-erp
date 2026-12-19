## Правило №44 (редакция 2): Типизация динамических конструкций SQLAlchemy (`func`, `cast`, `ARRAY`) в Pyright strict-режиме

**История редакции.** Редакция 1 запрещала `func.coalesce(func.cardinality(...))` и требовала обход через `or_(column.is_(None), column.op("=")(sql_cast([], ARRAY)))`. Посылка запрета — «`func.*` не типизируется в strict-режиме» — оказалась артефактом неверной конфигурации Pyright (§1). После исправления конфигурации стабы SQLAlchemy 2.0.x полностью типизируют `func.*`, и обход редакции 1 перестал быть обязательным.

**Суть.** Идиоматический SQLAlchemy разрешён во всех модулях, включая ядро безопасности. Unknown-типы внутри выражения допускаются, только если «закрыты» явной аннотацией на границе (`-> ColumnElement[bool]`, `count: int = ...`). Послабление — не индульгенция на `Any`. Инструмент сначала настраивается корректно (§1), и только затем обсуждается форма кода.

**Область применения:** все модули, строящие типизированные SQL-выражения (`AccessService`, CRUD, реплики, миграции).

---

### 1. Конфигурация Pyright — предпосылка правила

1.1. `pyrightconfig.json` ОБЯЗАТЕЛЬНО содержит:
- достижимые `venvPath` / `venv` — фактический каталог виртуального окружения (`.venv`, а не «venv»);
- явный `pythonVersion`, совпадающий с Python окружения (например, `"3.10"`).

1.2. Если venv не резолвится, `sqlalchemy` становится неразрешённым импортом, и все типы, построенные на нём, — Unknown. Инструмент «доказывает» нетипизируемость `func.*`, но это иллюзия конфигурации, а не свойство библиотеки.

> Урок редакции 1: 211 diagnostics в `app/core/access` были артефактом `venv: "venv"` при фактическом каталоге `.venv`. После исправления `venv` → `.venv` и добавления `pythonVersion: "3.10"` `app/core/access`, `app/core/crud`, `app/core/events` дают **0 diagnostics** в strict — и на обходном коде редакции 1, и на идиоматическом `func.*`.

1.3. ПЕРЕД применением требований правила проверить: `pyright backend/app/core/access` показывает 0 diagnostics на текущем коде. Если показываются — сначала чинить конфигурацию, а не код.

---

### 2. Проверка пустоты массива (заменяет §1 редакции 1)

2.1. **РАЗРЕШЕНА и предпочтительна идиоматическая форма:**

```python
@staticmethod
def _is_empty_tags(
    column: InstrumentedAttribute[list[str] | None],
) -> ColumnElement[bool]:
    """NULL и пустой массив трактуются одинаково: тегов нет (§6.6)."""
    return func.coalesce(func.cardinality(column), 0) == 0
```

2.2. Семантика: `cardinality(NULL) = NULL`, `coalesce` сворачивает его в 0. `NULL` и `[]` равнозначны — правило «нет тегов» (§6.6) выполняется.

2.3. Граница закрыта аннотацией возврата `-> ColumnElement[bool]`. Unknown внутри выражения (если таковой возникает на иных версиях стабов) наружу не выходит — ключевой принцип редакции 2.

2.4. Обход редакции 1 (`or_(column.is_(None), column.op("=")(sql_cast([], ARRAY)))`) ДОПУСКАЕТСЯ в существующем коде, но не обязателен; новый код — идиоматическая форма.

2.5. **ОБЯЗАТЕЛЬНО:** изменение SQL-предикатов сопровождается обновлением пиннинг-теста `compile(literal_binds=True)` (`backend/tests/test_sales/test_goods_sql_pinning.py`). Эталон проведён при №44: дифф SQL ровно в одном предикате пустоты тегов (`or_tags IS NULL OR or_tags = CAST(ARRAY[] AS VARCHAR[])` → `coalesce(cardinality(or_tags), 0) = 0`); остальной SQL (тенант с исключением platform, разделы, `&&`, `<@`) не изменился байт-в-байт, поведенческие тесты прошли без правок ожиданий.

2.6. Запасной вариант (не применяется без решения): типизированные `class cardinality(GenericFunction[int])` / `coalesce` в инфраструктурном модуле — штатный механизм SQLAlchemy для «ручного» описания функций. Текущие стабы в нём не нуждаются.

---

### 3. Инвариантность `ColumnElement[_T]` и тип `ARRAY` (сохраняется без изменений)

3.1. Типовой параметр `ColumnElement[_T]` **инвариантен**: `ColumnElement[Sequence[str]]` ≠ `ColumnElement[list[str]]`. Присваивание возможно только при точном совпадении типа.

3.2. В тайп-стабах SQLAlchemy тип `ARRAY` имеет параметр `Sequence`, а не `list`. Поэтому:
- `sql_cast(value, ARRAY(String))` возвращает `Cast[Sequence[str]]`;
- `literal(value, type_=ARRAY(String))` возвращает `BindParameter[Sequence[str]]`.

3.3. **ОБЯЗАТЕЛЬНО** аннотировать результат как `ColumnElement[Sequence[str]]`, импортировав `Sequence` из `collections.abc`:

```python
user_tags_sql: ColumnElement[Sequence[str]] = literal(
    user_tags, type_=ARRAY(String)
)
```

3.4. **ЗАПРЕЩЕНО** аннотировать результат `sql_cast` / `literal` как `ColumnElement[list[str]]` — ошибка инвариантности.

---

### 4. Разделение `sqlalchemy.cast` и `typing.cast` (сохраняется)

4.1. `sqlalchemy.cast` создаёт **реальное SQL-выражение** `CAST(... AS ...)`. Используется для приведения значений в запросах.

4.2. `typing.cast` — только для **статического анализатора**, не создаёт SQL.

4.3. **ОБЯЗАТЕЛЬНО** использовать алиасы при совместном использовании в файле:
- `from sqlalchemy import cast as sql_cast`
- `from typing import cast as typing_cast`

4.4. **ЗАПРЕЩЕНО** импортировать `cast` без алиаса, если в файле нужны обе функции. Алиас, ставший неиспользуемым в файле, удаляется (мёртвый импорт — шум).

---

### 5. Совместимость `InstrumentedAttribute` и `ColumnElement` (сохраняется)

5.1. `document_model.column_name` на уровне класса модели — `InstrumentedAttribute[T]` (дескриптор колонки), а **не** `ColumnElement[T]`. В системе типов SQLAlchemy 2.0 `InstrumentedAttribute` не является подтипом `ColumnElement`.

5.2. Если вспомогательный метод принимает дескриптор колонки модели, **ОБЯЗАТЕЛЬНО** типизировать параметр как `InstrumentedAttribute[T]` (`sqlalchemy.orm.attributes`).

5.3. **ЗАПРЕЩЕНО** типизировать параметр как `ColumnElement[T]`, если в него передаётся `document_model.column_name`.

5.4. Методы `.op("...")(...)`, `.is_(None)`, `.in_(...)` доступны на `InstrumentedAttribute` и возвращают `ColumnElement[bool]` без приведений.

---

### 6. Зоны послабления Pyright (`executionEnvironments`) — зарезервированы, НЕ включены

6.1. Текущее состояние: инфраструктурные модули (`app/core/access`, `app/core/crud`, `app/core/events`) дают 0 diagnostics в strict на идиоматическом коде. Зона послабления была бы мёртвой конфигурацией — настройкой, которую код не использует.

6.2. Если Unknown-диагностики всё же появятся в инфраструктурном коде, порядок действий:
1. закрыть границy явной аннотацией (принцип §2.3);
2. только если это исчерпано — локальная зона через `executionEnvironments` с `root: "backend/app/core"` и послаблениями `reportUnknownMemberType` / `reportUnknownArgumentType` / `reportUnknownParameterType`.

6.3. **Домены (`app/modules`) — без послаблений ни при каких условиях.** Концепция зон типизации и её оформление формализуются в правиле №49 (подготовке).

6.4. Прочие диагностики в `backend/app` (реплика-CRUD с нетипизированными generic-хелперами, демо-файлы `app/docs`, роутеры) — существующий долг вне зоны №44; чинятся типизацией, а не ослаблением конфигурации.

---

### ✅ ПРАВИЛЬНО

#### Проверка пустоты массива (идиоматическая форма)

```python
from sqlalchemy import ColumnElement, func
from sqlalchemy.orm.attributes import InstrumentedAttribute

@staticmethod
def _is_empty_tags(
    column: InstrumentedAttribute[list[str] | None],
) -> ColumnElement[bool]:
    # Граница закрыта аннотацией возврата; Unknown внутрь выражения не выходит
    return func.coalesce(func.cardinality(column), 0) == 0
```

#### Типизированный ARRAY-bind для операторов `&&` и `<@`

```python
from collections.abc import Sequence
from sqlalchemy import ColumnElement, String, literal
from sqlalchemy.dialects.postgresql import ARRAY

user_tags_sql: ColumnElement[Sequence[str]] = literal(
    user_tags, type_=ARRAY(String)
)
# Документ виден, если or_tags ∩ user_tags ≠ ∅
tags_pass_parts.append(
    or_(or_empty, document_model.or_tags.op("&&")(user_tags_sql))
)
```

#### Конфигурация

```jsonc
// pyrightconfig.json
{
  "venvPath": "backend",
  "venv": ".venv",          // фактический каталог, не «venv»
  "pythonVersion": "3.10",  // явно, совпадает с venv
  "typeCheckingMode": "strict"
}
```

---

### ❌ НЕПРАВИЛЬНО

#### Ошибка 1: Конфигурация, порождающая ложные Unknown

```jsonc
// ❌ venvPath/venv не резолвится → sqlalchemy «не найден» → всё Unknown
{ "venvPath": "backend", "venv": "venv" }   // каталог .venv отсутствует по этому пути
```

**Почему плохо:** правило «func.* нельзя типизировать» выводилось из этой иллюзии (редакция 1, 211 diagnostics в core/access). Инструмент диктует форму кода, когда сломана его собственная настройка.

#### Ошибка 2: Аннотация `ColumnElement[list[str]]` для результата `sql_cast`/`literal`

```python
# ❌ Type "BindParameter[Sequence[str]]" is not assignable to "ColumnElement[list[str]]"
user_tags_sql: ColumnElement[list[str]] = literal(user_tags, type_=ARRAY(String))
```

**Почему плохо:** `ColumnElement[_T]` инвариантен; `ARRAY` в тайп-стабах использует `Sequence`.

#### Ошибка 3: Параметр `ColumnElement` вместо `InstrumentedAttribute`

```python
# ❌ InstrumentedAttribute[list[str] | None] is not assignable to ColumnElement[...]
def _is_empty_tags(column: ColumnElement[list[str] | None]) -> ColumnElement[bool]: ...
```

#### Ошибка 4: Изменение SQL-предиката без обновления пиннинг-теста

**Почему плохо:** фиксация `compile(literal_binds=True)` — единственный механизм, доказывающий «дифф ровно в одном предикате» и предотвращающий тихий дрейф структуры фильтра доступа.

#### Ошибка 5: Послабление конфигурации вместо типизации в доменах

```jsonc
// ❌ executionEnvironments на app/modules или весь проект «чтобы прошло»
```

**Почему плохо:** послабления разрешены только в инфраструктурной зоне (§6.2) и только после закрытия границ аннотациями; домены остаются strict.

---

### Обоснование

| Проблема | Причина | Решение редакции 2 |
|----------|---------|--------------------|
| «`func.*` не типизируется» (ред. 1) | Не резолвился venv → `sqlalchemy` = неразрешённый импорт → всё Unknown | Починить `pyrightconfig.json` (§1); стабы 2.0.x типизируют `func.*` полностью |
| Unknown внутри выражения | Динамические конструкции, generic-хелперы без аннотаций | Закрытие границы явной аннотацией (§2.3, §6.2) |
| `Cast/BindParameter[Sequence[str]]` ≠ `ColumnElement[list[str]]` | Инвариантность `ColumnElement[_T]`; `ARRAY` = `Sequence` в стабах | Аннотация `ColumnElement[Sequence[str]]` (§3) — без изменений |
| `InstrumentedAttribute` ≠ `ColumnElement` | Разные типы в системе типов SQLAlchemy 2.0 | Параметр-дескриптор типизировать как `InstrumentedAttribute[T]` (§5) — без изменений |
| Тихий дрейф SQL при рефакторинге | Отсутствие фиксации структуры фильтра | Пиннинг-тест `compile(literal_binds=True)` + его обновление при смене предиката (§2.5) |

#### Почему идиоматическая форма теперь предпочтительна

| Аспект | Обход редакции 1 | `coalesce(cardinality(col), 0) = 0` |
|--------|------------------|--------------------------------------|
| Типизация в strict | ✅ (была единственной причиной выбора) | ✅ — подтверждено 0 diagnostics на стабах 2.0.x |
| Семантика NULL | Явная проверка `is_(None)` первым условием | `cardinality(NULL) = NULL` → `coalesce` → 0 |
| Читаемость | Требует комментария «почему не cardinality» | Очевидна: «длина тегов = 0» |
| SQL | Два предиката (`IS NULL` + `= CAST(...)`) | Один предикат |
| Длина выражения | 6 строк | 1 строка |

---

### Чек-лист применения

Перед коммитом кода, работающего с `ARRAY` / `func` / `cast`:

- [ ] `pyrightconfig.json`: venvPath/venv резолвятся, `pythonVersion` явно задан и совпадает с venv
- [ ] Проверка пустоты массива — идиоматическая форма `func.coalesce(func.cardinality(col), 0) == 0` (или легаси-обход, если файл уже на нём)
- [ ] Результат выражения закрыт аннотацией на границе (`-> ColumnElement[bool]` и т.п.)
- [ ] Результат `sql_cast(..., ARRAY(...))` / `literal(..., type_=ARRAY(...))` аннотирован как `ColumnElement[Sequence[str]]`
- [ ] `Sequence` импортирован из `collections.abc`
- [ ] Параметры-дескрипторы колонок типизированы как `InstrumentedAttribute[T]`
- [ ] `sqlalchemy.cast` — как `sql_cast`, `typing.cast` — как `typing_cast` (при совместном использовании); неиспользуемый алиас удалён
- [ ] Нет `# type: ignore`, `Any` или «голого» `cast` без алиаса
- [ ] Изменение SQL-предиката сопровождается обновлением `test_goods_sql_pinning.py`
- [ ] Послабление Pyright (если добавлено) — только `executionEnvironments` с root в `backend/app/core`, с обоснованием в комментарии

---

### Связь с другими правилами

| Правило | Связь |
|---------|-------|
| Бэкенд №36 (безопасная обработка ошибок) | Запрет `Any` сохраняется: типизированные альтернативы вместо `Any` |
| Бэкенд №42 (денормализация) | Теги документа (`or_tags`, `and_tags`) — массивы, к которым применяется правило |
| Бэкенд №47 (ред. 2, DocumentAccessView) | Контракт входа `resolve_access` — явный dataclass; правило №44 регулирует SQL-слой внутри AccessService |
| №49 (подготовке): зоны типизации Pyright | Формализует §6: где послабления разрешены, как оформляются, чем ограничены |
| ТЗ §3.3 / §6 | Контракт доступа включает `or_tags`/`and_tags` (ARRAY); правило «нет тегов» §6.6 реализуется предикатом пустоты |

---

Это правило обязательно для всех модулей, строящих типизированные SQL-выражения с массивами и динамическими функциями. Ключевое отличие редакции 2: форма кода не диктуется инструментом — сначала проверяется конфигурация инструмента (§1), затем пишется идиоматический код с закрытыми границами, а зоны послабления остаются зарезервированным исключением, а не нормой.