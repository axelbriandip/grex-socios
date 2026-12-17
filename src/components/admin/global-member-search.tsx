"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Search, User } from "lucide-react";
import {
  searchClubMembersAction,
  type GlobalMemberSearchItem,
} from "@/app/(admin)/admin/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

const SEMAPHORE_DOT_CLASS = {
  green: "bg-[var(--semaphore-green)]",
  yellow: "bg-[var(--semaphore-yellow)]",
  red: "bg-[var(--semaphore-red)]",
} as const;

export function GlobalMemberSearch() {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<GlobalMemberSearchItem[]>([]);
  const [loading, setLoading] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  // Atajo global Ctrl + K / Cmd + K
  React.useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((prev) => !prev);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  React.useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 50);
    } else {
      setQuery("");
      setResults([]);
    }
  }, [open]);

  // Debounce 250ms
  React.useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    const timer = setTimeout(async () => {
      try {
        const items = await searchClubMembersAction(trimmed);
        if (!cancelled) {
          setResults(items);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  function handleSelectMember(member: GlobalMemberSearchItem) {
    setOpen(false);
    router.push(`/admin/socios/${member.id}`);
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        onClick={() => setOpen(true)}
        className="h-9 w-full max-w-sm justify-between gap-2 px-3 text-xs font-normal text-muted-foreground"
      >
        <span className="inline-flex items-center gap-2 truncate">
          <Search className="size-3.5 shrink-0" />
          <span className="truncate">Buscar socio por nombre o DNI...</span>
        </span>
        <kbd className="hidden rounded border bg-muted px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground sm:inline-block">
          Ctrl + K
        </kbd>
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-lg">
          <DialogHeader className="sr-only">
            <DialogTitle>Buscador rápido de socios</DialogTitle>
            <DialogDescription>
              Buscá un socio por nombre, apellido o DNI dentro de tu club.
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center border-b px-3 py-2.5">
            <Search className="mr-2 size-4 shrink-0 text-muted-foreground" />
            <Input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Escribí nombre, apellido o DNI (mín. 2 caracteres)..."
              className="h-8 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
            />
            {loading ? (
              <Loader2 className="ml-2 size-4 animate-spin text-muted-foreground" />
            ) : null}
          </div>

          <div className="max-h-72 overflow-y-auto p-2">
            {query.trim().length < 2 ? (
              <p className="px-3 py-6 text-center text-xs text-muted-foreground">
                Escribí al menos 2 caracteres para buscar en el padrón de tu
                club.
              </p>
            ) : results.length === 0 && !loading ? (
              <p className="px-3 py-6 text-center text-xs text-muted-foreground">
                No encontramos socios que coincidan con &ldquo;{query}&rdquo;.
              </p>
            ) : (
              <ul className="space-y-1">
                {results.map((member) => (
                  <li key={member.id}>
                    <button
                      type="button"
                      onClick={() => handleSelectMember(member)}
                      className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm transition-colors hover:bg-accent"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`size-2.5 shrink-0 rounded-full ${SEMAPHORE_DOT_CLASS[member.semaphore_status]}`}
                          title={`Semáforo: ${member.semaphore_status}`}
                        />
                        <div>
                          <p className="font-medium">
                            {member.last_name}, {member.first_name}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            DNI {member.dni} · Socio #{member.member_number}
                          </p>
                        </div>
                      </div>
                      <User className="size-4 text-muted-foreground" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
