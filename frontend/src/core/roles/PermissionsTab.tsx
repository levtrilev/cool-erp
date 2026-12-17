// frontend/src/core/roles/PermissionsTab.tsx
import { useState, useMemo } from "react";
import { Trash2, Undo2, CheckCircle2, PauseCircle, Search, Check, Loader2, Plus } from "lucide-react";
import { useMediaQuery } from "@/components/hooks/useMediaQuery"
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerFooter, DrawerClose,
} from "@/components/ui/drawer";
import { useToast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";
import { getDoctypesDoctypesGet } from "@/api/generated/doctypes/doctypes";
import type { DoctypeResponseSchema } from "@/api/generated/coolERP.schemas";

export interface PermissionDraft {
  id?: string;
  doctype: string;
  doctype_name?: string | null;
  role_name?: string | null;
  tenant_name?: string | null;
  full_access: boolean;
  author: boolean;
  reader: boolean;
  editor: boolean;
  can_delete: boolean;
  access_by_tags: boolean;
  markedForDeletion?: boolean;
}

interface PermissionsTabProps {
  permissions: PermissionDraft[];
  onPermissionsChange: (permissions: PermissionDraft[]) => void;
  tenantId: string;
  roleName: string;
}

export const PermissionsTab = ({
  permissions,
  onPermissionsChange,
  tenantId,
  roleName,
}: PermissionsTabProps) => {
  const isMobile = useMediaQuery("(max-width: 1023px)");
  const { toast } = useToast();
  const [permissionToToggle, setPermissionToToggle] = useState<PermissionDraft | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [doctypes, setDoctypes] = useState<DoctypeResponseSchema[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [tempSelection, setTempSelection] = useState<string[]>([]);

  const existingDoctypes = useMemo(
    () => new Set(permissions.filter((p) => !p.markedForDeletion).map((p) => p.doctype)),
    [permissions],
  );

  // ✅ Проверка tenantId перед запросом (гайд п.8).
  const handleOpen = async (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    if (!tenantId) {
      toast({
        variant: "destructive",
        title: "Ошибка",
        description: "Не выбрана организация. Невозможно загрузить типы документов.",
      });
      return;
    }
    setIsOpen(true);
    setTempSelection([]);
    setSearch("");
    setIsLoading(true);
    try {
      const res = await getDoctypesDoctypesGet({ available_for_tenant_id: tenantId, limit: 100 });
      setDoctypes(res?.data?.items ?? []);
    } catch {
      toast({ variant: "destructive", title: "Ошибка", description: "Не удалось загрузить типы документов" });
    } finally {
      setIsLoading(false);
    }
  };

  const handleToggle = (doctype: string) => {
    if (existingDoctypes.has(doctype)) return;
    if (tempSelection.includes(doctype)) {
      setTempSelection(tempSelection.filter(id => id !== doctype));
    } else {
      setTempSelection([...tempSelection, doctype]);
    }
  };

  const handleDone = () => {
    if (tempSelection.length === 0) return;

    const newPermissions = tempSelection.map(doctype => ({
      doctype,
      doctype_name: doctype,
      role_name: roleName,
      tenant_name: "",
      full_access: false,
      author: false,
      reader: true,
      editor: false,
      can_delete: false,
      access_by_tags: false,
      markedForDeletion: false,
    }));

    onPermissionsChange([...permissions, ...newPermissions]);
    toast({ title: `Добавлено полномочий: ${newPermissions.length}` });
    setIsOpen(false);
    setTempSelection([]);
  };

  const handleToggleDeletion = () => {
    if (!permissionToToggle) return;
    const updated = permissions.map((p) => {
      if (p.doctype === permissionToToggle.doctype) {
        return { ...p, markedForDeletion: !p.markedForDeletion };
      }
      return p;
    });
    onPermissionsChange(updated);
    setPermissionToToggle(null);
    const action = permissionToToggle.markedForDeletion ? "восстановлено" : "помечено на удаление";
    toast({ title: `Полномочие ${action}` });
  };

  const handleToggleFlag = (index: number, flag: keyof Pick<PermissionDraft, "full_access" | "author" | "reader" | "editor" | "can_delete">) => {
    const updated = [...permissions];
    updated[index] = { ...updated[index], [flag]: !updated[index][flag] };
    onPermissionsChange(updated);
  };

  const renderFlagIcon = (value: boolean | null | undefined, colorClass: string) => {
    return value ? <CheckCircle2 className={`h-4 w-4 ${colorClass}`} /> : <PauseCircle className="h-4 w-4 text-gray-300 dark:text-gray-600" />;
  };

  const filteredDoctypes = doctypes.filter(d =>
    (d.doctype_name || d.doctype).toLowerCase().includes(search.toLowerCase()) ||
    d.doctype.toLowerCase().includes(search.toLowerCase())
  );

  const renderList = () => (
    <>
      {isLoading ? (
        <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : filteredDoctypes.length === 0 ? (
        <p className="text-center text-muted-foreground py-8">Ничего не найдено</p>
      ) : (
        filteredDoctypes.map(d => {
          const isSelected = existingDoctypes.has(d.doctype);
          const isTemp = tempSelection.includes(d.doctype);
          return (
            <div
              key={d.doctype}
              className={cn(
                "flex items-start gap-3 p-3 rounded-xl border border-transparent transition-all",
                isSelected ? "bg-primary/5 border-primary/20 opacity-60" : isTemp ? "bg-primary/10 border-primary/30" : "hover:bg-muted active:bg-muted/80 cursor-pointer"
              )}
              onClick={() => !isSelected && handleToggle(d.doctype)}
            >
              <div className="mt-0.5 shrink-0">
                {isSelected || isTemp ? (
                  <div className="h-5 w-5 rounded-full bg-primary flex items-center justify-center">
                    <Check className="h-3 w-3 text-primary-foreground" />
                  </div>
                ) : (
                  <div className="h-5 w-5 rounded-full border-2 border-muted-foreground/30" />
                )}
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-medium text-sm text-foreground truncate">{d.doctype_name || d.doctype}</span>
                {d.doctype_name !== d.doctype && <span className="text-xs text-muted-foreground font-mono truncate">{d.doctype}</span>}
                {d.description && <span className="text-xs text-muted-foreground/80 mt-1 line-clamp-2">{d.description}</span>}
              </div>
            </div>
          );
        })
      )}
    </>
  );

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center p-3 border rounded-md bg-muted/30">
        <span className="text-sm font-medium text-muted-foreground">
          Типы документов
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 px-3 bg-background"
          onClick={handleOpen}
        >
          <Plus className="mr-2 h-4 w-4" />
          Добавить
        </Button>
      </div>

      <div className="hidden md:block rounded-md border max-h-[300px] overflow-auto relative w-full">
        <Table>
          <TableHeader className="sticky top-0 bg-background z-10">
            <TableRow className="h-10 hover:bg-transparent">
              <TableHead className="py-1">Тип документа</TableHead>
              <TableHead className="py-1 text-center w-20">Полный</TableHead>
              <TableHead className="py-1 text-center w-20">Автор</TableHead>
              <TableHead className="py-1 text-center w-20">Чтение</TableHead>
              <TableHead className="py-1 text-center w-20">Редактор</TableHead>
              <TableHead className="py-1 text-center w-20">Удаление</TableHead>
              <TableHead className="py-1 w-16"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {permissions.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-6 text-center text-muted-foreground text-sm">
                  Полномочия не добавлены. Выберите типы документов выше.
                </TableCell>
              </TableRow>
            ) : (
              permissions.map((perm, index) => {
                const isMarkedForDeletion = perm.markedForDeletion === true;
                const isNew = !perm.id;
                return (
                  <TableRow key={perm.id || perm.doctype} className={`align-top ${isMarkedForDeletion ? "bg-red-50 dark:bg-red-900/10 opacity-60" : isNew ? "bg-green-50 dark:bg-green-900/10" : ""}`}>
                    <TableCell className="py-1">
                      <div className={`font-medium text-sm ${isMarkedForDeletion ? "line-through text-red-600 dark:text-red-400" : ""}`}>
                        {perm.doctype_name || perm.doctype}
                        {isNew && !isMarkedForDeletion && <span className="ml-2 text-xs text-green-600 dark:text-green-400 font-normal">(новый)</span>}
                        {isMarkedForDeletion && <span className="ml-2 text-xs text-red-600 dark:text-red-400 font-normal">(будет удалено)</span>}
                      </div>
                      <div className="text-xs text-muted-foreground">Код: {perm.doctype}</div>
                    </TableCell>
                    <TableCell className="py-1 text-center">
                      <div className="flex items-center justify-center gap-1"><Checkbox checked={perm.full_access || false} onCheckedChange={() => handleToggleFlag(index, "full_access")} disabled={isMarkedForDeletion} />{renderFlagIcon(perm.full_access, "text-purple-600")}</div>
                    </TableCell>
                    <TableCell className="py-1 text-center">
                      <div className="flex items-center justify-center gap-1"><Checkbox checked={perm.author || false} onCheckedChange={() => handleToggleFlag(index, "author")} disabled={isMarkedForDeletion} />{renderFlagIcon(perm.author, "text-blue-600")}</div>
                    </TableCell>
                    <TableCell className="py-1 text-center">
                      <div className="flex items-center justify-center gap-1"><Checkbox checked={perm.reader || false} onCheckedChange={() => handleToggleFlag(index, "reader")} disabled={isMarkedForDeletion} />{renderFlagIcon(perm.reader, "text-green-600")}</div>
                    </TableCell>
                    <TableCell className="py-1 text-center">
                      <div className="flex items-center justify-center gap-1"><Checkbox checked={perm.editor || false} onCheckedChange={() => handleToggleFlag(index, "editor")} disabled={isMarkedForDeletion} />{renderFlagIcon(perm.editor, "text-yellow-600")}</div>
                    </TableCell>
                    <TableCell className="py-1 text-center">
                      <div className="flex items-center justify-center gap-1"><Checkbox checked={perm.can_delete || false} onCheckedChange={() => handleToggleFlag(index, "can_delete")} disabled={isMarkedForDeletion} />{renderFlagIcon(perm.can_delete, "text-red-600")}</div>
                    </TableCell>
                    <TableCell className="py-1 text-right">
                      <Button type="button" variant="ghost" size="icon" className={`h-7 w-7 ${isMarkedForDeletion ? "text-green-600 hover:text-green-700 hover:bg-green-100 dark:hover:bg-green-900/20" : "text-destructive hover:text-destructive hover:bg-destructive/10"}`} onClick={() => setPermissionToToggle(perm)}>
                        {isMarkedForDeletion ? <Undo2 className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      <div className="block md:hidden space-y-3">
        {permissions.length === 0 ? (
          <div className="text-center py-6 text-muted-foreground text-sm border rounded-md">Полномочия не добавлены. Выберите типы документов выше.</div>
        ) : (
          permissions.map((perm, index) => {
            const isMarkedForDeletion = perm.markedForDeletion === true;
            const isNew = !perm.id;
            return (
              <div key={perm.id || perm.doctype} className={`border rounded-lg p-3 shadow-sm flex flex-col gap-3 ${isMarkedForDeletion ? "bg-red-50 dark:bg-red-900/10 opacity-60" : isNew ? "bg-green-50 dark:bg-green-900/10" : "bg-card"}`}>
                <div className="flex justify-between items-start gap-2 border-b pb-2">
                  <div className={`font-medium text-sm ${isMarkedForDeletion ? "line-through text-red-600 dark:text-red-400" : ""}`}>
                    {perm.doctype_name || perm.doctype}
                    {isNew && !isMarkedForDeletion && <span className="ml-2 text-xs text-green-600 dark:text-green-400 font-normal">(новый)</span>}
                    {isMarkedForDeletion && <span className="ml-2 text-xs text-red-600 dark:text-red-400 font-normal">(будет удалено)</span>}
                  </div>
                  <Button type="button" variant="ghost" size="icon" className={`h-7 w-7 shrink-0 ${isMarkedForDeletion ? "text-green-600 hover:text-green-700 hover:bg-green-100 dark:hover:bg-green-900/20" : "text-destructive hover:text-destructive hover:bg-destructive/10"}`} onClick={() => setPermissionToToggle(perm)}>
                    {isMarkedForDeletion ? <Undo2 className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-y-3 gap-x-2 text-xs">
                  <div className="flex items-center gap-2"><Checkbox checked={perm.full_access || false} onCheckedChange={() => handleToggleFlag(index, "full_access")} disabled={isMarkedForDeletion} />{renderFlagIcon(perm.full_access, "text-purple-600")}<span className="text-muted-foreground">Полный</span></div>
                  <div className="flex items-center gap-2"><Checkbox checked={perm.author || false} onCheckedChange={() => handleToggleFlag(index, "author")} disabled={isMarkedForDeletion} />{renderFlagIcon(perm.author, "text-blue-600")}<span className="text-muted-foreground">Автор</span></div>
                  <div className="flex items-center gap-2"><Checkbox checked={perm.reader || false} onCheckedChange={() => handleToggleFlag(index, "reader")} disabled={isMarkedForDeletion} />{renderFlagIcon(perm.reader, "text-green-600")}<span className="text-muted-foreground">Чтение</span></div>
                  <div className="flex items-center gap-2"><Checkbox checked={perm.editor || false} onCheckedChange={() => handleToggleFlag(index, "editor")} disabled={isMarkedForDeletion} />{renderFlagIcon(perm.editor, "text-yellow-600")}<span className="text-muted-foreground">Редактор</span></div>
                  <div className="flex items-center gap-2"><Checkbox checked={perm.can_delete || false} onCheckedChange={() => handleToggleFlag(index, "can_delete")} disabled={isMarkedForDeletion} />{renderFlagIcon(perm.can_delete, "text-red-600")}<span className="text-muted-foreground">Удаление</span></div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {!isMobile && (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
          {/* ✅ gap-0 — как в ReferenceMultiSelectChips */}
          <DialogContent className="sm:max-w-[600px] p-0 overflow-hidden flex flex-col max-h-[85vh] gap-0">
            <DialogHeader className="px-6 py-4 border-b">
              <DialogTitle>Добавление типов документов</DialogTitle>
            </DialogHeader>
            <div className="px-6 py-3 border-b shrink-0">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input placeholder="Поиск по названию или коду..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9 h-10 bg-muted/50 border-0 focus-visible:ring-1" />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-2">
              {renderList()}
            </div>
            <DialogFooter className="px-6 pt-4 pb-6 border-t bg-muted/20 shrink-0">
              <div className="flex flex-col sm:flex-row justify-between items-center w-full gap-4">
                <span className="text-xs text-muted-foreground">
                  Выбрано: {tempSelection.length}
                </span>
                <div className="flex gap-3 items-center">
                  <Button
                    variant="outline"
                    className="w-24 sm:w-auto"
                    onClick={() => setIsOpen(false)}
                  >
                    Отмена
                  </Button>
                  <Button
                    className="w-24 sm:w-auto"
                    onClick={handleDone}
                    disabled={tempSelection.length === 0}
                  >
                    Добавить
                  </Button>
                </div>
              </div>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {isMobile && (
        <Drawer open={isOpen} onOpenChange={setIsOpen}>
          <DrawerContent className="h-[80vh] max-h-[80vh] flex flex-col bg-background">
            <DrawerHeader className="shrink-0 border-b pb-3 px-4">
              <DrawerTitle className="text-lg font-semibold text-left">Типы документов</DrawerTitle>
            </DrawerHeader>
            <div className="px-4 py-3 shrink-0">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input placeholder="Поиск по названию или коду..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9 h-10 bg-muted/50 border-0 focus-visible:ring-1" />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-2 space-y-1">
              {renderList()}
            </div>
            <DrawerFooter className="shrink-0 border-t p-4 flex flex-row gap-3 bg-muted/20">
              <DrawerClose asChild>
                <Button variant="outline" className="flex-1 h-11 rounded-xl">Отмена</Button>
              </DrawerClose>
              <Button onClick={handleDone} disabled={tempSelection.length === 0} className="flex-1 h-11 rounded-xl">
                Добавить ({tempSelection.length})
              </Button>
            </DrawerFooter>
          </DrawerContent>
        </Drawer>
      )}

      <AlertDialog open={!!permissionToToggle} onOpenChange={(open) => !open && setPermissionToToggle(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{permissionToToggle?.markedForDeletion ? "Восстановить полномочие?" : "Пометить полномочие на удаление?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {permissionToToggle?.markedForDeletion ? (
                <>Полномочие для типа документа <strong>{permissionToToggle?.doctype_name || permissionToToggle?.doctype}</strong> будет восстановлено.</>
              ) : (
                <>Полномочие для типа документа <strong>{permissionToToggle?.doctype_name || permissionToToggle?.doctype}</strong> будет помечено на удаление. Вы сможете восстановить его до нажатия кнопки "Сохранить".</>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction type="button" onClick={handleToggleDeletion} className={permissionToToggle?.markedForDeletion ? "bg-green-600 text-white hover:bg-green-700" : "bg-destructive text-destructive-foreground hover:bg-destructive/90"}>
              {permissionToToggle?.markedForDeletion ? "Восстановить" : "Пометить на удаление"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};