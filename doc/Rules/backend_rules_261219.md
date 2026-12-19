Изложи сразу все правила backend, но при этом каждое правило максимально подробно с примерами кода

Вот **максимально подробный и исчерпывающий** свод всех правил для **Backend** части проекта Cool ERP. Каждое правило раскрыто с указанием строгих требований, примеров правильного и неправильного кода, а также архитектурного обоснования.

---

# 📜 ПОЛНЫЙ СВОД ПРАВИЛ BACKEND (Cool ERP)

> **Редакция от 19.12.2026:** Правило №44 — редакция 2 (идиоматический `func.*`, исправленная конфигурация Pyright; `Rule_44v2.md`). Правило №47 — редакция 2 (контракт `DocumentAccessView` вместо Protocol + cast; `Rule_47v2.md`). Добавлено правило №49 (зоны типизации Pyright; `Rule_49.md`). Редакция 261102 заморожена как `backend_rules_261102.md`; старые редакции правил — в `bak/`.

## Правило №1: Чистая архитектура и ORM (SQLAlchemy 2.0 + Pydantic)
**Суть:** Строгое разделение ответственности между слоем базы данных (SQLAlchemy) и слоем валидации/сериализации (Pydantic). Вычисляемые поля должны быть изолированы и безопасны.

**Строгие требования:**
1. Вычисляемые (derived) поля в моделях реализуются **только** через декоратор `@property`.
2. Связи `relationship` обязательно настраиваются с явным `back_populates` и `lazy="selectin"` (для предотвращения проблемы N+1 запросов при загрузке списков).
3. Во всех Pydantic-схемах, предназначенных для ответа клиенту (Response), обязательно наличие: `model_config = ConfigDict(from_attributes=True)`.

**✅ ПРАВИЛЬНО:**
```python
from sqlalchemy.orm import Mapped, mapped_column, relationship
from pydantic import BaseModel, ConfigDict

class RoleModel(Base):
    __tablename__ = "roles"
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    name: Mapped[str]
    
    # ✅ Явный back_populates и lazy="selectin"
    permissions = relationship("PermissionModel", back_populates="role", lazy="selectin")

    # ✅ Вычисляемое поле через @property
    @property
    def permissions_count(self) -> int:
        return len(self.permissions)

class RoleResponseSchema(BaseModel):
    id: uuid.UUID
    name: str
    permissions_count: int  # ✅ Pydantic автоматически прочитает это из @property
    
    # ✅ Обязательная конфигурация для чтения из ORM-объекта
    model_config = ConfigDict(from_attributes=True)
```

**❌ НЕПРАВИЛЬНО:**
```python
class RoleModel(Base):
    # ❌ Отсутствует back_populates и lazy="selectin" (будет N+1 или ленивая загрузка в цикле)
    permissions = relationship("PermissionModel")

class RoleResponseSchema(BaseModel):
    id: uuid.UUID
    name: str
    # ❌ Отсутствует model_config = ConfigDict(from_attributes=True)
    # Pydantic не сможет прочитать @property permissions_count
```

---

## Правило №4: Orval-совместимость API
**Суть:** Гарантированная типобезопасность на фронтенде через строгую, единообразную структуру ответов от всех списковых эндпоинтов.

**Строгие требования:**
Все эндпоинты, возвращающие коллекции данных, **обязаны** оборачивать результат в универсальную обёртку `ApiResponse[PaginatedResponse[T]]`, где `T` — это конкретная `ResponseSchema`.

**✅ ПРАВИЛЬНО:**
```python
from app.core.schemas import ApiResponse, PaginatedResponse
from app.core.roles.schemas import RoleResponseSchema

@router.get(
    "/", 
    response_model=ApiResponse[PaginatedResponse[RoleResponseSchema]] # ✅ Строгая типизация
)
async def get_roles(
    db: DBSession,
    skip: int = 0,
    limit: int = 100,
):
    items, total = await crud_role.get_multi(db, skip=skip, limit=limit)
    
    # ✅ Возврат строго через обёртки
    return ApiResponse(
        success=True,
        message="Роли успешно получены",
        data=PaginatedResponse(
            items=[RoleResponseSchema.model_validate(item) for item in items],
            total=total,
            page=(skip // limit) + 1,
            size=limit,
        )
    )
```

**❌ НЕПРАВИЛЬНО:**
```python
# ❌ Возврат "голого" списка или кортежа, который сломает генерацию типов Orval
@router.get("/", response_model=list[RoleResponseSchema])
async def get_roles(...):
    return items, total 
```

---

## Правило №21: Именование схем (Pydantic)
**Суть:** Предсказуемость, автодополнение в IDE и мгновенное понимание назначения схемы по её имени.

**Строгие требования:**
Все Pydantic-схемы должны иметь строгие суффиксы в зависимости от их назначения:
- `...CreateSchema`: для создания (все обязательные поля без `id`).
- `...UpdateSchema`: для обновления (поля часто `Optional`, `id` обычно передаётся в URL, а не в теле).
- `...ResponseSchema`: для ответов API (включает `id`, вычисляемые `@property` и денормализованные поля, такие как `tenant_name`).

**✅ ПРАВИЛЬНО:**
```python
class TenantCreateSchema(BaseModel):
    name: str
    description: str | None = None

class TenantUpdateSchema(BaseModel):
    name: str | None = None
    description: str | None = None

class TenantResponseSchema(BaseModel):
    id: uuid.UUID
    name: str
    description: str | None
    is_active: bool
    model_config = ConfigDict(from_attributes=True)
```

---

## Правило №26: Multi-tenancy (Изоляция данных)
**Суть:** Жёсткая защита данных разных организаций (тенантов) на уровне SQL-запросов. Предотвращение утечек данных между клиентами.

**Строгие требования:**
1. В каждом методе CRUD (`get_multi`, `get`, `update`, `delete`) **обязательна** фильтрация по `tenant_id`.
2. Проверка: если `is_superadmin == False`, к SQL-запросу (`stmt`) добавляется `.where(Model.tenant_id == current_tenant_id)`.
3. Суперадмины (`is_superadmin == True`) видят все данные без фильтрации.
4. Фильтрация должна происходить **на уровне SQL** (через SQLAlchemy `where`), а не на уровне Python (не фильтровать список в памяти).

**✅ ПРАВИЛЬНО:**
```python
async def get_multi(
    self, db: AsyncSession, current_tenant_id: uuid.UUID, is_superadmin: bool, skip: int = 0, limit: int = 100
) -> tuple[list[RoleModel], int]:
    stmt = select(RoleModel)
    count_stmt = select(func.count()).select_from(RoleModel)

    # ✅ SQL-уровень: фильтрация только если не суперадмин
    if not is_superadmin and current_tenant_id:
        stmt = stmt.where(RoleModel.tenant_id == current_tenant_id)
        count_stmt = count_stmt.where(RoleModel.tenant_id == current_tenant_id)
    
    # ... выполнение запроса ...
```

**❌ НЕПРАВИЛЬНО:**
```python
async def get_multi(self, db: AsyncSession, current_tenant_id: uuid.UUID, is_superadmin: bool):
    stmt = select(RoleModel)
    result = await db.execute(stmt)
    items = result.scalars().all()
    
    # ❌ Фильтрация в памяти (Python-level): медленно и не масштабируется
    if not is_superadmin:
        items = [item for item in items if item.tenant_id == current_tenant_id]
```

---

## Правило №28: Схема БД и именованные ограничения
**Суть:** Явность при создании таблиц и избежание конфликтов имён при генерации или откате миграций.

**Строгие требования:**
1. В каждой модели SQLAlchemy в `__table_args__` должна быть явно указана схема: `{"schema": "public"}`.
2. Все `UniqueConstraint` (и другие ограничения) должны быть **именованными** (параметр `name="uq_..."`), чтобы облегчить чтение ошибок БД и управление миграциями.

**✅ ПРАВИЛЬНО:**
```python
from sqlalchemy import UniqueConstraint

class RoleModel(Base):
    __tablename__ = "roles"
    # ✅ Явное указание схемы и именованное ограничение уникальности
    __table_args__ = (
        UniqueConstraint("tenant_id", "name", name="uq_role_tenant_name"),
        {"schema": "public"}
    )
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
    tenant_id: Mapped[uuid.UUID]
    name: Mapped[str]
```

---

## Правило №30: M2M синхронизация и переиспользование моделей
**Суть:** Управление связями многие-ко-многим без "магии", которая ломает каскадные удаления или аудит. Избегание создания избыточных таблиц.

**Строгие требования:**
1. **Запрет на создание новых M2M-таблиц**, если в проекте уже есть подходящая полноценная модель (например, для полномочий ролей используется существующая `PermissionModel`, а не абстрактная связующая таблица `role_doctypes`).
2. Связи M2M синхронизируются в методах `create`/`update` либо через явные SQL-операции `insert` / `delete`, либо через ORM-механизмы с чётко определённым `cascade="all, delete-orphan"`.

**✅ ПРАВИЛЬНО:**
```python
class RoleModel(Base):
    __tablename__ = "roles"
    # ✅ Использование существующей модели PermissionModel с каскадным удалением
    permissions = relationship(
        "PermissionModel", 
        back_populates="role", 
        lazy="selectin", 
        cascade="all, delete-orphan"
    )
```

**❌ НЕПРАВИЛЬНО:**
```python
# ❌ Создание избыточной M2M таблицы, когда есть полноценная сущность Permission
role_doctypes = Table(
    "role_doctypes", Base.metadata,
    Column("role_id", ForeignKey("roles.id")),
    Column("doctype_id", ForeignKey("doctypes.id"))
)
```

---

## Правило №31: Приоритет CRUDBase
**Суть:** Единообразие слоя доступа к данным. Все CRUD-классы должны следовать единому контракту.

**Строгие требования:**
1. Все CRUD-классы **обязаны** наследоваться от базового `CRUDBase[Model, CreateSchema, UpdateSchema]`.
2. Переопределение методов (`get`, `create`, `update`, `delete`) допускается **только** при наличии специфичной бизнес-логики (например, проверка прав или M2M синхронизация).
3. **КАТЕГОРИЧЕСКИ ЗАПРЕЩЕНО** менять имена параметров переопределённых методов, если они совпадают с базовым классом. Стандартные имена: `obj_in`, `db_obj`, `is_superadmin`, `current_tenant_id`.

**✅ ПРАВИЛЬНО:**
```python
from app.core.crud.base import CRUDBase

class CRUDRole(CRUDBase[RoleModel, RoleCreateSchema, RoleUpdateSchema]):
    
    # ✅ Имена параметров соответствуют базовому классу
    async def update(
        self,
        db: AsyncSession,
        db_obj: RoleModel,
        obj_in: RoleUpdateSchema,
        current_tenant_id: uuid.UUID,
        is_superadmin: bool = False
    ) -> RoleModel:
        update_data = obj_in.model_dump(exclude_unset=True)
        for key, value in update_data.items():
            setattr(db_obj, key, value)
        await db.commit()
        await db.refresh(db_obj)
        return db_obj

crud_role = CRUDRole()
```

**❌ НЕПРАВИЛЬНО:**
```python
class CRUDRole: # ❌ Не наследуется от CRUDBase
    async def update_role(self, db, role_id, data): # ❌ Нестандартные имена параметров
        pass
```

---

## Правило №32: Аннотированные типы зависимостей
**Суть:** Чистота сигнатур эндпоинтов, совместимость со статическим анализом и единый стиль внедрения зависимостей.

**Строгие требования:**
1. Запрещено использовать вызов `Depends(...)` напрямую в значениях аргументов по умолчанию в сигнатуре функции роутера.
2. Вместо этого используются строгие алиасы типов, определённые в `dependencies.py`: `SuperAdminUser`, `CurrentUser`, `DBSession`.

**✅ ПРАВИЛЬНО:**
```python
from app.core.auth.dependencies import DBSession, CurrentUser

@router.get("/")
async def get_roles(
    db: DBSession,          # ✅ Строгий алиас типа
    session: CurrentUser,   # ✅ Строгий алиас типа
    skip: int = 0,
):
    is_superadmin = session.is_superadmin
    # ...
```

**❌ НЕПРАВИЛЬНО:**
```python
from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

@router.get("/")
async def get_roles(
    db: AsyncSession = Depends(get_db), # ❌ Запрещено использовать Depends в сигнатуре
    current_user = Depends(get_current_user), # ❌ Отсутствие строгой типизации
):
    pass
```

---

## Правило №33: Запрет присваивания в @property
**Суть:** Защита целостности вычисляемых полей и предотвращение ошибок ORM.

**Строгие требования:**
1. Поля, помеченные декоратором `@property` в моделях SQLAlchemy, являются **строго read-only**.
2. Прямое присваивание `item.field = value` для таких полей запрещено (это либо вызовет ошибку `AttributeError`, либо будет проигнорировано).
3. Pydantic автоматически считывает значения из `@property` при сериализации благодаря `model_config = ConfigDict(from_attributes=True)`.

**✅ ПРАВИЛЬНО:**
```python
class RoleModel(Base):
    @property
    def permissions_count(self) -> int:
        return len(self.permissions)

# В коде:
count = role.permissions_count # ✅ Чтение разрешено

# В Pydantic:
schema = RoleResponseSchema.model_validate(role) # ✅ Автоматически подхватит permissions_count
```

**❌ НЕПРАВИЛЬНО:**
```python
# ❌ Попытка записать значение в вычисляемое поле
role.permissions_count = 5 
```

---

## Правило №40: Требования к Backend для корректной работы блокировок редактирования документов

**Суть:** Любой тип документа, наследующий `DocumentLifecycleMixin`, обязан реализовывать **двухуровневую систему блокировок** — оптимистическую (поле `version`) и пессимистическую (поля `editing_by_user_id` + `editing_since`). Оба механизма должны быть согласованы между собой на уровне CRUD-методов и роутера. Нарушение любого из требований приводит либо к потере данных (перезапись чужих изменений), либо к невозможности редактирования (вечная блокировка), либо к ложному ощущению безопасности (пользователь редактирует, не зная, что документ занят).

Правило обязательно для всех модулей, реализующих контракт документов (ТЗ §3.3 + жизненный цикл). Эталонная реализация — модуль `notes`.

---

### Часть 1. Требования к модели (наследник `DocumentLifecycleMixin`)

#### 1.1. Обязательные поля

Миксин `DocumentLifecycleMixin` уже содержит все необходимые поля. Наследник **не должен** переопределять или дублировать их:

| Поле | Тип | Назначение |
|------|-----|------------|
| `version` | `Integer NOT NULL DEFAULT 1` | Оптимистическая блокировка |
| `editing_by_user_id` | `UUID NULL FK → users.id` | Пессимистическая блокировка: кто редактирует |
| `editing_since` | `DateTime(timezone=True) NULL` | Пессимистическая блокировка: когда начал |

#### 1.2. Обязательное вычисляемое поле `is_editing_locked`

Каждый наследник `DocumentLifecycleMixin` обязан реализовать `@property is_editing_locked` для сериализации в `ResponseSchema`. Это поле использует фронтенд для отображения иконки замка и принятия решения о вызове `/lock`.

✅ **ПРАВИЛЬНО:**
```python
from datetime import datetime, timedelta, timezone
from app.core.doctypes.document_base import EDITING_LOCK_TIMEOUT_MINUTES

class NotesModel(DocumentAccessMixin, DocumentLifecycleMixin, Base):
    # ... специфичные поля ...

    # ✅ Правило №33: @property только для чтения, без присваиваний
    @property
    def is_editing_locked(self) -> bool:
        """Активна ли пессимистическая блокировка с учётом таймаута."""
        if self.editing_by_user_id is None or self.editing_since is None:
            return False
        cutoff: datetime = datetime.now(timezone.utc) - timedelta(
            minutes=EDITING_LOCK_TIMEOUT_MINUTES
        )
        return self.editing_since > cutoff
```

❌ **НЕПРАВИЛЬНО:**
```python
# ❌ ОШИБКА 1: Нарушение Правила №33 — присваивание в @property
@is_editing_locked.setter
def is_editing_locked(self, value: bool) -> None:
    self._is_locked = value

# ❌ ОШИБКА 2: Учёт только одного поля, без таймаута
@property
def is_editing_locked(self) -> bool:
    return self.editing_by_user_id is not None
    # Если пользователь закрыл браузер без освобождения —
    # блокировка будет «вечной»

# ❌ ОШИБКА 3: Использование локального времени вместо UTC
cutoff = datetime.now() - timedelta(minutes=30)  # ❌ Наивный datetime
```

---

### Часть 2. Требования к схемам (Pydantic)

#### 2.1. `UpdateSchema` — обязательное поле `version`

Схема обновления **обязана** содержать поле `version` с ограничением `ge=1`. Это поле передаётся клиентом при каждом сохранении и используется для оптимистической блокировки.

✅ **ПРАВИЛЬНО:**
```python
class NoteUpdateSchema(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=255)
    content: str | None = None
    # ... другие поля ...

    # ✅ Обязательная ожидаемая версия для оптимистической блокировки
    version: int = Field(..., ge=1)
```

❌ **НЕПРАВИЛЬНО:**
```python
class NoteUpdateSchema(BaseModel):
    title: str | None = None
    # ❌ Поле version отсутствует — оптимистическая блокировка невозможна
    # Сервис сохранения не сможет проверить, актуальны ли данные клиента
```

#### 2.2. `ResponseSchema` — обязательные поля блокировки

Схема ответа **обязана** содержать поля для отображения состояния блокировки на фронтенде:

```python
class NoteResponseSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)  # ✅ Правило №1

    # ... основные поля ...

    # Поля пессимистической блокировки
    editing_by_user_id: uuid.UUID | None = None
    editing_since: datetime | None = None
    is_editing_locked: bool = False  # ✅ Вычисляемое поле из @property

    # Поле оптимистической блокировки
    version: int
```

---

### Часть 3. Требования к CRUD: `acquire_editing_lock`

#### 3.1. Атомарность захвата

Захват блокировки **обязан** выполняться атомарно через `UPDATE ... WHERE ... RETURNING`. Запрещено разделять проверку и установку на два отдельных запроса (это создаёт гонку между двумя пользователями).

#### 3.2. Условия захвата — строго два случая

Блокировка может быть захвачена **только** в двух случаях:
1. Документ свободен: `editing_by_user_id IS NULL`
2. Блокировка истекла: `editing_since < cutoff`

✅ **ПРАВИЛЬНО:**
```python
async def acquire_editing_lock(
    self,
    db: AsyncSession,
    *,
    note_id: uuid.UUID,
    tenant_id: uuid.UUID,
    user_id: uuid.UUID,
    is_superadmin: bool = False,
) -> NotesModel:
    """Атомарный захват блокировки с учётом таймаута."""
    model = self.model

    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(minutes=EDITING_LOCK_TIMEOUT_MINUTES_LOCAL)

    # ✅ РОВНО ДВА условия для захвата:
    # 1. Документ свободен (никто не редактирует)
    # 2. Блокировка истекла (редактирование длилось > 30 минут)
    conditions: list[ColumnElement[bool]] = [
        model.id == note_id,
        model.deleted_at.is_(None),
        or_(
            model.editing_by_user_id.is_(None),   # ✅ свободно
            model.editing_since < cutoff,          # ✅ истекло
        ),
    ]

    if not is_superadmin:
        conditions.append(model.tenant_id == tenant_id)

    stmt = (
        update(model)
        .where(*conditions)
        .values(editing_by_user_id=user_id, editing_since=now)
        .returning(model.id)
    )

    locked_id = (await db.execute(stmt)).scalar_one_or_none()

    if locked_id is None:
        note = await self.get_for_user(
            db, note_id=note_id, tenant_id=tenant_id,
            is_superadmin=is_superadmin,
        )
        if note is None:
            raise NoteNotFoundError("Заметка не найдена")
        raise NoteEditingLockedError("Документ уже редактируется")

    note = await self.get_for_user(
        db, note_id=note_id, tenant_id=tenant_id,
        is_superadmin=is_superadmin,
    )
    if note is None:
        raise NoteNotFoundError("Заметка не найдена")

    await db.flush()
    await db.refresh(note)
    return note
```

❌ **НЕПРАВИЛЬНО:**
```python
# ❌ ОШИБКА 1: Избыточные условия в or_(), позволяющие перезахват
conditions = [
    model.id == note_id,
    model.deleted_at.is_(None),
    or_(
        model.editing_by_user_id.is_(None),
        model.editing_by_user_id == user_id,     # ❌ Позволяет «перезахватить» свою же блокировку
        model.editing_since.is_(None),           # ❌ АНОМАЛИЯ: если editing_by установлен, а since NULL
        model.editing_since < cutoff,
    ),
]
# Условие `editing_since.is_(None)` разрешает захват, если по какой-то причине
# блокировка установлена, но время не записано. Это состояние не должно возникать,
# но если возникнет — блокировка будет молча перезахвачена другим пользователем.

# ❌ ОШИБКА 2: Разделение проверки и установки на два запроса (гонка)
note = await self.get_for_user(db, note_id=note_id, ...)
if note.editing_by_user_id is not None:
    raise NoteEditingLockedError("Занято")
# ← Между этой проверкой и следующим UPDATE другой пользователь
# может успеть захватить блокировку
note.editing_by_user_id = user_id
note.editing_since = datetime.now(timezone.utc)
await db.flush()

# ❌ ОШИБКА 3: Использование локального времени
now = datetime.now()  # ❌ Наивный datetime без timezone
cutoff = now - timedelta(minutes=30)
```

---

### Часть 4. Требования к CRUD: `release_editing_lock`

#### 4.1. Проверка владельца блокировки

Освобождение блокировки разрешено **только** владельцу блокировки или суперадмину. Попытка освободить чужую блокировку должна возвращать `423`.

✅ **ПРАВИЛЬНО:**
```python
async def release_editing_lock(
    self,
    db: AsyncSession,
    *,
    note_id: uuid.UUID,
    tenant_id: uuid.UUID,
    user_id: uuid.UUID,
    is_superadmin: bool = False,
) -> NotesModel:
    """Освобождение блокировки владельцем или суперадмином."""
    note = await self.get_for_user(
        db, note_id=note_id, tenant_id=tenant_id,
        is_superadmin=is_superadmin,
    )

    if note is None:
        raise NoteNotFoundError("Заметка не найдена")

    # ✅ Проверка: освободить может только владелец или суперадмин
    if (
        not is_superadmin
        and note.editing_by_user_id is not None
        and note.editing_by_user_id != user_id
    ):
        raise NoteEditingLockedError("Блокировка принадлежит другому пользователю")

    note.editing_by_user_id = None
    note.editing_since = None

    await db.flush()
    await db.refresh(note)
    return note
```

❌ **НЕПРАВИЛЬНО:**
```python
# ❌ Любой пользователь может освободить любую блокировку
note.editing_by_user_id = None
note.editing_since = None
await db.flush()
# Пользователь B может освободить блокировку пользователя A
# и начать редактировать документ, пока A работает с модалкой
```

---

### Часть 5. Требования к CRUD: `save_with_version`

#### 5.1. Двойная проверка блокировок

Метод сохранения **обязан** проверять **обе** блокировки:
1. **Пессимистическую** — если документ заблокирован другим пользователем → `423`
2. **Оптимистическую** — если `version` не совпал → `409`

Порядок проверок критичен: сначала пессимистическая (быстрый отказ), затем оптимистическая (атомарный `UPDATE`).

#### 5.2. Жёсткая проверка пессимистической блокировки

Проверка блокировки в `save_with_version` должна быть **жёсткой**: если `editing_by_user_id` установлен и принадлежит другому пользователю, блокировка считается активной **по умолчанию**. Таймаут (`editing_since <= cutoff`) снимает блокировку только как исключение.

✅ **ПРАВИЛЬНО:**
```python
async def save_with_version(
    self,
    db: AsyncSession,
    *,
    note_id: uuid.UUID,
    obj_in: NoteUpdateSchema,
    tenant_id: uuid.UUID,
    user_id: uuid.UUID,
    is_superadmin: bool = False,
) -> NotesModel:
    model = self.model

    note = await self.get_for_user(
        db, note_id=note_id, tenant_id=tenant_id,
        is_superadmin=is_superadmin,
    )

    if note is None:
        raise NoteNotFoundError("Заметка не найдена")

    # ✅ ШАГ 1: ЖЁСТКАЯ проверка пессимистической блокировки
    # Если блокировка установлена и принадлежит другому пользователю,
    # она считается активной, пока не доказано обратное (истечение таймаута)
    if (
        note.editing_by_user_id is not None
        and note.editing_by_user_id != user_id
        and not is_superadmin
    ):
        now = datetime.now(timezone.utc)
        cutoff = now - timedelta(minutes=EDITING_LOCK_TIMEOUT_MINUTES_LOCAL)
        # Блокировка активна если:
        # - editing_since не установлен (аномалия, считаем активной)
        # - ИЛИ блокировка не истекла
        if note.editing_since is None or note.editing_since > cutoff:
            raise NoteEditingLockedError(
                "Документ заблокирован другим пользователем для редактирования"
            )

    # ✅ ШАГ 2: Атомарный UPDATE с оптимистической блокировкой
    values: dict[str, Any] = obj_in.model_dump(
        exclude_unset=True, exclude={"version"}
    )
    values["version"] = model.version + 1
    values["updated_at"] = func.now()
    values["updated_by_user_id"] = user_id
    # После сохранения блокировка освобождается
    values["editing_by_user_id"] = None
    values["editing_since"] = None

    conditions: list[ColumnElement[bool]] = [
        model.id == note_id,
        model.version == obj_in.version,  # ✅ Оптимистическая блокировка
        model.deleted_at.is_(None),
    ]

    if not is_superadmin:
        conditions.append(model.tenant_id == tenant_id)

    stmt = (
        update(model)
        .where(*conditions)
        .values(**values)
        .returning(model.id)
    )

    updated_id = (await db.execute(stmt)).scalar_one_or_none()

    if updated_id is None:
        raise NoteVersionConflictError(
            "Документ изменён другим пользователем. Обновите данные."
        )

    await db.flush()
    await db.refresh(note)
    return note
```

❌ **НЕПРАВИЛЬНО:**
```python
# ❌ ОШИБКА 1: Отсутствует проверка пессимистической блокировки
async def save_with_version(self, db, *, note_id, obj_in, ...):
    # Сразу переходим к UPDATE, не проверяя editing_by_user_id
    stmt = update(model).where(
        model.id == note_id,
        model.version == obj_in.version,
    ).values(**values)
    # Пользователь B может сохранить изменения, даже если документ
    # заблокирован пользователем A

# ❌ ОШИБКА 2: Мягкая проверка блокировки (все условия должны быть истинны)
if (
    note.editing_by_user_id is not None
    and note.editing_by_user_id != user_id
    and note.editing_since is not None    # ❌ Если editing_since NULL — проверка пропущена
    and note.editing_since > cutoff
):
    raise NoteEditingLockedError(...)
# Если по какой-то причине editing_since оказался NULL при установленном
# editing_by_user_id, блокировка будет проигнорирована

# ❌ ОШИБКА 3: Блокировка не освобождается после сохранения
values["version"] = model.version + 1
values["updated_by_user_id"] = user_id
# ❌ editing_by_user_id и editing_since остаются заполненными
# → после сохранения документ всё ещё «заблокирован»
# → следующий пользователь не сможет его открыть
```

---

### Часть 6. Требования к CRUD: `mark_deleted`

#### 6.1. Проверка блокировки перед удалением

Удаление заблокированного документа другим пользователем **запрещено**. Проверка идентична проверке в `save_with_version`.

✅ **ПРАВИЛЬНО:**
```python
async def mark_deleted(
    self,
    db: AsyncSession,
    *,
    note_id: uuid.UUID,
    tenant_id: uuid.UUID,
    user_id: uuid.UUID,
    is_superadmin: bool = False,
) -> NotesModel:
    note = await self.get_for_user(
        db, note_id=note_id, tenant_id=tenant_id,
        is_superadmin=is_superadmin,
    )

    if note is None:
        raise NoteNotFoundError("Заметка не найдена")

    # ✅ Проверка пессимистической блокировки перед удалением
    if (
        note.editing_by_user_id is not None
        and note.editing_by_user_id != user_id
        and not is_superadmin
    ):
        now = datetime.now(timezone.utc)
        cutoff = now - timedelta(minutes=EDITING_LOCK_TIMEOUT_MINUTES_LOCAL)
        if note.editing_since is None or note.editing_since > cutoff:
            raise NoteEditingLockedError(
                "Документ заблокирован другим пользователем и не может быть удалён"
            )

    note.deleted_at = datetime.now(timezone.utc)
    note.deleted_by_user_id = user_id
    note.updated_by_user_id = user_id
    note.editing_by_user_id = None
    note.editing_since = None
    note.version = note.version + 1

    await db.flush()
    await db.refresh(note)
    return note
```

---

### Часть 7. Требования к роутеру

#### 7.1. Обязательные эндпоинты

Для каждого типа документа с блокировками должны быть реализованы **6 эндпоинтов**:

| Метод | Путь | Назначение | Коды ошибок |
|-------|------|------------|-------------|
| `GET` | `/{doctype}/` | Список документов | — |
| `POST` | `/{doctype}/` | Создание документа | 400 |
| `GET` | `/{doctype}/{id}` | Один документ | 404 |
| `PUT` | `/{doctype}/{id}` | Сохранение с блокировкой | 404, 409, 423, 400 |
| `DELETE` | `/{doctype}/{id}` | Мягкое удаление | 404, 423 |
| `POST` | `/{doctype}/{id}/lock` | Захват блокировки | 404, 423 |
| `DELETE` | `/{doctype}/{id}/lock` | Освобождение блокировки | 404, 423 |

#### 7.2. Обработка исключений

Каждый эндпоинт **обязан** обрабатывать специфичные исключения модуля и преобразовывать их в корректные HTTP-статусы:

✅ **ПРАВИЛЬНО:**
```python
@router.put("/{note_id}", response_model=ApiResponse[NoteResponseSchema])
async def update_note(
    note_id: uuid.UUID,
    obj_in: NoteUpdateSchema,
    current_session: CurrentUser,
    db: DBSession,
) -> ApiResponse[NoteResponseSchema]:
    """Сохранение с проверкой версии (409) и блокировки (423)."""
    try:
        note = await crud_note.save_with_version(
            db,
            note_id=note_id,
            obj_in=obj_in,
            tenant_id=current_session.tenant_id,
            user_id=current_session.id,
            is_superadmin=current_session.is_superadmin,
        )
    except NoteNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except NoteVersionConflictError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except NoteEditingLockedError as exc:
        raise HTTPException(status_code=423, detail=str(exc)) from exc
    except SectionNotInTenantError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    await db.commit()
    await db.refresh(note)

    return ApiResponse(
        success=True,
        message="Заметка сохранена",
        data=NoteResponseSchema.model_validate(note),
    )
```

❌ **НЕПРАВИЛЬНО:**
```python
# ❌ ОШИБКА: Отсутствие обработки NoteEditingLockedError
try:
    note = await crud_note.save_with_version(...)
except NoteNotFoundError as exc:
    raise HTTPException(status_code=404, detail=str(exc)) from exc
except NoteVersionConflictError as exc:
    raise HTTPException(status_code=409, detail=str(exc)) from exc
# ❌ NoteEditingLockedError не обработан → 500 вместо 423
# Фронтенд не сможет отличить «документ занят» от «сервер упал»
```

#### 7.3. Специфичные исключения модуля

Каждый документный модуль обязан определить набор исключений в отдельном файле `exceptions.py`:

```python
class NoteNotFoundError(Exception):
    """Документ не найден или недоступен в текущем тенанте."""

class NoteVersionConflictError(Exception):
    """Ожидаемая версия не совпадает с версией в БД (409)."""

class NoteEditingLockedError(Exception):
    """Документ редактируется другим пользователем (423)."""

class SectionNotInTenantError(Exception):
    """Раздел не существует или не принадлежит организации (400)."""
```

---

### Часть 8. Требования к транзакциям

#### 8.1. Паттерн `flush` в CRUD, `commit` в роутере

В соответствии с правилами проекта (Бэкенд №31, ТЗ §12.1.4):
- **В CRUD** используется только `await db.flush()` — фиксирует изменения в рамках текущей транзакции, но не коммитит.
- **В роутере** после успешного вызова CRUD-метода выполняется `await db.commit()` — единый коммит на весь запрос.

Это гарантирует, что захват блокировки и последующее сохранение/удаление выполняются в одной транзакции, и при любой ошибке всё откатывается.

✅ **ПРАВИЛЬНО:**
```python
# В CRUD:
async def acquire_editing_lock(self, db, ...):
    # ...
    await db.flush()      # ✅ flush в CRUD
    await db.refresh(note)
    return note

# В роутере:
@router.post("/{note_id}/lock", ...)
async def acquire_note_lock(note_id, current_session, db):
    note = await crud_note.acquire_editing_lock(db, ...)
    await db.commit()     # ✅ commit в роутере
    await db.refresh(note)
    return ApiResponse(...)
```

❌ **НЕПРАВИЛЬНО:**
```python
# ❌ commit в CRUD — нарушает единую транзакцию
async def acquire_editing_lock(self, db, ...):
    # ...
    await db.commit()     # ❌ Если роутер после этого упадёт —
    await db.refresh(note) # блокировка уже закоммичена, а ответ не отправлен
    return note
```

---

### Часть 9. Чек-лист применения

Перед коммитом документного модуля проверьте:

**Модель:**
- [ ] Наследует `DocumentAccessMixin` и `DocumentLifecycleMixin`
- [ ] Реализован `@property is_editing_locked` с учётом таймаута
- [ ] `is_editing_locked` использует `datetime.now(timezone.utc)`

**Схемы:**
- [ ] `UpdateSchema` содержит `version: int = Field(..., ge=1)`
- [ ] `ResponseSchema` содержит `editing_by_user_id`, `editing_since`, `is_editing_locked`, `version`
- [ ] `ResponseSchema` имеет `model_config = ConfigDict(from_attributes=True)`

**CRUD — `acquire_editing_lock`:**
- [ ] Захват выполняется атомарно через `UPDATE ... WHERE ... RETURNING`
- [ ] В `or_()` ровно два условия: `editing_by_user_id IS NULL` и `editing_since < cutoff`
- [ ] Нет избыточных условий (`== user_id`, `IS NULL` для `editing_since`)
- [ ] При неудачном захвате выбрасывается `NoteEditingLockedError`
- [ ] Используется `datetime.now(timezone.utc)`

**CRUD — `release_editing_lock`:**
- [ ] Проверка владельца блокировки перед освобождением
- [ ] Суперадмин может освободить чужую блокировку
- [ ] При попытке освободить чужую блокировку — `NoteEditingLockedError`

**CRUD — `save_with_version`:**
- [ ] Проверка пессимистической блокировки **до** атомарного `UPDATE`
- [ ] Проверка жёсткая: `editing_since is None` считается активной блокировкой
- [ ] Атомарный `UPDATE` с условием `version == obj_in.version`
- [ ] При 0 затронутых строк — `NoteVersionConflictError` (409)
- [ ] После сохранения блокировка сбрасывается (`editing_by_user_id = None`)

**CRUD — `mark_deleted`:**
- [ ] Проверка пессимистической блокировки **до** удаления
- [ ] При заблокированном документе — `NoteEditingLockedError` (423)
- [ ] При удалении блокировка сбрасывается

**Роутер:**
- [ ] Реализованы эндпоинты `POST /{id}/lock` и `DELETE /{id}/lock`
- [ ] `PUT /{id}` обрабатывает 404, 409, 423, 400
- [ ] `DELETE /{id}` обрабатывает 404, 423
- [ ] `commit` выполняется в роутере, а не в CRUD

**Исключения:**
- [ ] Файл `exceptions.py` содержит все специфичные исключения модуля
- [ ] Каждое исключение имеет docstring с описанием и HTTP-кодом

---

### Обоснование

#### Почему две блокировки, а не одна?

| Сценарий | Только оптимистическая | Только пессимистическая | Обе |
|----------|----------------------|------------------------|-----|
| Пользователь узнаёт о конфликте | При сохранении (409) | При открытии (423 → readOnly) | При открытии |
| Потеря работы | 10 минут редактирования впустую | Нет | Нет |
| Защита от прямого API-вызова | ✅ Есть (409) | ❌ Нет | ✅ Есть (423 + 409) |
| Защита от «забытых» вкладок | Не нужна | ✅ Таймаут 30 мин | ✅ Таймаут 30 мин |
| Защита от гонок при захвате | Не нужна | ✅ Атомарный `UPDATE` | ✅ Атомарный `UPDATE` |

Оптимистическая блокировка — **последняя линия обороны** на уровне данных. Пессимистическая блокировка — **первая линия обороны** на уровне UX. Обе необходимы, потому что ни одна из них не покрывает все сценарии.

#### Почему жёсткая проверка, а не мягкая?

Мягкая проверка (все условия через `AND`) допускает ситуацию, когда блокировка установлена (`editing_by_user_id` заполнен), но по какой-то причине `editing_since` оказался `NULL`. В этом случае мягкая проверка пропустит сохранение, и пользователь перезапишет чужие изменения.

Жёсткая проверка считает блокировку активной **по умолчанию**, если `editing_by_user_id` установлен и принадлежит другому пользователю. Таймаут снимает блокировку только как исключение. Это соответствует принципу ТЗ §2.2: «При отсутствии любых из необходимых настроек — доступа нет. Ошибка конфигурации приводит к отсутствию доступа, а не к его появлению».

#### Связь с другими правилами

| Правило | Связь |
|---------|-------|
| Бэкенд №1 | `@property` для `is_editing_locked`, `lazy="selectin"` для связей |
| Бэкенд №21 | Именование схем `Create/Update/Response` |
| Бэкенд №26 | Мультиарендность: фильтрация `tenant_id` в каждом запросе |
| Бэкенд №31 | Наследование от `CRUDBase`, `flush` в CRUD, `commit` в роутере |
| Бэкенд №33 | Запрет присваивания в `@property` |
| ТЗ §3.3 | Контракт атрибутов доступа |
| ТЗ §12.2 | Аудит операций с данными (`updated_by_user_id`, `deleted_by_user_id`) |
| Фронтенд №39 | Паттерн «название-ссылка» + режим `readOnly` при 423 |

---

Это правило является обязательным для всех документных модулей проекта. Любое отклонение (отсутствие проверки блокировки в `save_with_version`, мягкая проверка, отсутствие таймаута в `is_editing_locked`) будет считаться критическим нарушением архитектуры и подлежит немедленному исправлению.

---

## Правило №42: Денормализация связанных сущностей для отображения в интерфейсе

**Суть:** Если поле в форме или таблице отображает связанную сущность через `ReferenceSelect` (Правило №27) или в виде текстового значения (например, колонка «Раздел» в списке), бэкенд **обязан** возвращать денормализованное имя связанной сущности в `ResponseSchema`. Это имя заполняется через `@property` в модели, который читает связанный объект, загруженный через `relationship` с `lazy="selectin"`.

Без этого поля фронтенд не сможет отобразить выбранное значение: в списке будет прочерк «—», а в модалке редактирования — пустое поле или placeholder, хотя в БД значение (`section_id`, `tenant_id`, `author_id`) заполнено.

**Область применения:** все модули, использующие `ReferenceSelect` или отображающие связанные сущности в списках. Правило обязательно для документных модулей (`notes` и будущие типы документов) и справочников со связями.

---

### Строгие требования

#### 1. Модель (наследник `Base` и/или миксинов)

1.1. Для каждой связанной сущности, отображаемой в интерфейсе, объявить `relationship` с `lazy="selectin"` (Правило №1).

1.2. Связи **обязательно** типизируются через `Mapped["ModelName"]` с использованием строковых имён и блока `TYPE_CHECKING` для импортов (защита от циклических импортов).

1.3. Если внешний ключ определён в миксине (например, `DocumentAccessMixin.author_id`), в `relationship` используется **строковая форма** `foreign_keys="NotesModel.author_id"`. Прямая ссылка `foreign_keys=[DocumentAccessMixin.author_id]` вызывает `NoForeignKeysError`.

1.4. Реализовать `@property` для получения имени связанной сущности. Имя свойства формируется по схеме `{связь}_name` (например, `section_name`, `tenant_name`, `author_name`).

1.5. `@property` обязан возвращать `str | None` и безопасно обрабатывать отсутствие связи: `return self.section.name if self.section else None`.

#### 2. ResponseSchema (Pydantic)

2.1. Объявить поле `{связь}_name: str | None = None` для каждой денормализованной связи.

2.2. Наличие `model_config = ConfigDict(from_attributes=True)` обязательно (Правило №1) — именно оно позволяет Pydantic читать значения из `@property`.

2.3. Поле `..._name` должно быть объявлено **явно**. Если поле не объявлено в схеме, оно не попадёт в ответ API, даже если `@property` существует в модели.

#### 3. Фронтенд

3.1. В `ReferenceSelect` используется проп `selectedLabel={initialData?.section_name ?? "Выберите..."}` (Правило №27).

3.2. В списках значение выводится напрямую: `{item.section_name ?? "—"}`.

3.3. Если тип из Orval не содержит поля `..._name` (поле добавлено в схему, но Orval ещё не перегенерирован), допускается временное приведение типа `(item as NoteResponseSchema & { section_name?: string })`. После `npm run generate:api` приведение убирается.

---

### ✅ ПРАВИЛЬНО

#### Модель

```python
import uuid
from datetime import datetime, timedelta, timezone
from typing import TYPE_CHECKING

from sqlalchemy import Index, String, Text, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.core.doctypes.document_base import (
    EDITING_LOCK_TIMEOUT_MINUTES,
    DocumentAccessMixin,
    DocumentLifecycleMixin,
)

# ✅ TYPE_CHECKING для избежания циклических импортов
if TYPE_CHECKING:
    from app.core.sections.models import SectionModel
    from app.core.users.models import UserModel


class NotesModel(DocumentAccessMixin, DocumentLifecycleMixin, Base):
    __tablename__ = "notes"
    __table_args__ = (
        Index("ix_notes_tenant_status", "tenant_id", "doc_status"),
        {"schema": "public"},
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        server_default=text("uuid_generate_v4()"),
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    content: Mapped[str | None] = mapped_column(Text, nullable=True)

    # ✅ Явная типизация связей через Mapped[...] + строковая форма
    # foreign_keys (внешний ключ определён в миксине)
    section: Mapped["SectionModel"] = relationship(
        "SectionModel",
        foreign_keys="NotesModel.section_id",
        lazy="selectin",
    )
    author: Mapped["UserModel"] = relationship(
        "UserModel",
        foreign_keys="NotesModel.author_id",
        lazy="selectin",
    )

    # ✅ Правило №42: @property для денормализации
    @property
    def section_name(self) -> str | None:
        """Название раздела для ReferenceSelect и списков."""
        return self.section.name if self.section else None

    @property
    def author_name(self) -> str | None:
        """Имя автора для отображения."""
        return self.author.name if self.author else None

    # ... другие @property ...
```

#### ResponseSchema

```python
class NoteResponseSchema(BaseModel):
    # ✅ Правило №1: чтение из ORM-атрибутов, включая @property
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    content: str | None = None

    # Контракт доступа (§3.3)
    tenant_id: uuid.UUID
    section_id: uuid.UUID
    author_id: uuid.UUID
    or_tags: list[str] | None = None
    and_tags: list[str] | None = None

    # ✅ Правило №42: денормализованные имена связанных сущностей
    section_name: str | None = None
    author_name: str | None = None

    # ... остальные поля ...
```

#### Фронтенд — список

```tsx
<TableCell style={{ width: widths.section_name }} className="py-1 align-top overflow-hidden">
  <div className="truncate">{item.section_name ?? "—"}</div>
</TableCell>
```

#### Фронтенд — форма (Правило №27)

```tsx
<Controller
  name="section_id"
  control={control}
  render={({ field }) => (
    <ReferenceSelect
      fetchFn={async (params) => {
        const response = await getSectionsSectionsGet(params);
        const items = (response?.data?.items ?? []).map((item) => ({
          id: item.id,
          name: item.name,
        }));
        return { items, total: response?.data?.total ?? 0 };
      }}
      queryKey={["sections", "active"]}
      value={field.value}
      onValueChange={field.onChange}
      placeholder="Выберите раздел..."
      // ✅ Правило №42: денормализованное имя из ResponseSchema
      selectedLabel={initialData?.section_name ?? "Выберите раздел..."}
      heading="Разделы"
      limit={50}
    />
  )}
/>
```

---

### ❌ НЕПРАВИЛЬНО

```python
# ❌ ОШИБКА 1: Нет @property для денормализации
class NotesModel(DocumentAccessMixin, DocumentLifecycleMixin, Base):
    section = relationship("SectionModel", lazy="selectin")
    # Нет section_name → в ResponseSchema нечего сериализовать
```

```python
# ❌ ОШИБКА 2: @property есть, но поле не объявлено в ResponseSchema
class NotesModel(...):
    @property
    def section_name(self) -> str | None:
        return self.section.name if self.section else None

class NoteResponseSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    section_id: uuid.UUID
    # ❌ Нет section_name → поле не попадёт в ответ, фронтенд покажет «—»
```

```python
# ❌ ОШИБКА 3: Отсутствие model_config — @property не читается
class NoteResponseSchema(BaseModel):
    # ❌ Нет ConfigDict(from_attributes=True)
    id: uuid.UUID
    section_name: str | None = None
```

```python
# ❌ ОШИБКА 4: Прямая ссылка на колонку миксина в foreign_keys
section: Mapped["SectionModel"] = relationship(
    "SectionModel",
    foreign_keys=[DocumentAccessMixin.section_id],  # ❌ NoForeignKeysError
    lazy="selectin",
)
# SQLAlchemy не может разрешить колонку миксина в контексте таблицы
# до завершения определения класса
```

```python
# ❌ ОШИБКА 5: Импорт моделей на верхнем уровне → циклический импорт
from app.core.sections.models import SectionModel  # ❌ Возможный цикл
from app.core.users.models import UserModel         # ❌ Возможный цикл
```

```python
# ❌ ОШИБКА 6: Связь без явной типизации
section = relationship("SectionModel", lazy="selectin")  # ❌ Type is unknown
```

```tsx
// ❌ ОШИБКА 7: Отсутствие selectedLabel
<ReferenceSelect
  fetchFn={...}
  value={field.value}
  onValueChange={field.onChange}
  // ❌ Нет selectedLabel → при редактировании поле пустое
/>
```

```tsx
// ❌ ОШИБКА 8: Отладка через prefetchQuery / setQueryData
useEffect(() => {
  queryClient.prefetchQuery({ queryKey: ["sections"], ... });
}, []);
// ❌ Запрещено Правилом №27. Правильное решение — денормализация на бэкенде
```

---

### Диагностика: если связанное поле не отображается

При симптоме «в БД значение есть, а в интерфейсе прочерк или пустое поле» проверьте по порядку:

| Шаг | Что проверить | Где |
|-----|---------------|-----|
| 1 | Объявлена ли связь `relationship` в модели с `lazy="selectin"` | `models.py` |
| 2 | Есть ли `@property {связь}_name` в модели | `models.py` |
| 3 | Объявлено ли поле `{связь}_name` в `ResponseSchema` | `schemas.py` |
| 4 | Есть ли `model_config = ConfigDict(from_attributes=True)` | `schemas.py` |
| 5 | Возвращает ли API поле `{связь}_name` (проверить в `/docs` или сетевых запросах) | Браузер |
| 6 | Перегенерирован ли Orval-клиент (`npm run generate:api`) | `frontend/` |
| 7 | Используется ли `selectedLabel` в `ReferenceSelect` | `EditXxxModal.tsx` |

Если поле отсутствует в ответе API на шаге 5 — проблема на шагах 1–4. Если поле есть в ответе, но отсутствует в типах TypeScript — проблема на шаге 6.

---

### Обоснование

#### Почему денормализация через `@property`, а не отдельный запрос на фронтенде?

| Аспект | Денормализация через `@property` | Отдельный запрос на фронтенде |
|--------|----------------------------------|-------------------------------|
| Производительность | 1 запрос (`lazy="selectin"` подтягивает связи одним `IN (...)`) | N+1 запросов для каждой записи списка |
| Сложность | 3 строки кода (`relationship` + `@property` + поле в схеме) | `useEffect`, `prefetchQuery`, управление кэшем |
| Надёжность | Гарантирована: поле приходит в каждом ответе | Зависит от кэша, состояния загрузки, асинхронных разрывов (Правило №38) |
| Совместимость с Правилом №27 | ✅ Полная | ❌ Правило №27 запрещает `prefetchQuery` для этой задачи |

#### Почему строковая форма `foreign_keys`?

Когда внешний ключ определён в миксине, класс модели ещё не завершил формирование на момент объявления `relationship`. Прямая ссылка `foreign_keys=[DocumentAccessMixin.author_id]` не позволяет SQLAlchemy разрешить колонку в контексте дочерней таблицы и приводит к `NoForeignKeysError`. Строковая форма `"NotesModel.author_id"` разрешается на этапе `configure_mappers()`, который выполняется после регистрации всех моделей.

#### Почему `TYPE_CHECKING`?

Модели могут ссылаться друг на друга (например, `UserModel` ↔ `NotesModel`). Блок `if TYPE_CHECKING:` выполняется только статическими анализаторами (Pyright, mypy), но не в runtime, что исключает циклические импорты и сохраняет строгую типизацию.

---

### Чек-лист применения

Перед коммитом модуля со связями проверьте:

**Модель:**
- [ ] Для каждой отображаемой связи объявлен `relationship` с `lazy="selectin"`
- [ ] Связи типизированы через `Mapped["ModelName"]`
- [ ] Импорты связанных моделей внутри `if TYPE_CHECKING:`
- [ ] Для внешних ключей из миксинов использована строковая форма `foreign_keys="ModelName.column"`
- [ ] Реализован `@property {связь}_name` с безопасной проверкой `if self.{связь} else None`

**Схема:**
- [ ] В `ResponseSchema` объявлено поле `{связь}_name: str | None = None`
- [ ] Присутствует `model_config = ConfigDict(from_attributes=True)`

**Фронтенд:**
- [ ] В списках выводится `item.{связь}_name ?? "—"`
- [ ] В `ReferenceSelect` указан `selectedLabel={initialData?.{связь}_name ?? "Выберите..."}`
- [ ] После изменения схем выполнен `npm run generate:api`

---

### Связь с другими правилами

| Правило | Связь |
|---------|-------|
| Бэкенд №1 | `lazy="selectin"` для связей, `@property` для вычисляемых полей, `ConfigDict(from_attributes=True)` |
| Бэкенд №33 | `@property` только для чтения, без присваиваний |
| Бэкенд №21 | Суффикс `..._name` согласуется с именованием полей в `ResponseSchema` |
| Фронтенд №27 | `selectedLabel` использует денормализованное поле из `ResponseSchema` |
| Фронтенд №38 | Денормализация исключает асинхронные разрывы при отображении связанных данных |
| ТЗ §3.3 | Контракт атрибутов доступа (связи `tenant`, `section`, `author`) |

---

Это правило обязательно для всех модулей со связями. Любое отклонение (отсутствие поля в `ResponseSchema`, использование `prefetchQuery` для отображения имени, прямая ссылка на колонку миксина в `foreign_keys`) будет считаться нарушением архитектуры и подлежит исправлению при код-ревью.

**Рекомендация:** сохраните правило под номером **№42** в `backend_rules` (так как основная часть требований относится к бэкенду), со ссылкой на Правило №27 фронтенда.


## Правило №43: `tenant_id` Permission всегда берётся из связанной роли

**Суть:** Поле `tenant_id` у `PermissionModel` **всегда** устанавливается из `role.tenant_id`, а не из `current_tenant_id` сессии пользователя. Это гарантирует, что permission всегда принадлежит той же организации, что и его роль, независимо от того, кто выполняет операцию (суперадмин или админ организации).

**Область применения:** все операции создания и обновления Permission — через CRUD-методы и через `role_service.save_role`.

---

### Строгие требования

#### 1. В `permissions/crud.py` метод `create_permission`

```python
async def create_permission(self, db, obj_in, current_tenant_id, is_superadmin=False):
    # ✅ ШАГ 1: Загружаем роль для получения её tenant_id
    role = await db.execute(select(RoleModel).where(RoleModel.id == obj_in.role_id))
    role = role.scalar_one_or_none()
    
    # ✅ ШАГ 2: Проверка прав доступа к роли (не к permission!)
    if not is_superadmin and role.tenant_id != current_tenant_id:
        raise HTTPException(status_code=403, detail="Нет доступа к роли другой организации")
    
    # ✅ ШАГ 3: tenant_id берётся ИЗ РОЛИ, а не из current_tenant_id
    target_tenant_id: uuid.UUID = role.tenant_id
    
    # ✅ ШАГ 4: Исключаем tenant_id из входящих данных, чтобы не было конфликта
    data_dict = obj_in.model_dump(exclude={"tenant_id"})
    db_obj = PermissionModel(**data_dict, tenant_id=target_tenant_id)
    
    db.add(db_obj)
    await db.flush()
    return db_obj
```

#### 2. В `role_service.save_role` при синхронизации permissions

```python
# ✅ КРИТИЧНО: tenant_id берётся из РОЛИ, а не из сессии
target_tenant_id: uuid.UUID = role.tenant_id

for perm_data in data.permissions:
    perm_dict = perm_data.model_dump(exclude={"id", "tenant_id"})
    perm_dict["role_id"] = role.id
    perm_dict["role_name"] = role.name
    # ❌ НЕ добавлять: perm_dict["tenant_id"] = current_tenant_id
    # ✅ Вместо этого: tenant_id добавляется внутри create_permission из role.tenant_id
    
    safe_perm_data = PermissionCreateSchema(
        **perm_dict, 
        tenant_id=target_tenant_id,  # ← tenant_id роли
    )
    
    new_perm = await crud_permission.create_permission(
        db,
        obj_in=safe_perm_data,
        current_tenant_id=target_tenant_id,  # ← tenant_id роли
        is_superadmin=is_superadmin,
    )
```

---

### ✅ ПРАВИЛЬНО

```python
# При создании permission суперадмином для роли организации A:
# - user.tenant_id = UUID_суперадмина
# - role.tenant_id = UUID_организации_A  ← используем это
# - permission.tenant_id = UUID_организации_A  ✅

role = await crud_role.get(db, item_id=role_id, ...)
target_tenant_id = role.tenant_id  # ✅ Берём из роли

permission = await crud_permission.create_permission(
    db,
    obj_in=PermissionCreateSchema(..., tenant_id=target_tenant_id),
    current_tenant_id=target_tenant_id,
    is_superadmin=is_superadmin,
)
```

### ❌ НЕПРАВИЛЬНО

```python
# ❌ ОШИБКА: tenant_id берётся из сессии пользователя
permission = await crud_permission.create_permission(
    db,
    obj_in=PermissionCreateSchema(..., tenant_id=current_tenant_id),
    current_tenant_id=current_tenant_id,  # ❌ Сессия суперадмина
    is_superadmin=is_superadmin,
)
# Результат: permission создан с tenant_id суперадмина,
# но пользователь организации A его не увидит,
# потому что в AccessService проверка perm.tenant_id == user.tenant_id не пройдёт
```

---

### Обоснование

#### Почему tenant_id из роли, а не из сессии?

| Аспект | tenant_id из сессии | tenant_id из роли |
|--------|---------------------|-------------------|
| **Суперадмин создаёт permission** | `tenant_id = tenant_id_суперадмина` → permission не виден целевой организации | `tenant_id = tenant_id_роли` → permission работает для целевой организации ✅ |
| **Админ создаёт permission** | Работает (совпадает с tenant_id роли) | Работает (совпадает с tenant_id роли) ✅ |
| **Семантическая корректность** | ❌ Permission "принадлежит" пользователю | ✅ Permission "принадлежит" роли и её организации |
| **В AccessService** | Проверка `perm.tenant_id == user.tenant_id` не проходит для целевой организации | ✅ Проверка проходит ✅ |

#### Почему это архитектурный принцип

`PermissionModel` — это **атрибут роли**, а не самостоятельная сущность. Он логически принадлежит роли и должен наследовать её организацию. Попытка присвоить permission'у tenant_id, отличный от tenant_id роли, создаёт семантическую ошибку — permission оказывается "оторванным" от своей роли.

---

### Чек-лист применения

- [ ] В `create_permission` загружается роль для получения `tenant_id`
- [ ] `tenant_id` permission устанавливается из `role.tenant_id`
- [ ] `tenant_id` из входящих данных исключается (`exclude={"tenant_id"}`)
- [ ] Проверка прав выполняется по tenant_id **роли**, а не permission
- [ ] В `role_service.save_role` используется `target_tenant_id = role.tenant_id`
- [ ] Параметр `current_tenant_id` в вызовах CRUD = `role.tenant_id`, а не `session.tenant_id`

---

### Связь с другими правилами

| Правило | Связь |
|---------|-------|
| Backend №26 (Multi-tenancy) | Фильтрация permission по tenant_id роли, а не сессии |
| Backend №31 (Приоритет CRUDBase) | Метод `create_permission` — уникальное имя, не переопределяет базовый |
| Backend №40 (Блокировки) | Аналогичный принцип: проверки прав используют tenant_id документа |
| AccessService (ШАГ 3) | Проверка `perm.tenant_id == user.tenant_id` корректно работает |

---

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
---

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

## Правило №49: Зоны типизации Pyright (`executionEnvironments`) — где послабления разрешены, как оформляются, чем ограничены

**Суть.** Зона типизации — каталог (root), для которого в `pyrightconfig.json` через `executionEnvironments` локально ослабляются правила семейства Unknown (`reportUnknownMemberType`, `reportUnknownArgumentType`, `reportUnknownParameterType`). Зона — исключение из strict-режима, а не норма: она делает послабление локальным, обоснованным и аудируемым, и не даёт ему расползтись в домены.

**Статус на 2026-12-19: зоны НЕ включены.** После исправления `pyrightconfig.json` (venv `.venv` вместо несуществующего `venv` + явный `pythonVersion: "3.10"`) инфраструктурные модули `app/core/access`, `app/core/crud`, `app/core/events` дают **0 diagnostics** в strict, а `func.*` полностью типизируется стабами SQLAlchemy 2.0.52. Зона сегодня была бы мёртвой конфигурацией. Механизм зарезервирован на случай появления реальных Unknown-диагностик.

**Область применения:** `pyrightconfig.json` backend и любые изменения, затрагивающие строгость типизации.

---

### Строгие требования

#### 1. Инварианты конфигурации (предпосылка любого послабления)

1.1. `venvPath` / `venv` ОБЯЗАТЕЛЬНО резолвятся в фактическое окружение (`.venv`, а не «venv»).

1.2. `pythonVersion` задан ЯВНО и совпадает с Python окружения (сейчас — `"3.10"`).

1.3. Сломанная конфигурация порождает ложные Unknown: неразрешённый venv → `sqlalchemy` = неразрешённый импорт → все его типы Unknown. Именно это породило предпосылки правила №44 ред. 1 («`func.*` не типизируется») и №47 ред. 1 («Protocol несовместим с `Mapped`»). **Вывод Unknown-диагностик без проверки конфигурации (§1.1–1.2) запрещён.**

1.4. Диагностика «Alternative syntax for unions requires Python 3.10 or newer» при заведомо новее коде — прямой признак п.1.2.

#### 2. Границы зон

2.1. **Разрешена** зона только с `root` внутри `backend/app/core` (инфраструктура: access, crud, events и т.п.).

2.2. **ЗАПРЕЩЕНЫ** зоны с root в `backend/app/modules` (домены), `backend/tests`, а также корень проекта или весь `backend/`.

2.3. Послабления в зоне ограничены тремя правилами семейства Unknown: `reportUnknownMemberType`, `reportUnknownArgumentType`, `reportUnknownParameterType`. Остальные правила strict (включая `reportGeneralTypeIssues`, `reportIncompatibleMethodOverride`, `reportArgumentType`) в зонах **не ослабляются**.

2.4. Зона **не покрывает** `Any`: запрет `Any` (Правило №36) действует без исключений. Unknown внутри выражения допустим, только если закрыт явной аннотацией на границе (`-> ColumnElement[bool]`, `count: int = ...`) — принцип №44 ред. 2 §2.3.

#### 3. Порядок действий до добавления зоны

3.1. Проверить конфигурацию (§1): `pyright backend/app/core/access` без массовых Unknown и без ошибок версии Python.

3.2. Закрыть границу явной аннотацией в файле-источнике diagnostик.

3.3. Если Unknown сохранился после §3.2 — добавить зону в формате §4.

3.4. Добавить обоснование в реестр зон (комментарий в конфиге + запись в отчёте рефакторинга): правило-источник, файлы, причина, почему аннотации не помогли.

#### 4. Формат записи

```jsonc
// pyrightconfig.json
{
  "venvPath": "backend",
  "venv": ".venv",
  "pythonVersion": "3.10",
  "typeCheckingMode": "strict",
  "reportMissingImports": false,
  "reportUnknownVariableType": false,
  "executionEnvironments": [
    {
      // Зона №49: инфраструктура (core). Обоснование: <файл/правило,
      // причина, почему аннотации на границе не исчерпаны>.
      // Домены (app/modules) — без послаблений (п.2.2).
      "root": "backend/app/core",
      "reportUnknownMemberType": "none",
      "reportUnknownArgumentType": "none",
      "reportUnknownParameterType": "none"
    }
  ]
}
```

4.1. В каждой записи зоны — комментарий-обоснование (что и почему); запись без обоснования считается нарушением.

4.2. `root` указывать в формате, относительном к каталогу конфига (сейчас корень репозитория: `"backend/app/core"`).

#### 5. Аудит зон

5.1. Любой прогон `pyright backend/app` сопровождается сверкой с реестром зон: diagnostics внутри зоны — допустимы (слабее трёх правил), diagnostics ВНЕ зоны в инфраструктурных файлах — чинятся типизацией.

5.2. Если файл в зоне показывает 0 diagnostics длительнее одного рефакторинга — зона для него не нужна; при сокращении зоны пересмотреть root (мёртвая конфигуация misleading: создаёт видимость послабления, которого нет).

5.3. Существующий долг вне зон (на 2026-12-19: ~144 diagnostics в `backend/app` — replica-crud с нетипизированными generic-хелперами, демо-файлы `app/docs`, роутеры) НЕ является основанием для зоны: чинится типизацией (аннотации generic-хелперов, удаление демо-кода), а не ослаблением.

---

### ✅ ПРАВИЛЬНО

```jsonc
// Зона с обоснованием, только Unknown-правила, root в инфраструктуре
{
  "root": "backend/app/core",
  "reportUnknownMemberType": "none",
  "reportUnknownArgumentType": "none",
  "reportUnknownParameterType": "none"
}
```

```python
# Unknown «закрыт» аннотацией на границе — зона для этого файла не нужна
def _is_empty_tags(
    column: InstrumentedAttribute[list[str] | None],
) -> ColumnElement[bool]:          # ← граница
    return func.coalesce(func.cardinality(column), 0) == 0
```

---

### ❌ НЕПРАВИЛЬНО

```jsonc
// ❌ Зона в доменах или на весь проект
{ "root": "backend/app/modules", "reportUnknownMemberType": "none" }
{ "root": ".", "reportUnknownMemberType": "none" }
// Почему плохо: послабление расползается; strict перестаёт быть нормой доменов.

// ❌ Зона без обоснования
{ "root": "backend/app/core" }  // без комментария и без причины — нарушение §4.1

// ❌ Ослабление не-Uknown правил в зоне
{ "root": "backend/app/core", "reportGeneralTypeIssues": "none" }
// Почему плохо: выход за пределы п.2.3 — ослабляются реальные ошибки типизации.

// ❌ Any как «послабление по умолчанию»
def process(model: Any) -> Any: ...  // №36; зона Any не покрывает (§2.4)
```

---

### Обоснование

| Проблема | Причина | Решение |
|--------|---------|---------|
| Послабления расползаются по проекту | «Чтобы прошло» — зона на весь проект | root только в `backend/app/core`, только три Unknown-правила (§2) |
| Инструмент диктует форму кода | Ложные Unknown от сломанного venv (урок №44 ред. 1) | Инварианты конфигурации §1 — проверка ПЕРЕД выводами о типизации |
| Послабление без следа | Записи в конфиге без причины | Обоснование в комментарии + реестр зон (§3.4, §4.1) |
| Мёртвая конфигуация | Зона добавлена «на всякий случай», ошибок нет | Аудит §5.2: нет diagnostics — зоны нет |
| Долг чинят ослаблением | ~144 существующих diagnostics в `backend/app` | §5.3: долг вне зон чинится типизацией |

---

### Чек-лист применения

- [ ] venvPath/venv/pythonVersion в конфиге валидны и согласованы (§1)
- [ ] Выводы о нетипизируемости сделаны только после проверки конфигурации
- [ ] Зона (если добавлена): root в `backend/app/core`, только три Unknown-правила, комментарий-обоснование
- [ ] Нет зон в `app/modules`, `tests`, корне проекта
- [ ] Границы выражений закрыты аннотациями; `Any` не используется
- [ ] Прогон `pyright backend/app` сверен с реестром зон

---

### Связь с другими правилами

| Правило / документ | Связь |
|--------------------|-------|
| Бэкенд №44 (ред. 2) §6 | Зарезервированный механизм зон; принцип «Unknown закрыт аннотацией на границе» |
| Бэкенд №47 (ред. 2) | Контракт `DocumentAccessView`; strict ядра — базовое состояние, зона не требуется |
| Бэкенд №36 | Запрет `Any` не покрывается зонами (§2.4) |
| `pyright_mode_revision.md` | Вопрос 5 плана (граница послаблений: «домены — без послаблений, ядро — точечно») и вопрос 9 (запасной вариант `GenericFunction`) закрыты в Rule_44v2 §2.6/§6 и здесь |

---

Правило вступает в силу как механизм исключений: по умолчанию strict без послаблений; зона — обоснованное, локальное, аудируемое исключение для инфраструктурного ядра.
---

## 📌 Зарезервированные номера правил Backend
Следующие номера зарезервированы для будущего расширения правил Backend и **не должны** переиспользоваться для других целей:
- **Правило №2**
- **Правило №3**
- **Правило №5**
- **Правило №6**
- **Правило №7**
- **Правило №8**

---

Этот документ является **единственным источником истины** для Backend-разработки в проекте Cool ERP. Любое отклонение от этих правил (например, использование `Depends` в сигнатуре или отсутствие `from_attributes=True`) будет считаться нарушением архитектуры и подлежит немедленному исправлению при код-ревью.