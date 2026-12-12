import { Controller } from "react-hook-form";
import type { Control, FieldErrors } from "react-hook-form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FieldBlock, FieldsGrid } from "@/lib/form-blocks";
import type { NoteFormData } from "./schemas";

interface NoteCustomFieldsProps {
  control: Control<NoteFormData>;
  errors: FieldErrors<NoteFormData>;
  readOnly: boolean;
}

export const NoteCustomFields = ({
  control,
  errors,
  readOnly,
}: NoteCustomFieldsProps) => (
  <FieldsGrid cols={1}>
    <FieldBlock
      label="Название"
      required
      htmlFor="note-title"
      error={errors.title?.message as string | undefined}
    >
      <Controller
        name="title"
        control={control}
        render={({ field }) => (
          <Input
            id="note-title"
            {...field}
            placeholder="Введите название заметки"
            disabled={readOnly}
          />
        )}
      />
    </FieldBlock>

    <FieldBlock label="Содержимое" htmlFor="note-content">
      <Controller
        name="content"
        control={control}
        render={({ field }) => (
          <Textarea
            id="note-content"
            {...field}
            value={field.value ?? ""}
            rows={6}
            placeholder="Текст заметки..."
            disabled={readOnly}
          />
        )}
      />
    </FieldBlock>
  </FieldsGrid>
);