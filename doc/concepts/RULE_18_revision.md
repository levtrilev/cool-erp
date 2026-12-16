## Что именно ломается в правиле №18

Текущий паттерн — «скачать до 1000 строк и найти индекс»:

```tsx
// ❌ Как предписывает правило №18 сейчас
const fullList = await getDoctypesDoctypesGet({ limit: 1000, skip: 0 });
const foundIndex = (fullList.data?.items || []).findIndex((item) => item.id === id);
const targetPage = Math.ceil((foundIndex + 1) / limit);
```

Четыре проблемы, по убыванию критичности:

| # | Проблема | Следствие |
|---|---|---|
| 1 | **Запись дальше 1000-й** → `findIndex === -1` | Молчаливый отказ: toast «Перейти» не появляется, пользователь не понимает, где запись. На 100k строк это происходит для ~99% сохранений не на текущей странице |
| 2 | **В примере правила `fullList` вызывается БЕЗ `search`/`sort_by`/`sort_order`** | Индекс считается по *другому* фильтру и порядку, чем видит пользователь. Страница вычисляется неверно **уже сегодня**, даже на 500 строках, если активен поиск или сортировка |
| 3 | **Передача до 1000 полных строк по сети** | ~0.5–2 МБ payload, сериализация 1000 ORM-объектов + `selectin`-связей на бэке, JSON-parse и GC на клиенте — на каждое сохранение |
| 4 | **Гонка между `refetch()` и `getXxx`** | Между двумя запросами другой пользователь вставляет/удаляет запись → позиция сдвигается |

Проблема №2 — скрытый баг самого правила: параметры списка и «полного списка» обязаны совпадать, а в примере они не совпадают.

---

## Как надо: позиция на сервере

Идея: сервер считает **0-based позицию записи в том же отфильтрованном и отсортированном наборе**, что и список, и возвращает `{position, total}`. Фронт вычисляет страницу арифметикой, не скачивая строки:

```
targetPage = Math.floor(position / limit) + 1
```

Ключевой инвариант: **позиция и список используют один и тот же билдер условий и один и тот же ORDER BY**. Иначе они разъедутся при первом же изменении фильтра.

---

## Backend

### 1. Общий билдер условий (используют и `get_multi`, и `get_position`)

```python
# backend/app/core/notes/crud.py
import uuid
from sqlalchemy import ColumnElement, and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.crud.base import CRUDBase
from app.core.notes.models import NotesModel
from app.core.notes.schemas import NoteCreateSchema, NoteUpdateSchema


class CRUDNote(CRUDBase[NotesModel, NoteCreateSchema, NoteUpdateSchema]):

    def _list_conditions(
        self,
        *,
        tenant_id: uuid.UUID,
        is_superadmin: bool,
        search: str | None,
        access_filter: ColumnElement[bool] | None,
    ) -> list[ColumnElement[bool]]:
        """Единый набор условий для списка и для позиции. Менять только здесь."""
        model = self.model
        conditions: list[ColumnElement[bool]] = [model.deleted_at.is_(None)]
        if not is_superadmin:
            conditions.append(model.tenant_id == tenant_id)
        if search:
            conditions.append(model.title.ilike(f"%{search}%"))
        if access_filter is not None:
            conditions.append(access_filter)
        return conditions
```

### 2. Список обязан иметь детерминированный tiebreaker

Позиция считается относительно порядка. Если ORDER BY неуникален (например, только `title`), строки с одинаковым title могут идти в произвольном порядке → позиция нестабильна. Добавляем `id` как второй ключ **и в списке, и в позиции**:

```python
    async def get_multi(
        self,
        db: AsyncSession,
        *,
        tenant_id: uuid.UUID,
        is_superadmin: bool,
        search: str | None,
        sort_by: str,
        sort_order: str,
        access_filter: ColumnElement[bool] | None,
        skip: int,
        limit: int,
    ) -> tuple[list[NotesModel], int]:
        model = self.model
        conditions = self._list_conditions(
            tenant_id=tenant_id, is_superadmin=is_superadmin,
            search=search, access_filter=access_filter,
        )
        # ✅ Детерминированный порядок: поле + id
        order = model.title.desc() if sort_order == "desc" else model.title.asc()
        stmt = (
            select(model)
            .where(*conditions)
            .order_by(order, model.id.asc())
            .offset(skip)
            .limit(limit)
        )
        items = list((await db.execute(stmt)).scalars().all())
        total = (await db.execute(
            select(func.count()).select_from(model).where(*conditions)
        )).scalar_one()
        return items, total
```

### 3. Позиция через COUNT «строк, которые раньше целевой»

Не используем `func.row_number()` (динамический `func.*` — та же проблема типизации, что в правиле №44). `func.count()` уже применяется в проекте (правило №26), поэтому остаёмся в устоявшемся паттерне.

```python
    async def get_position(
        self,
        db: AsyncSession,
        *,
        note_id: uuid.UUID,
        tenant_id: uuid.UUID,
        is_superadmin: bool,
        search: str | None,
        sort_by: str,
        sort_order: str,
        access_filter: ColumnElement[bool] | None,
    ) -> tuple[int, int] | None:
        """0-based позиция записи в том же наборе, что и get_multi. None → 404."""
        model = self.model
        conditions = self._list_conditions(
            tenant_id=tenant_id, is_superadmin=is_superadmin,
            search=search, access_filter=access_filter,
        )

        # 1. Целевая запись в тех же границах доступа (RLS §2.3)
        target = (await db.execute(
            select(model).where(model.id == note_id, *conditions)
        )).scalar_one_or_none()
        if target is None:
            return None

        # 2. Предикат «строка строго раньше целевой» — зеркалит ORDER BY списка.
        #    ORDER BY title ASC/DESC, id ASC. title NOT NULL → NULL-случай не нужен.
        before: ColumnElement[bool]
        if sort_by == "title":
            if sort_order == "desc":
                before = or_(
                    model.title > target.title,
                    and_(model.title == target.title, model.id < target.id),
                )
            else:
                before = or_(
                    model.title < target.title,
                    and_(model.title == target.title, model.id < target.id),
                )
        else:
            before = model.id > target.id if sort_order == "desc" else model.id < target.id

        # 3. Сколько строк раньше целевой = позиция
        position: int = (await db.execute(
            select(func.count()).select_from(model).where(*conditions, before)
        )).scalar_one()
        total: int = (await db.execute(
            select(func.count()).select_from(model).where(*conditions)
        )).scalar_one()
        return position, total
```

Для индекса под ORDER BY `(title, id)` предикат «раньше» выполняется index-range scan, а не полным перебором.

### 4. Схема и роутер

```python
# schemas.py
from pydantic import BaseModel, Field

class NotePositionResponseSchema(BaseModel):
    position: int = Field(..., ge=0)
    total: int = Field(..., ge=0)
```

```python
# router.py — read-only, commit не нужен
@router.get(
    "/{note_id}/position",
    response_model=ApiResponse[NotePositionResponseSchema],
)
async def get_note_position(
    note_id: uuid.UUID,
    db: DBSession,
    current_session: CurrentUser,
    search: str | None = None,
    sort_by: str = "title",
    sort_order: str = "asc",
) -> ApiResponse[NotePositionResponseSchema]:
    access_filter = await access_service.build_access_filter(current_session, NotesModel)
    result = await crud_note.get_position(
        db,
        note_id=note_id,
        tenant_id=current_session.tenant_id,
        is_superadmin=current_session.is_superadmin,
        search=search,
        sort_by=sort_by,
        sort_order=sort_order,
        access_filter=access_filter,
    )
    if result is None:
        raise HTTPException(status_code=404, detail="Заметка не найдена")
    position, total = result
    return ApiResponse(
        success=True,
        message="Позиция получена",
        data=NotePositionResponseSchema(position=position, total=total),
    )
```

---

## Frontend

После `npm run generate:api` появляется Orval-функция. Главное — **передать те же `search`/`sort_by`/`sort_order`, что использует список**:

```tsx
const handleSaved = async (id: string): Promise<void> => {
  await refetch();
  const currentItems = data?.data?.items ?? [];

  if (currentItems.some((item) => item.id === id)) {
    setHighlightedNoteId(id); // сброс через useEffect правила №17
    toast({ title: "Успешно сохранено" });
    return;
  }

  // ✅ Позиция на сервере, с ТЕМИ ЖЕ фильтрами и сортировкой, что и список
  const res = await getNotePositionNotesNoteIdPositionGet({
    noteId: id,
    search: search || undefined,
    sort_by: sortBy,
    sort_order: sortOrder,
  });
  const position = res.data?.position;
  const total = res.data?.total ?? 0;
  if (position === undefined) return;

  const targetPage = Math.floor(position / limit) + 1;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  setHighlightedNoteId(id);
  toast({
    title: "Сохранено",
    description: `Запись на странице ${targetPage} из ${totalPages}`,
    action: (
      <Button variant="outline" size="sm" onClick={() => setPage(targetPage)}>
        Перейти
      </Button>
    ),
  });
};
```

Никаких `limit: 1000`, никакого `findIndex` по скачанному массиву.

---

## Подводные камни, которые нужно зафиксировать

1. **NULL в сортируемом поле.** Если сортируете по nullable-полю (`doc_date`), предикат «раньше» обязан зеркалить `NULLS FIRST/LAST` списка. Для `ASC NULLS LAST`:

```python
if target.doc_date is None:
    # все NOT NULL раньше NULL; среди NULL — по id
    before = or_(
        model.doc_date.is_not(None),
        and_(model.doc_date.is_(None), model.id < target.id),
    )
else:
    before = or_(
        model.doc_date < target.doc_date,
        and_(model.doc_date == target.doc_date, model.id < target.id),
    )
```

Проще всего сортировать по `NOT NULL`-полям — тогда этот случай не возникает.

2. **Единый билдер.** `_list_conditions` — единственное место, где живут фильтры. Добавили фильтр в список — он автоматически попал и в позицию. Это устраняет проблему №2 структурно, а не силой код-ревью.

3. **Доступ.** Целевая запись загружается с тем же `access_filter`; если невидима — `404` (RLS §2.3: запись не существует для пользователя).

4. **Гонка остаётся, но无害.** Позиция — снимок на момент запроса; если между запросом и переходом данные изменились, запись может оказаться на соседней странице. Это приемлемо для post-save навигации и несравнимо дешевле, чем скачивание 1000 строк.

---

## Про keyset-пагинацию — отдельно

`OFFSET` сам по себе деградирует на глубоких страницах (БД пропускает N строк). Keyset (`WHERE (title, id) > (:last_title, :last_id) LIMIT n`) решает это, но **меняет UX**: нет номеров страниц, только «вперёд/назад». Для ERP с привычной постраничной навигацией это отдельное продуктовое решение. Консервативный шаг сейчас — серверная позиция (сохраняет номера страниц и чинит все 4 проблемы). Keyset имеет смысл вводить позже для конкретных тяжёлых списков, а не как обязательный паттерн.

---

## Что поправить в правиле №18

Заменить блок «загрузить полный список `limit: 1000`» на:

> После сохранения, если записи нет на текущей странице, вызвать `GET /{doctype}/{id}/position` с **теми же** `search`/`sort_by`/`sort_order`, что и список. Вычислить `targetPage = Math.floor(position / limit) + 1`. Запрещено скачивать полный список для вычисления страницы.

Это убирает и потолок 1000, и рассинхрон фильтров, и лишний трафик — одним серверным эндпоинтом на модуль.