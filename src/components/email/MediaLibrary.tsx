import { useRef, useState } from "react";
import { BarChart3, Copy, FileText, Folder, FolderPlus, Search, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  createMediaFolder,
  deleteMedia,
  deleteMediaFolder,
  moveMedia,
  registerMedia,
  renameMediaFolder,
} from "@/lib/library.functions";
import { ALL_MEDIA, UNFILED_MEDIA, filterMediaByFolder } from "@/lib/media-library";
import { shareMedia } from "@/lib/documents.functions";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DocumentViews } from "@/components/media/DocumentViews";

export type MediaAsset = {
  id: string;
  name: string;
  path: string;
  kind: string;
  mime_type: string | null;
  size_bytes: number;
  public_url: string | null;
  project_id: string | null;
  folder_id: string | null;
};

export type MediaFolder = {
  id: string;
  name: string;
};

export function MediaLibrary({
  items,
  folders,
  locale,
  projectId,
}: {
  items: MediaAsset[];
  folders: MediaFolder[];
  locale: "fr" | "en";
  projectId?: string;
}) {
  const fr = locale === "fr";
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [selectedFolder, setSelectedFolder] = useState(ALL_MEDIA);
  const [search, setSearch] = useState("");
  const [folderFormOpen, setFolderFormOpen] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [renamingFolder, setRenamingFolder] = useState(false);
  const queryClient = useQueryClient();
  const register = useServerFn(registerMedia);
  const removeAsset = useServerFn(deleteMedia);
  const createFolder = useServerFn(createMediaFolder);
  const renameFolder = useServerFn(renameMediaFolder);
  const deleteFolder = useServerFn(deleteMediaFolder);
  const moveAsset = useServerFn(moveMedia);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["library"] });
  const onError = (error: unknown) => toast.error(error instanceof Error ? error.message : "Error");
  const share = useServerFn(shareMedia);
  const [readingsOf, setReadingsOf] = useState<MediaAsset | null>(null);
  const copyTrackedLink = async (item: MediaAsset) => {
    try {
      const { url } = await share({ data: { id: item.id } });
      await navigator.clipboard.writeText(url);
      toast.success(fr ? "Lien suivi copié : collez-le dans un email" : "Tracked link copied: paste it into an email");
    } catch (error) {
      onError(error);
    }
  };
  const currentFolder = folders.find((folder) => folder.id === selectedFolder);

  const removeMutation = useMutation({
    mutationFn: (id: string) => removeAsset({ data: { id } }),
    onSuccess: refresh,
    onError,
  });

  const createMutation = useMutation({
    mutationFn: (name: string) => createFolder({ data: { name } }),
    onSuccess: (folder) => {
      refresh();
      setSelectedFolder(folder.id);
      setFolderFormOpen(false);
      setFolderName("");
      toast.success(fr ? "Dossier créé" : "Folder created");
    },
    onError,
  });

  const renameMutation = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => renameFolder({ data: { id, name } }),
    onSuccess: () => {
      refresh();
      setFolderFormOpen(false);
      setFolderName("");
      setRenamingFolder(false);
      toast.success(fr ? "Dossier renommé" : "Folder renamed");
    },
    onError,
  });

  const deleteFolderMutation = useMutation({
    mutationFn: (id: string) => deleteFolder({ data: { id } }),
    onSuccess: () => {
      refresh();
      setSelectedFolder(ALL_MEDIA);
      toast.success(fr ? "Dossier supprimé, les fichiers sont conservés" : "Folder deleted, files kept");
    },
    onError,
  });

  const moveMutation = useMutation({
    mutationFn: ({ id, folderId }: { id: string; folderId: string | null }) =>
      moveAsset({ data: { id, folderId } }),
    onSuccess: refresh,
    onError,
  });
  const folderPending = createMutation.isPending || renameMutation.isPending;

  const openCreateFolder = () => {
    setRenamingFolder(false);
    setFolderName("");
    setFolderFormOpen(true);
  };

  const openRenameFolder = () => {
    if (!currentFolder) return;
    setRenamingFolder(true);
    setFolderName(currentFolder.name);
    setFolderFormOpen(true);
  };

  const saveFolder = () => {
    const name = folderName.trim();
    if (!name) return;
    if (renamingFolder && currentFolder) renameMutation.mutate({ id: currentFolder.id, name });
    else createMutation.mutate(name);
  };

  const upload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy(true);
    try {
      const { data: session } = await supabase.auth.getSession();
      const userId = session.session?.user.id;
      if (!userId) throw new Error(fr ? "Session expirée" : "Session expired");

      for (const file of Array.from(files)) {
        if (file.size > 20 * 1024 * 1024) {
          toast.error(`${file.name} — ${fr ? "20 Mo maximum" : "20 MB max"}`);
          continue;
        }
        const path = `${userId}/${Date.now()}-${file.name.replace(/[^\w.\-]/g, "_")}`;
        const { error } = await supabase.storage.from("email-media").upload(path, file);
        if (error) throw new Error(error.message);
        await register({
          data: {
            name: file.name,
            path,
            sizeBytes: file.size,
            mimeType: file.type,
            kind: file.type.startsWith("image/") ? "image" : file.type === "application/pdf" ? "document" : "file",
            ...(projectId ? { projectId } : {}),
            ...(currentFolder ? { folderId: currentFolder.id } : {}),
          },
        });
      }
      refresh();
      toast.success(fr ? "Fichier(s) ajouté(s) à la bibliothèque." : "File(s) added to the library.");
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const visibleItems = filterMediaByFolder(items, selectedFolder).filter((item) =>
    item.name.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const folderCount = (folderId: string) => filterMediaByFolder(items, folderId).length;
  const selectedName = currentFolder?.name ??
    (selectedFolder === UNFILED_MEDIA
      ? fr
        ? "Sans dossier"
        : "No folder"
      : fr
        ? "Tous les fichiers"
        : "All files");

  return (
    <div className="space-y-4">
      <input
        ref={inputRef}
        type="file"
        multiple
        hidden
        onChange={(event) => upload(event.target.files)}
      />

      <div className="flex flex-col gap-2 lg:flex-row">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={fr ? "Rechercher un fichier…" : "Search files…"}
            aria-label={fr ? "Rechercher un média" : "Search media"}
            className="pl-9"
          />
        </div>
        <Button type="button" variant="outline" onClick={openCreateFolder}>
          <FolderPlus className="h-4 w-4" />
          {fr ? "Nouveau dossier" : "New folder"}
        </Button>
        <Button type="button" disabled={busy} onClick={() => inputRef.current?.click()}>
          <Upload className="h-4 w-4" />
          {busy ? (fr ? "Envoi…" : "Uploading…") : fr ? "Ajouter des fichiers" : "Add files"}
        </Button>
      </div>

      {folderFormOpen && (
        <form
          className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-3 sm:flex-row"
          onSubmit={(event) => {
            event.preventDefault();
            saveFolder();
          }}
        >
          <Input
            autoFocus
            value={folderName}
            onChange={(event) => setFolderName(event.target.value)}
            placeholder={fr ? "Nom du dossier" : "Folder name"}
            aria-label={fr ? "Nom du dossier" : "Folder name"}
            maxLength={80}
          />
          <Button type="submit" disabled={folderPending || !folderName.trim()}>
            {renamingFolder ? (fr ? "Renommer" : "Rename") : fr ? "Créer" : "Create"}
          </Button>
          <Button type="button" variant="ghost" onClick={() => setFolderFormOpen(false)}>
            {fr ? "Annuler" : "Cancel"}
          </Button>
        </form>
      )}

      <div className="grid gap-4 md:grid-cols-[190px_minmax(0,1fr)]">
        <aside className="h-fit space-y-1 rounded-lg border border-border p-2">
          <p className="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {fr ? "Dossiers" : "Folders"}
          </p>
          <button
            type="button"
            onClick={() => setSelectedFolder(ALL_MEDIA)}
            className={`flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm ${selectedFolder === ALL_MEDIA ? "bg-accent font-medium" : "hover:bg-accent"}`}
          >
            <Folder className="h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate">{fr ? "Tous les fichiers" : "All files"}</span>
            <span className="text-xs text-muted-foreground">{items.length}</span>
          </button>
          <button
            type="button"
            onClick={() => setSelectedFolder(UNFILED_MEDIA)}
            className={`flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm ${selectedFolder === UNFILED_MEDIA ? "bg-accent font-medium" : "hover:bg-accent"}`}
          >
            <Folder className="h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate">{fr ? "Sans dossier" : "No folder"}</span>
            <span className="text-xs text-muted-foreground">{folderCount(UNFILED_MEDIA)}</span>
          </button>
          {folders.map((folder) => (
            <button
              key={folder.id}
              type="button"
              onClick={() => setSelectedFolder(folder.id)}
              className={`flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm ${selectedFolder === folder.id ? "bg-accent font-medium" : "hover:bg-accent"}`}
            >
              <Folder className="h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate" title={folder.name}>{folder.name}</span>
              <span className="text-xs text-muted-foreground">{folderCount(folder.id)}</span>
            </button>
          ))}
        </aside>

        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold">{selectedName}</h3>
              <p className="text-xs text-muted-foreground">
                {visibleItems.length} {fr ? "fichier(s)" : "file(s)"}
              </p>
            </div>
            {currentFolder && (
              <div className="flex gap-1">
                <Button type="button" size="sm" variant="outline" onClick={openRenameFolder}>
                  {fr ? "Renommer" : "Rename"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-destructive"
                  disabled={deleteFolderMutation.isPending}
                  onClick={() => {
                    const message = fr
                      ? `Supprimer le dossier « ${currentFolder.name} » ? Les fichiers seront conservés dans « Sans dossier ».`
                      : `Delete “${currentFolder.name}”? Files will be kept under “No folder”.`;
                    if (window.confirm(message)) deleteFolderMutation.mutate(currentFolder.id);
                  }}
                >
                  {fr ? "Supprimer" : "Delete"}
                </Button>
              </div>
            )}
          </div>

          {visibleItems.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              {search
                ? fr
                  ? "Aucun fichier ne correspond à cette recherche."
                  : "No file matches this search."
                : fr
                  ? "Aucun fichier ici. Ajoutez une image ou un PDF, ou déplacez un fichier dans ce dossier."
                  : "No files here. Add an image or PDF, or move a file into this folder."}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {visibleItems.map((item) => (
                <div key={item.id} className="min-w-0 space-y-2 rounded-lg border border-border p-2">
                  {item.kind === "image" && item.public_url ? (
                    <img
                      src={item.public_url}
                      alt={item.name}
                      loading="lazy"
                      width={320}
                      height={180}
                      className="h-28 w-full rounded object-cover"
                    />
                  ) : (
                    <div className="flex h-28 items-center justify-center rounded bg-surface text-muted-foreground">
                      <FileText className="h-8 w-8" />
                      <span className="sr-only">PDF</span>
                    </div>
                  )}
                  <p className="truncate text-xs font-medium" title={item.name}>{item.name}</p>
                  <p className="text-xs text-muted-foreground">{(item.size_bytes / 1024).toFixed(0)} Ko</p>
                  <select
                    className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                    value={item.folder_id ?? UNFILED_MEDIA}
                    aria-label={fr ? `Déplacer ${item.name}` : `Move ${item.name}`}
                    disabled={moveMutation.isPending}
                    onChange={(event) =>
                      moveMutation.mutate({
                        id: item.id,
                        folderId: event.target.value === UNFILED_MEDIA ? null : event.target.value,
                      })
                    }
                  >
                    <option value={UNFILED_MEDIA}>{fr ? "Sans dossier" : "No folder"}</option>
                    {folders.map((folder) => (
                      <option key={folder.id} value={folder.id}>{folder.name}</option>
                    ))}
                  </select>
                  <div className="flex gap-1">
                    {item.mime_type === "application/pdf" ? (
                      <>
                        <Button type="button" size="sm" variant="outline" className="h-8 min-w-0 flex-1 px-2 text-xs" onClick={() => copyTrackedLink(item)}>
                          <Copy className="h-3.5 w-3.5" />
                          {fr ? "Lien suivi" : "Tracked link"}
                        </Button>
                        <Button type="button" size="sm" variant="outline" className="h-8 px-2 text-xs" onClick={() => setReadingsOf(item)}>
                          <BarChart3 className="h-3.5 w-3.5" />
                          {fr ? "Lectures" : "Readings"}
                        </Button>
                      </>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 flex-1 px-2 text-xs"
                        disabled={!item.public_url}
                        onClick={async () => {
                          if (!item.public_url) return;
                          await navigator.clipboard.writeText(item.public_url);
                          toast.success(fr ? "Lien copié" : "Link copied");
                        }}
                      >
                        <Copy className="h-3.5 w-3.5" />
                        {fr ? "Copier le lien" : "Copy link"}
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-8 px-2 text-destructive"
                      aria-label={fr ? `Supprimer ${item.name}` : `Delete ${item.name}`}
                      onClick={() => removeMutation.mutate(item.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <Dialog open={!!readingsOf} onOpenChange={(open) => { if (!open) setReadingsOf(null); }}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="truncate">{readingsOf?.name}</DialogTitle>
            <DialogDescription>
              {fr ? "Qui a ouvert ce PDF, combien de temps, et sur quelles pages." : "Who opened this PDF, for how long, and on which pages."}
            </DialogDescription>
          </DialogHeader>
          {readingsOf && <DocumentViews fr={fr} assetId={readingsOf.id} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
