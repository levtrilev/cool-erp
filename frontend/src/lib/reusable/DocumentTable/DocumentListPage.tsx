// frontend/src/lib/reusable/DocumentTable/DocumentListPage.tsx
import type { ReactNode } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { Pagination } from "@/lib/reusable/DocumentTable/Pagination";
import { DocumentListSkeleton } from "@/lib/reusable/DocumentTable/DocumentListSkeleton";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface DocumentListPageProps {
    renderHeader: () => ReactNode;
    renderTable: () => ReactNode;
    renderCards: () => ReactNode;
    renderEditModal: () => ReactNode;
    renderCopyModal: () => ReactNode;
    isRestored: boolean;
    isLoading: boolean;
    isFetching: boolean;
    isMobile: boolean;
    itemsLength: number;
    emptyState: ReactNode;
    page: number;
    pageSize: number;
    total: number;
    jumpInput: string;
    onPageChange: (page: number) => void;
    onPageSizeChange: (size: number) => void;
    onJumpInputChange: (value: string) => void;
    deleteId: string | null;
    onDeleteIdChange: (id: string | null) => void;
    onDelete: () => Promise<void>;
    deletePending: boolean;
    deleteDialogTitle: string;
    deleteDialogDescription: string;
    isCopyOpen: boolean;

}

export const DocumentListPage = ({
    renderHeader,
    renderTable,
    renderCards,
    renderEditModal,
    renderCopyModal,
    isRestored,
    isLoading,
    isFetching,
    isMobile,
    itemsLength,
    emptyState,
    page,
    pageSize,
    total,
    jumpInput,
    onPageChange,
    onPageSizeChange,
    onJumpInputChange,
    deleteId,
    onDeleteIdChange,
    onDelete,
    deletePending,
    deleteDialogTitle,
    deleteDialogDescription,
    isCopyOpen,
}: DocumentListPageProps) => {
    return (
        <div className="flex flex-col h-full gap-4 overflow-hidden">
            <div className="shrink-0">{renderHeader()}</div>

            <div className="flex-1 min-h-0 overflow-hidden">
                {!isRestored || isLoading ? (
                    <DocumentListSkeleton rows={5} />
                ) : isMobile ? (
                    itemsLength ? (
                        renderCards()
                    ) : (
                        <div className="h-full flex items-center justify-center">
                            {emptyState}
                        </div>
                    )
                ) : itemsLength ? (
                    renderTable()
                ) : (
                    <div className="h-full flex items-center justify-center">
                        {emptyState}
                    </div>
                )}
            </div>

            <div className="shrink-0">
                <Pagination
                    page={page}
                    pageSize={pageSize}
                    total={total}
                    isFetching={isFetching}
                    jumpInput={jumpInput}
                    onPageChange={onPageChange}
                    onPageSizeChange={(val) => onPageSizeChange(Number(val))}
                    onJumpInputChange={onJumpInputChange}
                />
            </div>

            {renderEditModal()}
            {isCopyOpen && renderCopyModal()}

            <AlertDialog
                open={!!deleteId}
                onOpenChange={(open) => !open && onDeleteIdChange(null)}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{deleteDialogTitle}</AlertDialogTitle>
                        <AlertDialogDescription>
                            {deleteDialogDescription}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Отмена</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={onDelete}
                            disabled={deletePending}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        >
                            {deletePending ? (
                                <Loader2 className="animate-spin mr-2 h-4 w-4" />
                            ) : (
                                <Trash2 className="mr-2 h-4 w-4" />
                            )}
                            Удалить
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
};