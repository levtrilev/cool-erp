// frontend/src/lib/reusable/DocumentListSkeleton.tsx

interface DocumentListSkeletonProps {
    /** Количество строк/карточек для отображения (по умолчанию 5) */
    rows?: number;
}

/** Скелетон для таблицы (десктоп) */
export const DocumentTableSkeleton = ({ rows = 5 }: DocumentListSkeletonProps) => (
    <div className="space-y-3 p-2">
        {Array.from({ length: rows }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 p-3 border rounded-lg bg-card">
                <div className="h-4 w-32 bg-muted animate-pulse rounded" />
                <div className="h-4 w-24 bg-muted animate-pulse rounded" />
                <div className="h-4 flex-1 bg-muted animate-pulse rounded" />
                <div className="h-4 w-16 bg-muted animate-pulse rounded" />
            </div>
        ))}
    </div>
);

/** Скелетон для карточек (мобилка) */
export const DocumentCardsSkeleton = ({ rows = 4 }: DocumentListSkeletonProps) => (
    <div className="space-y-3 p-2">
        {Array.from({ length: rows }).map((_, i) => (
            <div key={i} className="bg-card border rounded-lg p-3 shadow-sm flex flex-col gap-3">
                <div className="flex justify-between items-center border-b pb-2">
                    <div className="h-5 w-1/2 bg-muted animate-pulse rounded" />
                    <div className="h-4 w-12 bg-muted animate-pulse rounded" />
                </div>
                <div className="space-y-2">
                    <div className="h-3 w-3/4 bg-muted animate-pulse rounded" />
                    <div className="h-3 w-2/3 bg-muted animate-pulse rounded" />
                    <div className="h-3 w-1/2 bg-muted animate-pulse rounded" />
                </div>
            </div>
        ))}
    </div>
);

/** Общий скелетон: сам определяет, что показать (таблицу или карточки) */
export const DocumentListSkeleton = ({ rows = 5 }: DocumentListSkeletonProps) => (
    <>
        <div className="hidden lg:block">
            <DocumentTableSkeleton rows={rows} />
        </div>
        <div className="block lg:hidden">
            <DocumentCardsSkeleton rows={rows} />
        </div>
    </>
);