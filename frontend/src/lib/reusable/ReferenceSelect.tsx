import { useMediaQuery } from "@/components/hooks/useMediaQuery"
import { MobileReferenceSelect } from "./MobileReferenceSelect";
import { DesktopReferenceSelect } from "./DesktopReferenceSelect";

export interface ReferenceItem {
  id: string;
  name: string;
  [key: string]: unknown;
}

export interface PaginatedReferenceResponse<T extends ReferenceItem> {
  items: T[];
  total: number;
}

export interface ReferenceColumn {
  column: string;
  label: string;
}

export interface ReferenceSelectProps<T extends ReferenceItem> {
  fetchFn: (params: {
    skip: number;
    limit: number;
    search?: string;
  }) => Promise<PaginatedReferenceResponse<T>>;
  queryKey: string[];
  value: string | undefined;
  onValueChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  limit?: number;
  selectedLabel?: string;
  heading?: string;
  columns?: ReferenceColumn[];
  triggerClassName?: string;
  id?: string;
}

export function ReferenceSelect<T extends ReferenceItem>(props: ReferenceSelectProps<T>) {
  const isMobile = useMediaQuery("(max-width: 1024px)") || /Mobi|Android/i.test(navigator.userAgent);

  if (isMobile) {
    return <MobileReferenceSelect {...props} />;
  }

  return <DesktopReferenceSelect {...props} />;
}