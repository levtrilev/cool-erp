Изложи сразу все правила frontend, но при этом каждое правило максимально подробно с примерами кода

# 📜 ПОЛНЫЙ СВОД ПРАВИЛ FRONTEND (Cool ERP)

## Правило №9: Orval-хуки для API-запросов

**Суть:** Использование автоматически сгенерированных Orval-хуков вместо ручных вызовов axios/fetch для обеспечения типобезопасности и единообразия.

**Строгие требования:**
1. Все запросы к API выполняются **только** через Orval-сгенерированные хуки: `useGetXxx`, `useCreateXxx`, `useUpdateXxx`, `useDeleteXxx`.
2. Для разовых вызовов (например, в `handleSaved`) используются Orval-функции: `getXxx`, `createXxx` и т.д.
3. Запрещено использовать прямой `axios.get()` или `fetch()` для вызовов API.

**✅ ПРАВИЛЬНО:**
```tsx
import {
  useGetDoctypesDoctypesGet,
  useCreateDoctypeDoctypesPost,
  useUpdateDoctypeDoctypesDoctypeIdPut,
  useDeleteDoctypeDoctypesDoctypeIdDelete,
} from "@/api/generated/doctypes/doctypes";

import { getDoctypesDoctypesGet } from "@/api/generated/doctypes/doctypes";

export const DoctypesPage = () => {
  // ✅ Orval-хук для получения списка
  const { data, isLoading, refetch } = useGetDoctypesDoctypesGet({
    skip: (page - 1) * limit,
    limit,
    search: search || undefined,
  });

  // ✅ Orval-хуки для мутаций
  const createMutation = useCreateDoctypeDoctypesPost();
  const updateMutation = useUpdateDoctypeDoctypesDoctypeIdPut();
  const deleteMutation = useDeleteDoctypeDoctypesDoctypeIdDelete();

  const handleSaved = async (id: string) => {
    // ✅ Orval-функция для разового вызова
    const fullList = await getDoctypesDoctypesGet({ limit: 1000, skip: 0 });
    // ...
  };
};
```

**❌ НЕПРАВИЛЬНО:**
```tsx
import axios from "axios";

// ❌ Запрещено: прямой вызов axios
const { data } = await axios.get("/api/doctypes", { params: { skip, limit } });

// ❌ Запрещено: ручной fetch
const response = await fetch(`/api/doctypes?skip=${skip}&limit=${limit}`);
```

**Обоснование:** Orval генерирует типобезопасные хуки на основе OpenAPI-спецификации. Это гарантирует, что типы данных на фронтенде всегда совпадают с бэкендом, а при изменении API автоматически обновляются все вызовы.

---

## Правило №10: Использование существующих моделей

**Суть:** Запрет на создание избыточных таблиц или моделей, если в проекте уже есть подходящая сущность.

**Строгие требования:**
1. Перед созданием новой M2M-таблицы или модели проверить, существует ли уже подходящая сущность.
2. Использовать существующие модели с явными связями `relationship` и `cascade="all, delete-orphan"`.
3. Не создавать абстрактные связующие таблицы (например, `role_doctypes`), если есть полноценная модель `PermissionModel`.

**✅ ПРАВИЛЬНО:**
```python
# Backend: Использование существующей PermissionModel
class RoleModel(Base):
    __tablename__ = "roles"
    permissions = relationship(
        "PermissionModel",
        back_populates="role",
        lazy="selectin",
        cascade="all, delete-orphan"  # ✅ Каскадное удаление
    )

# Frontend: Работа с Permission через существующие эндпоинты
const { data: permissions } = useGetPermissionsPermissionsGet({
  role_id: roleId
});
```

**❌ НЕПРАВИЛЬНО:**
```python
# ❌ Создание избыточной M2M-таблицы
role_doctypes = Table(
    "role_doctypes", Base.metadata,
    Column("role_id", ForeignKey("roles.id")),
    Column("doctype_id", ForeignKey("doctypes.id"))
)
```

**Обоснование:** `PermissionModel` уже содержит все необходимые поля (флаги доступа, теги и т.д.). Создание дополнительной таблицы приведёт к дублированию данных и усложнит поддержку.

---

## Правило №11: Компактные таблицы

**Суть:** Оптимизация вертикального пространства в таблицах для отображения большего количества данных без прокрутки.

**Строгие требования:**
1. Для ячеек таблицы использовать классы `py-1` (маленький вертикальный padding) и `align-top` (выравнивание по верху).
2. Для текста с возможностью переполнения использовать `overflow-hidden` и `truncate`.
3. Заголовок таблицы должен иметь фиксированную высоту: `h-10`.

**✅ ПРАВИЛЬНО:**
```tsx
<Table className="table-fixed w-full">
  <TableHeader>
    <TableRow className="h-10 hover:bg-transparent">
      <TableHead>Название</TableHead>
    </TableRow>
  </TableHeader>
  <TableBody>
    {items.map((item) => (
      <TableRow key={item.id}>
        {/* ✅ Компактная ячейка с выравниванием по верху */}
        <TableCell className="py-1 align-top overflow-hidden">
          <div title={item.name} className="block w-full truncate">
            {item.name}
          </div>
        </TableCell>
      </TableRow>
    ))}
  </TableBody>
</Table>
```

**❌ НЕПРАВИЛЬНО:**
```tsx
{/* ❌ Слишком большие отступы, нет выравнивания */}
<TableCell className="p-4">
  <div>{item.name}</div>
</TableCell>
```

**Обоснование:** Компактные таблицы позволяют отображать 15-20 строк на экране без прокрутки, что критично для ERP-систем с большими объёмами данных.

---

## Правило №12: Поиск через form

**Суть:** Реализация поиска через HTML-форму для поддержки отправки по Enter и корректной работы с браузерными функциями.

**Строгие требования:**
1. Поиск реализуется через `<form onSubmit>`, а не через `onChange` на input.
2. Используются два отдельных состояния: `searchInput` (текущий ввод) и `search` (значение для API).
3. При отправке формы вызывается `e.preventDefault()` и обновление состояния `search`.

**✅ ПРАВИЛЬНО:**
```tsx
const [searchInput, setSearchInput] = useState("");
const [search, setSearch] = useState("");

<form
  onSubmit={(e) => {
    e.preventDefault();
    setSearch(searchInput); // ✅ Обновляем только при отправке
    setPage(1); // ✅ Сброс пагинации
  }}
  className="flex gap-2 mb-2"
>
  <Input
    value={searchInput}
    onChange={(e) => setSearchInput(e.target.value)} // ✅ Обновляем только локальное состояние
    placeholder="Поиск..."
  />
  <Button type="submit">Найти</Button>
</form>

// ✅ Используем search для запроса
const { data } = useGetDoctypesDoctypesGet({
  search: search || undefined,
});
```

**❌ НЕПРАВИЛЬНО:**
```tsx
// ❌ Поиск на каждое нажатие клавиши
<Input
  onChange={(e) => {
    setSearch(e.target.value); // ❌ Запрос к API на каждый символ
  }}
/>
```

**Обоснование:** Разделение состояний предотвращает избыточные запросы к API и позволяет пользователю полностью ввести поисковый запрос перед отправкой.

---

## Правило №13: Фиксированная ширина таблицы

**Суть:** Использование `table-fixed` для стабильного отображения колонок и предотвращения "прыжков" при загрузке данных.

**Строгие требования:**
1. Таблица должна иметь классы `table-fixed w-full`.
2. Ширина колонок задаётся через `style={{ width: widths.columnName }}`.
3. Для текста с переполнением использовать `overflow-hidden` и `truncate`.

**✅ ПРАВИЛЬНО:**
```tsx
<Table className="table-fixed w-full">
  <TableHeader>
    <TableRow>
      <TableHead style={{ width: widths.doctype }}>Код</TableHead>
      <TableHead style={{ width: widths.doctype_name }}>Название</TableHead>
    </TableRow>
  </TableHeader>
  <TableBody>
    {items.map((item) => (
      <TableRow key={item.id}>
        <TableCell style={{ width: widths.doctype }} className="overflow-hidden">
          <div className="truncate">{item.doctype}</div>
        </TableCell>
      </TableRow>
    ))}
  </TableBody>
</Table>
```

**❌ НЕПРАВИЛЬНО:**
```tsx
{/* ❌ Автоматическая ширина колонок, "прыжки" при загрузке */}
<Table>
  <TableHead>Код</TableHead>
</Table>
```

**Обоснование:** `table-fixed` гарантирует, что ширина колонок не меняется в зависимости от содержимого, что улучшает UX и позволяет корректно работать с `useResizableColumns`.

---

## Правило №14: Sticky-заголовки таблицы

**Суть:** Закрепление заголовков таблицы при вертикальной прокрутке для улучшения навигации по большим спискам.

**Строгие требования:**
1. Заголовок таблицы (`TableHeader`) должен быть закреплён через CSS-класс `sticky top-0`.
2. Фон заголовка должен совпадать с фоном страницы: `bg-background`.
3. Z-index заголовка должен быть выше содержимого: `z-10`.

**✅ ПРАВИЛЬНО:**
```tsx
<Table>
  <TableHeader className="sticky top-0 bg-background z-10 shadow-sm">
    <TableRow>
      <TableHead>Название</TableHead>
    </TableRow>
  </TableHeader>
  <TableBody>
    {/* Содержимое */}
  </TableBody>
</Table>
```

**❌ НЕПРАВИЛЬНО:**
```tsx
{/* ❌ Заголовок прокручивается вместе с таблицей */}
<Table>
  <TableHeader>
    <TableRow>
      <TableHead>Название</TableHead>
    </TableRow>
  </TableHeader>
</Table>
```

**Обоснование:** Sticky-заголовки позволяют пользователю видеть названия колонок даже при прокрутке на 100+ строк вниз.

---

## Правило №16: Удаление через AlertDialog

**Суть:** Обязательное подтверждение удаления для предотвращения случайных потерь данных.

**Строгие требования:**
1. Удаление всегда требует подтверждения через `AlertDialog`.
2. В диалоге должно быть чёткое описание последствий удаления.
3. Кнопка подтверждения должна быть стилизована как деструктивная: `bg-destructive`.
4. Во время выполнения мутации кнопка должна быть заблокирована: `disabled={mutation.isPending}`.

**✅ ПРАВИЛЬНО:**
```tsx
const [deleteDoctypeId, setDeleteDoctypeId] = useState<string | null>(null);
const deleteMutation = useDeleteDoctypeDoctypesDoctypeIdDelete();

const handleDelete = async () => {
  if (!deleteDoctypeId) return;
  try {
    await deleteMutation.mutateAsync({ doctypeId: deleteDoctypeId });
    await refetch();
    setDeleteDoctypeId(null);
    toast({ title: "Удалено" });
  } catch (error: unknown) {
    const err = error as { response?: { data?: { detail?: string } } };
    toast({
      variant: "destructive",
      title: "Ошибка удаления",
      description: err?.response?.data?.detail || "Не удалось удалить",
    });
  }
};

<AlertDialog open={!!deleteDoctypeId} onOpenChange={(open) => !open && setDeleteDoctypeId(null)}>
  <AlertDialogContent>
    <AlertDialogHeader>
      <AlertDialogTitle>Удалить тип документа?</AlertDialogTitle>
      <AlertDialogDescription>
        Это действие нельзя отменить. Связанные полномочия могут быть затронуты.
      </AlertDialogDescription>
    </AlertDialogHeader>
    <AlertDialogFooter>
      <AlertDialogCancel>Отмена</AlertDialogCancel>
      <AlertDialogAction
        onClick={handleDelete}
        disabled={deleteMutation.isPending}
        className="bg-destructive text-destructive-foreground"
      >
        {deleteMutation.isPending ? <Loader2 className="animate-spin" /> : "Удалить"}
      </AlertDialogAction>
    </AlertDialogFooter>
  </AlertDialogContent>
</AlertDialog>
```

**❌ НЕПРАВИЛЬНО:**
```tsx
{/* ❌ Удаление без подтверждения */}
<Button onClick={() => deleteMutation.mutate({ doctypeId: item.id })}>
  <Trash2 />
</Button>
```

**Обоснование:** В ERP-системах удаление данных может привести к потере критичной информации. Подтверждение защищает от случайных кликов.

---

## Правило №17: Подсветка строки

**Суть:** Временная визуальная подсветка успешно изменённой/созданной строки для улучшения обратной связи.

**Строгие требования:**
1. Подсветка реализуется через `useEffect` с `setTimeout`.
2. Длительность подсветки: 3 секунды.
3. Цвет подсветки: `bg-yellow-100 dark:bg-yellow-900/30`.
4. Плавный переход: `transition-colors duration-300`.

**✅ ПРАВИЛЬНО:**
```tsx
const [highlightedDoctypeId, setHighlightedDoctypeId] = useState<string | null>(null);

// ✅ Подсветка через useEffect
useEffect(() => {
  if (highlightedDoctypeId && data?.data?.items?.some((i) => i.id === highlightedDoctypeId)) {
    const timer = setTimeout(() => setHighlightedDoctypeId(null), 3000);
    return () => clearTimeout(timer);
  }
}, [data, highlightedDoctypeId]);

<TableRow
  key={item.id}
  className={
    highlightedDoctypeId === item.id
      ? "bg-yellow-100 dark:bg-yellow-900/30 transition-colors duration-300"
      : ""
  }
>
  {/* Содержимое */}
</TableRow>
```

**❌ НЕПРАВИЛЬНО:**
```tsx
{/* ❌ Подсветка без автоматического сброса */}
<TableRow className="bg-yellow-100">
  {/* Никогда не сбросится */}
</TableRow>
```

**Обоснование:** Временная подсветка помогает пользователю быстро найти только что сохранённую запись в списке.

---

## Правило №20: Сброс формы

**Суть:** Гарантия чистого состояния формы при каждом открытии модального окна.

**Строгие требования:**
1. Константа `CREATE_DEFAULTS` объявляется **вне** компонента или в самом его начале.
2. При закрытии модалки вызывается `reset(CREATE_DEFAULTS)`.
3. При открытии модалки в режиме создания также вызывается `reset(CREATE_DEFAULTS)`.
4. При открытии в режиме редактирования вызывается `reset({ ...initialData })`.

**✅ ПРАВИЛЬНО:**
```tsx
// ✅ Константа вне компонента
const CREATE_DEFAULTS: DoctypeFormData = {
  domain_id: "",
  doctype: "",
  doctype_name: "",
  description: "",
  is_active: true,
  tenant_ids: [],
};

export const EditDoctypeModal = ({ open, onOpenChange, initialData }) => {
  const { reset } = useForm<DoctypeFormData>({
    defaultValues: CREATE_DEFAULTS,
  });

  // ✅ Синхронизация при открытии
  useEffect(() => {
    if (open) {
      if (initialData) {
        reset({
          domain_id: initialData.domain_id,
          doctype: initialData.doctype,
          // ...
        });
      } else {
        reset(CREATE_DEFAULTS); // ✅ Сброс при создании
      }
    }
  }, [open, initialData, reset]);

  const handleOpenChange = (newOpen: boolean) => {
    if (!newOpen) {
      reset(CREATE_DEFAULTS); // ✅ Сброс при закрытии
    }
    onOpenChange(newOpen);
  };
};
```

**❌ НЕПРАВИЛЬНО:**
```tsx
{/* ❌ Форма не сбрасывается, остаются данные от предыдущего редактирования */}
<Dialog open={open} onOpenChange={onOpenChange}>
  {/* Нет reset при закрытии */}
</Dialog>
```

**Обоснование:** Без сброса формы при следующем открытии модалки пользователь увидит данные от предыдущей записи, что приведёт к ошибкам.

---

## Правило №22: Разделение состояний поиска

**Суть:** Архитектурное разделение состояния ввода пользователя и состояния, отправляемого в API.

**Строгие требования:**
1. `searchInput` — хранит текущий ввод пользователя (обновляется на каждое нажатие клавиши).
2. `search` — хранит значение, отправляемое в API (обновляется только при отправке формы).
3. Это предотвращает избыточные запросы к API.

**✅ ПРАВИЛЬНО:**
```tsx
const [searchInput, setSearchInput] = useState("");
const [search, setSearch] = useState("");

<form onSubmit={(e) => {
  e.preventDefault();
  setSearch(searchInput); // ✅ Обновляем только при отправке
  setPage(1);
}}>
  <Input
    value={searchInput}
    onChange={(e) => setSearchInput(e.target.value)} // ✅ Локальное состояние
  />
  <Button type="submit">Найти</Button>
</form>

const { data } = useGetDoctypesDoctypesGet({
  search: search || undefined, // ✅ Используем search для API
});
```

**❌ НЕПРАВИЛЬНО:**
```tsx
{/* ❌ Одно состояние для ввода и API */}
const [search, setSearch] = useState("");

<Input onChange={(e) => {
  setSearch(e.target.value); // ❌ Запрос к API на каждый символ
}} />
```

**Обоснование:** Разделение состояний позволяет пользователю полностью ввести поисковый запрос перед отправкой и снижает нагрузку на сервер.

---

## Правило №23: Подсветка сохранённой записи

**Суть:** Визуальное выделение только что сохранённой записи в списке (работает в паре с Правилом №18).

**Строгие требования:**
1. Использовать состояние `highlightedDoctypeId` для хранения ID подсвеченной записи.
2. Применять CSS-класс `bg-yellow-100 dark:bg-yellow-900/30` к строке таблицы.
3. Автоматически сбрасывать подсветку через 3 секунды.

**✅ ПРАВИЛЬНО:**
```tsx
const [highlightedDoctypeId, setHighlightedDoctypeId] = useState<string | null>(null);

const handleSaved = async (id: string) => {
  await refetch();
  setHighlightedDoctypeId(id); // ✅ Подсвечиваем
  setTimeout(() => setHighlightedDoctypeId(null), 3000); // ✅ Сбрасываем через 3 сек
};

<TableRow
  className={
    highlightedDoctypeId === item.id
      ? "bg-yellow-100 dark:bg-yellow-900/30 transition-colors duration-300"
      : ""
  }
>
```

**Обоснование:** Подсветка помогает пользователю быстро найти только что сохранённую запись, особенно после умной навигации.

---

## Правило №24: invalidateQueries ДО закрытия модалки

**Суть:** Строгий порядок действий при успешном сохранении для предотвращения гонок данных.

**Строгие требования:**
1. `invalidateQueries` (или `refetch`) — обновить кэш.
2. `onOpenChange(false)` — закрыть модалку.
3. `reset(CREATE_DEFAULTS)` — сбросить форму.
4. `onSaved(id, name)` — вызвать callback родителя для подсветки.

**✅ ПРАВИЛЬНО:**
```tsx
const onSubmit = async (formData: DoctypeFormData) => {
  try {
    if (editingDoctype) {
      await updateMutation.mutateAsync({
        doctypeId: editingDoctype.id,
        data: formData,
      });
      
      // ✅ Строгий порядок:
      // 1. Инвалидация кэша
      await queryClient.invalidateQueries({ queryKey: ["doctypes"] });
      
      // 2. Закрытие модалки
      onOpenChange(false);
      
      // 3. Сброс формы
      reset(CREATE_DEFAULTS);
      
      // 4. Callback родителя
      await onSaved(editingDoctype.id, formData.doctype_name);
    }
  } catch (error: unknown) {
    // Обработка ошибки
  }
};
```

**❌ НЕПРАВИЛЬНО:**
```tsx
{/* ❌ Неправильный порядок: закрытие до инвалидации */}
onOpenChange(false); // Сначала закрыли
await queryClient.invalidateQueries({ queryKey: ["doctypes"] }); // Потом обновили
// Пользователь может увидеть устаревшие данные
```

**Обоснование:** Инвалидация кэша ДО закрытия модалки гарантирует, что при следующем открытии списка пользователь увидит актуальные данные.

---

## Правило №25: refetch после удаления

**Суть:** Обязательное обновление списка после успешного удаления записи.

**Строгие требования:**
1. После успешного вызова `deleteMutation.mutateAsync()` вызвать `refetch()` или `invalidateQueries`.
2. Сбросить состояние `deleteDoctypeId` в `null`.
3. Показать toast об успешном удалении.

**✅ ПРАВИЛЬНО:**
```tsx
const handleDelete = async () => {
  if (!deleteDoctypeId) return;
  try {
    await deleteMutation.mutateAsync({ doctypeId: deleteDoctypeId });
    await refetch(); // ✅ Обновляем список
    setDeleteDoctypeId(null); // ✅ Сбрасываем состояние
    toast({ title: "Удалено" });
  } catch (error: unknown) {
    const err = error as { response?: { data?: { detail?: string } } };
    toast({
      variant: "destructive",
      title: "Ошибка удаления",
      description: err?.response?.data?.detail || "Не удалось удалить",
    });
  }
};
```

**❌ НЕПРАВИЛЬНО:**
```tsx
{/* ❌ Список не обновляется после удаления */}
await deleteMutation.mutateAsync({ doctypeId });
toast({ title: "Удалено" });
// Запись всё ещё отображается в списке до ручного обновления страницы
```

**Обоснование:** Пользователь ожидает, что удалённая запись мгновенно исчезнет из списка.

---

## Правило №27: ReferenceSelect для справочников (РАСШИРЕННАЯ РЕДАКЦИЯ)

**Суть:** Использование универсального компонента `ReferenceSelect` для всех справочников с обязательным пропом `selectedLabel` для мгновенного отображения значения при редактировании.

**Строгие требования:**
1. **Запрещён** `<Input>` для ручного ввода UUID.
2. Обязательный паттерн адаптера в `fetchFn`, возвращающий `{ items, total }`.
3. Для строковых ID (например, `doctype`) подменять `id` в адаптере.
4. Для дополнительных колонок использовать ключ `column` (не `key`!).
5. **ОБЯЗАТЕЛЬНО:** проп `selectedLabel={initialData?.related_name ?? "Выберите..."}` для мгновенного отображения.
6. **ЗАПРЕЩЕНО:** использовать `prefetchQuery` или `setQueryData` для отображения label.
7. **ЗАПРЕЩЕНО:** изменять файл `ReferenceSelect.tsx`.

**✅ ПРАВИЛЬНО:**
```tsx
<Controller
  name="domain_id"
  control={control}
  render={({ field }) => (
    <ReferenceSelect
      // ✅ Адаптер в fetchFn
      fetchFn={async (params) => {
        const response = await getDomainsDomainsGet(params);
        return {
          items: response?.data?.items ?? [],
          total: response?.data?.total ?? 0,
        };
      }}
      queryKey={["domains"]}
      value={field.value}
      onValueChange={field.onChange}
      placeholder="Выберите домен..."
      // ✅ ОБЯЗАТЕЛЬНО: selectedLabel для мгновенного отображения
      selectedLabel={initialData?.domain_name ?? "Выберите домен..."}
      limit={50}
      heading="Домены"
      // ✅ Ключ "column", не "key"
      columns={[{ column: "description", label: "Описание" }]}
    />
  )}
/>

// ✅ Для строковых ID (doctype):
fetchFn={async (params) => {
  const response = await getDoctypesDoctypesGet(params);
  const items = (response?.data?.items ?? []).map((item) => ({
    ...item,
    id: item.doctype, // ✅ Подмена UUID на строковый код
    name: item.doctype_name || item.doctype, // ✅ Гарантированное поле name
  }));
  return { items, total: response?.data?.total ?? 0 };
}}
```

**❌ НЕПРАВИЛЬНО:**
```tsx
{/* ❌ Ручной ввод UUID */}
<Input {...register("domain_id")} placeholder="UUID домена" />

{/* ❌ Отсутствие selectedLabel */}
<ReferenceSelect
  fetchFn={...}
  value={field.value}
  // Нет selectedLabel — при редактировании поле будет пустым
/>

{/* ❌ Использование prefetchQuery для решения проблемы label */}
useEffect(() => {
  queryClient.prefetchQuery({ queryKey: ["domains"], ... });
}, []);
```

**Обоснование:** Проп `selectedLabel` решает проблему отображения label при редактировании декларативно, без лишних запросов и манипуляций с кэшем.

---

## Правило №29: Изменяемая ширина колонок

**Суть:** Возможность для пользователя настраивать ширину колонок таблицы с сохранением в localStorage.

**Строгие требования:**
1. Использовать хук `useResizableColumns` с массивом колонок.
2. Для каждой колонки указать `initialWidth` и `minWidth`.
3. Применять ширину через `style={{ width: widths.columnName }}`.
4. Добавлять draggable-элемент в заголовок: `onMouseDown={(e) => handleMouseDown("columnName", e)}`.
5. Кнопка "Сбросить ширину" вызывает `resetWidths()`.

**✅ ПРАВИЛЬНО:**
```tsx
const columns = [
  { id: "doctype", initialWidth: 150, minWidth: 100 },
  { id: "doctype_name", initialWidth: 250, minWidth: 150 },
];

const { widths, handleMouseDown, resetWidths } = useResizableColumns(
  columns,
  "doctypes-table-widths" // Ключ для localStorage
);

<Table className="table-fixed w-full">
  <TableHeader>
    <TableRow>
      <TableHead style={{ width: widths.doctype }} className="relative">
        Код
        <div
          className="absolute right-0 top-0 h-full w-1 cursor-col-resize hover:bg-primary/20"
          onMouseDown={(e) => handleMouseDown("doctype", e)}
        />
      </TableHead>
    </TableRow>
  </TableHeader>
</Table>

<Button onClick={resetWidths}>Сбросить ширину</Button>
```

**Обоснование:** Пользователи ERP-систем часто работают с разными наборами данных и нуждаются в гибкой настройке интерфейса.

---

## Правило №34: Switch в формах

**Суть:** Использование компонента `Switch` из shadcn/ui для булевых полей с визуальной обратной связью.

**Строгие требования:**
1. Использовать `Controller` из `react-hook-form`.
2. `checked={field.value}`, `onCheckedChange={field.onChange}`.
3. Рядом разместить `Label` с `htmlFor`, меняющий цвет и иконку.
4. В Zod-схеме: `z.boolean().optional()`.
5. В `defaultValues`: `is_active: true`.

**✅ ПРАВИЛЬНО:**
```tsx
// Zod-схема
const doctypeSchema = z.object({
  is_active: z.boolean().optional(),
});

// defaultValues
const CREATE_DEFAULTS = {
  is_active: true,
};

// Компонент
<Controller
  name="is_active"
  control={control}
  render={({ field }) => (
    <>
      <Switch
        id="is_active"
        checked={field.value}
        onCheckedChange={field.onChange}
      />
      <Label
        htmlFor="is_active"
        className={`flex items-center gap-2 cursor-pointer font-medium transition-colors ${
          field.value
            ? "text-green-600 dark:text-green-400"
            : "text-red-500 dark:text-red-400"
        }`}
      >
        {field.value ? (
          <>
            <CheckCircle2 className="h-4 w-4" />
            Активен
          </>
        ) : (
          <>
            <PauseCircle className="h-4 w-4" />
            Неактивен
          </>
        )}
      </Label>
    </>
  )}
/>
```

**❌ НЕПРАВИЛЬНО:**
```tsx
{/* ❌ Использование .default() в Zod */}
is_active: z.boolean().default(true) // ❌ Может вызвать проблемы с типами

{/* ❌ Отсутствие визуальной обратной связи */}
<Switch checked={field.value} onCheckedChange={field.onChange} />
{/* Нет Label с иконкой и цветом */}
```

**Обоснование:** Визуальная обратная связь (цвет, иконка) помогает пользователю мгновенно понять текущее состояние переключателя.

---

## Правило №35: Вынесение модальных окон в отдельный компонент

**Суть:** Модальное окно создания/редактирования всегда выносится в отдельный компонент для разделения ответственности.

**Строгие требования:**
1. Модалка создаётся в отдельном файле: `EditXxxModal.tsx`.
2. Страница списка отвечает только за управление состоянием открытия и передачу `initialData`.
3. Обязательные пропсы: `open`, `onOpenChange`, `initialData`, `onSaved`.
4. Вся логика формы, валидации и мутаций инкапсулирована в модалке.

**✅ ПРАВИЛЬНО:**
```tsx
// DoctypesPage.tsx — только управление состоянием
const [isModalOpen, setIsModalOpen] = useState(false);
const [editingDoctype, setEditingDoctype] = useState<DoctypeResponseSchema | null>(null);

const openEdit = (item: DoctypeResponseSchema) => {
  setEditingDoctype(item);
  setIsModalOpen(true);
};

<EditDoctypeModal
  open={isModalOpen}
  onOpenChange={setIsModalOpen}
  initialData={editingDoctype}
  onSaved={handleSaved}
/>

// EditDoctypeModal.tsx — вся логика формы
interface EditDoctypeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialData: DoctypeResponseSchema | null;
  onSaved: (id: string, name?: string) => Promise<void>;
}

export const EditDoctypeModal = ({ open, onOpenChange, initialData, onSaved }) => {
  const { reset } = useForm<DoctypeFormData>({ defaultValues: CREATE_DEFAULTS });
  
  useEffect(() => {
    if (open) {
      if (initialData) {
        reset({ ...initialData });
      } else {
        reset(CREATE_DEFAULTS);
      }
    }
  }, [open, initialData, reset]);
  
  // Логика мутаций, валидация и т.д.
};
```

**❌ НЕПРАВИЛЬНО:**
```tsx
{/* ❌ Вся логика в DoctypesPage.tsx */}
export const DoctypesPage = () => {
  const { control, handleSubmit, reset } = useForm();
  const createMutation = useCreateDoctype();
  const updateMutation = useUpdateDoctype();
  
  const onSubmit = async (data) => { /* 100+ строк */ };
  
  return (
    <div>
      <Table>...</Table>
      <Dialog>
        <form onSubmit={handleSubmit(onSubmit)}>
          {/* Форма прямо в странице */}
        </form>
      </Dialog>
    </div>
  );
};
```

**Обоснование:** Разделение ответственности улучшает читаемость кода, упрощает тестирование и позволяет переиспользовать модалку в других местах.

---

## Правило №36: Безопасная обработка ошибок

**Суть:** Использование `unknown` вместо `any` в блоках обработки ошибок для строгой типизации.

**Строгие требования:**
1. В `catch` и `onError` **запрещено** использовать `any`.
2. Всегда использовать `unknown` с безопасным приведением типа.
3. Приведение типа: `error as { response?: { data?: { detail?: string } } }`.
4. Использовать optional chaining (`?.`) при доступе к полям.
5. Всегда иметь fallback-сообщение.

**✅ ПРАВИЛЬНО:**
```tsx
// В catch
try {
  await mutation.mutateAsync({ data });
} catch (error: unknown) {
  const err = error as { response?: { data?: { detail?: string } } };
  toast({
    variant: "destructive",
    title: "Ошибка",
    description: err?.response?.data?.detail || "Не удалось выполнить действие",
  });
}

// В onError
updateMutation.mutate(
  { data },
  {
    onError: (error: unknown) => {
      const err = error as { response?: { data?: { detail?: string } } };
      toast({
        variant: "destructive",
        title: "Ошибка",
        description: err?.response?.data?.detail || "Не удалось сохранить",
      });
    },
  }
);
```

**❌ НЕПРАВИЛЬНО:**
```tsx
{/* ❌ Использование any */}
catch (error: any) {
  toast({ description: error.response?.data?.detail });
}

{/* ❌ Прямое обращение без приведения */}
catch (error: unknown) {
  toast({ description: error.response.data.detail }); // ❌ Ошибка TypeScript
}

{/* ❌ String(error) */}
catch (error) {
  toast({ description: String(error) }); // ❌ Выведет "[object Object]"
}
```

**Обоснование:** `unknown` заставляет TypeScript требовать явной проверки типа, что предотвращает ошибки runtime. Fallback-сообщение защищает от случаев, когда `detail` отсутствует.

---

## Правило №37: Синхронизация формы при открытии модалки

**Суть:** Синхронизация данных из `initialData` с формой через `useEffect` без вызова `setState` внутри.

**Строгие требования:**
1. `useEffect` с зависимостями `[open, initialData, reset]`.
2. **ЗАПРЕЩЕНО** вызывать `setState` (например, `setSelectedSectionIds`) внутри `useEffect`.
3. Для производных состояний использовать `watch()` из `react-hook-form` или паттерн с `key`.
4. При `initialData === null` вызывать `reset(CREATE_DEFAULTS)`.

**✅ ПРАВИЛЬНО:**
```tsx
// Вариант 1: Интеграция в форму через watch()
const roleSchema = z.object({
  name: z.string(),
  section_ids: z.array(z.string()).optional(),
});

const { reset, watch } = useForm<RoleFormData>({ defaultValues: CREATE_DEFAULTS });

// ✅ Реактивное получение значения из формы
const selectedSectionIds = watch("section_ids") || [];

useEffect(() => {
  if (open) {
    if (initialData) {
      reset({
        name: initialData.name,
        section_ids: initialData.section_ids || [], // ✅ Форма сама это запомнит
      });
    } else {
      reset(CREATE_DEFAULTS);
    }
  }
}, [open, initialData, reset]);

// Вариант 2: Паттерн с key
<TabsContent value="sections" key={initialData?.id || "new"}>
  <SectionSelector
    selectedIds={selectedSectionIds}
    onChange={setSelectedSectionIds}
  />
</TabsContent>
```

**❌ НЕПРАВИЛЬНО:**
```tsx
{/* ❌ Вызов setState внутри useEffect */}
useEffect(() => {
  if (initialData) {
    reset({ name: initialData.name });
    setSelectedSectionIds(initialData.section_ids || []); // ❌ Каскадные рендеры!
  }
}, [initialData, reset]);
```

**Обоснование:** Вызов `setState` внутри `useEffect` вызывает каскадные рендеры и предупреждение React. Использование `watch()` обеспечивает единый источник истины в `react-hook-form`.

## Правило №38: Асинхронная инициализация таблиц с отдельной загрузкой данных
Суть: Если в форме (модалке, странице) присутствует таблица или список, данные для которого загружаются **отдельным API-запросом** (не приходят вместе с основной сущностью), инициализация локального состояния-черновика должна происходить **только после завершения загрузки**. В противном случае возникает **асинхронный разрыв (async gap)**: компонент монтируется, `useState` инициализируется пустым массивом, и только потом приходят реальные данные — но `useState` уже зафиксировал начальное значение и игнорирует последующие изменения. Это особенно критично при **F5 (полной перезагрузке страницы)**, когда кэш React Query пуст.
Строгие требования:
1. `useState` начинается с пустого значения (или значения по умолчанию), а **не** с `initialData`, полученного из API.
2. `useRef` хранит ID сущности, для которой уже проведена инициализация (защита от повторной инициализации при фоновых refetch'ах).
3. `useEffect` синхронизации ждёт выполнения двух условий:
   - `!isLoading` — данные загружены
   - `data !== undefined` — данные существуют
4. **Спиннер** отображается вместо таблицы/списка, пока `isLoading === true`. Это физически предотвращает рендер с пустыми данными.
5. Условие `lastInitializedRef.current !== entityId` гарантирует, что инициализация произойдёт ровно один раз для каждой конкретной сущности.
6. Сброс состояния при закрытии модалки/переходе на другую сущность: `setState([])` + `lastInitializedRef.current = null`.
✅ ПРАВИЛЬНО:
// 1. Загрузка данных с флагом isLoading
 const { data: itemsData, isLoading } = useGetItemsQuery({ entityId });
 // 2. Вычисление начального черновика (мемоизировано, но НЕ используется в useState)
 const initialDraft = useMemo(() => {
   return (itemsData?.items ?? []).map((item) => ({
     id: item.id,
     name: item.name,
     markedForDeletion: false,
   }));
 }, [itemsData]);
 // 3. Состояние черновика начинается ПУСТЫМ
 const [draft, setDraft] = useState<ItemDraft[]>([]);
 // 4. Ref для отслеживания инициализированной сущности
 const lastInitializedId = useRef<string | null>(null);
 // 5. useEffect синхронизации: ждём загрузки перед инициализацией
 useEffect(() => {
   if (open && entityId) {
     // ✅ КРИТИЧНО: ждём завершения загрузки
     if (!isLoading && itemsData) {
       if (lastInitializedId.current !== entityId) {
         setDraft(initialDraft);
         lastInitializedId.current = entityId;
       }
     }
   } else {
     // Сброс при закрытии
     setDraft([]);
     lastInitializedId.current = null;
   }
 }, [open, entityId, initialDraft, isLoading, itemsData]);
 // 6. Спиннер вместо рендера таблицы
 {isLoading ? (
   <div className="flex items-center justify-center h-40">
     <Loader2 className="h-6 w-6 animate-spin" />
   </div>
 ) : (
   <ItemsTable items={draft} onChange={setDraft} />
 )}
❌ НЕПРАВИЛЬНО:
// ❌ ОШИБКА 1: useState инициализируется из данных, которые ещё не загружены
 const [draft, setDraft] = useState<ItemDraft[]>(initialDraft);
 // При F5 initialDraft === [], и useState зафиксирует это значение навсегда
 // ❌ ОШИБКА 2: Нет ожидания загрузки в useEffect
 useEffect(() => {
   if (open && entityId) {
     setDraft(initialDraft); // ❌ Срабатывает до загрузки данных
   }
 }, [open, entityId]);
 // ❌ ОШИБКА 3: Рендер таблицы с пустыми данными
 <ItemsTable items={draft} onChange={setDraft} />
 // Пользователь видит пустую таблицу, потом она "мигает" при загрузке
 // ❌ ОШИБКА 4: Нет защиты от повторной инициализации
 useEffect(() => {
   setDraft(initialDraft); // ❌ Срабатывает на каждый refetch, затирая черновик
 }, [initialDraft]);
Обоснование:
1. **F5-проблема**: При полной перезагрузке страницы кэш React Query пуст. `useQuery` возвращает `data: undefined, isLoading: true`. Если `useState` инициализируется из `initialDraft`, который вычислен из `undefined`, он получает `[]`. Когда данные приходят через 50-200 мс, `initialDraft` пересчитывается, но `useState` **игнорирует** новое значение — он инициализируется только один раз при маунте.
2. **Мигание UI**: Без спиннера пользователь видит пустую таблицу, которая через мгновение заполняется. Это создаёт ощущение "глючного" интерфейса.
3. **Потеря черновика**: Без `lastInitializedRef` каждый фоновый refetch (например, при `invalidateQueries`) будет перезаписывать черновик пользователя, если он уже начал редактирование.
4. **Универсальность паттерна**: Этот паттерн применим к любым таблицам/спискам с отдельной загрузкой: пользователи роли, товары заказа, документы в папке, участники события и т.д.
Чек-лист применения:
Перед коммитом проверьте, что в компоненте с таблицей отдельной загрузки:
- [ ] `useState<...>([])` — пустое начальное значение
- [ ] `useRef<string | null>(null)` — для отслеживания инициализации
- [ ] `useEffect` проверяет `!isLoading && data` перед `setState`
- [ ] Условие `lastInitializedRef.current !== entityId` защищает от повторной инициализации
- [ ] Спиннер отображается вместо таблицы при `isLoading === true`
- [ ] Сброс `setState([])` + `ref.current = null` при закрытии модалки



## Правило №39: Паттерн «Название-ссылка» с пессимистической блокировкой редактирования

**Суть:** В таблицах документных модулей (реализующих контракт документов из ТЗ §3.3 + жизненный цикл) колонка «Название» оформляется как **кликабельная ссылка**, открывающая форму редактирования. Отдельная кнопка «Редактировать» (иконка-карандаш) в колонке «Действия» **не требуется**. Открытие формы сопровождается **атомарным захватом пессимистической блокировки** (`POST /{doctype}/{id}/lock`). Если документ уже заблокирован другим пользователем (423), форма открывается в режиме **только для чтения** (`readOnly`) с визуальным предупреждением. При закрытии формы блокировка освобождается (`DELETE /{doctype}/{id}/lock`).

Правило применяется к модулям, наследующим `DocumentLifecycleMixin` (поле `editing_by_user_id` + `editing_since` + `@property is_editing_locked`). Эталонная реализация — модуль `notes`.

---

### Строгие требования

#### 1. Колонка «Название» — кликабельная ссылка

1.1. Название документа в первой колонке таблицы оборачивается в `<button type="button">` (не `<a>` без `href`, не `<div onClick>`).

1.2. Обязательные CSS-классы ссылки:
```
text-left text-link hover:text-link-hover hover:underline underline-offset-2 font-medium cursor-pointer w-full truncate block focus:ring-link focus:outline-none focus:ring-2 focus:ring-offset-1 rounded-sm transition-colors
```
примечание: Цвет ссылки задаётся переменными --link/--link-hover и адаптируется к активной тёмной палитре

1.3. Обязательный атрибут `title={item.title}` для показа полного текста при обрезании.

1.4. Иконка замка `🔒` (`Lock` из `lucide-react`) отображается **рядом с названием**, если `item.is_editing_locked === true`.

#### 2. Колонка «Действия» — только вторичные операции

2.1. Кнопка «Редактировать» (`<Pencil>`) **удалена** из колонки «Действия».

2.2. В колонке «Действия» остаются только деструктивные и специфичные операции: удаление (`<Trash2>`), делегирование, копирование.

2.3. Ширина колонки «Действия» уменьшается (обычно до `80px` вместо `140px`).

#### 3. Открытие формы с блокировкой

3.1. При клике на название **сначала** проверяется `item.is_editing_locked`:
- если `true` → сразу открыть в `readOnly` (не вызывать `/lock`)
- если `false` → вызвать `POST /{doctype}/{id}/lock`

3.2. При успешном захвате (200) — открыть модалку в режиме редактирования (`readOnly={false}`).

3.3. При 423 ошибке — открыть модалку в режиме **только чтения** (`readOnly={true}`) + показать деструктивный toast с пояснением.

3.4. При иных ошибках — показать деструктивный toast, модалку **не открывать**.

#### 4. Режим «только чтение» в модалке

4.1. Модалка принимает обязательный проп `readOnly?: boolean` (по умолчанию `false`).

4.2. Все поля формы получают `disabled={readOnly}`.

4.3. При `readOnly === true`:
- В заголовке: «Просмотр {сущность} (только чтение)»
- Показывается `<Alert variant="destructive">` с текстом о блокировке
- Кнопка «Сохранить» **не рендерится**
- Кнопка «Отмена» заменяется на «Закрыть»

4.4. В `onSubmit` обязательна защита: `if (readOnly) return;`

#### 5. Освобождение блокировки

5.1. При закрытии модалки, если блокировка была захвачена (`!readOnly`), вызывается `DELETE /{doctype}/{id}/lock`.

5.2. Ошибки освобождения **игнорируются** (таймаут 30 минут всё равно снимет блокировку).

5.3. После освобождения состояние `editingNote` сбрасывается в `null`, `readOnly` в `false`.

#### 6. Обработка ошибок в модалке

6.1. При сохранении (`PUT`) обработка статусов:
- `409` → «Документ был изменён другим пользователем. Обновите страницу…»
- `423` → «Документ сейчас редактируется другим пользователем…»
- иные → `detail` из ответа или дефолтное сообщение

---

### ✅ ПРАВИЛЬНО

#### Фрагмент страницы списка (`NotesPage.tsx`)

```tsx
// ✅ Состояние для режима только чтения
const [readOnly, setReadOnly] = useState(false);

const acquireLockMutation = useAcquireNoteLockNotesNoteIdLockPost();
const releaseLockMutation = useReleaseNoteLockNotesNoteIdLockDelete();

// ✅ Открытие модалки с проверкой и захватом блокировки
const openEdit = async (item: NoteResponseSchema) => {
  setEditingNote(item);

  // 1. Если документ уже заблокирован — сразу открываем в readOnly
  if (item.is_editing_locked) {
    setReadOnly(true);
    setIsModalOpen(true);
    toast({
      variant: "destructive",
      title: "Документ занят",
      description: "Документ редактируется другим пользователем. Открыт в режиме только для чтения.",
    });
    return;
  }

  // 2. Документ свободен — пытаемся захватить блокировку
  try {
    await acquireLockMutation.mutateAsync({ noteId: item.id });
    setReadOnly(false);
    setIsModalOpen(true);
  } catch (error: unknown) {
    const err = error as { response?: { status?: number; data?: { detail?: string } } };

    if (err?.response?.status === 423) {
      // Блокировка захвачена между проверкой и вызовом — открываем в readOnly
      setReadOnly(true);
      setIsModalOpen(true);
      toast({
        variant: "destructive",
        title: "Документ занят",
        description: "Документ редактируется другим пользователем. Открыт в режиме только для чтения.",
      });
    } else {
      toast({
        variant: "destructive",
        title: "Ошибка блокировки",
        description: err?.response?.data?.detail || "Не удалось заблокировать документ",
      });
    }
  }
};

// ✅ Освобождение блокировки при закрытии модалки
const handleModalClose = async (open: boolean) => {
  if (!open && editingNote && !readOnly) {
    try {
      await releaseLockMutation.mutateAsync({ noteId: editingNote.id });
    } catch {
      // Игнорируем ошибки освобождения (таймаут всё равно снимет)
    }
  }

  setIsModalOpen(open);
  if (!open) {
    setEditingNote(null);
    setReadOnly(false);
  }
};
```

#### Фрагмент таблицы (`NotesPage.tsx`)

```tsx
<TableBody>
  {items.map((item) => (
    <TableRow
      key={item.id}
      className={
        highlightedNoteId === item.id
          ? "bg-yellow-100 dark:bg-yellow-900/30 transition-colors duration-300"
          : ""
      }
    >
      {/* ✅ Название как кликабельная ссылка */}
      <TableCell style={{ width: widths.title }} className="py-1 align-top overflow-hidden">
        <button
          type="button"
          onClick={() => openEdit(item)}
          className="text-left text-blue-600 hover:text-blue-800 hover:underline underline-offset-2 font-medium cursor-pointer w-full truncate block focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1 rounded-sm transition-colors"
          title={item.title}
        >
          {item.is_editing_locked && (
            <Lock className="inline h-3 w-3 mr-1 text-amber-500" />
          )}
          {item.title}
        </button>
      </TableCell>

      {/* Другие колонки: номер, дата, статус, раздел, обновлено */}
      {/* ... */}

      {/* ✅ Колонка Действия — только удаление */}
      <TableCell style={{ width: widths.actions }} className="py-1 align-top">
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-destructive hover:text-destructive"
            onClick={() => setDeleteNoteId(item.id)}
            title="Удалить"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </TableCell>
    </TableRow>
  ))}
</TableBody>
```

#### Фрагмент модалки (`EditNoteModal.tsx`)

```tsx
interface EditNoteModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialData: NoteResponseSchema | null;
  onSaved: (id: string, title?: string) => Promise<void>;
  readOnly?: boolean;
}

export const EditNoteModal = ({
  open,
  onOpenChange,
  initialData,
  onSaved,
  readOnly = false,
}: EditNoteModalProps) => {
  // ...

  const onSubmit = async (formData: NoteFormData) => {
    if (readOnly) return; // ✅ Защита от сохранения в режиме только чтения
    // ... логика сохранения
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {readOnly
              ? "Просмотр заметки (только чтение)"
              : initialData
              ? "Редактировать заметку"
              : "Новая заметка"}
          </DialogTitle>
        </DialogHeader>

        {/* ✅ Предупреждение в режиме только чтения */}
        {readOnly && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Документ заблокирован</AlertTitle>
            <AlertDescription>
              Документ редактируется другим пользователем. Вы можете только просматривать данные.
            </AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" id="note-form">
          {/* Все поля получают disabled={readOnly} */}
          <Controller
            name="title"
            control={control}
            render={({ field }) => (
              <Input
                id="title"
                {...field}
                placeholder="Введите название заметки"
                disabled={readOnly}
              />
            )}
          />
          {/* ... остальные поля */}
        </form>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
            {readOnly ? "Закрыть" : "Отмена"}
          </Button>
          {/* ✅ Кнопка Сохранить не рендерится в режиме только чтения */}
          {!readOnly && (
            <Button
              type="submit"
              form="note-form"
              disabled={isSubmitting || createMutation.isPending || updateMutation.isPending}
            >
              {(isSubmitting || createMutation.isPending || updateMutation.isPending) && (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              )}
              {initialData ? "Сохранить" : "Создать"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
```

#### Обработка ошибок сохранения в модалке

```tsx
} catch (error: unknown) {
  let message = "Не удалось сохранить заметку";
  const err = error as { response?: { data?: { detail?: string }; status?: number } };
  const status = err?.response?.status;
  const detail = err?.response?.data?.detail;

  if (status === 409) {
    message = "Документ был изменён другим пользователем. Обновите страницу и попробуйте снова.";
  } else if (status === 423) {
    message = "Документ сейчас редактируется другим пользователем. Попробуйте позже.";
  } else if (detail) {
    message = detail;
  }

  toast({
    variant: "destructive",
    title: "Ошибка сохранения",
    description: message,
  });
}
```

---

### ❌ НЕПРАВИЛЬНО

```tsx
{/* ❌ ОШИБКА 1: Отдельная кнопка "Редактировать" в колонке "Действия" */}
<TableCell>
  <div className="truncate">{item.title}</div>
</TableCell>
<TableCell>
  <Button onClick={() => openEdit(item)}>
    <Pencil className="h-4 w-4" />
  </Button>
</TableCell>

{/* ❌ ОШИБКА 2: Название как <div> или <a> без href */}
<div onClick={() => openEdit(item)} className="cursor-pointer">
  {item.title}
</div>
<a onClick={() => openEdit(item)}>{item.title}</a>

{/* ❌ ОШИБКА 3: Захват блокировки без проверки is_editing_locked */}
const openEdit = async (item: NoteResponseSchema) => {
  // Всегда вызываем /lock, даже если документ уже заблокирован
  // → лишний запрос, лишний шанс на гонку
  await acquireLockMutation.mutateAsync({ noteId: item.id });
  setIsModalOpen(true);
};

{/* ❌ ОШИБКА 4: При 423 показываем ошибку и не открываем модалку */}
} catch (error: unknown) {
  const err = error as { response?: { status?: number } };
  if (err?.response?.status === 423) {
    // ❌ Пользователь не может даже просмотреть документ
    toast({ variant: "destructive", title: "Документ занят" });
    return;
  }
}

{/* ❌ ОШИБКА 5: Модалка не имеет пропа readOnly */}
<EditNoteModal
  open={isModalOpen}
  onOpenChange={setIsModalOpen}
  initialData={editingNote}
  onSaved={handleSaved}
  // Нет readOnly — нельзя открыть в режиме только чтения
/>

{/* ❌ ОШИБКА 6: В режиме readOnly кнопка "Сохранить" всё равно рендерится */}
<DialogFooter>
  <Button type="submit" form="note-form" disabled={readOnly}>
    Сохранить
  </Button>
</DialogFooter>

{/* ❌ ОШИБКА 7: Блокировка не освобождается при закрытии модалки */}
const handleModalClose = (open: boolean) => {
  setIsModalOpen(open);
  // Нет вызова DELETE /{doctype}/{id}/lock
};

{/* ❌ ОШИБКА 8: Ошибка освобождения блокировки показывается пользователю */}
try {
  await releaseLockMutation.mutateAsync({ noteId: editingNote.id });
} catch (error: unknown) {
  // ❌ Не нужно показывать пользователю ошибки освобождения
  toast({ variant: "destructive", title: "Ошибка освобождения блокировки" });
}

{/* ❌ ОШИБКА 9: Отсутствие защиты от сохранения в режиме только чтения */}
const onSubmit = async (formData: NoteFormData) => {
  // Нет проверки `if (readOnly) return;`
  // Если пользователь каким-то образом отправит форму — сохранение пройдёт
  await updateMutation.mutateAsync({ ... });
};
```

---

### Обоснование

#### Почему название-ссылка, а не кнопка-карандаш?

| Аспект | Кнопка-карандаш | Название-ссылка |
|--------|-----------------|-----------------|
| **Горизонтальное пространство** | Занимает 40-60px в колонке «Действия» | Экономит место — колонка «Действия» сокращается до 80px |
| **Ментальная модель** | Пользователь ищет кнопку в правой части | Пользователь кликает на сам объект (естественно, как в файловых менеджерах) |
| **Скорость взаимодействия** | Два шага: найти строку → найти кнопку | Один шаг: кликнуть на название |
| **Доступность** | `<button>` с `title` | `<button>` с `title` + `focus:ring` для клавиатурной навигации |

#### Почему пессимистическая блокировка при открытии?

| Аспект | Без блокировки | С блокировкой |
|--------|----------------|---------------|
| **Конфликт** | Пользователь узнаёт о конфликте при сохранении (409) | Пользователь узнаёт о конфликте сразу при открытии (423 → readOnly) |
| **Потеря работы** | 10 минут редактирования могут быть потеряны | Пользователь сразу видит, что документ занят, и не тратит время |
| **Визуальная индикация** | Нет | Иконка 🔒 в списке + предупреждение в модалке |
| **Атомарность** | Нет гарантии | `UPDATE ... WHERE ... RETURNING` гарантирует атомарный захват |

#### Почему режим «только чтение», а не запрет открытия?

Пользователь может **хотеть просмотреть** документ, даже если не может его редактировать. Запрет открытия (показ только ошибки) ухудшает UX. Режим `readOnly` позволяет:
- Ознакомиться с содержимым документа
- Понять, кто сейчас редактирует (через иконку замка в списке)
- Вернуться позже, когда блокировка истечёт (таймаут 30 минут)

#### Связь с другими правилами

| Правило | Связь |
|---------|-------|
| №11 (Компактные таблицы) | `py-1 align-top truncate` для ячейки названия |
| №13 (Фиксированная ширина) | `style={{ width: widths.title }}` для колонки |
| №17/23 (Подсветка строки) | Работает вместе с подсветкой |
| №29 (Изменяемая ширина) | Колонка «Название» участвует в ресайзе |
| №35 (Вынесение модалок) | `readOnly` — это дополнительный проп к стандартному контракту |
| №36 (Безопасная обработка ошибок) | `error as { response?: ... }` с `unknown` |
| Backend №31 (CRUDBase) | CRUD-методы блокировки наследуют паттерн |
| ТЗ §3.3 | Требует `DocumentLifecycleMixin` в модели |
| ТЗ §12.2 | Аудит операций с документом |

---

### Чек-лист применения

Перед коммитом документного модуля проверьте:

- [ ] Колонка «Название» — `<button type="button">` со всеми ссылочными классами
- [ ] Иконка `Lock` отображается при `item.is_editing_locked`
- [ ] Кнопка «Редактировать» удалена из колонки «Действия»
- [ ] Ширина колонки «Действия» уменьшена (~80px)
- [ ] `openEdit` проверяет `item.is_editing_locked` перед вызовом `/lock`
- [ ] При 423 модалка открывается в `readOnly` с деструктивным toast
- [ ] При иных ошибках модалка не открывается
- [ ] Модалка принимает проп `readOnly?: boolean`
- [ ] Все поля формы имеют `disabled={readOnly}`
- [ ] При `readOnly` рендерится `<Alert variant="destructive">`
- [ ] Кнопка «Сохранить» не рендерится при `readOnly`
- [ ] В `onSubmit` есть защита `if (readOnly) return;`
- [ ] При закрытии модалки вызывается `DELETE /{doctype}/{id}/lock` (если блокировка была захвачена)
- [ ] Ошибки освобождения блокировки игнорируются
- [ ] В `catch` обработки сохранения обрабатываются статусы 409 и 423
- [ ] Бэкенд: `save_with_version` проверяет `editing_by_user_id` перед сохранением
- [ ] Бэкенд: `mark_deleted` проверяет `editing_by_user_id` перед удалением

---

### Область применения

Правило №39 применяется **только** к модулям, реализующим контракт документов (ТЗ §3.3 + жизненный цикл):
- ✅ `notes` (эталон)
- ✅ будущие типы документов (`invoices`, `contracts`, `deals` и т.д.)

**Не применяется** к справочникам и административным модулям:
- ❌ `doctypes`, `roles`, `tenants`, `users`, `domains`, `sections`, `permissions` — для них остаётся паттерн с кнопкой-карандашом, так как у них нет пессимистической блокировки и сценария «документ занят»

#### Это правило является логическим продолжением Правил №35 и №37 и полностью соответствует ТЗ версии 2.0. Любое отклонение при реализации документного модуля будет считаться нарушением архитектуры.


## Правило №41: Общие требования к формам и уведомлениям на фронтенде

**Суть:** Все формы и пользовательские уведомления на фронтенде обязаны следовать единому технологическому стандарту: управление формами через `react-hook-form`, валидация через `zodResolver` с Zod-схемами, сложные поля через `<Controller>`, уведомления через `useToast()` из `shadcn/ui`. Запрещены «голые» `useState` для форм, ручная валидация, нативные `alert()`/`confirm()`/`console.log()` для пользователя и самописные компоненты уведомлений.

Правило является обобщающим и устанавливает базовый стандарт, на который ссылаются специализированные правила (№12, №20, №22, №27, №34, №35, №36, №37, №38, №39).

---

### Строгие требования

#### 1. Управление формами

1.1. Все формы (создание, редактирование, фильтры) обязаны использовать `useForm()` из `react-hook-form`.

1.2. Валидация обязательно выполняется через `zodResolver` из `@hookform/resolvers/zod` с Zod-схемой.

1.3. Схема валидации объявляется через `z.object({...})` и экспортируется как отдельная константа (`noteFormSchema`, `roleSchema` и т.д.).

1.4. Тип формы выводится из схемы: `type FormData = z.infer<typeof schema>`.

1.5. `defaultValues` формы объявляются как константа `CREATE_DEFAULTS` вне компонента или в самом его начале (детали — Правило №20).

#### 2. Использование `<Controller>` и `register`

2.1. Для полей, которые **не являются** нативными HTML-элементами с поддержкой `onChange`/`value` (справочники `ReferenceSelect`, переключатели `Switch`, `Select`, `Textarea` с кастомной логикой, массивы тегов), обязателен `<Controller>` из `react-hook-form`.

2.2. В проекте устоялся паттерн использования `<Controller>` для **всех** полей формы, включая простые `<Input>`. Это обеспечивает единообразие кода и упрощает рефакторинг.

2.3. Запрещено смешивать подходы в одной форме (часть полей через `register`, часть через `Controller`), если это не обосновано спецификой поля.

#### 3. Отображение ошибок валидации

3.1. Ошибки валидации обязаны отображаться **под соответствующим полем**.

3.2. Для отображения используется `<p className="text-xs text-destructive">` с текстом `errors.{fieldName}.message`.

3.3. Проверка наличия ошибки выполняется через `&&`: `{errors.name && <p>...</p>}`.

#### 4. Состояние загрузки формы

4.1. Кнопка отправки формы обязана быть заблокирована во время отправки через `disabled={isSubmitting}` из `formState`.

4.2. При блокировке рекомендуется отображать иконку загрузки `<Loader2 className="animate-spin" />`.

4.3. Текст кнопки может меняться в зависимости от состояния (например, «Сохранение...» / «Сохранить»).

#### 5. Уведомления пользователю

5.1. Все уведомления пользователю обязаны использовать `useToast()` из `@/components/ui/use-toast` (shadcn/ui).

5.2. Запрещены:
- Нативные `alert()`, `confirm()`, `prompt()`
- `console.log()` / `console.error()` для отображения информации пользователю
- Самописные компоненты уведомлений (кастомные `<div>` с анимацией)
- Сторонние библиотеки уведомлений (react-toastify, notistack и т.д.)

5.3. Для ошибок используется `variant: "destructive"`.

5.4. Для успешных операций используется стандартный вариант без `variant`.

5.5. Каждое уведомление обязано иметь `title` и (при необходимости) `description`.

5.6. При ошибке из блока `catch`/`onError` применяется безопасная обработка через `unknown` (Правило №36).

#### 6. Сброс формы

6.1. После успешной отправки формы вызывается `reset(CREATE_DEFAULTS)` (детали — Правило №20).

6.2. При закрытии модалки вызывается `reset(CREATE_DEFAULTS)` (детали — Правило №20).

6.3. При открытии модалки в режиме редактирования вызывается `reset({...})` с данными из `initialData` (детали — Правило №37).

---

### ✅ ПРАВИЛЬНО

#### Пример 1: Полная форма создания с валидацией

```tsx
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/use-toast";

// ✅ Zod-схема валидации
const roleSchema = z.object({
  name: z.string().min(3, "Минимум 3 символа").max(100),
  description: z.string().optional(),
  tenant_id: z.string().min(1, "Выберите организацию"),
});

type RoleFormData = z.infer<typeof roleSchema>;

// ✅ Константа вне компонента
const CREATE_DEFAULTS: RoleFormData = {
  name: "",
  description: "",
  tenant_id: "",
};

export const CreateRoleModal = ({ open, onOpenChange, onRoleSaved }) => {
  const { toast } = useToast(); // ✅ Toast из shadcn/ui

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<RoleFormData>({
    resolver: zodResolver(roleSchema), // ✅ Валидация через Zod
    defaultValues: CREATE_DEFAULTS,
  });

  const createMutation = useCreateRoleRolesPost(); // ✅ Orval-хук (Правило №9)

  const onSubmit = async (formData: RoleFormData) => {
    try {
      await createMutation.mutateAsync({ data: formData });
      toast({ title: "Роль успешно создана" }); // ✅ Уведомление через useToast
      reset(CREATE_DEFAULTS); // ✅ Сброс формы
      onOpenChange(false);
      onRoleSaved();
    } catch (error: unknown) {
      // ✅ Безопасная обработка ошибок (Правило №36)
      const err = error as { response?: { data?: { detail?: string } } };
      toast({
        variant: "destructive",
        title: "Ошибка",
        description: err?.response?.data?.detail || "Не удалось создать роль",
      });
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" id="role-form">
      {/* ✅ Поле через Controller (единый паттерн проекта) */}
      <div className="space-y-2">
        <Label htmlFor="name">
          Название <span className="text-destructive">*</span>
        </Label>
        <Controller
          name="name"
          control={control}
          render={({ field }) => (
            <Input
              id="name"
              {...field}
              placeholder="Введите название роли"
            />
          )}
        />
        {/* ✅ Ошибка валидации под полем */}
        {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="description">Описание</Label>
        <Controller
          name="description"
          control={control}
          render={({ field }) => (
            <Input
              id="description"
              {...field}
              value={field.value ?? ""}
              placeholder="Введите описание"
            />
          )}
        />
        {errors.description && <p className="text-xs text-destructive">{errors.description.message}</p>}
      </div>

      <Button
        type="submit"
        form="role-form"
        disabled={isSubmitting}  // ✅ Блокировка во время отправки
      >
        {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {isSubmitting ? "Создание..." : "Создать"}
      </Button>
    </form>
  );
};
```

#### Пример 2: Уведомления через `useToast()`

```tsx
const { toast } = useToast();

// ✅ Успешное уведомление
toast({ title: "Роль создана" });

// ✅ Уведомление с описанием
toast({
  title: "Роль создана",
  description: "Теперь назначьте её пользователям",
});

// ✅ Уведомление об ошибке
toast({
  variant: "destructive",
  title: "Ошибка",
  description: "Не удалось создать роль",
});

// ✅ Уведомление с действием (кнопкой) — Правило №18
toast({
  title: "Сохранено",
  description: "Запись находится на странице 5",
  action: (
    <Button variant="outline" size="sm" onClick={() => setPage(5)}>
      Перейти
    </Button>
  ),
});

// ✅ Безопасная обработка ошибок (Правило №36)
} catch (error: unknown) {
  const err = error as { response?: { data?: { detail?: string } } };
  toast({
    variant: "destructive",
    title: "Ошибка сохранения",
    description: err?.response?.data?.detail || "Не удалось выполнить действие",
  });
}
```

#### Пример 3: Сложное поле через `<Controller>` (справочник)

```tsx
{/* ✅ Справочник через Controller с актуальной сигнатурой (Правило №27) */}
<Controller
  name="tenant_id"
  control={control}
  render={({ field }) => (
    <>
      <ReferenceSelect
        fetchFn={async (params) => {
          const response = await getTenantsTenantsGet(params);
          return {
            items: response?.data?.items ?? [],
            total: response?.data?.total ?? 0,
          };
        }}
        queryKey={["tenants", "active"]}
        value={field.value}
        onValueChange={field.onChange}
        placeholder="Выберите организацию..."
        selectedLabel={initialData?.tenant_name ?? "Выберите организацию..."}
        heading="Организации"
        limit={50}
        columns={[{ column: "description", label: "Описание" }]}
      />
      {errors.tenant_id && (
        <p className="text-xs text-destructive">{errors.tenant_id.message}</p>
      )}
    </>
  )}
/>
```

---

### ❌ НЕПРАВИЛЬНО

```tsx
{/* ❌ ОШИБКА 1: Использование "голых" useState для формы */}
export const CreateRoleModal = () => {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [tenantId, setTenantId] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = () => {
    if (name.length < 3) {
      setError("Минимум 3 символа"); // ❌ Ручная валидация
      return;
    }
    // ... отправка
  };

  return (
    <div>
      <Input value={name} onChange={(e) => setName(e.target.value)} />
      {error && <p>{error}</p>}
    </div>
  );
};
// Почему плохо: нет типобезопасности, ручная валидация, дублирование кода,
// невозможно переиспользовать логику.

{/* ❌ ОШИБКА 2: Использование alert() для пользователя */}
const handleSave = async () => {
  await createMutation.mutateAsync({ data });
  alert("Роль создана!"); // ❌ Нативное уведомление
};
// Почему плохо: блокирует UI, выглядит чужеродно, не поддерживает тёмную тему.

{/* ❌ ОШИБКА 3: Самописный компонент уведомлений */}
const [showToast, setShowToast] = useState(false);
// ... кастомный <div> с анимацией
// Почему плохо: дублирует функциональность, не поддерживает тёмную тему,
// требует самостоятельного управления жизненным циклом.

{/* ❌ ОШИБКА 4: Использование console для пользователя */}
const handleSave = async () => {
  try {
    await createMutation.mutateAsync({ data });
    console.log("Успешно сохранено"); // ❌ Пользователь этого не увидит
  } catch (error) {
    console.error("Ошибка сохранения", error); // ❌ Пользователь этого не увидит
  }
};

{/* ❌ ОШИБКА 5: Использование any в обработке ошибок */}
} catch (error: any) {
  toast({ description: error.response?.data?.detail }); // ❌ Нарушение Правила №36
}

{/* ❌ ОШИБКА 6: Отсутствие блокировки кнопки во время отправки */}
<Button type="submit">Сохранить</Button>
// ❌ Пользователь может кликнуть дважды → дублирующийся запрос

{/* ❌ ОШИБКА 7: Ошибки валидации не отображаются под полями */}
<Controller
  name="name"
  control={control}
  render={({ field }) => <Input {...field} />}
/>
// ❌ Пользователь не видит, почему форма не отправляется

{/* ❌ ОШИБКА 8: Смешение register и Controller без обоснования */}
<Input {...register("name")} />                    {/* ❌ Через register */}
<Controller name="tenant_id" control={control} />  {/* Через Controller */}
{/* Нарушение единообразия: в проекте устоялся паттерн использования <Controller> для всех полей */}

{/* ❌ ОШИБКА 9: Устаревшая сигнатура ReferenceSelect */}
<ReferenceSelect
  endpoint="/api/v1/tenants"       {/* ❌ Такого пропа нет */}
  value={field.value}
  onChange={field.onChange}         {/* ❌ Правильно: onValueChange */}
  placeholder="Выберите..."
  {/* ❌ Отсутствует обязательный selectedLabel (Правило №27) */}
/>
```

---

### Обоснование

#### Почему `react-hook-form` + Zod?

| Аспект | `useState` + ручная валидация | `react-hook-form` + Zod |
|--------|-------------------------------|--------------------------|
| Типобезопасность | Нет (все значения — `string`) | ✅ Типы выводятся из схемы |
| Валидация | Ручная, дублируется | ✅ Декларативная, в одном месте |
| Производительность | Перерендер на каждое изменение | ✅ Перерендер только при отправке |
| Переиспользование | Невозможно | ✅ Схемы и хуки переиспользуются |
| Синхронизация с бэкендом | Нет | ✅ Zod ↔ Pydantic (похожий синтаксис) |

#### Почему `useToast()` из `shadcn/ui`?

| Аспект | Нативные `alert()` | Самописные компоненты | `useToast()` |
|--------|---------------------|------------------------|---------------|
| Единообразие стиля | ❌ Чужеродно | ⚠️ Зависит от реализации | ✅ Единый стиль |
| Тёмная тема | ❌ Нет | ⚠️ Нужно реализовать | ✅ Из коробки |
| Неблокирующий | ❌ Блокирует | ✅ | ✅ |
| Поддержка `action` (кнопка) | ❌ Нет | ⚠️ Нужно реализовать | ✅ Из коробки |
| Варианты (`destructive`) | ❌ Нет | ⚠️ Нужно реализовать | ✅ Из коробки |
| Интеграция с React | ❌ Нет | ⚠️ Нужно реализовать | ✅ Из коробки |

#### Почему `<Controller>` для всех полей?

В проекте устоялся паттерн использования `<Controller>` для **всех** полей формы, а не только для сложных. Это обеспечивает:
- **Единообразие кода** — все поля оформлены одинаково, легко читать и рефакторить
- **Лёгкость замены** — если `<Input>` нужно заменить на кастомный компонент, не нужно менять обвязку
- **Доступ к `fieldState`** — можно получить `fieldState.error` для каждого поля
- **Совместимость с Правилом №27** (`ReferenceSelect`) и **Правилом №34** (`Switch`)

---

### Чек-лист применения

При создании любой формы проверьте:

**Управление формой:**
- [ ] Используется ли `useForm()` из `react-hook-form`?
- [ ] Подключен ли `zodResolver` с Zod-схемой?
- [ ] Схема валидации объявлена через `z.object({...})`?
- [ ] Тип формы выведен через `z.infer<typeof schema>`?
- [ ] `defaultValues` объявлены как константа `CREATE_DEFAULTS`?

**Поля формы:**
- [ ] Все поля обёрнуты в `<Controller>` (единый паттерн проекта)?
- [ ] Справочники используют `ReferenceSelect` с актуальной сигнатурой (Правило №27)?
- [ ] Переключатели используют `Switch` с актуальной сигнатурой (Правило №34)?

**Ошибки валидации:**
- [ ] Ошибки отображаются под соответствующими полями?
- [ ] Для отображения используется `<p className="text-xs text-destructive">`?
- [ ] Проверка ошибки выполняется через `&&`?

**Состояние загрузки:**
- [ ] Кнопка отправки заблокирована через `disabled={isSubmitting}`?
- [ ] При блокировке отображается иконка загрузки?

**Уведомления:**
- [ ] Используется ли `useToast()` из `@/components/ui/use-toast`?
- [ ] Отсутствуют ли вызовы `alert()`, `confirm()`, `prompt()`?
- [ ] Отсутствуют ли вызовы `console.log()`/`console.error()` для пользователя?
- [ ] Отсутствуют ли самописные компоненты уведомлений?
- [ ] Для ошибок используется `variant: "destructive"`?
- [ ] Обработка ошибок в `catch`/`onError` использует `unknown` (Правило №36)?

**Сброс формы:**
- [ ] При закрытии модалки вызывается `reset(CREATE_DEFAULTS)` (Правило №20)?
- [ ] При открытии в режиме редактирования вызывается `reset({...})` (Правило №37)?

---

### Связь с другими правилами

| Правило | Связь |
|---------|-------|
| №9 (Orval-хуки) | Мутации формы выполняются через Orval-хуки |
| №12 (Поиск через form) | Частный случай формы для поиска |
| №20 (Сброс формы) | Детализация требования №6 |
| №22 (Разделение состояний поиска) | Разделение `searchInput` и `search` — регулируется Правилом №22, не дублируется здесь |
| №27 (ReferenceSelect) | Справочники через `<Controller>` — детализация требования №2 |
| №34 (Switch) | Переключатели через `<Controller>` — детализация требования №2 |
| №35 (Вынесение модалок) | Формы в модалках выносятся в отдельный компонент |
| №36 (Безопасная обработка ошибок) | Обработка ошибок в `catch`/`onError` |
| №37 (Синхронизация формы) | Синхронизация `initialData` через `useEffect` |
| №38 (Асинхронная инициализация таблиц) | Таблицы с отдельной загрузкой в формах |
| №39 (Название-ссылка) | Документные модалки с блокировкой используют тот же стандарт форм |
| ТЗ §6.2 | Валидация формата тегов через Zod |

---

Это правило является **обязательным** для всех форм в проекте. Любое отклонение (ручная валидация, нативные `alert()`, самописные уведомления) будет считаться нарушением архитектуры и подлежит немедленному исправлению при код-ревью.

---

## Правило №45: Совместимость с React Compiler (предотвращение циклических предупреждений)

## Правило №46: Архитектура сложных форм с множественными источниками данных

### Суть

Сложные формы (модальные окна с вкладками, таблицами, справочниками и черновиками) строятся на строгом разделении трёх типов состояния: **серверного** (React Query), **формы** (React Hook Form) и **локальных черновиков** (`useState` с метаданными). Реактивность обеспечивается через производные значения (`useMemo`, `useWatch`), а не через каскады `setState` в `useEffect`. Каждое пользовательское действие вызывает ровно один ререндер.

Правило является обобщением опыта разработки `EditRoleModal` и обязательно для всех форм, где присутствуют:
- Более одного типа связанных данных (например, роль + разделы + полномочия + пользователи)
- Вкладки с отдельными черновиками
- Индикаторы несохранённых изменений
- Режимы создания/редактирования/копирования

### Строгие требования

#### 1. Разделение состояния

**1.1.** Серверные данные загружаются только через Orval-хуки (`useGetXxx`, `useReadXxx`). Запрещено хранить их в `useState`.

**1.2.** Поля формы управляются только через RHF (`useForm`, `<Controller>`, `useWatch`). Запрещено дублировать значения полей в отдельные `useState`.

**1.3.** Черновики с метаданными (массивы объектов с `markedForDeletion`, `id: undefined` для новых) хранятся в `useState`, но инициализируются только после завершения загрузки данных.

**1.4.** Каждый тип данных имеет ровно один источник истины. Запрещено хранить одно и то же значение в двух местах (например, `section_ids` в форме и в отдельном `useState`).

#### 2. Производные значения

**2.1.** Все вычисляемые значения (индикаторы изменений, фильтрованные списки, подсчёты) реализуются через `useMemo`.

**2.2.** Запрещено использовать `useState` + `useEffect` для значений, которые можно вычислить из существующих данных.

**2.3.** Зависимости `useMemo` должны быть стабильными ссылками:
- Примитивы (`string`, `number`, `boolean`)
- Результаты других `useMemo`
- Значения из `useWatch` (с `defaultValue`)
- Запрещено: функции без `useCallback`, результаты `.filter()`/`.map()` без `useMemo`, `?? []` / `?? {}`

#### 3. Реактивный доступ к полям формы

**3.1.** Для чтения значений полей в рендере используется `useWatch` с `defaultValue`.

**3.2.** Запрещено использовать `watch()` (метод) в зависимостях `useMemo` или в рендере.

**3.3.** Для записи в форму используется `field.onChange` из `<Controller>`.

**3.4.** Запрещено создавать производные значения через `watch("field") ?? []` — это создаёт новый массив на каждом рендере и ломает стабильность зависимостей.

#### 4. Инициализация черновиков

**4.1.** `useState` черновика начинается с пустого массива.

**4.2.** Инициализация из данных происходит в `useEffect` с обязательной проверкой `!isLoading && data`.

**4.3.** Защита от повторной инициализации через `useRef` с идентификатором сущности.

**4.4.** Сброс черновика при закрытии: `setState([])` + `ref.current = null`.

**4.5.** Синхронизация черновика при открытии выполняется в обработчике события (`handleOpenChange`), а не в `useEffect`.

#### 5. Источник истины после сохранения

**5.1.** Ответ мутации сохраняется как `savedOverride` и имеет приоритет над пропом из родителя.

**5.2.** Все индикаторы изменений сравнивают с `effectiveEntity = savedOverride ?? prop ?? null`.

**5.3.** Черновики синхронизируются с ответом сервера после сохранения.

**5.4.** `savedOverride` сбрасывается при открытии новой сущности и при закрытии модалки.

#### 6. Гарантированный перемонт

**6.1.** При открытии модалки увеличивается `sessionKey`.

**6.2.** `key` на корневом элементе модалки включает `sessionKey`.

**6.3.** При закрытии сбрасываются: форма (`reset`), черновики, `savedOverride`, ref-флаги.

#### 7. Индикаторы изменений

**7.1.** Для простых полей (название, описание): сравнение `useWatch` значения с `effectiveEntity?.field`.

**7.2.** Для массивов (разделы): сравнение отсортированных массивов через `JSON.stringify`.

**7.3.** Для черновиков (полномочия, пользователи): сравнение с снапшотом через `JSON.stringify`.

**7.4.** Агрегированный индикатор `hasAnyChanges` объединяет все индикаторы через `||`.

**7.5.** Индикаторы отображаются на вкладках в виде `*` (жёлтый символ в правом верхнем углу триггера).

#### 8. Строгий порядок действий при сохранении

**8.1.** Инвалидация кэшей (`invalidateQueries`) — обновить данные.

**8.2.** Синхронизация черновиков с ответом сервера.

**8.3.** Обновление `savedOverride`.

**8.4.** Закрытие модалки (`onOpenChange(false)`) — только если это режим копирования или создания.

**8.5.** Сброс формы (`reset(CREATE_DEFAULTS)`) — выполняется в `handleOpenChange` при закрытии.

**8.6.** Вызов `onSaved(id, name)` для подсветки в родительском списке.

### ✅ ПРАВИЛЬНО

#### Пример 1: Разделение состояния и реактивные значения

```tsx
import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { useForm, Controller, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

const roleSchema = z.object({
  name: z.string().min(1, "Название обязательно"),
  description: z.string().optional(),
  section_ids: z.array(z.string()).optional(),
});

type RoleFormData = z.infer<typeof roleSchema>;

const CREATE_DEFAULTS: RoleFormData = {
  name: "",
  description: "",
  section_ids: [],
};

export function EditRoleModal({ open, onOpenChange, role, onRoleSaved }) {
  const { control, handleSubmit, reset } = useForm<RoleFormData>({
    resolver: zodResolver(roleSchema),
    defaultValues: CREATE_DEFAULTS,
  });

  // ✅ Паттерн: ключ для гарантированного перемонта
  const [sessionKey, setSessionKey] = useState(0);

  // ✅ Паттерн: источник истины после сохранения
  const [savedRoleOverride, setSavedRoleOverride] = useState(null);
  const effectiveRole = savedRoleOverride ?? role ?? null;

  // ✅ Реактивное чтение через useWatch (не watch!)
  const sectionIds = useWatch({
    control,
    name: "section_ids",
    defaultValue: [],  // ✅ Гарантия типа (не undefined)
  });

  // ✅ Реактивное чтение названия для индикатора изменений
  const watchedName = useWatch({
    control,
    name: "name",
    defaultValue: "",
  });

  // ✅ Индикатор изменений через useMemo со стабильными зависимостями
  const hasSectionChanges = useMemo(() => {
    const initial = (effectiveRole?.section_ids || []).slice().sort();
    const current = sectionIds.slice().sort();
    return JSON.stringify(initial) !== JSON.stringify(current);
  }, [effectiveRole?.section_ids, sectionIds]);

  // ✅ Индикатор для простых полей
  const hasNameChanges = useMemo(() => {
    return (watchedName || "") !== (effectiveRole?.name || "");
  }, [watchedName, effectiveRole?.name]);

  // ✅ Агрегированный индикатор
  const hasAnyChanges = hasSectionChanges || hasNameChanges;

  // ...
}
```

#### Пример 2: Инициализация черновика с защитой от повторной инициализации

```tsx
// ✅ Загрузка данных с флагом загрузки
const { data: usersData, isLoading: isUsersLoading } = useReadUsersUsersGet({
  tenant_id: effectiveTenantId,
  limit: 1000,
  skip: 0,
});

// ✅ Вычисление начального черновика (мемоизировано)
const initialUsersDraft = useMemo(() => {
  return allUsers
    .filter((u) => initialUserIds.includes(u.id))
    .map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email || undefined,
      markedForDeletion: false,  // ✅ Метаданные для черновика
    }));
}, [allUsers, initialUserIds]);

// ✅ Черновик начинается ПУСТЫМ (не из initialData!)
const [usersDraft, setUsersDraft] = useState([]);
const lastInitializedRoleId = useRef(null);

// ✅ Синхронизация только после загрузки
useEffect(() => {
  if (open && roleId && !isUsersLoading && usersData) {
    if (lastInitializedRoleId.current !== roleId) {
      setUsersDraft(initialUsersDraft);
      lastInitializedRoleId.current = roleId;
    }
  }
}, [open, roleId, initialUsersDraft, isUsersLoading, usersData]);

// ✅ Сброс в обработчике события (не в useEffect)
const handleOpenChange = useCallback((newOpen: boolean) => {
  if (newOpen && !open) {
    setSessionKey((prev) => prev + 1);
    setSavedRoleOverride(null);
    setUsersDraft([]);  // ✅ Сброс черновика при открытии
    lastInitializedRoleId.current = null;  // ✅ Сброс флага
  }
  if (!newOpen) {
    reset(CREATE_DEFAULTS);
    setSavedRoleOverride(null);
    setUsersDraft([]);
    lastInitializedRoleId.current = null;
  }
  onOpenChange(newOpen);
}, [open, onOpenChange, reset]);
```

#### Пример 3: Синхронизация после сохранения

```tsx
saveMutation.mutate(payload, {
  onSuccess: async (res) => {
    const savedRole = res.data;

    // ✅ 1. Инвалидация кэшей
    await queryClient.invalidateQueries({ queryKey: ["roles"] });

    // ✅ 2. Обновление источника истины
    setSavedRoleOverride(savedRole);

    // ✅ 3. Синхронизация черновика полномочий с ответом сервера
    const freshPerms = (savedRole.permissions ?? []).map((p) => ({
      id: p.id,
      doctype: p.doctype,
      // ... все поля
    }));
    setPermissions(freshPerms);
    setInitialPermissionsSnapshot(JSON.stringify(freshPerms));

    // ✅ 4. Триггер пересинхронизации пользователей
    lastInitializedRoleId.current = null;
    setUsersResyncKey((prev) => prev + 1);

    // ✅ 5. Закрытие модалки только для режима копирования
    await onRoleSaved(savedRole.id, savedRole.name);
    if (isCopy) {
      onOpenChange(false);
    }

    toast({ title: "Роль сохранена" });
  },
});
```

#### Пример 4: Индикаторы изменений на вкладках

```tsx
<TabsList className="grid w-full grid-cols-4">
  <TabsTrigger value="main" className="relative">
    Основное
    {/* ✅ Индикатор "*" при изменениях */}
    {hasBasicsChanges && (
      <span className="absolute -top-1 -right-1 text-amber-500 text-xl font-bold leading-none">
        *
      </span>
    )}
  </TabsTrigger>

  <TabsTrigger value="sections" className="relative">
    Разделы({(sectionIds || []).length})
    {hasSectionChanges && (
      <span className="absolute -top-1 -right-1 text-amber-500 text-xl font-bold leading-none">
        *
      </span>
    )}
  </TabsTrigger>

  <TabsTrigger value="permissions" className="relative">
    Полномочия({activePermissionsCount})
    {hasPermissionChanges && (
      <span className="absolute -top-1 -right-1 text-amber-500 text-xl font-bold leading-none">
        *
      </span>
    )}
  </TabsTrigger>

  <TabsTrigger value="users" className="relative">
    Пользователи({selectedUserIds.length})
    {hasUserChanges && (
      <span className="absolute -top-1 -right-1 text-amber-500 text-xl font-bold leading-none">
        *
      </span>
    )}
  </TabsTrigger>
</TabsList>
```

#### Пример 5: Режим копирования с предзаполнением формы

```tsx
// ✅ Определение режима копирования
const isEdit = !!role;
const isCopy = !!copyFromRole && !isEdit;
const sourceRole = copyFromRole ?? role ?? null;

// ✅ При копировании используем организацию исходной роли
const [selectedTenantId, setSelectedTenantId] = useState(
  sourceRole?.tenant_id ?? "",
);

// ✅ Синхронизация формы с суффиксом "(копия)"
useEffect(() => {
  if (open && sourceRole) {
    reset({
      name: isCopy ? `${sourceRole.name} (копия)` : sourceRole.name || "",
      description: sourceRole.description || "",
      section_ids: sourceRole.section_ids || [],
    });
  } else if (open && !sourceRole) {
    reset(CREATE_DEFAULTS);
  }
}, [open, isCopy, sourceRole, reset]);

// ✅ При копировании НЕ копируем id полномочий (новые записи)
useEffect(() => {
  if (!open) return;
  const sourcePerms = sourceRole?.permissions ?? [];
  const perms = sourcePerms.map((p) => ({
    id: isCopy ? undefined : p.id,  // ✅ undefined для новых
    doctype: p.doctype,
    // ... остальные поля
  }));
  setPermissions(perms);
  setInitialPermissionsSnapshot(JSON.stringify(perms));
}, [open, sourceRole, isCopy]);

// ✅ При копировании закрываем модалку после сохранения
onSuccess: async (res) => {
  // ... синхронизация
  if (isCopy) {
    onOpenChange(false);
  }
}
```

### ❌ НЕПРАВИЛЬНО

#### Ошибка 1: Дублирование данных формы в отдельном `useState`

```tsx
// ❌ НЕПРАВИЛЬНО: параллельное состояние для данных формы
const [selectedSectionIds, setSelectedSectionIds] = useState(role?.section_ids || []);

// Форма уже управляет section_ids через useWatch!
// Теперь есть два источника истины → рассинхронизация при сохранении
```

**Правильно:** использовать `useWatch` для чтения и `field.onChange` для записи.

#### Ошибка 2: Использование `watch()` в зависимостях `useMemo`

```tsx
// ❌ НЕПРАВИЛЬНО: ссылка на функцию в зависимостях
const hasSectionChanges = useMemo(() => {
  const initial = (effectiveRole?.section_ids || []).slice().sort();
  // ❌ watch — это функция, а не значение!
  const current = (watch("section_ids") ?? []).slice().sort();
  return JSON.stringify(initial) !== JSON.stringify(current);
}, [effectiveRole?.section_ids, watch]);
// ⚠️ useMemo не пересчитается при изменении поля,
// потому что ссылка на функцию `watch` стабильна
```

**Правильно:** использовать `useWatch` и зависимость от значения.

#### Ошибка 3: `?? []` в зависимостях `useMemo`

```tsx
// ❌ НЕПРАВИЛЬНО: новый массив на каждом рендере
const sectionIds = watch("section_ids") ?? [];
// Каждый рендер создаёт НОВЫЙ [] при значении undefined

const hasChanges = useMemo(() => {
  // ...
}, [sectionIds]);  // ❌ sectionIds — новая ссылка каждый рендер!
```

**Правильно:** `useWatch` с `defaultValue: []` гарантирует стабильную ссылку.

#### Ошибка 4: `useState` + `useEffect` для вычисляемых значений

```tsx
// ❌ НЕПРАВИЛЬНО: каскадные ререндеры
const [hasChanges, setHasChanges] = useState(false);

useEffect(() => {
  setHasChanges(sectionIds.length !== initialSectionIds.length);
}, [sectionIds, initialSectionIds]);
// ⚠️ Каждый рендер → проверка зависимостей → возможный ререндер
```

**Правильно:** `useMemo` вычисляет значение синхронно без лишних ререндеров.

#### Ошибка 5: Инициализация черновика из данных до загрузки

```tsx
// ❌ НЕПРАВИЛЬНО: инициализация из ещё не загруженных данных
const initialDraft = useMemo(() => {
  return (usersData?.items ?? []).map((item) => ({...}));
}, [usersData]);

// ❌ useState зафиксирует пустой массив при первом рендере
const [draft, setDraft] = useState(initialDraft);
// При загрузке данных через 200мс черновик НЕ обновится!
```

**Правильно:** `useState([])` + `useEffect` с проверкой `!isLoading && data`.

#### Ошибка 6: Синхронизация формы в `useEffect` с `setState`

```tsx
// ❌ НЕПРАВИЛЬНО: сброс состояния в эффекте
useEffect(() => {
  if (!open) {
    setUsersDraft([]);  // ❌ Каскадный ререндер
    lastInitializedRoleId.current = null;
  }
}, [open]);
```

**Правильно:** сброс в обработчике события `handleOpenChange`.

#### Ошибка 7: Отсутствие `savedOverride` после сохранения

```tsx
// ❌ НЕПРАВИЛЬНО: сравнение с устаревшим пропом
onSuccess: async (res) => {
  // Нет обновления источника истины!
  await onRoleSaved(res.data.id, res.data.name);
}

// Индикаторы изменений сравнивают с `role` из родителя,
// который не обновился → ложные срабатывания
```

**Правильно:** `setSavedRoleOverride(res.data)` + `effectiveRole = savedRoleOverride ?? role`.

#### Ошибка 8: Отсутствие защиты от повторной инициализации

```tsx
// ❌ НЕПРАВИЛЬНО: повторная инициализация на каждый refetch
useEffect(() => {
  if (open && usersData) {
    setUsersDraft(initialUsersDraft);  // ❌ Затрёт изменения пользователя!
  }
}, [open, usersData]);
// Каждый фоновый refetch перезапишет черновик
```

**Правильно:** `useRef` с идентификатором сущности + проверка `lastInitializedId.current !== entityId`.

#### Ошибка 9: Неправильный порядок при сохранении

```tsx
// ❌ НЕПРАВИЛЬНО: закрытие модалки до инвалидации кэша
onSuccess: async () => {
  onOpenChange(false);  // ❌ Модалка закрыта, но кэш не обновлён
  await queryClient.invalidateQueries({ queryKey: ["roles"] });
}
// Пользователь видит модалку закрытой, но список не обновился
```

**Правильно:** сначала инвалидация, затем закрытие.

#### Ошибка 10: Индикатор изменений без `useMemo`

```tsx
// ❌ НЕПРАВИЛЬНО: пересчёт на каждом рендере
const hasChanges = JSON.stringify(sectionIds) !== JSON.stringify(initialSectionIds);
// ⚠️ JSON.stringify вызывается на каждом рендере, даже если значения не изменились
```

**Правильно:** обернуть в `useMemo` со стабильными зависимостями.

### Обоснование

#### Почему три типа состояния, а не одно?

| Тип состояния | Источник истины | Кто управляет | Пример |
|---------------|-----------------|---------------|--------|
| **Серверное** | БД | React Query | Список разделов, список пользователей, роль из БД |
| **Форма** | `react-hook-form` | RHF | Название роли, описание, `section_ids` |
| **Локальный черновик** | Компонент | `useState` + `useEffect` | Полномочия с флагом `markedForDeletion`, пользователи с `markedForDeletion` |

**Почему нельзя всё хранить в форме?**
- Форма не подходит для сложных структур с метаданными (`markedForDeletion`, `id: undefined` для новых)
- Форма не умеет "помечать на удаление" — это бизнес-логика, не валидация
- Черновики требуют сравнения с снапшотом для определения изменений

**Почему нельзя всё хранить в `useState`?**
- Нарушается Правило №37 (синхронизация формы при открытии)
- Дублирование данных между формой и `useState` → рассинхронизация
- Потеря преимуществ RHF (валидация, `reset`, `watch`)

#### Почему `useWatch`, а не `watch`?

| Аспект | `watch()` | `useWatch()` |
|--------|-----------|--------------|
| **Тип** | Метод объекта `useForm` | Отдельный хук |
| **Реактивность** | Не вызывает ререндер сам по себе | Вызывает ререндер при изменении |
| **Стабильность** | Ссылка на функцию стабильна, значение — нет | Значение стабильно между рендерами |
| **Использование в `useMemo`** | ⚠️ Функция в зависимостях не отслеживает значение | ✅ Значение в зависимостях корректно |
| **`defaultValue`** | Нет (нужен `?? []` → новый массив каждый рендер) | ✅ Есть (стабильная ссылка) |

#### Почему индикаторы через `JSON.stringify`, а не поэлементное сравнение?

| Аспект | `JSON.stringify` | Поэлементное сравнение |
|--------|------------------|------------------------|
| **Простота** | ✅ Одна строка | ⚠️ Цикл + логика сравнения |
| **Производительность** | ⚠️ Сериализация на каждый вызов | ✅ Ранний выход при несовпадении |
| **Порядок элементов** | ⚠️ Зависит от порядка → нужна предварительная сортировка | ⚠️ Тоже нужна сортировка |
| **Когда использовать** | ✅ Массивы до 100 элементов | ⚠️ Массивы > 1000 элементов |

Для ролей с десятками разделов и полномочий `JSON.stringify` с предварительной сортировкой — оптимальный выбор.

#### Почему `savedOverride`, а не обновление пропа из родителя?

| Аспект | Обновление пропа из родителя | `savedOverride` внутри модалки |
|--------|------------------------------|--------------------------------|
| **Скорость** | ⚠️ Требует инвалидации + перезапроса списка | ✅ Мгновенно (ответ мутации уже есть) |
| **Рассинхронизация** | ⚠️ Если родитель не обновился — индикаторы врут | ✅ Источник истины локальный |
| **Сложность** | ⚠️ Нужно передать `onSaved` с полным объектом | ✅ Модалка сама управляет |
| **Сброс** | ⚠️ Сложно определить, когда сбросить | ✅ При открытии новой сущности |

### Чек-лист применения

При создании сложной формы проверьте:

**Архитектура состояния:**
- [ ] Серверные данные загружаются через Orval-хуки
- [ ] Поля формы управляются через RHF
- [ ] Черновики с метаданными в `useState`
- [ ] Нет дублирования одного значения в двух местах

**Реактивность:**
- [ ] Реактивное чтение через `useWatch` с `defaultValue`
- [ ] Нет `watch()` в зависимостях `useMemo`
- [ ] Нет `?? []` в зависимостях `useMemo`
- [ ] Вычисляемые значения через `useMemo` со стабильными зависимостями

**Инициализация черновиков:**
- [ ] `useState` начинается с пустого массива
- [ ] `useEffect` проверяет `!isLoading && data` перед инициализацией
- [ ] `useRef` защищает от повторной инициализации
- [ ] Сброс черновика в `handleOpenChange`, а не в `useEffect`

**Синхронизация:**
- [ ] `savedOverride` имеет приоритет над пропом
- [ ] Черновики синхронизируются с ответом сервера после сохранения
- [ ] `savedOverride` сбрасывается при открытии новой сущности

**Индикаторы изменений:**
- [ ] Индикаторы вычисляются через `useMemo`
- [ ] Агрегированный `hasAnyChanges` через `||`
- [ ] Индикаторы отображаются на вкладках (`*`)

**Порядок при сохранении:**
- [ ] Инвалидация кэшей
- [ ] Синхронизация черновиков
- [ ] Обновление `savedOverride`
- [ ] Закрытие модалки (для копирования/создания)
- [ ] Вызов `onSaved`

### Связь с другими правилами

| Правило | Связь |
|---------|-------|
| №9 (Orval-хуки) | Серверные данные через Orval-хуки |
| №20 (Сброс формы) | `reset(CREATE_DEFAULTS)` при закрытии |
| №24 (Порядок при сохранении) | Инвалидация → закрытие → сброс → `onSaved` |
| №34 (Switch) | Переключатели через `<Controller>` |
| №35 (Модалки в отдельном компоненте) | Форма вынесена в `EditRoleModal` |
| №36 (Безопасная обработка ошибок) | `unknown` в `catch` |
| №37 (Синхронизация при открытии) | `useEffect` для `reset`, `useWatch` для реактивности |
| №38 (Асинхронная инициализация таблиц) | Инициализация черновиков после загрузки |
| №41 (Общие требования к формам) | `react-hook-form` + Zod + `useToast` |
| №45 (Совместимость с React Compiler) | `useWatch` вместо `watch`, стабильные зависимости |

### Примеры из проекта

| Компонент | Что демонстрирует |
|-----------|-------------------|
| `EditRoleModal` | Полная реализация: вкладки, черновики, индикаторы, режим копирования |
| `EditUserModal` | Синхронизация формы через `reset` в `useEffect` (Правило №37) |
| `AdminRolesPage` | Кнопка «Копировать» + передача `copyFromRole` |
| `PermissionsTab` | Черновик с `markedForDeletion` и снапшотом |
| `UsersTab` | Черновик пользователей с защитой от повторной инициализации |

---

**Это правило обязательно для всех сложных форм проекта.** Любое отклонение (дублирование данных формы в `useState`, использование `watch()` в зависимостях, отсутствие `savedOverride`) будет считаться нарушением архитектуры и подлежит исправлению при код-ревью.

## Правило №48: Транзиентные состояния ввода не входят в персистентный view-state таблицы

Суть: поля НЕЗАВЕРШЁННОГО ввода (searchInput, поле перехода к странице,
черновики внутри меню колонок) НЕ ДОЛЖНЫ входить в объект, персистентно
хранящийся через useTablePreferences / user_ui_preferences. Персистентное
состояние таблицы содержит только ПРИМЕНЁННЫЕ значения: columnStates, search,
page, page_size. Текущий ввод живёт в локальном useState и инициализируется
один раз из восстановленного применённого значения после isRestored.

Нарушение приводит к дефекту «откатывающийся ввод»: каждый keystroke вызывает
setViewState → patch → пересчёт state через fromStored, где поле ввода
восстанавливается из применённого значения, — пользователь не может ввести
ни одного символа. Дефект воспроизводился трижды (Notes, Orders, ItemTypes),
поэтому закреплён отдельным правилом.

Строгие требования
47.1. Интерфейс TState для useTablePreferences ЗАПРЕЩАЕТСЯ наполнять полями
      «текущего ввода» (searchInput, jumpInput и т.п.). Допустимый состав:
      columnStates, search, page, page_size.
47.2. Состояние ввода объявляется локальным useState в компоненте страницы;
      его сеттер НЕ оборачивается в setViewState / setState хука.
47.3. Инициализация ввода из восстановленного применённого значения
      выполняется ОДНОКРАТНО: useEffect с условием isRestored и ref-флагом
      (защита от повторного сброса при фоновых refetch и overlay-обновлениях).
47.4. Применение ввода к персистентному состоянию происходит только в submit
      формы поиска: setSearch(searchInput); setPage(1) (Правила №12, №22).
47.5. Согласованность адаптеров: каждое поле TState обязано присутствовать
      в серверной схеме TablePreferenceSchema. Поле, которое toStored
      отбрасывает, а fromStored восстанавливает из ДРУГОГО поля, —
      гарантированное нарушение этого правила.
47.6. Код-ревью новой страницы с useTablePreferences: сверить состав TState
      с картой toStored; расхождение = нарушение №47.

✅ ПРАВИЛЬНО:
const [searchInput, setSearchInput] = useState<string>("");
const searchInputInitializedRef = useRef<boolean>(false);

useEffect(() => {
  if (!isRestored || searchInputInitializedRef.current) return;
  searchInputInitializedRef.current = true;
  setSearchInput(search);
}, [isRestored, search]);

<form onSubmit={(e) => { e.preventDefault(); setSearch(searchInput); setPage(1); }}>
  <Input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} />
</form>

❌ НЕПРАВИЛЬНО:
interface TableViewState {
  columnStates: ColumnStates;
  search: string;
  searchInput: string;   // ❌ транзиентное поле в персистентном состоянии
  page: number;
}
const setSearchInput = useCallback(
  (next: string) => setViewState((prev) => ({ ...prev, searchInput: next })),
  [setViewState],
);
// keystroke → patch → fromStored → searchInput = stored.search → ввод откатывается

Обоснование (механика дефекта)
| Шаг|Что происходит|
| ---|---|
| 1|Пользователь вводит символ: setSearchInput("а") → setViewState|
| 2|useTablePreferences шлёт patch({ tables: { key: toStored(next) } })|
| 3|Провайдер обновляет overlay → preferences.tables[key] меняется|
| 4|state пересчитывается через fromStored, где searchInput = stored.search|
| 5|stored.search — применённое значение (пустое до submit) → поле очищается|

Чек-лист применения
[ ] TState не содержит searchInput / jumpInput / иных полей ввода
[ ] Ввод объявлен локальным useState, сеттер не обёрнут в setViewState
[ ] Инициализация ввода — useEffect с isRestored + ref-флаг (однократно)
[ ] Submit формы пишет применённое значение в персистентное состояние
[ ] Каждое поле TState присутствует в TablePreferenceSchema (п. 47.5)

Связь с другими правилами
| Правило|Связь|
| ---|---|
| №12 (Поиск через form)|Применение ввода только по submit|
| №22 (Разделение состояний поиска)|searchInput и search — разные состояния|
| №46 (Архитектура сложных форм)|п. 1.4: один источник истины на значение|
| useTablePreferences|контракт toStored/fromStored|

Это правило обязательно для всех страниц, использующих персистентный вид
таблицы. Наличие поля ввода в TState считается дефектом архитектуры и
исправляется при код-ревью без обсуждения.

---

## Правило №18 (редакция 2): Умная навигация через серверную позицию записи

### Суть

После сохранения записи, если её нет на текущей странице списка, целевая страница определяется **серверным эндпоинтом позиции** `GET /{doctype}/{id}/position`. Клиент не скачивает список для поиска записи: он передаёт серверу **те же** параметры фильтрации и сортировки, что использует список, получает 0-based позицию и вычисляет номер страницы арифметикой.

Позиция и список обязаны использовать **один билдер условий и один порядок сортировки** в CRUD — это конструктивная гарантия того, что номер страницы соответствует тому, что видит пользователь.

### Что изменилось относительно редакции 1

| № | Было (ред. 1) | Стало (ред. 2) |
|---|---|---|
| 18.1 | Загрузка полного списка `limit: 1000` и `findIndex` на клиенте | Серверный эндпоинт позиции, клиент не скачивает строки |
| 18.2 | Параметры «полного списка» не согласованы со списком (в примере отсутствовали `search`/`sort_by`/`sort_order`) | Единый объект `queryFilters` для списка и позиции; несовпадение ловится компилятором |
| 18.3 | Потолок поиска (1000 записей; при чанковом обходе — 20000) | Потолка нет: позиция считается агрегатным запросом |
| 18.4 | Не определено поведение «запись видима, но вне фильтров» | Явный контракт: `position: null` |
| 18.5 | Не определена форма вызова Orval-функции | Позиционные аргументы; тип параметров выводится из сигнатуры |

### Область применения

Все модули со списковыми представлениями и пагинацией: справочники (`doctypes`, `roles`, `tenants`, `users`, `domains`, `sections`) и документные модули (`notes` и будущие типы документов). Эталонная реализация — `notes`.

---

### Строгие требования

#### 1. Запрет клиентского сканирования

1.1. ЗАПРЕЩЕНО скачивать список (полностью или чанками) для вычисления страницы записи: `limit: 1000`, `findIndex` по загруженному массиву, циклы `skip += chunk`, константы `LOCATE_CHUNK_SIZE` / `LOCATE_MAX_RECORDS`.

1.2. Единственный источник номера страницы — ответ эндпоинта позиции.

#### 2. Единый набор параметров выборки

2.1. Параметры, определяющие состав и порядок выборки (`search`, `sort_by`, `sort_order`, `filter_*`), формируются на странице **один раз** через `useMemo` в объект `queryFilters`.

2.2. Этот объект передаётся и в списковый хук, и в функцию позиции. Дублирование набора параметров запрещено.

2.3. Тип параметров выводится из Orval-функции списка, имена не угадываются:

```tsx
type NotesListParams = NonNullable<Parameters<typeof getNotesNotesGet>[0]>;
type NotesQueryFilters = Omit<NotesListParams, "skip" | "limit">;
```

#### 3. Контракт серверного эндпоинта

3.1. Путь: `GET /{doctype}/{id}/position`. Объявляется до маршрута `GET /{doctype}/{id}`.

3.2. Query-параметры **полностью совпадают** со списковым эндпоинтом, кроме `skip` и `limit`.

3.3. Ответ: `ApiResponse[XxxPositionResponseSchema]`, где схема содержит ровно два поля:

| Поле | Тип | Семантика |
|---|---|---|
| `position` | `int \| None`, `ge=0` | 0-based индекс записи в отфильтрованном и отсортированном наборе. `None` — запись видима, но не подходит под активные фильтры/поиск |
| `total` | `int`, `ge=0` | Размер отфильтрованного набора (для отображения «страница X из Y») |

3.4. Коды ответов: `200` — позиция вычислена (включая `position: null`); `404` — запись не найдена или не видна пользователю (ТЗ §2.3, §2.6).

3.5. Эндпоинт read-only: `commit` не выполняется (Бэкенд №31).

#### 4. Единый билдер условий и порядка в CRUD

4.1. Условия выборки строятся приватным методом `_list_conditions(...)`, который используют **и `get_multi`, и `get_position`**. Добавление фильтра в список автоматически попадает в позицию.

4.2. Порядок сортировки строится методом `_apply_order(...)`; предикат «строка раньше целевой» (`_before_predicate`) обязан зеркалить этот порядок, включая направление и обработку `NULL`.

4.3. necessity JOIN выносится в `_needs_section_join(...)` (или аналог для связей модуля) и используется обоими методами.

#### 5. Детерминированный порядок

5.1. ORDER BY списка обязан заканчиваться уникальным tiebreaker — `model.id.asc()`. Без него позиция нестабильна при равных значениях сортируемого поля.

5.2. Направление `NULL` — дефолты PostgreSQL (`ASC NULLS LAST`, `DESC NULLS FIRST`). Явные `nulls_first`/`nulls_last` в списке запрещены, пока предикат позиции их не учитывает.

5.3. Порядок по умолчанию модуля сохраняется один в один (в `notes` — `created_at DESC, id ASC`).

#### 6. Вычисление позиции

6.1. Позиция = `COUNT(*)` строк, удовлетворяющих тем же условиям **и** предикату «строго раньше целевой».

6.2. ЗАПРЕЩЕНО использовать `func.row_number()` для нумерации — по производительности: оконная функция нумерует и материализует весь набор до фильтрации по `id`. Прочие `func.*` (включая `func.count()`) разрешены — полностью типизируемы в strict-режиме (Бэкенд №44 ред. 2); нумерация всегда через `COUNT` + предикат «раньше».

6.3. Перед вычислением позиции проверяется, попадает ли целевая запись под активные фильтры. Если нет — возвращается `position = None` и `total`.

#### 7. Видимость

7.1. Целевая запись загружается с тем же SQL-фильтром видимости, что и список: `AccessService.build_access_filter(user, ModelClass)` + `deleted_at IS NULL`.

7.2. ЗАПРЕЩЕНО добавлять в этот запрос отдельный жёсткий фильтр `tenant_id`: он отсекает кросс-организационные документы раздела «Общий» (ТЗ RBAC/ABAC §3.1.2.1), которые список показывает.

7.3. Класс модели передаётся в `build_access_filter` без приведения типа (Бэкенд №47 ред. 2, §4.1).

#### 8. Форма вызова Orval-функции

8.1. Orval-функции без мутаций вызываются **позиционно**: сначала path-параметры в порядке объявления в пути, затем объект query-параметров, затем `options`.

8.2. Объект `{ pathParam, ...params }` — только для `mutateAsync` мутационных хуков.

8.3. Тип query-параметров выводится из сигнатуры по индексу после path-параметров; присваивание `queryFilters` к этому типу проверяет совпадение наборов на этапе компиляции.

#### 9. Порядок действий на фронтенде

9.1. `invalidateQueries` по ключу модуля (Правило №24).

9.2. `await refetch()`; состав текущей страницы берётся **из результата `refetch()`**, а не из `data` в замыкании (там снимок до сохранения).

9.3. Запись есть на текущей странице → подсветка (Правило №17) + toast, выход.

9.4. Записи нет → вызов функции позиции с `queryFilters`.

9.5. `position === null` → toast с пояснением про активные фильтры; `404` → деструктивный toast «не найдена или недоступна».

9.6. Иначе `targetPage = Math.floor(position / limit) + 1`; toast с кнопкой «Перейти», которая вызывает `setPage(targetPage)` и подсветку.

#### 10. Типизация

10.1. Все локальные переменные аннотированы (`number`, `number | null`, `ColumnElement[bool]`, `InstrumentedAttribute[_T]`).

10.2. Ошибки обрабатываются через `unknown` с безопасным приведением (Правило №36).

---

### ✅ ПРАВИЛЬНО

#### Backend — схема ответа (`{module}/schemas.py`)

```python
class NotePositionResponseSchema(BaseModel):
    """Позиция записи в том же наборе, что и список (Правило №18, ред. 2).

    position: 0-based индекс; None — запись видима, но вне активных фильтров.
    total: размер отфильтрованного набора.
    """
    position: int | None = Field(default=None, ge=0)
    total: int = Field(..., ge=0)
```

#### Backend — общие билдеры CRUD (`{module}/crud.py`)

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

#### Backend — `get_position`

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
        # ✅ Класс модели без каста (Бэкенд №47, п. 6)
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

#### Backend — роутер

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

#### Frontend — типы и единый набор параметров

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

#### Frontend — `handleSaved`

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

### ❌ НЕПРАВИЛЬНО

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

### Обоснование

#### Почему позиция на сервере, а не сканирование на клиенте

| Аспект | Клиентское сканирование | Серверная позиция |
|---|---|---|
| Потолок записей | 1000 (или 20000 при чанках) | Отсутствует |
| Трафик на сохранение | до N полных строк (≈0.5–2 МБ) | один агрегатный ответ (десятки байт) |
| Нагрузка на БД | сериализация N ORM-объектов + `selectin`-связей | 2–3 агрегатных запроса |
| Совпадение фильтров | зависит от дисциплины разработчика | гарантировано общим билдером |
| Поведение при росте данных | деградирует, затем ломается | стабильно |

#### Почему единый билдер, а не «такие же условия»

Дублирование условий в двух методах — источник тихих расхождений: фильтр добавили в список, в позицию забыли. Пользователь получает переход на страницу, где записи нет. Общий `_list_conditions` устраняет класс ошибок конструктивно, а не силой код-ревью.

#### Почему `COUNT` «раньше», а не оконная функция

`COUNT(*)` с предикатом «раньше» использует индекс под ORDER BY (index range scan). `func.row_number()` запрещён по производительности: оконная функция нумерует весь набор и материализует его перед фильтрацией по `id`. Типизационная причина больше не действует — `func.*` полностью типизируемы в strict (Бэкенд №44 ред. 2).

#### Почему `position: null` вместо `404` для записи вне фильтров

`404` по ТЗ §2.3 означает «запись не существует для пользователя» — это отказ доступа. Запись, не подходящая под пользовательский фильтр, доступна и существует; смешение этих случаев лишает интерфейс возможности дать точное объяснение.

#### Почему позиционные аргументы Orval

Orval генерирует query-функции с сигнатурой `(pathParams..., params?, options?)`. Объектная форма — контракт `mutateAsync`. Смешение форм даёт ошибку типа на первом же вызове и, что хуже, маскируется при `any`.

---

### Подводные камни

1. **NULL в сортируемом поле.** Предикат «раньше» обязан зеркалить `NULLS LAST/FIRST`. Реализация `_before_predicate` выше покрывает оба направления при дефолтах PostgreSQL. Если в списке появятся явные `nulls_first`/`nulls_last`, предикат обновляется синхронно.
2. **JOIN связей.** Для `COUNT` «раньше» JOIN нужен и при сортировке по связанному полю, не только при фильтрации по нему. Для `total` — как в `get_multi`.
3. **Гонка.** Позиция — снимок на момент запроса. Между запросом и переходом данные могут измениться, и запись окажется на соседней странице. Это допустимо для post-save навигации и несопоставимо дешевле сканирования.
4. **Смена страницы после удаления.** Сохранённый в настройках номер страницы может превышать последнюю существующую — защита срабатывает отдельно, до навигации.

---

### Чек-лист применения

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

### Связь с другими правилами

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

## Этот документ является **единственным источником истины** для Frontend-разработки в проекте Cool ERP. Любое отклонение от этих правил будет считаться нарушением архитектуры и подлежит немедленному исправлению.