// frontend/src/core/tags/components/TagsCards.tsx
import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type {
    TagWithUsersResponseSchema,
    TagUserResponseSchema,
} from "@/api/generated/coolERP.schemas";

interface TagsCardsProps {
    items: (TagWithUsersResponseSchema & { id: string })[];
    isFetching: boolean;
    onEditUser: (user: TagUserResponseSchema) => void;
    isPreparingEditUser: boolean;
}

const VISIBLE_USERS_COUNT = 3;

export const TagsCards = ({
    items,
    isFetching,
    onEditUser,
    isPreparingEditUser,
}: TagsCardsProps) => {
    const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>(
        {},
    );

    const toggleCard = (id: string) =>
        setExpandedCards((prev) => ({ ...prev, [id]: !prev[id] }));

    return (
        <div
            className={`w-full h-full overflow-y-auto max-h-[calc(100dvh-340px)] min-h-[300px] rounded-md space-y-3 pb-4 ${isFetching ? "opacity-60 transition-opacity" : ""
                }`}
        >
            {items.map((tagItem) => {
                const isExpanded = expandedCards[tagItem.id];
                const visibleUsers = isExpanded
                    ? tagItem.users
                    : tagItem.users.slice(0, VISIBLE_USERS_COUNT);
                const hiddenCount = tagItem.users.length - VISIBLE_USERS_COUNT;

                return (
                    <div
                        key={tagItem.id}
                        className="bg-card text-card-foreground border rounded-lg p-3 shadow-sm flex flex-col gap-2"
                    >
                        <div className="flex justify-between items-start gap-2 border-b pb-2">
                            <Badge variant="outline" className="font-mono text-sm py-1 px-2">
                                {tagItem.tag}
                            </Badge>
                            <span className="text-xs text-muted-foreground whitespace-nowrap">
                                {tagItem.users.length} польз.
                            </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5 items-center py-1">
                            {tagItem.users.length === 0 ? (
                                <span className="text-sm text-muted-foreground">
                                    Нет пользователей
                                </span>
                            ) : (
                                <>
                                    {visibleUsers.map((user) => (
                                        <button
                                            key={user.id}
                                            type="button"
                                            disabled={isPreparingEditUser}
                                            onClick={() => onEditUser(user)}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-sm bg-secondary text-secondary-foreground hover:bg-secondary/80 transition-colors disabled:opacity-50"
                                        >
                                            {user.name}
                                        </button>
                                    ))}
                                    {hiddenCount > 0 && !isExpanded && (
                                        <Button
                                            variant="link"
                                            size="sm"
                                            className="text-xs h-6 px-0 text-muted-foreground hover:text-foreground mt-0 font-semibold w-fit"
                                            onClick={() => toggleCard(tagItem.id)}
                                        >
                                            Показать всех ({hiddenCount}){" "}
                                            <ChevronDown className="h-3 w-3 ml-1" />
                                        </Button>
                                    )}
                                    {isExpanded && hiddenCount > 0 && (
                                        <Button
                                            variant="link"
                                            size="sm"
                                            className="text-xs h-6 px-0 text-muted-foreground hover:text-foreground mt-0 font-semibold w-fit"
                                            onClick={() => toggleCard(tagItem.id)}
                                        >
                                            Свернуть <ChevronUp className="h-3 w-3 ml-1" />
                                        </Button>
                                    )}
                                </>
                            )}
                        </div>
                    </div>
                );
            })}
        </div>
    );
};