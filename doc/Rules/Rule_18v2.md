# Правило №18 (редакция 2): Умная навигация через серверную позицию записи

## Суть

После сохранения записи, если её нет на текущей странице списка, целевая страница определяется **серверным эндпоинтом позиции** `GET /{doctype}/{id}/position`. Клиент не скачивает список для поиска записи: он передаёт серверу **те же** параметры фильтрации и сортировки, что использует список, получает 0-based позицию и вычисляет номер страницы арифметикой.

Позиция и список обязаны использовать **один билдер условий и один порядок сортировки** в CRUD — это конструктивная гарантия того, что номер страницы соответствует тому, что видит пользователь.

## Что изменилось относительно редакции 1

| № | Было (ред. 1) | Стало (ред. 2) |
|---|---|---|
| 18.1 | Загрузка полного списка `limit: 1000` и `findIndex` на клиенте | Серверный эндпоинт позиции, клиент не скачивает строки |
| 18.2 | Параметры «полного списка» не согласованы со списком (в примере отсутствовали `search`/`sort_by`/`sort_order`) | Единый объект `queryFilters` для списка и позиции; несовпадение ловится компилятором |
| 18.3 | Потолок поиска (1000 записей; при чанковом обходе — 20000) | Потолка нет: позиция считается агрегатным запросом |
| 18.4 | Не определено поведение «запись видима, но вне фильтров» | Явный контракт: `position: null` |
| 18.5 | Не определена форма вызова Orval-функции | Позиционные аргументы; тип параметров выводится из сигнатуры |

## Область применения

Все модули со списковыми представлениями и пагинацией: справочники (`doctypes`, `roles`, `tenants`, `users`, `domains`, `sections`) и документные модули (`notes` и будущие типы документов). Эталонная реализация — `notes`.

---

## Строгие требования

### 1. Запрет клиентского сканирования

1.1. ЗАПРЕЩЕНО скачивать список (полностью или чанками) для вычисления страницы записи: `limit: 1000`, `findIndex` по загруженному массиву, циклы `skip += chunk`, константы `LOCATE_CHUNK_SIZE` / `LOCATE_MAX_RECORDS`.

1.2. Единственный источник номера страницы — ответ эндпоинта позиции.

### 2. Единый набор параметров выборки

2.1. Параметры, определяющие состав и порядок выборки (`search`, `sort_by`, `sort_order`, `filter_*`), формируются на странице **один раз** через `useMemo` в объект `queryFilters`.

2.2. Этот объект передаётся и в списковый хук, и в функцию позиции. Дублирование набора параметров запрещено.

2.3. Тип параметров выводится из Orval-функции списка, имена не угадываются:

```tsx
type NotesListParams = NonNullable<Parameters<typeof getNotesNotesGet>[0]>;
type NotesQueryFilters = Omit<NotesListParams, "skip" | "limit">;
```

### 3. Контракт серверного эндпоинта

3.1. Путь: `GET /{doctype}/{id}/position`. Объявляется до маршрута `GET /{doctype}/{id}`.

3.2. Query-параметры **полностью совпадают** со списковым эндпоинтом, кроме `skip` и `limit`.

3.3. Ответ: `ApiResponse[XxxPositionResponseSchema]`, где схема содержит ровно два поля:

| Поле | Тип | Семантика |
|---|---|---|
| `position` | `int \| None`, `ge=0` | 0-based индекс записи в отфильтрованном и отсортированном наборе. `None` — запись видима, но не подходит под активные фильтры/поиск |
| `total` | `int`, `ge=0` | Размер отфильтрованного набора (для отображения «страница X из Y») |

3.4. Коды ответов: `200` — позиция вычислена (включая `position: null`); `404` — запись не найдена или не видна пользователю (ТЗ §2.3, §2.6).

3.5. Эндпоинт read-only: `commit` не выполняется (Бэкенд №31).

### 4. Единый билдер условий и порядка в CRUD

4.1. Условия выборки строятся приватным методом `_list_conditions(...)`, который используют **и `get_multi`, и `get_position`**. Добавление фильтра в список автоматически попадает в позицию.

4.2. Порядок сортировки строится методом `_apply_order(...)`; предикат «строка раньше целевой» (`_before_predicate`) обязан зеркалить этот порядок, включая направление и обработку `NULL`.

4.3. necessity JOIN выносится в `_needs_section_join(...)` (или аналог для связей модуля) и используется обоими методами.

### 5. Детерминированный порядок

5.1. ORDER BY списка обязан заканчиваться уникальным tiebreaker — `model.id.asc()`. Без него позиция нестабильна при равных значениях сортируемого поля.

5.2. Направление `NULL` — дефолты PostgreSQL (`ASC NULLS LAST`, `DESC NULLS FIRST`). Явные `nulls_first`/`nulls_last` в списке запрещены, пока предикат позиции их не учитывает.

5.3. Порядок по умолчанию модуля сохраняется один в один (в `notes` — `created_at DESC, id ASC`).

### 6. Вычисление позиции

6.1. Позиция = `COUNT(*)` строк, удовлетворяющих тем же условиям **и** предикату «строго раньше целевой».

6.2. ЗАПРЕЩЕНО использовать `func.row_number()` для нумерации — по производительности: оконная функция нумерует и материализует весь набор до фильтрации по `id`. Прочие `func.*` (включая `func.count()`) разрешены — полностью типизируемы в strict-режиме (Бэкенд №44 ред. 2); нумерация всегда через `COUNT` + предикат «раньше».

6.3. Перед вычислением позиции проверяется, попадает ли целевая запись под активные фильтры. Если нет — возвращается `position = None` и `total`.

### 7. Видимость

7.1. Целевая запись загружается с тем же SQL-фильтром видимости, что и список: `AccessService.build_access_filter(user, ModelClass)` + `deleted_at IS NULL`.

7.2. ЗАПРЕЩЕНО добавлять в этот запрос отдельный жёсткий фильтр `tenant_id`: он отсекает кросс-организационные документы раздела «Общий» (ТЗ RBAC/ABAC §3.1.2.1), которые список показывает.

7.3. Класс модели передаётся в `build_access_filter` без приведения типа (Бэкенд №47 ред. 2, §4.1).

### 8. Форма вызова Orval-функции

8.1. Orval-функции без мутаций вызываются **позиционно**: сначала path-параметры в порядке объявления в пути, затем объект query-параметров, затем `options`.

8.2. Объект `{ pathParam, ...params }` — только для `mutateAsync` мутационных хуков.

8.3. Тип query-параметров выводится из сигнатуры по индексу после path-параметров; присваивание `queryFilters` к этому типу проверяет совпадение наборов на этапе компиляции.

### 9. Порядок действий на фронтенде

9.1. `invalidateQueries` по ключу модуля (Правило №24).

9.2. `await refetch()`; состав текущей страницы берётся **из результата `refetch()`**, а не из `data` в замыкании (там снимок до сохранения).

9.3. Запись есть на текущей странице → подсветка (Правило №17) + toast, выход.

9.4. Записи нет → вызов функции позиции с `queryFilters`.

9.5. `position === null` → toast с пояснением про активные фильтры; `404` → деструктивный toast «не найдена или недоступна».

9.6. Иначе `targetPage = Math.floor(position / limit) + 1`; toast с кнопкой «Перейти», которая вызывает `setPage(targetPage)` и подсветку.

### 10. Типизация

10.1. Все локальные переменные аннотированы (`number`, `number | null`, `ColumnElement[bool]`, `InstrumentedAttribute[_T]`).

10.2. Ошибки обрабатываются через `unknown` с безопасным приведением (Правило №36).

---

## ✅ ПРАВИЛЬНО

### Backend — схема ответа (`{module}/schemas.py`)

```python
class NotePositionResponseSchema(BaseModel):
    """Позиция записи в том же наборе, что и список (Правило №18, ред. 2).

    position: 0-based индекс; None — запись видима, но вне активных фильтров.
    total: размер отфильтрованного набора.
    """
    position: int | None = Field(default=None, ge=0)
    total: int = Field(..., ge=0)
```

### Backend — общие билдеры CRUD (`{module}/crud.py`)

```python
from typing import TypeVar
from sqlalchemy import Select
from sqlalchemy.orm.attributes import InstrumentedAttribute

_T = TypeVar("_T")


class CRUDNote(CRUDBase[NotesModel, NoteCreateSchema, NoteUpdateSchema]):

    def _list_conditions(
        self,
        *,
        search: str | None,
        filter_title: str | None,
        filter_doc_number: str | None,
        filter_doc_date: date | None,
        filter_doc_status: str | None,
        filter_section_name: str | None,
        filter_updated_at: date | None,
        access_filter: ColumnElement[bool],
    ) -> list[ColumnElement[bool]]:
        """Единый набор условий: используют get_multi И get_position."""
        model = self.model
        conditions: list[ColumnElement[bool]] = [
            model.deleted_at.is_(None),
            access_filter,
        ]
        if search:
            pattern: str = f"%{search}%"
            conditions.append(or_(model.title.ilike(pattern), model.content.ilike(pattern)))
        if filter_title:
            conditions.append(model.title.ilike(f"%{filter_title}%"))
        if filter_doc_number:
            conditions.append(model.doc_number.ilike(f"%{filter_doc_number}%"))
        if filter_doc_date is not None:
            conditions.append(model.doc_date == filter_doc_date)
        if filter_doc_status:
            conditions.append(model.doc_status == filter_doc_status)
        if filter_section_name:
            conditions.append(SectionModel.name.ilike(f"%{filter_section_name}%"))
        if filter_updated_at is not None:
            # Диапазон вместо CAST по колонке (sargable, индексы работают)
            day_start = datetime.combine(filter_updated_at, time.min, tzinfo=timezone.utc)
            day_end = day_start + timedelta(days=1)
            conditions.append(and_(model.updated_at >= day_start, model.updated_at < day_end))
        return conditions

    def _needs_section_join(
        self, *, sort_by: NoteSortField | None, filter_section_name: str | None
    ) -> bool:
        return filter_section_name is not None or sort_by == NoteSortField.SECTION_NAME

    def _apply_order(
        self,
        stmt: Select[tuple[NotesModel]],
        *,
        sort_by: NoteSortField | None,
        sort_order: SortOrder,
    ) -> Select[tuple[NotesModel]]:
        model = self.model
        ascending: bool = sort_order == SortOrder.ASC
        if sort_by == NoteSortField.TITLE:
            stmt = stmt.order_by(model.title.asc() if ascending else model.title.desc())
        elif sort_by == NoteSortField.DOC_NUMBER:
            stmt = stmt.order_by(model.doc_number.asc() if ascending else model.doc_number.desc())
        elif sort_by == NoteSortField.DOC_DATE:
            stmt = stmt.order_by(model.doc_date.asc() if ascending else model.doc_date.desc())
        elif sort_by == NoteSortField.DOC_STATUS:
            stmt = stmt.order_by(model.doc_status.asc() if ascending else model.doc_status.desc())
        elif sort_by == NoteSortField.SECTION_NAME:
            stmt = stmt.order_by(SectionModel.name.asc() if ascending else SectionModel.name.desc())
        elif sort_by == NoteSortField.UPDATED_AT:
            stmt = stmt.order_by(model.updated_at.asc() if ascending else model.updated_at.desc())
        else:
            stmt = stmt.order_by(model.created_at.desc())  # порядок модуля по умолчанию
        return stmt.order_by(model.id.asc())               # обязательный tiebreaker

    def _before_predicate(
        self,
        column: InstrumentedAttribute[_T],
        value: _T | None,
        *,
        desc: bool,
        target_id: uuid.UUID,
    ) -> ColumnElement[bool]:
        """«Строка строго раньше целевой». Зеркалит _apply_order.

        Дефолты PostgreSQL: ASC NULLS LAST, DESC NULLS FIRST; tiebreaker id ASC.
        """
        model = self.model
        if desc:
            if value is None:
                return and_(column.is_(None), model.id < target_id)
            return or_(
                column.is_(None),
                column > value,
                and_(column == value, model.id < target_id),
            )
        if value is None:
            return or_(
                column.is_not(None),
                and_(column.is_(None), model.id < target_id),
            )
        return or_(column < value, and_(column == value, model.id < target_id))
```

### Backend — `get_position`

```python
    async def get_position(
        self,
        db: AsyncSession,
        *,
        note_id: uuid.UUID,
        user: UserProtocol,
        tenant_id: uuid.UUID,
        is_superadmin: bool = False,
        search: str | None = None,
        sort_by: NoteSortField | None = None,
        sort_order: SortOrder = SortOrder.ASC,
        filter_title: str | None = None,
        filter_doc_number: str | None = None,
        filter_doc_date: date | None = None,
        filter_doc_status: str | None = None,
        filter_section_name: str | None = None,
        filter_updated_at: date | None = None,
    ) -> tuple[int | None, int]:
        """0-based позиция записи в том же наборе, что и get_multi."""
        model = self.model
        access_service = AccessService(db)
        # ✅ Класс модели без каста (Бэкенд №47 ред. 2, §4.1)
        access_filter = await access_service.build_access_filter(user, model)
        if access_filter is None:
            raise NoteNotFoundError("Заметка не найдена")

        # 1. Видимость цели — как в списке, без отдельного фильтра tenant_id
        target = (await db.execute(
            select(model).where(model.id == note_id, model.deleted_at.is_(None), access_filter)
        )).scalar_one_or_none()
        if target is None:
            raise NoteNotFoundError("Заметка не найдена")

        conditions = self._list_conditions(
            search=search, filter_title=filter_title,
            filter_doc_number=filter_doc_number, filter_doc_date=filter_doc_date,
            filter_doc_status=filter_doc_status, filter_section_name=filter_section_name,
            filter_updated_at=filter_updated_at, access_filter=access_filter,
        )
        join_for_filter: bool = filter_section_name is not None
        join_for_sort: bool = sort_by == NoteSortField.SECTION_NAME

        total_stmt = select(func.count()).select_from(model).where(*conditions)
        if join_for_filter:
            total_stmt = total_stmt.join(SectionModel, model.section_id == SectionModel.id)
        total: int = (await db.execute(total_stmt)).scalar_one() or 0

        # 2. Попадает ли запись под активные фильтры
        in_set_stmt = select(model.id).where(model.id == note_id, *conditions)
        if join_for_filter:
            in_set_stmt = in_set_stmt.join(SectionModel, model.section_id == SectionModel.id)
        if (await db.execute(in_set_stmt)).first() is None:
            return None, total

        # 3. Предикат «раньше» для активного ключа сортировки
        descending: bool = sort_order == SortOrder.DESC
        before: ColumnElement[bool]
        if sort_by == NoteSortField.TITLE:
            before = self._before_predicate(model.title, target.title, desc=descending, target_id=note_id)
        elif sort_by == NoteSortField.DOC_NUMBER:
            before = self._before_predicate(model.doc_number, target.doc_number, desc=descending, target_id=note_id)
        elif sort_by == NoteSortField.DOC_DATE:
            before = self._before_predicate(model.doc_date, target.doc_date, desc=descending, target_id=note_id)
        elif sort_by == NoteSortField.DOC_STATUS:
            before = self._before_predicate(model.doc_status, target.doc_status, desc=descending, target_id=note_id)
        elif sort_by == NoteSortField.SECTION_NAME:
            section_name: str | None = target.section.name if target.section else None
            before = self._before_predicate(SectionModel.name, section_name, desc=descending, target_id=note_id)
        elif sort_by == NoteSortField.UPDATED_AT:
            before = self._before_predicate(model.updated_at, target.updated_at, desc=descending, target_id=note_id)
        else:
            before = self._before_predicate(model.created_at, target.created_at, desc=True, target_id=note_id)

        # 4. COUNT строк «раньше» = позиция
        position_stmt = select(func.count()).select_from(model).where(*conditions, before)
        if join_for_filter or join_for_sort:
            position_stmt = position_stmt.join(SectionModel, model.section_id == SectionModel.id)
        position: int = (await db.execute(position_stmt)).scalar_one() or 0
        return position, total
```

### Backend — роутер

```python
@router.get(
    "/{note_id}/position",
    response_model=ApiResponse[NotePositionResponseSchema],
)
async def get_note_position(
    note_id: uuid.UUID,
    current_session: CurrentUser,
    db: DBSession,
    search: str | None = None,
    sort_by: NoteSortField | None = None,
    sort_order: SortOrder = SortOrder.ASC,
    filter_title: str | None = None,
    filter_doc_number: str | None = None,
    filter_doc_date: date | None = None,
    filter_doc_status: str | None = None,
    filter_section_name: str | None = None,
    filter_updated_at: date | None = None,
) -> ApiResponse[NotePositionResponseSchema]:
    """Позиция записи для умной навигации (Правило №18). Read-only."""
    try:
        position, total = await crud_note.get_position(
            db,
            note_id=note_id,
            # ⚠️ cast(UserProtocol, ...) — остаточный долг (Бэкенд №47 ред. 2, §5.2);
            # расширение практики запрещено, миграция на UserView — отдельный шаг
            user=typing_cast(UserProtocol, current_session),
            tenant_id=current_session.tenant_id,
            is_superadmin=bool(current_session.is_superadmin),
            search=search,
            sort_by=sort_by,
            sort_order=sort_order,
            filter_title=filter_title,
            filter_doc_number=filter_doc_number,
            filter_doc_date=filter_doc_date,
            filter_doc_status=filter_doc_status,
            filter_section_name=filter_section_name,
            filter_updated_at=filter_updated_at,
        )
    except NoteNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return ApiResponse(
        success=True,
        message="Позиция получена",
        data=NotePositionResponseSchema(position=position, total=total),
    )
```

### Frontend — типы и единый набор параметров

```tsx
/** Параметры спискового запроса берутся из Orval-функции, имя не угадывается. */
type NotesListParams = NonNullable<Parameters<typeof getNotesNotesGet>[0]>;

/** Всё, что определяет состав и ПОРЯДОК выборки, кроме пагинации. */
type NotesQueryFilters = Omit<NotesListParams, "skip" | "limit">;

/**
 * Query-параметры эндпоинта позиции: индекс [1], так как [0] — path-параметр noteId.
 * Присваивание queryFilters к этому типу проверяет на этапе компиляции,
 * что наборы параметров списка и позиции совпадают.
 */
type NotePositionParams = NonNullable<
  Parameters<typeof getNotePositionNotesNoteIdPositionGet>[1]
>;

const queryFilters: NotesQueryFilters = useMemo(
  () => ({
    search: search || undefined,
    sort_by: sortColumnId ? SORT_FIELD_BY_COLUMN[sortColumnId] : undefined,
    sort_order: sortColumnId
      ? sortDirection === "desc" ? SortOrder.desc : SortOrder.asc
      : undefined,
    filter_title: strFilter("title"),
    filter_doc_number: strFilter("doc_number"),
    filter_doc_date: strFilter("doc_date"),
    filter_doc_status: strFilter("doc_status"),
    filter_section_name: strFilter("section_name"),
    filter_updated_at: strFilter("updated_at"),
  }),
  [search, sortColumnId, sortDirection, strFilter],
);

const { data, isLoading, refetch } = useGetNotesNotesGet(
  { skip: (page - 1) * limit, limit, ...queryFilters },
  { query: { enabled: isRestored, placeholderData: keepPreviousData } },
);
```

### Frontend — `handleSaved`

```tsx
const handleSaved = useCallback(
  async (id: string, title?: string): Promise<void> => {
    // 1. Инвалидация кэша до любых переходов (Правило №24)
    await queryClient.invalidateQueries({ queryKey: ["notes"] });

    // 2. Состав страницы — из результата refetch(), не из data в замыкании
    const refreshed = await refetch();
    const currentItems: NoteResponseSchema[] = refreshed.data?.data?.items ?? [];
    if (currentItems.some((item) => item.id === id)) {
      setHighlightedNoteId(id); // сброс таймером по Правилу №17
      toast({ title: "Успешно сохранено" });
      return;
    }

    // 3. Позиция на сервере с ТЕМИ ЖЕ фильтрами и сортировкой
    try {
      const positionParams: NotePositionParams = queryFilters;
      // ✅ Позиционные аргументы: path-параметр, затем query-параметры
      const res = await getNotePositionNotesNoteIdPositionGet(id, positionParams);

      const position: number | null = res.data?.position ?? null;
      const total: number = res.data?.total ?? 0;

      if (position === null) {
        toast({
          title: "Сохранено",
          description: hasActiveFiltersOrSort
            ? "Запись не отображается в текущем списке: не подходит под активные фильтры или поиск."
            : "Запись не найдена в списке. Обновите страницу.",
        });
        return;
      }

      const targetPage: number = Math.floor(position / limit) + 1;
      const totalPages: number = Math.max(1, Math.ceil(total / limit));
      toast({
        title: "Сохранено",
        description: `Запись «${title ?? ""}» на странице ${targetPage} из ${totalPages} (позиция ${position + 1}).`,
        action: (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setPage(targetPage);
              setHighlightedNoteId(id);
            }}
          >
            Перейти
          </Button>
        ),
      });
    } catch (error: unknown) {
      const err = error as { response?: { status?: number; data?: { detail?: string } } };
      toast({
        variant: "destructive",
        title: "Ошибка навигации",
        description:
          err?.response?.status === 404
            ? "Запись не найдена или недоступна."
            : err?.response?.data?.detail || "Не удалось определить страницу записи",
      });
    }
  },
  [queryClient, refetch, queryFilters, limit, setPage, toast, hasActiveFiltersOrSort],
);
```

---

## ❌ НЕПРАВИЛЬНО

```tsx
// ❌ ОШИБКА 1: скачивание полного списка и поиск индекса на клиенте
const fullList = await getNotesNotesGet({ limit: 1000, skip: 0 });
const foundIndex = (fullList.data?.items || []).findIndex((i) => i.id === id);
const targetPage = Math.ceil((foundIndex + 1) / limit);
// Запись дальше 1000-й → findIndex === -1 → молчаливый отказ.
// 1000 полных строк по сети на каждое сохранение.
```

```tsx
// ❌ ОШИБКА 2: чанковое сканирование вместо серверной позиции
const LOCATE_CHUNK_SIZE = 500;
const LOCATE_MAX_RECORDS = 20000;
while (skip < Math.min(total, LOCATE_MAX_RECORDS)) {
  const response = await getNotesNotesGet({ ...filters, skip, limit: LOCATE_CHUNK_SIZE });
  // ...
}
// Потолок остался, трафик вырос, логика фильтров продублирована на клиенте.
```

```tsx
// ❌ ОШИБКА 3: параметры позиции отличаются от параметров списка
const res = await getNotePositionNotesNoteIdPositionGet(id, { search });
// Пользователь отсортировал по названию — позиция посчитана по порядку
// по умолчанию → переход на неверную страницу.
```

```tsx
// ❌ ОШИБКА 4: объектная форма вызова query-функции с path-параметром
const res = await getNotePositionNotesNoteIdPositionGet({ noteId: id, ...queryFilters });
// TS: Argument of type '{...}' is not assignable to parameter of type 'string'.
// Объект принимают mutateAsync мутационных хуков, не query-функции.
```

```tsx
// ❌ ОШИБКА 5: состав страницы берётся из data в замыкании
await refetch();
const currentItems = data?.data?.items ?? [];
// data — снимок ДО сохранения; запись может отсутствовать/присутствовать неверно.
```

```python
# ❌ ОШИБКА 6: параллельная реализация условий в get_position
async def get_position(self, db, ...):
    conditions = [model.deleted_at.is_(None)]
    if search:
        conditions.append(model.title.ilike(f"%{search}%"))   # забыли content
    # ... вручную повторены не все фильтры
# Первый же новый фильтр в списке разъедется с позицией.
```

```python
# ❌ ОШИБКА 7: жёсткий tenant-фильтр при загрузке цели
if not is_superadmin:
    stmt = stmt.where(model.tenant_id == tenant_id)
# Отсекает документы раздела «Общий» другой организации:
# в списке запись есть, а позиция отдаёт 404 (ТЗ §3.1.2.1).
```

```python
# ❌ ОШИБКА 8: нет tiebreaker / учтён не тот порядок по умолчанию
stmt = stmt.order_by(model.title.asc())          # без model.id.asc()
before = self._before_predicate(model.updated_at, target.updated_at, ...)
# Порядок нестабилен, а предикат зеркалит не тот ключ → позиция неверна.
```

```python
# ❌ ОШИБКА 9: оконная функция для нумерации
rn = func.row_number().over(order_by=...)
# Запрет — по производительности: оконная функция материализует весь набор
# до фильтрации по id. Типизация больше не причина — func.* типизируемы
# (Бэкенд №44 ред. 2). Используется COUNT + предикат «раньше».
```

---

## Обоснование

### Почему позиция на сервере, а не сканирование на клиенте

| Аспект | Клиентское сканирование | Серверная позиция |
|---|---|---|
| Потолок записей | 1000 (или 20000 при чанках) | Отсутствует |
| Трафик на сохранение | до N полных строк (≈0.5–2 МБ) | один агрегатный ответ (десятки байт) |
| Нагрузка на БД | сериализация N ORM-объектов + `selectin`-связей | 2–3 агрегатных запроса |
| Совпадение фильтров | зависит от дисциплины разработчика | гарантировано общим билдером |
| Поведение при росте данных | деградирует, затем ломается | стабильно |

### Почему единый билдер, а не «такие же условия»

Дублирование условий в двух методах — источник тихих расхождений: фильтр добавили в список, в позицию забыли. Пользователь получает переход на страницу, где записи нет. Общий `_list_conditions` устраняет класс ошибок конструктивно, а не силой код-ревью.

### Почему `COUNT` «раньше», а не оконная функция

`COUNT(*)` с предикатом «раньше» использует индекс под ORDER BY (index range scan). `func.row_number()` запрещён по производительности: оконная функция нумерует весь набор и материализует его перед фильтрацией по `id`. Типизационная причина больше не действует — `func.*` полностью типизируемы в strict (Бэкенд №44 ред. 2).

### Почему `position: null` вместо `404` для записи вне фильтров

`404` по ТЗ §2.3 означает «запись не существует для пользователя» — это отказ доступа. Запись, не подходящая под пользовательский фильтр, доступна и существует; смешение этих случаев лишает интерфейс возможности дать точное объяснение.

### Почему позиционные аргументы Orval

Orval генерирует query-функции с сигнатурой `(pathParams..., params?, options?)`. Объектная форма — контракт `mutateAsync`. Смешение форм даёт ошибку типа на первом же вызове и, что хуже, маскируется при `any`.

---

## Подводные камни

1. **NULL в сортируемом поле.** Предикат «раньше» обязан зеркалить `NULLS LAST/FIRST`. Реализация `_before_predicate` выше покрывает оба направления при дефолтах PostgreSQL. Если в списке появятся явные `nulls_first`/`nulls_last`, предикат обновляется синхронно.
2. **JOIN связей.** Для `COUNT` «раньше» JOIN нужен и при сортировке по связанному полю, не только при фильтрации по нему. Для `total` — как в `get_multi`.
3. **Гонка.** Позиция — снимок на момент запроса. Между запросом и переходом данные могут измениться, и запись окажется на соседней странице. Это допустимо для post-save навигации и несопоставимо дешевле сканирования.
4. **Смена страницы после удаления.** Сохранённый в настройках номер страницы может превышать последнюю существующую — защита срабатывает отдельно, до навигации.

---

## Чек-лист применения

**Backend:**
- [ ] Схема `XxxPositionResponseSchema` содержит `position: int | None (ge=0)` и `total: int (ge=0)`
- [ ] Эндпоинт `GET /{doctype}/{id}/position` объявлен до `GET /{doctype}/{id}`
- [ ] Query-параметры эндпоинта совпадают со списком (без `skip`/`limit`)
- [ ] Ответ обёрнут в `ApiResponse[...]` (Бэкенд №4)
- [ ] Условия строятся общим `_list_conditions` для `get_multi` и `get_position`
- [ ] Порядок строится `_apply_order` и заканчивается `model.id.asc()`
- [ ] Порядок по умолчанию модуля сохранён в предикате «раньше»
- [ ] `_before_predicate` учитывает направление и `NULL`
- [ ] JOIN вынесен в общий хелпер и применён в обоих методах
- [ ] Цель загружается через `build_access_filter`, без отдельного фильтра `tenant_id`
- [ ] Класс модели передан в `build_access_filter` без каста
- [ ] Нет `func.row_number()` (запрет по производительности, §6.2); прочие `func.*` допустимы (Бэкенд №44 ред. 2)
- [ ] `404` при невидимой/несуществующей записи; `position: null` при записи вне фильтров
- [ ] Эндпоинт read-only, `commit` отсутствует

**Frontend:**
- [ ] Удалены `LOCATE_CHUNK_SIZE`, `LOCATE_MAX_RECORDS`, `locateRecord`, `RecordLocation`
- [ ] `queryFilters` формируется один раз и используется списком и позицией
- [ ] Тип параметров позиции выведен из Orval-сигнатуры (`Parameters<typeof fn>[1]`)
- [ ] `queryFilters` присвоен этому типу (компиляционная проверка совпадения)
- [ ] Вызов позиционный: `(id, params)`
- [ ] Состав текущей страницы взят из результата `refetch()`
- [ ] `invalidateQueries` выполняется до переходов
- [ ] Обработаны `position === null` и `404`
- [ ] `targetPage = Math.floor(position / limit) + 1`
- [ ] Подсветка сброшена таймером по Правилу №17
- [ ] Ошибки через `unknown` с приведением (Правило №36)
- [ ] Orval перегенерирован (`npm run generate:api`)

---

## Связь с другими правилами

| Правило | Связь |
|---|---|
| №9 (Orval-хуки) | Разовый вызов позиции — через Orval-функцию, не `axios`/`fetch` |
| №12/№22 (Поиск) | `search` входит в `queryFilters` и передаётся в позицию |
| №17/№23 (Подсветка) | Подсветка после перехода, сброс через `useEffect` |
| №24 (Порядок при сохранении) | Инвалидация кэша до навигации |
| №29 (Ширина колонок) | Не влияет на состав и порядок выборки |
| №36 (Обработка ошибок) | `unknown` + приведение при ошибке позиции |
| №46 (Сложные формы) | `queryFilters` — производное значение через `useMemo` со стабильными зависимостями |
| Бэкенд №4 (Orval-совместимость) | Ответ позиции обёрнут в `ApiResponse` |
| Бэкенд №26 (Multi-tenancy) | Видимость в SQL через `AccessService`, без дублирующего tenant-фильтра |
| Бэкенд №31 (CRUDBase) | Общие билдеры в CRUD; read-only эндпоинт без `commit` |
| Бэкенд №44 (ред. 2) | `ColumnElement[bool]`, `InstrumentedAttribute[_T]`, границы закрыты аннотациями; идиоматический `func.*` допустим |
| Бэкенд №47 (ред. 2, `DocumentAccessView`) | Класс модели в `build_access_filter` без каста (§4.1) |
| ТЗ RBAC/ABAC §2.3, §2.6 | Невидимая запись → `404` |
| ТЗ RBAC/ABAC §3.1.2.1 | Раздел «Общий»: видимость кросс-организационная, позиция обязана её учитывать |

---

**Правило №18 в редакции 2 заменяет редакцию 1 полностью.** Клиентское сканирование списка для определения страницы записи запрещено во всех модулях. Любое отклонение (отсутствие эндпоинта позиции, расхождение параметров списка и позиции, параллельная реализация условий в CRUD, отсутствие tiebreaker) считается нарушением архитектуры и подлежит исправлению при код-ревью.