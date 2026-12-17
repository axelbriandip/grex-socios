"use client";

import * as React from "react";
import { Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { reportSettlementPaymentAction } from "@/lib/auth/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface SuspendedPaymentDialogProps {
  settlementId?: string;
}

export function SuspendedPaymentDialog({
  settlementId,
}: SuspendedPaymentDialogProps) {
  const [open, setOpen] = React.useState(false);
  const [paymentReference, setPaymentReference] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [isPending, startTransition] = React.useTransition();

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await reportSettlementPaymentAction({
        settlementId,
        paymentReference,
        notes,
      });

      if (!result.ok) {
        toast.error(result.message ?? "No pudimos registrar tu aviso de pago.");
        return;
      }

      toast.success(result.message ?? "Aviso de pago enviado a GREX.");
      setPaymentReference("");
      setNotes("");
      setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="w-full bg-[var(--club-primary)] text-white hover:opacity-90 sm:w-auto">
          <Send className="mr-2 size-4" />
          Informar / Abonar Liquidación
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Informar pago de liquidación</DialogTitle>
          <DialogDescription>
            Ingresá el número de comprobante o referencia de tu transferencia a
            GREX para acelerar la reactivación del acceso.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="settlement-reference">
              N° de Comprobante / Referencia bancaria
            </Label>
            <Input
              id="settlement-reference"
              required
              placeholder="Ej: TRF-20261211-88412"
              value={paymentReference}
              onChange={(e) => setPaymentReference(e.target.value)}
              disabled={isPending}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="settlement-notes">Observaciones (opcional)</Label>
            <Input
              id="settlement-notes"
              placeholder="Ej: Transferido desde cuenta del club"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={isPending}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={isPending}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              className="bg-[var(--club-primary)] text-white hover:opacity-90"
              disabled={isPending}
            >
              {isPending ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" />
                  Enviando...
                </>
              ) : (
                "Enviar aviso de pago"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
