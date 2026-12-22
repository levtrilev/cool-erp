// frontend/src/lib/menuConfig.ts
import {
  FileText,
  Database,
  Settings,
  Users,
  Package,
  Warehouse,
  Globe,
  ShoppingCart,
  Layers,
  Contact,
  Landmark,
  FolderOpen,
  Tags,
  UserCog, // ✅ Для Ролей
  History, // ✅ Для Аудита
  Network,
  FileType2,
  Repeat, // ✅ Для Репликации
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export interface MenuItem {
  id: string;
  label: string;
  path?: string;
  icon?: LucideIcon;
  children?: MenuItem[];
  requiresAdmin?: boolean;
}

export const MENU_CONFIG: MenuItem[] = [
  {
    id: "nsi",
    label: "НСИ",
    icon: Database,
    children: [
      {
        id: "notes",
        label: "Заметки",
        path: "/notes",
        icon: FileText,
      },
      {
        id: "notes-gl",
        label: "Заметки GL",
        path: "/notes-gl",
        icon: FileText,
      },
      {
        id: "warehouses",
        label: "Склады",
        path: "/inventory/warehouses",
        icon: Warehouse,
      },
      {
        id: "companies",
        label: "Контрагенты", // ✅ Переименовали
        path: "/business-partners/companies",
        icon: Contact,
      },
      {
        id: "regions",
        label: "Регионы",
        path: "/sales/regions",
        icon: Globe,
      },
    ],
  },
  {
    id: "sales",
    label: "Продажи",
    icon: Database,
    children: [
      {
        id: "orders",
        label: "Заказы",
        path: "/sales/orders",
        icon: ShoppingCart,
      },
      {
        id: "goods",
        label: "Товары",
        path: "/sales/goods",
        icon: Package,
      },
      {
        id: "itemtypes",
        label: "Типы номенклатуры",
        path: "/sales/itemtypes",
        icon: Layers,
      },
    ],
  },
  {
    id: "admin",
    label: "Администрирование",
    icon: Settings,
    requiresAdmin: true,
    children: [
      {
        id: "users",
        label: "Пользователи",
        path: "/admin/users",
        icon: Users,
      },
      {
        id: "tenants",
        label: "Организации",
        path: "/admin/tenants",
        icon: Landmark,
      },
      {
        id: "sections",
        label: "Разделы",
        path: "/admin/sections",
        icon: FolderOpen,
      },
      {
        id: "domains",
        label: "Домены",
        path: "/admin/domains",
        icon: Network,
      },
      {
        id: "doctypes",
        label: "Типы документов",
        path: "/admin/doctypes",
        icon: FileType2,
      },
      {
        id: "roles",
        label: "Роли",
        path: "/admin/roles",
        icon: UserCog, // ✅ Шестеренка у пользователя
      },
      {
        id: "tags",
        label: "Тэги доступа",
        path: "/admin/tags",
        icon: Tags,
      },
      {
        id: "audit",
        label: "Аудит",
        path: "/admin/audit",
        icon: History, // ✅ История
      },
      {
        id: "replication",
        label: "Репликация",
        path: "/replication",
        icon: Repeat,
      },
    ],
  },
];

export const getAllPaths = (items: MenuItem[] = MENU_CONFIG): string[] => {
  const paths: string[] = [];
  const traverse = (item: MenuItem) => {
    if (item.path) paths.push(item.path);
    if (item.children) item.children.forEach(traverse);
  };
  items.forEach(traverse);
  return paths;
};