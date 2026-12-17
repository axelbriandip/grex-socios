"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { voidReceiptAction } from "@/lib/actions/payments";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";

interface VoidReceiptModalProps {
  receipt: {
    id: string;
    receiptNumberFormatted: string;
    memberName: string;
    totalAmountFormatted: string;
  } | null;
  onClose: () => void;
}

export function VoidReceiptModal({ receipt, onClose }: VoidReceiptModalProps) {
  const router = useRouter();
  const [reason, setReason] = React.useState("");
  const [isPending, startTransition] = React.useTransition();

  React.useEffect(() => {
    if (!receipt) {
      setReason("");
    }
  }, [receipt]);

  const trimmedLen = reason.trim().length;
  const canConfirm = trimmedLen >= 10 && !isPending;

  function handleConfirm() {
    if (!receipt || !canConfirm) return;
    startTransition(async () => {
      const res = await voidReceiptAction({
        receiptId: receipt.id,
        reason,
      });

      if (!res.ok) {
        toast.error(res.message ?? "No pudimos anular el recibo.");
        return;
      }

      toast.success(res.message ?? "Recibo anulado correctamente.");
      onClose();
      router.refresh();
    });
  }

  return (
    <Dialog
      open={Boolean(receipt)}
      onOpenChange={(open) => {
        if (!open && !isPending) onClose();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="size-5" />
            Anular Recibo N° {receipt?.receiptNumberFormatted}
          </DialogTitle>
          <DialogDescription>
            {receipt?.memberName} · {receipt?.totalAmountFormatted}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs leading-relaxed text-destructive">
            Esta acción revertirá las cuotas asociadas a estado
            Pendiente/Vencida y descontará el monto de la recaudación. El recibo
            quedará registrado como <strong>Anulado</strong> en el historial con
            sello en el PDF.
          </div>

          <div className="space-y-2">
            <Label htmlFor="void-reason">
              Motivo de anulación (obligatorio, mínimo 10 caracteres)
            </Label>
            <textarea
              id="void-reason"
              rows={3}
              required
              placeholder="Ej: Cobro duplicado cargado por error en ventanilla..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              disabled={isPending}
              className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
            />
            <p className="text-right text-[11px] text-muted-foreground">
              {trimmedLen} / 10 caracteres mínimos
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={isPending}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={!canConfirm}
            onClick={handleConfirm}
          >
            {isPending ? (
              <>
                <Loader2 className="mr-2 size-4 animate-spin" />
                Anulando...
              </>
            ) : (
              "Confirmar Anulación"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
