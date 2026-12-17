// frontend/src/core/roles/UsersTab.tsx
import { useState, useMemo } from "react";
import { Trash2, Undo2, Search, Check, Plus } from "lucide-react";
import { useMediaQuery } from "@/components/hooks/useMediaQuery"
import { Button } from "@/components/ui/button";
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

export interface UserDraft {
  id: string;
  name: string;
  email?: string;
  markedForDeletion?: boolean;
}

export interface UserWithRoles {
  id: string;
  name: string;
  email?: string | null;
  role_ids?: string[];
}

interface UsersTabProps {
  users: UserDraft[];
  onUsersChange: (users: UserDraft[]) => void;
  allUsers: UserWithRoles[];
  initialUserIds: string[];
}

export const UsersTab = ({
  users,
  onUsersChange,
  allUsers,
  initialUserIds,
}: UsersTabProps) => {
  const isMobile = useMediaQuery("(max-width: 1023px)");
  const { toast } = useToast();
  const [userToToggle, setUserToToggle] = useState<UserDraft | null>(null);

  // ✅ Состояния для выбора
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [tempSelection, setTempSelection] = useState<string[]>([]);

  const existingIds = useMemo(
    () => new Set(users.filter((u) => !u.markedForDeletion).map((u) => u.id)),
    [users],
  );

  const handleOpen = (e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    setIsOpen(true);
    setTempSelection([]);
    setSearch("");
  };

  const handleToggle = (userId: string) => {
    if (existingIds.has(userId)) return;
    if (tempSelection.includes(userId)) {
      setTempSelection(tempSelection.filter(id => id !== userId));
    } else {
      setTempSelection([...tempSelection, userId]);
    }
  };

  const handleDone = () => {
    if (tempSelection.length === 0) {
      setIsOpen(false);
      return;
    }

    const newUsers = tempSelection.map(id => {
      const u = allUsers.find(x => x.id === id);
      return {
        id,
        name: u?.name || "",
        email: u?.email || undefined,
        markedForDeletion: false,
      };
    });

    onUsersChange([...users, ...newUsers]);
    toast({ title: `Добавлено пользователей: ${newUsers.length}` });
    setIsOpen(false);
    setTempSelection([]);
  };

  const handleToggleDeletion = () => {
    if (!userToToggle) return;
    const newUsers = users.map((u) =>
      u.id === userToToggle.id ? { ...u, markedForDeletion: !u.markedForDeletion } : u
    );
    onUsersChange(newUsers);
    setUserToToggle(null);
    const action = userToToggle.markedForDeletion ? "восстановлен" : "помечен на удаление";
    toast({ title: `Пользователь ${action}` });
  };

  const initialIdsSet = useMemo(() => new Set(initialUserIds), [initialUserIds]);

  // Фильтрация списка
  const filteredUsers = allUsers.filter(u => {
    if (existingIds.has(u.id)) return false; // Уже добавлены
    if (!search) return true;
    const term = search.toLowerCase();
    return u.name.toLowerCase().includes(term) || (u.email ?? "").toLowerCase().includes(term);
  });

  // Общий рендер списка для модалки и Drawer
  const renderList = () => (
    <>
      {filteredUsers.length === 0 ? (
        <p className="text-center text-muted-foreground py-8">Ничего не найдено</p>
      ) : (
        filteredUsers.map(u => {
          const isTemp = tempSelection.includes(u.id);
          return (
            <div
              key={u.id}
              className={cn(
                "flex items-start gap-3 p-3 rounded-xl border border-transparent transition-all",
                isTemp ? "bg-primary/10 border-primary/30" : "hover:bg-muted active:bg-muted/80 cursor-pointer"
              )}
              onClick={() => handleToggle(u.id)}
            >
              <div className="mt-0.5 shrink-0">
                {isTemp ? (
                  <div className="h-5 w-5 rounded-full bg-primary flex items-center justify-center">
                    <Check className="h-3 w-3 text-primary-foreground" />
                  </div>
                ) : (
                  <div className="h-5 w-5 rounded-full border-2 border-muted-foreground/30" />
                )}
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-medium text-sm text-foreground truncate">{u.name}</span>
                {u.email && <span className="text-xs text-muted-foreground truncate">{u.email}</span>}
              </div>
            </div>
          );
        })
      )}
    </>
  );

  return (
    <div className="space-y-4">
      {/* Панель управления */}
      <div className="flex justify-between items-center p-3 border rounded-md bg-muted/30">
        <span className="text-sm font-medium text-muted-foreground">
          Пользователи с доступом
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

      {/* Таблица пользователей */}
      <div className="rounded-md border overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="h-10 hover:bg-transparent">
              <TableHead className="py-1">Пользователь</TableHead>
              <TableHead className="py-1 w-12 text-center"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.length === 0 ? (
              <TableRow>
                <TableCell colSpan={2} className="py-6 text-center text-muted-foreground text-sm">
                  Пользователи не назначены. Нажмите «Добавить».
                </TableCell>
              </TableRow>
            ) : (
              users.map((user) => {
                const isMarkedForDeletion = user.markedForDeletion === true;
                const isNew = !initialIdsSet.has(user.id);
                return (
                  <TableRow
                    key={user.id}
                    className={`align-top ${isMarkedForDeletion
                      ? "bg-red-50 dark:bg-red-900/10 opacity-60"
                      : isNew
                        ? "bg-green-50 dark:bg-green-900/10"
                        : ""
                      }`}
                  >
                    <TableCell className="py-2">
                      <div className={`font-medium text-sm ${isMarkedForDeletion ? "line-through text-red-600 dark:text-red-400" : ""}`}>
                        {user.name}
                        {isNew && !isMarkedForDeletion && <span className="ml-2 text-xs text-green-600 dark:text-green-400 font-normal">(новый)</span>}
                        {isMarkedForDeletion && <span className="ml-2 text-xs text-red-600 dark:text-red-400 font-normal">(будет удалён)</span>}
                      </div>
                      {user.email && <div className="text-xs text-muted-foreground mt-0.5">{user.email}</div>}
                    </TableCell>
                    <TableCell className="py-2 text-center">
                      <Button
                        type="button" variant="ghost" size="icon"
                        className={`h-7 w-7 ${isMarkedForDeletion ? "text-green-600 hover:text-green-700 hover:bg-green-100 dark:hover:bg-green-900/20" : "text-destructive hover:text-destructive hover:bg-destructive/10"}`}
                        onClick={() => setUserToToggle(user)}
                      >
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

      {/* Модальное окно для десктопа */}
      {!isMobile && (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
          <DialogContent className="sm:max-w-[600px] p-0 overflow-hidden flex flex-col max-h-[85vh]">
            <DialogHeader className="px-6 py-4 border-b">
              <DialogTitle>Добавление пользователей</DialogTitle>
            </DialogHeader>
            <div className="px-6 py-3 border-b shrink-0">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input placeholder="Поиск по имени или email..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9 h-10 bg-muted/50 border-0 focus-visible:ring-1" />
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
                <div className="flex gap-3 items-center w-full sm:w-auto">
                  <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => setIsOpen(false)}>
                    Отмена
                  </Button>
                  <Button className="flex-1 sm:flex-none" onClick={handleDone} disabled={tempSelection.length === 0}>
                    Добавить
                  </Button>
                </div>
              </div>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Drawer для мобилки */}
      {isMobile && (
        <Drawer open={isOpen} onOpenChange={setIsOpen}>
          <DrawerContent className="h-[80vh] max-h-[80vh] flex flex-col bg-background">
            <DrawerHeader className="shrink-0 border-b pb-3 px-4">
              <DrawerTitle className="text-lg font-semibold text-left">Пользователи</DrawerTitle>
            </DrawerHeader>
            <div className="px-4 py-3 shrink-0">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input placeholder="Поиск..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9 h-10 bg-muted/50 border-0 focus-visible:ring-1" />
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

      {/* Диалог подтверждения удаления/восстановления */}
      <AlertDialog open={!!userToToggle} onOpenChange={(open) => !open && setUserToToggle(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {userToToggle?.markedForDeletion ? "Восстановить пользователя?" : "Пометить пользователя на удаление?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {userToToggle?.markedForDeletion ? (
                <>Пользователь <strong>{userToToggle?.name}</strong> будет восстановлен.</>
              ) : (
                <>Пользователь <strong>{userToToggle?.name}</strong> будет помечен на удаление. Вы сможете восстановить его до сохранения.</>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleToggleDeletion}
              className={userToToggle?.markedForDeletion ? "bg-green-600 text-white hover:bg-green-700" : "bg-destructive text-destructive-foreground hover:bg-destructive/90"}
            >
              {userToToggle?.markedForDeletion ? "Восстановить" : "Пометить на удаление"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};