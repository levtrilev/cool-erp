import {
  FileText,
  Database,
  Settings,
  Users,
  Building2,
  Gift,
  HouseIcon,
  GlobeIcon,
  GlobeCheck,
  Shield,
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
        icon: HouseIcon,
      },
      {
        id: "companies",
        label: "Компании",
        path: "/business-partners/companies",
        icon: GlobeIcon,
      },
      {
        id: "regions",
        label: "Регионы",
        path: "/sales/regions",
        icon: GlobeCheck,
      },
      // Здесь будут добавлены другие пункты НСИ:
      // { id: "organizations", label: "Организации", path: "/organizations", icon: Building2 },
      // { id: "sections", label: "Разделы", path: "/sections", icon: Folder },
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
        icon: GlobeCheck,
      },
      {
        id: "goods",
        label: "Товары",
        path: "/sales/goods",
        icon: Gift,
      },
      {
        id: "itemtypes",
        label: "Типы номенклатуры",
        path: "/sales/itemtypes",
        icon: Gift,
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
        icon: Building2,
      },
      {
        id: "sections",
        label: "Разделы",
        path: "/admin/sections",
        icon: Building2,
      },
      {
        id: "domains",
        label: "Домены",
        path: "/admin/domains",
        icon: Building2,
      },
      {
        id: "doctypes",
        label: "Типы документов",
        path: "/admin/doctypes",
        icon: Building2,
      },
      {
        id: "roles",
        label: "Роли",
        path: "/admin/roles",
        icon: Building2,
      },
      {
        id: "tags",
        label: "Тэги доступа",
        path: "/admin/tags",
        icon: Building2,
      },
      {
        id: "audit",
        label: "Аудит",
        path: "/admin/audit",
        icon: Shield,
      },
    ],
  },
];

// Функция для получения плоского списка всех путей (для активной навигации)
export const getAllPaths = (items: MenuItem[] = MENU_CONFIG): string[] => {
  const paths: string[] = [];

  const traverse = (item: MenuItem) => {
    if (item.path) {
      paths.push(item.path);
    }
    if (item.children) {
      item.children.forEach(traverse);
    }
  };

  items.forEach(traverse);
  return paths;
};
