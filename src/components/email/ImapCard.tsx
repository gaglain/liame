import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getImapSettings, removeImapSettings, saveImapSettings, syncImapNow } from "@/lib/imap.functions";

type Box = Awaited<ReturnType<typeof getImapSettings>>[number];

function BoxRow({ fr, b }: { fr: boolean; b: Box }) {
  const qc = useQueryClient();
  const save = useServerFn(saveImapSettings);
  const remove = useServerFn(removeImapSettings);
  const [host, setHost] = useState(b.imap_host ?? "pro1.mail.ovh.net");
  const [port, setPort] = useState(String(b.imap_port ?? 993));
  const [user, setUser] = useState(b.imap_user ?? b.from_email);
  const [password, setPassword] = useState("");
  const m = useMutation({
    mutationFn: () => save({ data: { mailboxId: b.id, host, port: Number(port) || 993, user, ...(password ? { password } : {}) } }),
    onSuccess: () => { toast.success(fr ? "Boîte connectée en lecture" : "Mailbox connected"); setPassword(""); qc.invalidateQueries({ queryKey: ["imap"] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  const r = useMutation({
    mutationFn: () => remove({ data: { mailboxId: b.id } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["imap"] }),
  });
  return (
    <div className="space-y-2 rounded-md border border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">{b.from_email}</span>
        <span className="text-xs text-muted-foreground">
          {b.imap_host
            ? b.imap_error ? `${fr ? "Erreur" : "Error"} : ${b.imap_error}`
            : b.imap_last_sync_at ? `${fr ? "Dernière lecture" : "Last read"} : ${new Date(b.imap_last_sync_at).toLocaleString(fr ? "fr" : "en")}` : fr ? "Connectée, première lecture à venir" : "Connected"
            : fr ? "Lecture non configurée" : "Reading not set up"}
        </span>
      </div>
      <div className="grid gap-2 sm:grid-cols-4">
        <Input value={host} onChange={(e) => setHost(e.target.value)} placeholder={fr ? "Serveur (ex. pro1.mail.ovh.net)" : "Server"} />
        <Input value={port} onChange={(e) => setPort(e.target.value)} placeholder="993" />
        <Input value={user} onChange={(e) => setUser(e.target.value)} placeholder={fr ? "Identifiant" : "Username"} />
        <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={b.has_password ? (fr ? "Mot de passe enregistré" : "Saved password") : fr ? "Mot de passe" : "Password"} />
      </div>
      <div className="flex gap-2">
        <Button size="sm" disabled={m.isPending || !host || (!password && !b.has_password)} onClick={() => m.mutate()}>
          {m.isPending ? "…" : fr ? "Tester et enregistrer" : "Test & save"}
        </Button>
        {b.imap_host && <Button size="sm" variant="ghost" onClick={() => r.mutate()}>{fr ? "Déconnecter" : "Disconnect"}</Button>}
      </div>
    </div>
  );
}

export function ImapCard({ fr }: { fr: boolean }) {
  const qc = useQueryClient();
  const get = useServerFn(getImapSettings);
  const sync = useServerFn(syncImapNow);
  const { data } = useQuery({ queryKey: ["imap"], queryFn: () => get() });
  const s = useMutation({
    mutationFn: () => sync(),
    onSuccess: (r) => {
      if (r.errors.length) toast.error(r.errors.join(" · "));
      else toast.success(fr ? `${r.saved} nouveaux emails${r.bounced ? ` · ${r.bounced} rejetés` : ""}` : `${r.saved} new emails`);
      qc.invalidateQueries({ queryKey: ["mail"] }); qc.invalidateQueries({ queryKey: ["imap"] });
    },
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-base">{fr ? "Lire ma boîte mail (OVH, webmail, Orfeo…)" : "Read my mailbox"}</CardTitle>
        <Button size="sm" variant="outline" disabled={s.isPending} onClick={() => s.mutate()}>
          <RefreshCw className={`mr-1 h-4 w-4 ${s.isPending ? "animate-spin" : ""}`} />{fr ? "Relever maintenant" : "Sync now"}
        </Button>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">
          {fr
            ? "Indiquez les informations de connexion de votre boîte. L'app relève toutes les 10 minutes vos emails reçus et envoyés (y compris ceux partis du webmail ou d'Orfeo) et les range sur la fiche de chaque contact. Les emails trouvés dans vos envois sont marqués « Délivré », sauf si un message de retour indique un rejet. Pour OVH : serveur pro1.mail.ovh.net, port 993, identifiant = votre adresse."
            : "Enter your mailbox login. The app reads received and sent email every 10 minutes and files them on each contact."}
        </p>
        {(data ?? []).length === 0 && <p>{fr ? "Ajoutez d'abord une boîte d'envoi." : "Add a mailbox first."}</p>}
        {(data ?? []).map((b) => <BoxRow key={b.id} fr={fr} b={b} />)}
      </CardContent>
    </Card>
  );
}
