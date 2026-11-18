import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { updateContactEverywhere } from "@/lib/orfeo.functions";

type Init = { first_name: string; last_name: string; phone: string; structure: string; address: string; zipcode: string; city: string };

export function EditContactDialog({ contactId, init }: { contactId: string; init: Init }) {
  const qc = useQueryClient();
  const save = useServerFn(updateContactEverywhere);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<Init>(init);
  const m = useMutation({
    mutationFn: () => save({ data: { contactId, ...f } }),
    onSuccess: (r) => {
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["contact", contactId] });
      if (!r.linked) toast.success("Contact modifié");
      else if (r.failed.length) toast.warning(`Modifié dans l'app. Orfeo : ${r.failed.join(" · ")}`.slice(0, 300));
      else toast.success(`Modifié dans l'app et dans Orfeo (${r.orfeo.join(", ")})`);
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const field = (k: keyof Init, label: string) => (
    <div className="space-y-1"><Label htmlFor={`ec-${k}`}>{label}</Label><Input id={`ec-${k}`} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></div>
  );
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => { setF(init); setOpen(true); }}><Pencil className="h-4 w-4" /> Modifier</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Modifier le contact</DialogTitle></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">{field("structure", "Structure")}</div>
            {field("first_name", "Prénom")}{field("last_name", "Nom")}
            {field("phone", "Téléphone")}{field("address", "Adresse")}
            {field("zipcode", "Code postal")}{field("city", "Ville")}
          </div>
          <p className="text-xs text-muted-foreground">Si le contact est relié à Orfeo, les changements y sont aussi enregistrés.</p>
          <DialogFooter><Button disabled={m.isPending} onClick={() => m.mutate()}>{m.isPending ? "Enregistrement…" : "Enregistrer"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
