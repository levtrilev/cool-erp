## Правило №47 (редакция 2): Контракт входа `resolve_access` — `DocumentAccessView` вместо Protocol + cast

**История редакции.** Редакция 1 требовала `typing_cast(DocumentProtocol, model)` в каждой точке вызова `resolve_access()` и запрещала альтернативные протоколы. Редакция 2 заменяет сам механизм: единственный контракт входа — явный **`DocumentAccessView`** (frozen dataclass, `slots=True`) в `app/core/access/schemas.py`. Протокол экземпляра `DocumentProtocol` и все касты **удалены** из рабочего кода (шаг 2 плана `pyright_mode_revision.md`, выполнено 2026-12-18); его возвращение запрещено.

**Почему cast заменён на dataclass.** `typing.cast` не проверяет ничего в рантайме — это unchecked assertion на границе безопасности. Гарантия «модель удовлетворяет контракту доступа» держалась на миксинах и верила на слово анализатору: модель, унаследовавшая миксины, но без связи `section`, проходила каст молча, и ошибка приезжала в рантайме как тихое отключение потолок platform (§4.3.3) или кросс-тенантной видимости (§3.1.2.1). Явное конструирование dataclass проверяется **по каждому полю** в точке вызова; ломающая сигнатура `resolve_access` заставляет Pyright перечислить **все** точки вызова — сегодня с cast не перечислялось ничего.

**Область применения:** все модули, вычисляющие доступ к документу через `AccessService.resolve_access()`. На `build_access_filter()` / `build_replica_access_filter()` не распространяется (передаётся класс модели — см. §4).

---

### Строгие требования

#### 1. Единственный контракт входа

1.1. Сигнатура: `resolve_access(self, user: UserProtocol, view: DocumentAccessView, now: datetime | None = None) -> AccessResult`. Изменение сигнатуры ради обхода проверки типов запрещено.

1.2. `DocumentAccessView` — frozen dataclass (`slots=True`), поля строго в составе:
- `id: uuid.UUID | None` — `None` для несохранённых документов (ШАГ 8 делегирования не реализован; на результат сейчас не влияет — зафиксировано тестом `test_id_not_used_by_algorithm_yet`);
- `tenant_id`, `section_id`, `author_id: uuid.UUID` — слои 1/2/5 (§3.3);
- `or_tags`, `and_tags: list[str] | None` — слои 6–7 (§3.3);
- `doctype: str` — код типа документа, равен `__tablename__` модели.

1.3. **`section_type` во view намеренно отсутствует** (deviation 1): тип раздела грузится внутри `resolve_access` через `_get_section(view.section_id)`. Причина: сервисы `create()` вызывают `resolve_access` на несохранённой модели, у которой relationship `section` не загружен. Бонус: ветка «раздел не найден → отказ» сохраняется и покрыта тестом.

1.4. Поле, пропущенное при конструировании, → `TypeError`; запись в поле → `FrozenInstanceError` (зафиксировано тестом `test_view_contract.py`).

#### 2. Маппинг в точке вызова — приватный хелпер модуля

2.1. Каждый модуль с точками вызова содержит приватный хелпер:

```python
def _access_view(goods: SalesGoodsModel) -> DocumentAccessView:
    """Явный маппинг товара в контракт resolve_access (без Protocol и cast)."""
    return DocumentAccessView(
        id=goods.id,
        tenant_id=goods.tenant_id,
        section_id=goods.section_id,
        author_id=goods.author_id,
        or_tags=goods.or_tags,
        and_tags=goods.and_tags,
        doctype=goods.__tablename__,
    )
```

2.2. Хелпер — **явный маппинг с конкретным типом**, а не каст-обёртка из редакции 1 (§ «Ошибка 6» ред. 1): он перечисляет поля, которые точке вызова важны, и проверяется Pyright по каждому.

2.3. Текущее покрытие: 7 модулей (goods, companies, notes, warehouses, regions, orders, item_types), ≈31 точка вызова. Маппинг каждого хелпера поштучно зафиксирован тестом `tests/test_access_control/test_view_mapping.py` (включая сценарий несохранённой модели).

2.4. **ЗАПРЕЩЕНО** заменять хелпер универсальной функцией для всех моделей (`as_document(model)`): явность полей теряется, а контракт начинает молча принимать модели без полного доступа-контракта.

#### 3. Поток создания документа (несохранённая модель)

3.1. `create()` сервисов вызывает `resolve_access` на экземпляре **до** `db.add()`/`flush()` — `view.id is None`, relationship не загружены. Это штатный сценарий, а не ошибка.

3.2. Создание разрешено при `level >= 2` (§5.1/§5.2); отказ — `PermissionError` с доменным текстом. Поток зафиксирован characterization-тестами (`test_goods_service_create.py`, `test_company_service_create.py`): editor (2) и author своего документа (3) — создают; reader (1) и роль без разделов — отказ.

3.3. Событие outbox о создании обязано содержать полный контракт доступа (5 полей, ТЗ репликации §4.10.4) — проверяется тестами.

#### 4. Фильтры списков — класс модели, без каста (сохраняется из ред. 1 §6)

4.1. `build_access_filter(user, document_model)` принимает **класс** модели; совместимость с `DocumentClassProtocol` обеспечивается аннотациями `Mapped[...]` на уровне класса. Каст запрещён.

4.2. `build_replica_access_filter(user, replica_model, doctype)` — то же для реплик (`ReplicaClassProtocol`); `doctype` передаётся явно (код типа мастер-сущности), так как у реплики нет `__tablename__` мастер-таблицы.

#### 5. Единообразие контракта доступа

5.1. `ReplicaAccessView` из ТЗ репликации (§4.10.5) **обобщён** `DocumentAccessView`: в проекте один контракт доступа к записи. Синхронизация выполнена 2026-12-19: `domains_architecture_replication_1.2.md` (ред. 1.2, §4.10.5/§7.6/§9).

5.2. Контракт **пользователя** остаётся `UserProtocol` (Protocol в `app/core/access/schemas.py`). Остаточный долг (решение Q6 плана, вне зоны №47): `cast(UserProtocol, user)` в `companies/service.py` (update/delete). Расширять эту практику запрещено; кандидат на последующую миграцию.

#### 6. Запреты

6.1. **ЗАПРЕЩЕНО** возвращать `DocumentProtocol` (или любые альтернативные протоколы экземпляра: `DocumentProtocolV2`, `DocumentProtocolTyped` и т.п.) в код или docstring-ы рабочего кода. Упоминания допустимы только в истории редакций и мёртвых «copy»-файлах (подлежат удалению — шаг чистки).

6.2. **ЗАПРЕЩЕНО** передавать в `resolve_access` экземпляр модели напрямую, через `typing_cast`, `# type: ignore` или `Any` — только `DocumentAccessView`.

6.3. **ЗАПРЕЩЕНО** менять сигнатуру `resolve_access` на Union конкретных моделей (`DocumentProtocol | SalesRegionModel`): сервис не должен зависеть от доменных моделей.

6.4. **ЗАПРЕЩЕНО** добавлять в view поля, не требуемые алгоритмом §8.2 (например, `section_type` — см. §1.3; денормализованные имена). View — минимальный контракт, а не слепок модели.

#### 7. Тестовый страж

7.1. Контракт держится тестами, ожидания которых не меняются при рефакторингах: матрица решений (§8.2/§8.3) для goods и companies; `test_view_contract.py` (frozen, обязательность полей, ранние ветки отказа); `test_view_mapping.py` (маппинг 7 модулей); SQL-пиннинг `build_access_filter`.

7.2. Правило «после изменения контракта ожидания тестов не меняются» — доказательство, что алгоритм §8.2 не дрогнул. Любое изменение ожиданий при рефакторинге контракта — красный флаг для ревью.

---

### ✅ ПРАВИЛЬНО

**Пример 1: вызов `resolve_access` через хелпер модуля**

```python
from app.core.access.schemas import AccessResult, DocumentAccessView, UserProtocol
from app.core.access.service import AccessService
from app.modules.sales.goods.models import SalesGoodsModel


def _access_view(goods: SalesGoodsModel) -> DocumentAccessView:
    return DocumentAccessView(
        id=goods.id,
        tenant_id=goods.tenant_id,
        section_id=goods.section_id,
        author_id=goods.author_id,
        or_tags=goods.or_tags,
        and_tags=goods.and_tags,
        doctype=goods.__tablename__,
    )


async def check_access(db, user: UserProtocol, goods: SalesGoodsModel) -> AccessResult:
    # ✅ Явный маппинг: каждое поле проверено Pyright в точке конструирования
    access: AccessResult = await AccessService(db).resolve_access(user, _access_view(goods))
    return access
```

**Пример 2: создание — resolve_access до сохранения**

```python
goods = SalesGoodsModel(name=name, tenant_id=tenant_id, section_id=section_id,
                        author_id=user.id)
# ✅ view.id is None — несохранённая модель; раздел определится внутри resolve_access
access = await AccessService(db).resolve_access(user, _access_view(goods))
if not access.visible or access.level < 2:
    raise PermissionError("Нет права на создание товара")
db.add(goods)
```

**Пример 3: фильтр списка — класс модели без каста**

```python
access_filter = await AccessService(db).build_access_filter(user, SalesGoodsModel)
# ✅ DocumentClassProtocol совместим на уровне класса; каст не нужен
```

---

### ❌ НЕПРАВИЛЬНО

```python
# ❌ ОШИБКА 1: возвращение DocumentProtocol (удалён в ред. 2)
from app.core.access.service import DocumentProtocol  # ImportError в рабочем коде;
                                                       # попытка вернуть — нарушение §6.1

# ❌ ОШИБКА 2: каст экземпляра в resolve_access
access = await service.resolve_access(user, typing_cast(DocumentProtocol, goods))
# Почему плохо: unchecked assertion на границе безопасности; при рефакторинге
# полей точка вызова молча остаётся «совместимой».

# ❌ ОШИБКА 3: прямая передача модели мимо view
access = await service.resolve_access(user, goods)  # ❌ не компилируется — и это хорошо

# ❌ ОШИБКА 4: универсальная обёртка вместо хелпера модуля
def as_document(model) -> DocumentAccessView: ...  # ❌ явность полей потеряна (§2.4)

# ❌ ОШИБКА 5: расширение view «на всякий случай»
view = DocumentAccessView(..., section_name=goods.section.name,
                          author_name=goods.author.name)  # ❌ поля вне контракта §8.2

# ❌ ОШИБКА 6: Union в сигнатуре сервиса
async def resolve_access(self, user, document: SalesGoodsModel | BpCompanyModel): ...
# ❌ сервис начинает зависеть от доменных моделей (§6.3)

# ❌ ОШИБКА 7: подавление ошибки контракта
access = await service.resolve_access(user, goods)  # type: ignore[arg-type]
```

---

### Обоснование

| Аспект | Ред. 1 (Protocol + cast) | Ред. 2 (DocumentAccessView) |
|--------|--------------------------|------------------------------|
| Проверка контракта | «Поверь мне»: cast не проверяет ничего | По каждому полю в точке конструирования |
| Рефакторинг полей модели | Точки вызова не перечисляются — компилятор считает всё в порядке | Ломающая сигнатура перечисляет все ≈31 точку вызова |
| Несохранённые документы (create) | Работали «по большой памяти» (relationship не загружен → рантайм-риск) | Явный сценарий: `id=None`, раздел грузится внутри сервиса |
| Цена для джуниора | Ритуал каста + комментарий «почему» | 6–8 строк явного маппинга, очевиден |
| Альтернативные протоколы | Защищались шестью запретами (признак неверной границы) | Не нужны: контракт один, заморожен dataclass-ом |
| Защита от дрейфа | Отсутствовала | Матрица §8.3 + view-тесты + SQL-пиннинг; «ожидания не меняются» |

**Что НЕ изменилось (заморозка алгоритма):** все 9 шагов §8.2 и их порядок; `_role_level`; потолок platform; тег-логика `&&` / `<@`; правило «нет тегов» (§6.6); `AccessResult`; константы уровней; формула `can_delete`. Изменился только тип входного параметра и механические чтения атрибутов.

---

### Чек-лист применения

Перед коммитом кода, работающего с доступом к документам:

- [ ] В `resolve_access` передаётся `DocumentAccessView`, собранный хелпером `_access_view` своего модуля
- [ ] Хелпер перечисляет ровно 7 полей контракта; `doctype` = `__tablename__`
- [ ] Нет `DocumentProtocol`, `typing_cast` для моделей, `# type: ignore`, `Any` в access-пути
- [ ] Нет полей во view, не требуемых алгоритмом §8.2
- [ ] Сигнатура `resolve_access` не изменена
- [ ] `build_access_filter` / `build_replica_access_filter` получают класс модели без каста
- [ ] Поток `create()` использует view несохранённой модели и гейт `level >= 2`
- [ ] При изменении контракта — прогон матричных тестов и view-тестов; ожидания не меняются

---

### Связь с другими правилами

| Правило / документ | Связь |
|--------------------|-------|
| Бэкенд №44 (ред. 2) | Алиасы `sql_cast`/`typing_cast`, инвариантность `ColumnElement[Sequence[str]]`, `InstrumentedAttribute` — сохраняются; идиоматический `func.*` в SQL-слое фильтра |
| Бэкенд №49 | Зоны типизации Pyright: послабления только в инфраструктурной зоне, домены — strict |
| Бэкенд №36 | Запрет `Any` в access-пути |
| ТЗ RBAC/ABAC §8.2 | Алгоритм `resolve_access` (9 шагов) — не изменён; view покрывает все входы шагов |
| ТЗ RBAC/ABAC §3.3 | Контракт атрибутов доступа — поля view |
| ТЗ репликации §4.10.4–§4.10.5 | `ReplicaAccessView` обобщён view; ТЗ ред. 1.2 выпущена 2026-12-19 (`domains_architecture_replication_1.2.md`) |
| `pyright_mode_revision.md` | План, шаг 2 которого реализован и зафиксирован тестами |

---

Правило готово к применению. Возврат `DocumentProtocol`/cast-механики, расширение view полями вне алгоритма §8.2 или изменение сигнатуры `resolve_access` — нарушение архитектуры, подлежит исправлению при код-ревью.

---

Такой приватный хелпер нужен для развязывания (decoupling) бизнес-модели и модуля проверки прав доступа, а также для строгой статической типизации без «костылей».
В архитектуре этот подход (часто называемый Anti-Corruption Layer или паттерн Adapter на уровне функций) решает сразу несколько конкретных задач:

1. Отказ от Protocol и cast (чистая типизация)

В докстринге прямо указана главная техническая причина: «без Protocol и cast».
• Если функция resolve_access принимает Protocol (структурную типизацию), статические анализаторы (mypy, pyright) начинают сложнее диагностировать ошибки, если в модели SalesGoodsModel переименуют поле или изменят его тип.
• Чтобы обойти ошибки типов, разработчики часто начинают использовать typing.cast(...) или # type: ignore, что убивает безопасность типов.
• Явный маппер _access_view превращает ORM-модель в конкретный DTO (DocumentAccessView), гарантируя 100% проверку типов на этапе компиляции/линтера.

2. Независимость доменных моделей от системы прав

Модуль проверки прав (resolve_access) ничего не знает о том, что такое SalesGoodsModel, InvoiceModel или OrderModel. Он работает только со своим контрактом DocumentAccessView.
• Нет циклических импортов: Модулю прав не нужно импортировать модели из других доменов.
• Разные названия полей в БД: Если в другой модели поле называется не author_id, а creator_id или owner_uuid, вам не нужно менять модель БД или систему прав — вы просто адаптируете это в локальном _access_view.
• Вычисляемые поля: В примере doctype берется из goods.__tablename__. В другой модели это может быть жестко заданная строка или значение из Enum — хелпер скрывает эту разницу.

3. Почему он именно «приватный» (_access_view) и лежит в точке вызова?

• Изоляция изменений: Правило «один модуль с точками вызова = один хелпер» означает, что преобразование происходит ровно там, где вызывается проверка прав. Этот хелпер не тащат в общие utils.py, чтобы не создавать свалку зависимостей.
• Единая точка правды внутри модуля: Если в одном модуле (например, в сервисе товаров) resolve_access вызывается в 5 разных местах (при чтении, обновлении, удалении), вы не дублируете создание DocumentAccessView(...) 5 раз, а вызываете _access_view(goods).
Резюме: Этот хелпер играет роль адаптера-переводчика. Он переводит «язык базы данных» конкретного модуля на «язык системы прав доступа», сохраняя строгую типизацию и не заставляя доменные модели подстраиваться под чужие интерфейсы.