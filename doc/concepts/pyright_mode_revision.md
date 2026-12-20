необходимо внести изменения в проект: изменить правила №44, №47. (создать новое правило, если требуется)
Внести соответствующие изменения в один из прикладных объектов проекта: regions (с последующим тиражированием изменений на остальные).

## Зона 3: акробатика ради Pyright strict (правила №44, №47)

Эти правила решают проблему *тип-чекера*, а не домена:

- №47: `typing_cast(DocumentProtocol, model)` в каждой точке вызова + запрет альтернативных протоколов.
- №44: запрет идиоматического `func.coalesce(func.cardinality(...))` → вместо него `or_(col.is_(None), col.op("=")(sql_cast([], ARRAY)))`.

Для среднего разработчика «почему нельзя написать очевидный SQL?» — необъяснимо. Когда **инструмент диктует форму кода**, это повод пересмотреть настройку инструмента, а не кодить обходы.

Консервативная альтернатива для №47 — **явный view-dataclass вместо Protocol+cast**, причём она уже есть в вашем ТЗ (`ReplicaAccessView`, §4.10.5). Обобщите её на все документы:

```python
@dataclass(frozen=True)
class DocumentAccessView:
    tenant_id: uuid.UUID
    section_id: uuid.UUID
    author_id: uuid.UUID
    or_tags: list[str] | None
    and_tags: list[str] | None
    doctype: str
    section_type: str

# В точке вызова — явное конструирование, без cast и Protocol:
view = DocumentAccessView(
    tenant_id=note.tenant_id, section_id=note.section_id,
    author_id=note.author_id, or_tags=note.or_tags,
    and_tags=note.and_tags, doctype="notes", section_type=note.section.section_type,
)
access: AccessResult = await access_service.resolve_access(user, view)
```

Это понятнее джуниору, чем структурный Protocol + приведение типа, и убирает целый класс правил. Цена — 6 строк явного маппинга на вызов; для LT это дешевле, чем каст-магия. По №44 — либо принять идиоматический SQLAlchemy и ослабить `reportUnknownMemberType` локально в инфраструктурных модулях, либо оставить, но понимать: это налог strict-режима, а не архитектурное требование.

По №44 — решение: принять идиоматический SQLAlchemy и ослабить `reportUnknownMemberType` локально в инфраструктурных модулях

Запроси недостающие файлы.
---
## 1. Фиксирую принятые решения

| № | Было | Станет |
|---|---|---|
| **47** | `typing_cast("DocumentProtocol", model)` в каждой точке вызова + запрет альтернативных протоколов | Явный **`DocumentAccessView`** (frozen dataclass) как единственный контракт входа `resolve_access()`. Протокол экземпляра `DocumentProtocol` и касты **удаляются**. Обобщает `ReplicaAccessView` (ТЗ репликации §4.10.5) на все документы |
| **44** | Запрет `func.coalesce(func.cardinality(...))`, обход через `sql_cast([], ARRAY)` | **Идиоматический SQLAlchemy разрешён** в инфраструктурных модулях; `reportUnknownMemberType` ослабляется **локально** через `executionEnvironments`. Требования к инвариантности (`ColumnElement[Sequence[str]]`), `InstrumentedAttribute` и алиасам `sql_cast`/`typing_cast` — сохраняются |
| **новое (предлагаю №49)** | — | «Зоны типизации Pyright»: где послабления разрешены, как оформляются, чем ограничены (чтобы послабление не расползлось в домены) |

Ключевой принцип нового №44: **Unknown допускается внутри выражения, но обязан быть «закрыт» явной аннотацией на границе** (`-> ColumnElement[bool]`, `count: int = ...`). Послабление — не индульгенция на `Any`.

---

## 2. Предварительный контракт view (на согласование)

Ваш эскиз принимаю, но с **одним добавлением**: `id`. Он нужен ШАГУ 8 алгоритма (ТЗ RBAC/ABAC §8.2 — `active_delegation_for(user.id, document.id, now)`); `ReplicaAccessView` в ТЗ его не содержит, потому что делегирование к репликам не предусмотрено.

```python
# ЭСКИЗ для согласования — финализирую после получения core/access/service.py
@dataclass(frozen=True, slots=True)
class DocumentAccessView:
    """Явные входные данные resolve_access (ТЗ §8.2). Без Protocol и cast."""
    id: uuid.UUID                  # ШАГ 8: делегирование
    tenant_id: uuid.UUID           # ШАГ 1
    section_id: uuid.UUID          # ШАГ 3
    author_id: uuid.UUID           # ШАГ 4
    or_tags: list[str] | None      # ШАГИ 6-7
    and_tags: list[str] | None
    doctype: str                   # ШАГИ 3, 5
    section_type: str              # ШАГИ 1, 9 ("platform" | "tenant_default" | "custom")
```

---

## 3. Запрашиваю файлы

### 3.1. Блокирующие (без них не напишу ни правила, ни код)

| Файл | Зачем нужен |
|---|---|
| `backend/app/core/access/service.py` | Точные сигнатуры `resolve_access` / `build_access_filter`, определения `DocumentProtocol` / `DocumentClassProtocol` / `ReplicaAccessView`, все места, где читаются атрибуты документа (проверю, что view покрывает **все 9 шагов**, включая делегирование и `_role_level`) |
| `backend/app/core/access/schemas.py` | `AccessResult`, `UserProtocol`, константы уровней; решу, куда класть `DocumentAccessView` |
| `backend/pyrightconfig.json` **или** `pyproject.toml` (`[tool.pyright]`) | Текущий режим, `include/exclude`, наличие `executionEnvironments`. Без этого нельзя корректно оформить зону послабления |
| `backend/app/core/sections/models.py` | `SectionType`: `str`-константы или `Enum` → тип поля `section_type` во view и способ чтения (`note.section.section_type` vs `.value`) |
| `backend/app/core/doctypes/document_base.py` (**актуальный файл**, не текст из ТЗ) | Миксины, `EDITING_LOCK_TIMEOUT_MINUTES`, валидаторы контракта — на них ссылаются новые правила |
| `backend/app/modules/sales/regions/exceptions.py` | Единственный файл regions, которого у меня нет |
| **Raw-версии** `regions/{models,crud,router,schemas,service}.py` | В присланном тексте артефакты копирования: **два `delete_region`** в роутере, `" " "` вместо `"""`, `acc ess_result`, `st atus_code`, сломанные отступы в `schemas.py`. Нужны исходники, иначе диффы будут неточными |

### 3.2. Нужны для корректной типизации (сильно желательны)

| Файл | Зачем |
|---|---|
| `backend/app/core/crud/base.py` | Сигнатуры `CRUDBase` — Правило №31 запрещает менять имена параметров; проверю совместимость `get_multi`/`get_for_user` |
| `backend/app/core/auth/dependencies.py` | Тип `CurrentUser`: нужен ли остающийся `cast(UserProtocol, session)` в роутере (сейчас он ещё и без алиаса — нарушение №44 п.3.3) |
| `backend/app/core/schemas.py` | `ApiResponse` / `PaginatedResponse` — для Orval-совместимости роутера |
| `requirements.txt` / `pyproject.toml` (зависимости) + версия Pyright | Версии SQLAlchemy 2.x / Pydantic v2 / Pyright: от них зависит, какие `reportUnknown*` реально срабатывают на `func.*` |
| Все прочие файлы `backend/app/core/access/` (`__init__.py`, `protocols.py`, `filters.py` — если есть) | Чтобы не оставить висячих импортов `DocumentProtocol` |

### 3.3. Для оценки масштаба тиражирования (можно代替 grep-выдачей)

Пришлите **или** файлы, **или** результат поиска по `backend/app` (с путями и номерами строк) по шаблонам:

```
DocumentProtocol | DocumentClassProtocol | ReplicaAccessView
resolve_access( | build_access_filter(
typing_cast | # type: ignore
func.cardinality | func.coalesce | func.array_length
```

Если файлами — то минимум:
- эталон **`notes`**: `models.py`, `crud.py`, `service.py`, `router.py` (уточните фактический путь: `app/core/notes/` или `app/modules/core/notes/`);
- модуль реплик, где определён/используется `ReplicaAccessView` (`app/.../sales/replica/{schemas,models,handlers}.py`, `services.py`);
- тесты по access/regions, если есть (`backend/tests/...`) — чтобы не сломать их контрактом view.

### 3.4. Документы правил

- Актуальная редакция `backend_rules` — у меня `261102`. Есть ли новее? Подтвердите имя файла новой редакции (предлагаю `backend_rules_261218.md`).
- Подтвердите, что需要同ронуть **ссылки** на №44/№47 в смежных документах: `frontend_rules` №18 (ред. 2) прямо ссылается на «отказ от динамических `func.*`» и «класс модели без каста», а `domains_architecture_replication_1.1` §9 — на «`ColumnElement[Sequence[str]]`» и `ReplicaAccessView` (§4.10.5). Без синхронизации документы будут противоречить коду.

---

## 4. Вопросы на согласование (с моими рекомендациями по умолчанию)

1. **Размещение view**: `app/core/access/schemas.py` (рядом с `AccessResult`) или отдельный `app/core/access/views.py`? → рекомендую `schemas.py`, не плодить модули.
2. **`id` во view** — добавляем (обоснование выше)? → рекомендую да.
3. **Маппинг в точке вызова**: 6–8 строк явного конструирования в каждом вызове, **или** приватный типизированный метод модуля `_access_view(region: SalesRegionModel) -> DocumentAccessView`? Это не каст-обёртка (запрещённая старым №47), а явный маппинг с конкретным типом. В regions вызовов минимум два (`get_for_user`, `check_edit_access`). → рекомендую приватный метод CRUD: явность сохраняется, дублирования нет.
4. **`build_access_filter` оставляем на классе модели** (`DocumentClassProtocol`, без каста)? Иначе придётся передавать метаданные таблицы вместо класса — это уже переработка SQL-слоя, выходящая за задачу. → рекомендую оставить; в №47 это будет зафиксировано явно.
5. **Зоны послабления Pyright**: только `app/core/access`, или шире (`app/core/crud`, `app/core/events`)? И достаточно ли `reportUnknownMemberType`, или потребуется также `reportUnknownVariableType` / `reportUnknownArgumentType` (обычно нужны — `func.cardinality(...)` порождает Unknown и на аргументе, и на переменной)? Определю точно по конфигу, но нужен ваш предел: **домены — без послаблений**, ядро — точечно. Подтвердите.
6. **`cast(UserProtocol, session)` в роутере regions**: убираем аналогичным view-подходом для пользователя, или оставляем вне зоны этой задачи (тогда только добавлю алиас `typing_cast` по №44 п.3.3)? → рекомендую оставить вне зоны, зафиксировать как отдельный пункт долга.
7. **Чистка в затрагиваемых файлах regions**: удалить закомментированный legacy-код и упоминания `DocumentProtocolV2` в docstring (запрещённый альтернативный протокол), а также `dict[str, Any]` в `save_with_version` заменить на `dict[str, object]`? → рекомендую да, это прямое следствие новых правил (запрет `Any`).
8. **ТЗ репликации**: выпускаем редакцию 1.2 с заменой `ReplicaAccessView` → `DocumentAccessView` (§4.10.5, §5.1, §9)? → рекомендую да, иначе в проекте останется второй контракт доступа.
9. Опционально, к сведению: если послабление Pyright окажется шире, чем вам комфортно, есть типизированная альтернатива без ослабления — объявить `class cardinality(GenericFunction[int])` / `coalesce` в инфраструктурном модуле (штатный механизм SQLAlchemy). **Не применяю** без вашего решения — фиксирую как запасной вариант в правиле.

---

**После получения файлов из п. 3.1–3.2 выдам:**
1. новые редакции правил №44 и №47 + новое №49 (с примерами «правильно/неправильно» и чек-листами, в формате вашего свода);
2. патч `core/access` (view + сигнатура `resolve_access`, удаление `DocumentProtocol`);
3. патч `regions` (crud, service, router — только затронутые места);
4. фрагмент `pyrightconfig.json` с зоной послабления и комментарием-обоснованием;
5. список точек тиражирования по остальным модулям (без их изменения — как вы и просили: сначала regions).
---
давай победим оставшиеся сомнения. В этой задаче будет затронуто access-ядро. Было вложено много труда в отладку и получилось неплохо. Насколько "криво" будет оставить как есть? 
---

## Вердикт по частям: «криво» — неuniformно

| Что | Насколько криво | Цена оставления |
|---|---|---|
| **Алгоритм §8.2** (9 шагов, deny-by-default, потолок platform, min() при делегировании) | **Не криво вообще.** Это сильная часть: спека → код с трассировкой по разделам ТЗ | Оставлять. Рефакторинг его не касается |
| **№44: `or_(is_(None), op("=")(empty_array))`** | Косметическая необычность. Код **корректен и читаем** — местами яснее, чем `coalesce(cardinality(...))` | Почти нулевая. Странно выглядит не код, а **правило**, запрещающее идиоматический SQL по всему проекту |
| **№47: `typing_cast` в каждой точке** | **Настоящий smell** — необязательная эстетика, а unchecked assertion на границе безопасности | Средняя. Уже даёт дрейф документации и кода (ниже) |
| **`# pyright: ignore` + мёртвый код + противоречащие docstring** | **Вот это выглядит плохо** — правила, которым код сам не следует | Высокая для репутации. Чинится за ~полчаса |
| **Тесты таблицы решений §8.3** | Не видел; если их нет — **главный риск**, независимо от №44/№47 | Самая высокая. Требовательный инженер спросит про них **раньше**, чем про cast |

---

## 1. Что говорят ваши же файлы (это убедительнее любых аргументов)

**`regions/crud.py` — docstring утверждает обратное тому, что делает код:**

```python
"""✅ Использует AccessService.resolve_access() с DocumentProtocolV2.
typing.cast не требуется — протокол с @property совместим..."""
...
region_doc: DocumentProtocol = typing_cast(DocumentProtocol, region)  # ← каст есть
```

Плюс: закомментированная старая версия метода, две разные формы каста в одном файле (`typing_cast(DocumentProtocol, ...)` и `typing_cast("DocumentProtocol", ...)`), `# pyright: ignore[reportUnusedImport]` на импорте.

**`regions/models.py` — три подавления ради одного boolean-property:**

```python
from app.core.sections.models import SectionModel, SectionType  # pyright: ignore[reportUnusedImport]
...
from app.core.sections.models import SectionType   # локальный импорт внутри @property
if self.section is None:  # pyright: ignore[reportUnnecessaryComparison]
```

Причина последнего: связь объявлена `Mapped["SectionModel"]` (не-nullable), а Правило №42 п.1.5 **требует** guard `if self.section else None`. Правило и аннотация конфликтуют — конфликт закрыт ignore. Тот же класс проблемы, что и №44/№47, уже расползся за пределы access-ядра.

**Правило №44 прямо запрещает `# type: ignore` — в коде их три.** Ревьюер найдёт это противоречие за минуту. Правила, которым код не следует, хуже отсутствия правил.

**И главное наблюдение:** старый №47 содержит **шесть запретов**, охраняющих один обход (не создавать V2-протокол, не добавлять `Mapped`, не менять аннотации, не `ignore`, не `Any`, не Union, не обёртку). Когда абстракцию приходится защищать шестью запретами — граница выбрана неверно. Требовательный инженер читает этот список и делает вывод сам, без ваших пояснений.

---

## 2. Почему cast — не эстетика, а вопрос безопасности

`typing.cast` **не проверяет ничего в рантайме**. Сегодня гарантия «модель удовлетворяет контракту» держится на миксинах + `validate_document_contract()`. Если новая модель унаследует миксины, но не объявит связь `section` (нужна для `section_type`) — **каст промолчит**, а ошибка приедет в рантайме. И это будет ошибка в вычислении доступа: неверный `section_type` тихо отключает потолок platform (§4.3.3) или кросс-тенантную видимость (§3.1.2.1).

Явное конструирование dataclass проверяется **по каждому полю**:

```python
view = DocumentAccessView(
    ...,
    section_type=region.section.section_type,  # Pyright проверит: атрибут есть, тип совпадает
)
```

Забыли поле → ошибка компиляции. Неверный тип → ошибка компиляции. Плюс скрытая зависимость «сервис молча требует загруженную связь `section`» становится **видимой в точке вызова**.

Итого: замена cast → dataclass **повышает** строгость проверки в security-пути, а не ослабляет её. Это не «уступка джуниору», это устранение unchecked assertion.

---

## 3. Что в ядре НЕ изменится (заморозка алгоритма)

Не трогается: все 9 шагов и их порядок; `_role_level` (editor до author); потолок platform; тег-логика `&&` / `<@`; правило «нет тегов» (§6.6); делегирование с `min(level)`; `build_access_filter` целиком; `AccessResult`; константы уровней; формула `can_delete`.

Изменяется: **тип входного параметра + механические чтения атрибутов + один хелпер пустоты массива** (~6 строк). Управляющий поток — нет. Точный объём назову после `service.py`, но по контракту это граница, а не тело.

**Неочевидный бонус:** ломающая сигнатура **безопаснее** тихого изменения поведения — Pyright перечислит **все** точки вызова. Сегодня с cast не перечислит ничего: компилятор считает, что всё в порядке.

---

## 4. Как снять страх «много труда вложено»

Ваш труд живёт в **алгоритме и его краевых случаях**, а не в касте. Но сейчас этот труд хранится в коде и в голове — то есть не переживёт рефакторинг. Превратите его в актив:

**Шаг 0 (до любых правок): characterization-тесты по таблице решений §8.3.**
Таблично-параметризованный матричный тест `resolve_access`: вход — (tenant match, is_superadmin, section_type, role.section_ids, флаги permission, author match, doc.or/and_tags, user.tags, переключатели doctype, делегирование), выход — `(visible, level, can_delete, source)`. Матрица берётся **из ТЗ, не из кода** — так она заодно валидирует вашу отладку. Порядок 30–50 кейсов покрывают таблицу.

Для `build_access_filter` — фиксация SQL (`compile(literal_binds=True)`) до/после: при №44 дифф должен быть **ровно в одном предикате**. Плюс прогон на фикстуре: `NULL`, `[]`, непустой, смешанный.

Это ценно **вне зависимости от рефакторинга**. И для сообщества это сигнал качества на порядок сильнее, чем стиль типизации: «таблица решений спеки покрыта тестами, трассировка по строкам §8.3».

---

## 5. Что реально смотрят требовательные инженеры

| Смотрят | Сейчас | После |
|---|---|---|
| Трассировка спека → код | **Сильно** (ссылки на §§ в коде) | Без изменений |
| Тесты ядра доступа | Неизвестно / нет | Матрица §8.3 — главный выигрыш |
| Типобезопасность security-границы | `cast` = «поверь мне» | Проверяется по полям |
| Правила, которым код следует | 3 ignore + docstring врёт | Консистентно |
| Адекватность настройки инструмента | strict на нетипизированной библиотеке, обходы возведены в закон | Зонированный конфиг с обоснованием |
| Цена входа нового участника | «почему нельзя `cardinality`?» + ритуал каста с комментарием | Явный маппинг, очевиден |

**Честно:** сам по себе `typing.cast` никого не отпугнёт. Отпугивают: правила, воюющие с инструментом вместо его настройки; правила, которые код нарушает; docstring, противоречащие коду; отсутствие тестов ядра доступа. Первые три чинятся дёшево в рамках этой задачи. Четвёртое — отдельная, но более важная инвестиция.

И ещё: **новый №47 надо обосновать архитектурно, а не инструментально.** Формулировка «явный проверяемый контракт на границе безопасности; запрещены unchecked-утверждения типа в access-пути» защищаема перед любым ревьюером. Формулировка «чтобы Pyright не ругался» — нет. Код один и тот же, обоснование разное, восприятие разное.

---

## 6. Рекомендация

**Делать.** Но не «рефакторинг ядра», а **«фиксация поведения + сужение границы»**, в таком порядке:

1. Матричные тесты §8.3 (зелёные на текущем коде) — фиксация вашего труда.
2. `DocumentAccessView` + сигнатура `resolve_access`; Pyright сам перечислит точки вызова.
3. №44: идиоматический `func` + зона Pyright; SQL-дифф ровно в одном предикате.
4. Чистка: `pyright: ignore`, мёртвый код, врущие docstring в затронутых файлах.
5. Тесты снова зелёные — **без изменения ожиданий**. Это и есть доказательство, что алгоритм не поехал.

**Оставить как есть — тоже допустимо**, но тогда это должен быть **зафиксированный технический долг с обоснованием**, а не архитектурное правило «никогда не пиши идиоматический SQL». Разница между «известный компромисс» и «возведённая в закон борьба с тип-чекером» — ровно то, что отличает зрелый проект от перегруженного регламента.

Отдельно, вне зоны задачи (решайте сами): `is_platform_section` чинится **одной аннотацией** — `Mapped["SectionModel | None"]`. Тогда guard из Правила №42 становится обоснованным и ignore уходит. Тот же класс проблемы, что и №44/№47.

---

Рефакторинг `DocumentAccessView` завершён — все тесты зелёные.

## Итоги шага 2 плана

**Ядро (`app/core/access/`):**
- `schemas.py`: добавлен `DocumentAccessView` — frozen dataclass (`slots=True`) с полями `id`, `tenant_id`, `section_id`, `author_id`, `or_tags`, `and_tags`, `doctype`. Каждое поле проверяется при конструировании — cast-магия заменена явным контрактом.
- `service.py`: `resolve_access(user, view: DocumentAccessView)` — новый вход; `DocumentProtocol` и `_get_doctype()` **удалены**. Алгоритм §8.2 (9 шагов, deny-by-default, потолок platform) не тронут. `build_access_filter` работает через класс модели, как договорились (вопрос 4 плана).

**Две осознанные deviaции от эскиза** (обе обоснованы кодом):
1. `section_type` **не входит** во view — `resolve_access` по-прежнему грузит раздел через `_get_section(view.section_id)`. Причина: сервисы `create()` вызывают `resolve_access` на **несохранённой** модели, у которой relationship `section` не загружен. Бонус: ветка «раздел не найден → отказ» сохраняется.
2. `id: uuid.UUID | None` — у несохранённых документов id ещё `None` (ШАГ 8 делегирования не реализован).

**Точки вызова — мигрированы все 9 модулей** (≈31 место), в каждом приватный хелпер `_access_view(model)`:
goods (crud+service), companies (crud+service), notes, item_types, regions, warehouses (crud+service), orders. Убраны `typing_cast` и врущие docstring-и («протокол совместим…») в затронутых файлах.

**Тесты обновлены** по тому же принципу: матричные хелперы `resolve()` конструируют view вместо cast.

## Верификация

| Прогон | Результат |
|---|---|
| `import app.main` | OK |
| tests/test_sales + test_business_partners | **82 passed** (ожидания не менялись) |
| tests/test_access_control | **42 passed** |
| tests/test_registration | **29 passed** |

Единственная ошибка по ходу: в `companies/service.py` я убрал импорт `cast`, который оставался для `cast(UserProtocol, user)` в update/delete — это как раз тот каст, который по вопросу 6 плана **остался вне зоны задачи** (зафиксирован как долг). Импорт восстановлен, тесты прошли.

**Остатки `DocumentProtocol`** — только в мёртвых файлах (`service copy.py`, `crud copy.py`, `models copy.py`, `goods/crud copy.py` и т.п.) и в docstring-ах/комментариях. Удаление «copy»-файлов — на стороне пользователя (2026-12-19, вне плана агента).

## Недостающие тесты добавлены (2026-12-19)

Закрыты непокрытые ветки рефакторинга — **+42 теста, все зелёные**. Базовый прогон `test_sales + test_business_partners + test_access_control + test_registration`: **196 passed**, ожидания существующих тестов не менялись.

| Файл | Тестов | Что покрывает |
|---|---|---|
| `tests/test_access_control/test_view_contract.py` | 5 | Контракт view: frozen-неизменяемость, обязательность полей; **раздел не найден → отказ** (deviation 1, ветка `_get_section`); **doctype не зарегистрирован → отказ** (ШАГ 5); `id` не читается алгоритмом (ШАГ 8 не реализован) |
| `tests/test_access_control/test_view_mapping.py` | 14 | Поштучный маппинг `_access_view` во всех 7 модулях (goods, companies, notes, warehouses, regions, orders, item_types) + сценарий несохранённой модели (`id=None`) |
| `tests/test_sales/test_goods_service_create.py` | 9 | Поток `create()` на несохранённой модели (deviation 2): editor (level 2) и author (level 3) — создание разрешено; reader/nosec — `PermissionError`;user_id-несоответствие; cross-tenant отказ; суперадмин — создаёт в чужом тенанте; событие outbox с 5 полями контракта (§4.10.4) |
| `tests/test_business_partners/test_company_service_create.py` | 8 | Зеркало для companies (отличие зафиксировано в docstring: `CompanyService.create` не проверяет `user_id != user.id`) |
| `tests/test_sales/test_goods_sql_pinning.py` | 6 | Фиксация SQL `build_access_filter` через `compile(literal_binds=True)`: структура без переключателей / с or-переключателем / с тегами пользователя (`&&`, `<@`, `CAST(ARRAY[] AS VARCHAR[])`); суперадмин — без тенант-предиката; `None` при отсутствии читаемых разделов. Прогон фикстур NULL / [] / непустой / смешанный через `crud_goods.get_multi` (§6.6/§6.7 на SQL-слое) |

SQL-пиннинг сработал как tripwire: при переходе на идиоматический SQLAlchemy (`coalesce/cardinality` вместо `or_(is_(None), op("=")(cast([], ARRAY)))`) упали ровно ассерты на фрагменты `IS NULL` / `CAST(ARRAY[] AS VARCHAR[])` — дифф проявился именно там, где обещано.

## №44 завершён (2026-12-19)

**Главный вывод оказался конфигурационным, а не кодовым.** Посылка правила №44 ред. 1 («`func.*` не типизируется в strict») была артефактом: в `pyrightconfig.json` указан `venv: "venv"`, тогда как фактический каталог — `.venv`. Pyright не резолвил venv → `sqlalchemy` стал неразрешённым импортом → все типы ORM стали Unknown (211 diagnostics в `app/core/access` одним куском).

После исправления `venv` → `.venv` и явного `pythonVersion: "3.10"` (совпадает с Python 3.10.11 окружения):
- `app/core/access` + `app/core/crud` + `app/core/events` — **0 diagnostics** в strict, и на старом обходном коде, и на новом идиоматическом;
- `func.coalesce(func.cardinality(column), 0) == 0` полностью типизируется стабами SQLAlchemy 2.0.52 — `reportUnknownMemberType` не возникает.

**Изменения:**
1. `_is_empty_tags` (`app/core/access/service.py`): обход заменён на идиоматический `func.coalesce(func.cardinality(column), 0) == 0`; неиспользуемый импорт `sql_cast` удалён. Параметр `InstrumentedAttribute[T]` и граница `-> ColumnElement[bool]` сохранены.
2. `pyrightconfig.json`: `venv: ".venv"` + `pythonVersion: "3.10"`. Pyright 1.1.414 установлен в `backend/.venv` (pip) для верификации.
3. **`executionEnvironments` НЕ добавлены**: послабление не нужно — мёртвая зона была бы конфигурацией, которую код не использует. Механизм зон зарезервирован в `Rule_44v2.md` §6: сначала закрыть границу аннотацией, затем (если Unknown реален) зона только с root `backend/app/core`; домены — без послаблений.
4. SQL-дифф **ровно в одном предикате**, как обещал план: `or_tags IS NULL OR or_tags = CAST(ARRAY[] AS VARCHAR[])` → `coalesce(cardinality(or_tags), 0) = 0`; тенант/platform-подзапрос/разделы/`&&`/`<@` — байт-в-байт прежние.
5. Пиннинг-тест обновлён под новый рендер (`tests/test_sales/test_goods_sql_pinning.py`): константы `EMPTY_TAGS_OR/EMPTY_TAGS_AND`, негативные ассерты на старый рендер (`IS NULL`, `CAST(ARRAY[]`).
6. Правила: `Rule_44.md` → `doc/Rules/bak/`, новая редакция — `doc/Rules/Rule_44v2.md` (конфигурационная предпосылка §1 зафиксирована как урок; инвариантность `ColumnElement[Sequence[str]]`, `InstrumentedAttribute`, алиасы `sql_cast`/`typing_cast` — сохранены без изменений).

**Верификация:**

| Прогон | Результат |
|---|---|
| tests/test_sales + test_business_partners + test_access_control + test_registration | **196 passed** — поведение не изменилось: матрица тегов и фикстуры NULL/[]/смешанный прошли без правок ожиданий |
| pyright `backend/app/core/access` + `crud` + `events` | **0 diagnostics** |
| pyright `backend/app` | 144 diagnostics — все существующие, вне зоны №44: 77 в replica-crud (нетипизированные generic-хелперы), ~35 в демо-файлах `app/docs`, остальное — роутеры |

## №47 ред. 2 и №49 завершены (2026-12-19)

**№47 (ред. 2)** — `doc/Rules/Rule_47v2.md`; редакция 1 (`Rule_47_b_typing_cast.md`) перенесена в `bak/`. Формализует код, выполненный на шаге 2: `DocumentAccessView` (frozen dataclass, `slots=True`) — единственный контракт входа `resolve_access`; протокол экземпляра `DocumentProtocol` и касты удалены, возвращение запрещено. Состав ред. 2: контракт view из 7 полей с двумя осознанными deviation-ами (нет `section_type` — раздел грузится внутри `_get_section`; `id: uuid.UUID | None` — несохранённые документы); хелпер `_access_view` в каждом модуле — явный маппинг, а не каст-обёртка; поток `create()` на несохранённой модели с гейтом `level >= 2`; фильтры — класс модели без каста (`DocumentClassProtocol` / `ReplicaClassProtocol` сохранены); `ReplicaAccessView` (ТЗ репликации §4.10.5) обобщён view — в проекте один контракт доступа; `cast(UserProtocol, ...)` в companies зафиксирован как остаточный долг (Q6, расширение запрещено); тестовые стражи — матрицы + view-контракт/маппинг + SQL-пиннинг с принципом «ожидания не меняются». Обоснование замены cast dataclass-ом — из анализа плана: unchecked assertion на границе безопасности против пополевой проверки и перечисления точек вызова ломающей сигнатурой.

**№49** — `doc/Rules/Rule_49.md` (новое правило). Зоны типизации Pyright: механизм `executionEnvironments` зарезервирован, но НЕ включён (после починки конфига ядро даёт 0 diagnostics — зона была бы мёртвой конфигурацией). Строгие требования: зона только с root в `backend/app/core`; только три правила семейства Unknown (`reportUnknownMemberType` / `reportUnknownArgumentType` / `reportUnknownParameterType`); `Any` зонами не покрывается (№36); закрытие границы явной аннотацией — обязательно ДО зоны; инварианты конфигурации (резолвящийся venv + явный `pythonVersion`) — урок №44 ред. 1 / №47 ред. 1; аудит: нет diagnostics — нет зоны; существующий долг (~144 diagnostics в `backend/app`) чинится типизацией, а не ослаблением.

**Синхронизация смежных документов — выполнена 2026-12-19:**
- `backend_rules_261219.md` — новая редакция свода (сплайс из 261102): №44 → ред. 2, №47 → ред. 2, добавлен №49; пометка редакции под заголовком; `backend_rules_261102.md` заморожен как есть;
- `frontend_rules_261216.md` №18 + изолированный `Rule_18v2.md` (обнаружен при аудите — тот же текст, правки зеркалированы): §6.2, «Ошибка 9», обоснование, чек-лист — запрет `row_number` обосновывается производительностью, а не типизацией; ссылки №44/№47 обновлены до ред. 2; в примерах `cast(UserProtocol, ...)` помечен остаточным долгом (№47v2 §5.2); строки «фильтр без каста» — в силе;
- `domains_architecture_replication_1.2.md` — новая ред. 1.2: §4.10.5/§7.6 `ReplicaAccessView` → `DocumentAccessView` с фактической сигнатурой `resolve_access(user, view, now=None)` и обязательным полем `id`; таблица изменений относительно 1.1; §9 — строка №47 ред. 2; ред. 1.1 заморожена;
- `knol_rules_261102.md` (строка 363) — troubleshooting-строка про `DocumentProtocol` → `DocumentAccessView` + хелпер `_access_view`.

Итоговый аудит `doc/Rules`: упоминания `DocumentProtocol`/`ReplicaAccessView`/«нетипизируемые `func.*`» остались только в замороженных снимках (`backend_rules_261102.md`, `domains_architecture_replication_1.1.md`, `bak/`) и в легитимных исторических/запретительных формулировках ред. 2.

## Чистка `pyright: ignore` и docstring-ов — выполнена 2026-12-19

Пункт 6 плана. Объём: `pyright: ignore` + врущие docstring-и/комментарии в рабочих файлах; «copy»-файлы — на стороне пользователя (2026-12-19); мёртвые комментарии-блоки не тронуты (вынесены в «Наблюдения»).

**Метод:** каждый `pyright: ignore` проверен эмпирически (удалён → pyright по файлу → diagnostics есть/нет). В текущей конфигурации (strict + починенный venv) активны `reportUnusedImport`, `reportUnknownMemberType`/`reportUnknownArgumentType`, `reportUnnecessaryComparison`, `reportPrivateUsage`.

**Удалено/легитимизировано — 17 ignore в 11 файлах:**

| Файл | Что сделано |
|---|---|
| `core/access/service.py` | неиспользуемые `date`, `timezone` удалены из datetime-импорта (ignore снят) |
| `core/notes/crud.py`, `companies/crud.py` | `TYPE_CHECKING` не использовался → `from typing import Any` (Any используется); в companies снят мёртвый закомментированный TYPE_CHECKING-блок |
| `core/events/replicator.py` | `update` не использовался → `select, text`; `REPLICATION_HANDLERS` не использовался → удалён из импорта |
| `regions/crud.py` | `ACCESS_LEVEL_AUTHOR` не использовался → удалён из импорта |
| `companies/models.py` | `String` не использовался → удалён; **починка типизацией**: `region: Mapped[Optional["BpSalesRegionsReplicaModel"]]` — `region_id` nullable=True, старый не-Optional annotation был ложью; ignore `reportUnnecessaryComparison` снят (проверка `is None` стала легитимной) |
| `core/tenants/crud.py` | **починка типизацией**: `filters: list[ColumnElement[bool]] = []` — 4 Unknown-ignore сняты; истинная причина была не в `TenantModel.*` (он типизирован), а нетипизированном списке |
| `tests/test_registration/test_new_tenant_registration.py` | неиспользуемые `uuid`, `pytest_asyncio` удалены |

**Оставлено с обоснованием — 6 ignore:**
- `modules/__init__.py` ×3 и `main.py` ×2 — side-effect-импорты (регистрация обработчиков репликации / моделей ядра в Base.metadata); `reportUnusedImport` активен, ignore — единственный механизм; добавлены явные комментарии «side-effect».
- `regions/models.py` — `self.section is None`: `section_id` NOT NULL (тип честный), проверка — защита для несохранённых экземпляров; обоснование записано в комментарии к ignore.

**Врущие docstring-и/комментарии исправлены:**
- `regions/models.py` (docstring класса): «реализует DocumentProtocol» → DocumentClassProtocol (контракт КЛАССА для `build_access_filter`) + DocumentAccessView через `_access_view()` (Правило №47 ред. 2);
- `regions_replica/crud.py`: «resolve_access + ручная проверка через _build_filter_core» → фактически `build_replica_access_filter()` с явным doctype оригинала, контракт `ReplicaClassProtocol`;
- `main.py`: «(обязательно для Alembic)» → регистрация моделей ядра в SQLAlchemy Base (проект использует ручные SQL-скрипты, Alembic не применяется);
- `warehouses/crud.py`: устаревший комментарий «Правило №45» про касты к протоколу → явный маппинг в DocumentAccessView;
- `tenants/crud.py`, `tenants/models.py`: путь в шапке `core/tenant/` → `core/tenants/`.

**Merge-коллизия (решение пользователя — вернуть конвенцию):** коммит shuvahind `eb3deff` («собрал 2», приехал через merge origin/main) переименовал `_access_view` → `access_view` в warehouses, потому что `service.py` импортирует хелпер из `crud.py` между модулями (→ `reportPrivateUsage`). По решению пользователя возвращено `_access_view` (конвенция Правила №47 ред. 2 и остальных 6 модулей; тест `test_view_mapping.py` снова собирается). Следствие: +1 диагностика `reportPrivateUsage` в `warehouses/service.py` — того же класса, что уже существующая в `goods/service.py` (долг, разрешение — на этапе debt-стадии).

**Верификация:**

| Прогон | Результат |
|---|---|
| pyright `backend/app/core/access` | **0 diagnostics** — инвариант №44 сохранён (правка импортов service.py безопасна) |
| pyright `backend/app` | **142 → 143**: дельта ровно +1 ожидаемый `reportPrivateUsage` (warehouses/service.py); регрессий нет |
| tests ×4 набора | **196 passed** (5:02) — поведение не изменилось; прогон после restore `_access_view` в warehouses, включает обновлённый `test_registration` |

**Наблюдения для debt-стадии (НЕ тронуты в этой задаче):**
- file-level `# type: ignore` в `test_new_tenant_registration.py` скрывает ~44 диагностики (нетипизированные фикстуры `client`, `login_and_get_cookie`, `db_session`);
- сирота `main_custom.py` (ни на что не ссылается) и крупные мёртвые комментарии-блоки: `notes/crud.py` (~100 строк старой реализации), `app/core/__init__.py` (~20 строк), `main.py` (3 строки), `regions/crud.py` (закомментированные методы);
- `service.py`: дублирующий импорт `SectionModel` с `# type: ignore` (строка 30) + закомментированный импорт `UserProtocol` (строка 25);
- семья `cast(UserProtocol, session)` есть во всех роутерах (goods, regions, warehouses, orders, item_types, notes, user_preferences, users, companies) — не только в companies; реестр долга №47v2 §5.2, возможно, требует расширения;
- `reportPrivateUsage` в `goods/service.py` и `warehouses/service.py` — конфликт конвенции `_access_view` с межмодульным импортом; нужно решение на debt-стадии (либо публичные имена там, где хелпер используется cross-module, либо принятые ignore).

## replica-crud: починка + полный контракт доступа — выполнено 2026-12-19

Пункт 7 плана (первая часть — модули реплик). Диагностика долга оказалась не «типизацией», а **поломкой**:

**Root cause.** `goods_replica/{crud,handlers,models}.py` и `warehouses_replica/{crud,handlers}.py` импортировали несуществующий пакет `app.modules.*.replica.*` (фактические пакеты — `goods_replica/`, `warehouses_replica/`); `reportMissingImports: false` в pyrightconfig превращал это в Unknown и маскировал. 77 diagnostics в `backend/app` приходились на эти 3 блока; сами модули были мёртвым кодом (кроме handlers, которые регистрировались, но payload без полей доступа).

**Решение пользователя:** починить + smoke-тест; плюс расширение — реплики должны хранить **полный контракт доступа (§3.3)**: `tenant_id`, `section_id`, `author_id`, `or_tags`, `and_tags`, чтобы на реплики распространялась полная логика прав доступа (основание — `frontend/src/core/notes/NotesPage.tsx` использует эти поля). Плюс: фильтровать доступ в crud через `build_replica_access_filter`; тесты-контракты handler-ов; ТЗ同步 сразу.

**Выполнено:**

| Файл | Что сделано |
|---|---|
| `inventory/goods_replica/models.py`, `sales/warehouses_replica/models.py` | +4 поля: `section_id` (UUID FK `public.sections.id`, NOT NULL, index), `author_id` (UUID FK `public.users.id`, NOT NULL), `or_tags`/`and_tags` (`ARRAY(String(128))`, nullable); docstring — «хранит ВСЕ поля контракта доступа (§3.3)» |
| `goods_replica/handlers.py`, `warehouses_replica/handlers.py` | UUID-приведение на границе payload→модель: `uuid.UUID(payload["id"])` + `tenant_id`/`section_id`/`author_id` в ветках create и update (payload из JSONB outbox содержит строки; SQLAlchemy приводит только на bind-time, in-memory атрибут остаётся str) |
| `goods_replica/crud.py`, `warehouses_replica/crud.py` | переписаны по эталону `regions_replica`: `get_multi`/`get_by_id` через `await access_service.build_replica_access_filter(user, model, doctype=...)` (`"sales_goods"` / `"inv_warehouses"`), ранний выход `([], 0)`/`None` при `filter is None`, фильтр `is_deleted.is_(False)`; импорты починены; синглтоны сохранены |
| `goods_replica/alterDDL_1.sql`, `warehouses_replica/alterDDL_1.sql` | ручная миграция (конвенция colocated alterDDL_N.sql): ADD COLUMN (nullable для существующих строк) + FK + индексы section/tags + GIN-индексы тегов + COMMENT; backfill + `SET NOT NULL` закомментированы после заполнения |
| `tests/test_replication/` (новый набор) | 4 теста: 2 smoke-импорта crud-модулей (страж от повторения бага класса broken-import) + 2 контракта handler-ов (create копирует все 5 полей; update перезаписывает контракт, `replica_version == 2`) |
| `doc/Rules/domains_architecture_replication_1.2.md` | §7.6 переписан: два паттерна видимости реплик (SQL-фильтр через built-in crud filter; `resolve_access` + `DocumentAccessView` c `id=replica.goods_id`, doctype оригинала) + строка 1.3 в таблице изменений |

**Верификация:**

| Прогон | Результат |
|---|---|
| pytest `tests/test_replication` | **4 passed** |
| pytest все наборы | **200 passed** (196 + 4) — ожидания существующих тестов не менялись |
| pyright изменённые файлы (models/handlers/crud/tests) | **0 errors** |
| pyright `backend/app` | **143 → 66**: ровно −77 (replica-блок), ноль новых diagnostics |

**Наблюдения (вне этой задачи):**
- `regions_replica/handlers.py` — тот же паттерн raw-str-присваивания UUID-полей из payload (БД корректна благодаря bind-time coercion, но in-memory значения — строки); кандидат на приведение на границе;
- оба `alterDDL_1.sql` требуют ручного применения (конвенция ручных SQL-скриптов); для существующих строк реплик нужен backfill (`SET NOT NULL` — после заполнения);
- pyrightconfig: `reportMissingImports: false` скрывает класс broken-import как Unknown — рассуждение для debt-стадии.

## Дальше по плану
3. ~~**№44**~~ — **выполнен 2026-12-19** (см. выше): идиоматический `func.*` + исправленная конфигурация Pyright; зона послабления не потребовалась
4. ~~**№47 ред. 2 + №49**~~ — **выполнены 2026-12-19**: `Rule_47v2.md` + `Rule_49.md`; ред. 1 №47 → `bak/`
5. ~~**Синхронизация документов**~~ — **выполнена 2026-12-19**: `backend_rules_261219.md`; №18 (`frontend_rules` + `Rule_18v2.md`); ТЗ репликации ред. 1.2; `knol_rules`
6. ~~**Чистка**~~ — **выполнена 2026-12-19** (см. выше): `pyright: ignore` и врущие docstring-и; «copy»-файлы — на стороне пользователя; мёртвые блоки — в наблюдениях
7. ~~**Погасить pyright-долг**~~ — **частично 2026-12-19**: replica-crud-блок — 143 → 66 (см. выше); остаток ~66: роутеры (`bool | None` → `bool`, ~25), демо-файлы `app/docs` (~36), `reportPrivateUsage` ×3, overrides в `doctypes/domains` crud (~4)

Продолжить с остатком pyright-долга (роутеры/доки)?