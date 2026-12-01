import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Check,
  FolderPlus,
  Pencil,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useAppContext } from "../context/AppContext";
import {
  collectPlayerGroupNames,
  MAX_GROUP_NAME_LENGTH,
  normalizePlayerGroups,
} from "../domain/models";

interface ManageGroupsDialogProps {
  open: boolean;
  onDismiss: () => void;
}

export function ManageGroupsDialog({
  open,
  onDismiss,
}: ManageGroupsDialogProps) {
  const { repository, snapshot, showToast } = useAppContext();
  const uid = repository.currentUserId;

  const [newGroupName, setNewGroupName] = useState("");
  const [editingGroup, setEditingGroup] = useState<{
    name: string;
    isNew: boolean;
  } | null>(null);
  const [draftMemberIds, setDraftMemberIds] = useState<string[]>([]);
  const [renamingGroup, setRenamingGroup] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [confirmDeleteGroup, setConfirmDeleteGroup] = useState<string | null>(
    null
  );
  const [isBusy, setIsBusy] = useState(false);

  const ownedPlayers = useMemo(
    () =>
      snapshot.players
        .filter((p) => !p.ownerUid || p.ownerUid === uid)
        .sort((a, b) =>
          a.name.toLowerCase().localeCompare(b.name.toLowerCase())
        ),
    [snapshot.players, uid]
  );

  const ownedActivePlayers = useMemo(
    () => ownedPlayers.filter((p) => p.active),
    [ownedPlayers]
  );

  const groupNames = useMemo(
    () => collectPlayerGroupNames(ownedPlayers),
    [ownedPlayers]
  );

  useEffect(() => {
    if (!open) {
      setNewGroupName("");
      setEditingGroup(null);
      setDraftMemberIds([]);
      setRenamingGroup(null);
      setRenameDraft("");
      setConfirmDeleteGroup(null);
      setIsBusy(false);
    }
  }, [open]);

  if (!open) return null;

  const memberCountFor = (groupName: string) => {
    const key = groupName.toLowerCase();
    return ownedActivePlayers.filter((p) =>
      p.groups.some((g) => g.toLowerCase() === key)
    ).length;
  };

  const openGroupMembers = (groupName: string, isNew: boolean) => {
    const key = groupName.toLowerCase();
    const currentIds = ownedActivePlayers
      .filter((p) => p.groups.some((g) => g.toLowerCase() === key))
      .map((p) => p.id);
    setEditingGroup({ name: groupName, isNew });
    setDraftMemberIds(currentIds);
    setRenamingGroup(null);
    setConfirmDeleteGroup(null);
  };

  const handleStartCreateGroup = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newGroupName.trim();
    if (!trimmed) return;
    if (trimmed.length > MAX_GROUP_NAME_LENGTH) {
      showToast(
        `Group name must be ${MAX_GROUP_NAME_LENGTH} characters or less.`,
        true
      );
      return;
    }
    const existing = groupNames.find(
      (g) => g.toLowerCase() === trimmed.toLowerCase()
    );
    setNewGroupName("");
    if (existing) {
      openGroupMembers(existing, false);
    } else {
      openGroupMembers(trimmed, true);
    }
  };

  const toggleDraftMember = (playerId: string) => {
    setDraftMemberIds((prev) =>
      prev.includes(playerId)
        ? prev.filter((id) => id !== playerId)
        : [...prev, playerId]
    );
  };

  const handleSaveMembers = async () => {
    if (!editingGroup || isBusy) return;
    if (editingGroup.isNew && draftMemberIds.length === 0) {
      showToast("Select at least one player for this group.", true);
      return;
    }
    setIsBusy(true);
    try {
      const groupName = editingGroup.name;
      const key = groupName.toLowerCase();
      const selectedSet = new Set(draftMemberIds);

      for (const p of ownedActivePlayers) {
        const hadGroup = p.groups.some((g) => g.toLowerCase() === key);
        const shouldHave = selectedSet.has(p.id);
        if (hadGroup === shouldHave) continue;

        const nextGroups = shouldHave
          ? normalizePlayerGroups([...p.groups, groupName])
          : p.groups.filter((g) => g.toLowerCase() !== key);

        await repository.setPlayerGroups(p.id, nextGroups);
      }

      showToast(
        editingGroup.isNew
          ? `Created "${groupName}" (${draftMemberIds.length} ${
              draftMemberIds.length === 1 ? "player" : "players"
            }).`
          : `Updated "${groupName}".`
      );
      setEditingGroup(null);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not update group members.",
        true
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfirmRename = async (oldName: string) => {
    if (isBusy) return;
    const next = renameDraft.trim();
    if (!next) return;
    if (next.toLowerCase() === oldName.toLowerCase() && next === oldName) {
      setRenamingGroup(null);
      return;
    }
    setIsBusy(true);
    try {
      await repository.renamePlayerGroup(oldName, next);
      setRenamingGroup(null);
      setRenameDraft("");
      showToast(`Renamed group to "${next}".`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not rename group.",
        true
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfirmDelete = async (groupName: string) => {
    if (isBusy) return;
    setIsBusy(true);
    try {
      await repository.deletePlayerGroup(groupName);
      setConfirmDeleteGroup(null);
      showToast(`Removed group "${groupName}".`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not remove group.",
        true
      );
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Manage player groups"
      onClick={() => !isBusy && onDismiss()}
    >
      <div
        className="w-full max-w-md max-h-[85vh] flex flex-col rounded-2xl bg-surface border border-line shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {editingGroup ? (
          <>
            <div className="px-5 py-4 border-b border-line flex items-center gap-2.5">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setEditingGroup(null)}
                aria-label="Back to groups"
                className="w-10 h-10 -ml-2 rounded-xl flex items-center justify-center text-ink-muted hover:bg-surface2 cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div className="flex-1 min-w-0">
                <h2 className="text-base font-bold text-ink truncate">
                  {editingGroup.name}
                </h2>
                <p className="text-xs text-ink-muted">
                  {draftMemberIds.length} of {ownedActivePlayers.length} players
                  selected
                </p>
              </div>
              <button
                type="button"
                disabled={isBusy}
                onClick={onDismiss}
                aria-label="Close"
                className="w-10 h-10 -mr-2 rounded-xl flex items-center justify-center text-ink-muted hover:bg-surface2 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {ownedActivePlayers.length === 0 ? (
                <p className="text-sm text-ink-muted text-center py-6">
                  Add active players first before assigning them to a group.
                </p>
              ) : (
                <div className="rounded-xl border border-line divide-y divide-line overflow-hidden">
                  {ownedActivePlayers.map((player) => {
                    const checked = draftMemberIds.includes(player.id);
                    const otherGroups = player.groups.filter(
                      (g) =>
                        g.toLowerCase() !== editingGroup.name.toLowerCase()
                    );
                    return (
                      <label
                        key={player.id}
                        className={`min-h-[50px] px-3.5 py-2 flex items-center gap-3 cursor-pointer transition-colors ${
                          checked
                            ? "bg-brand/10 font-semibold"
                            : "hover:bg-surface2/60"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={isBusy}
                          onChange={() => toggleDraftMember(player.id)}
                          className="w-4 h-4 accent-brand rounded cursor-pointer shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="text-sm text-ink truncate">
                            {player.name}
                          </div>
                          {otherGroups.length > 0 && (
                            <div className="text-[11px] text-ink-faint truncate">
                              Also in: {otherGroups.join(", ")}
                            </div>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-line flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setEditingGroup(null)}
                className="min-h-11 px-4 rounded-xl text-sm font-semibold text-ink-muted hover:bg-surface2 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleSaveMembers()}
                className="min-h-11 px-4 rounded-xl bg-brand text-on-brand text-sm font-bold hover:bg-brand-strong disabled:opacity-50 cursor-pointer"
              >
                {isBusy ? "Saving..." : "Save group"}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="px-5 py-4 border-b border-line flex items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-ink">Player groups</h2>
                <p className="text-xs text-ink-muted">
                  Group your regular tables. Players can be in multiple groups.
                </p>
              </div>
              <button
                type="button"
                disabled={isBusy}
                onClick={onDismiss}
                aria-label="Close"
                className="w-10 h-10 -mr-2 rounded-xl flex items-center justify-center text-ink-muted hover:bg-surface2 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <form
                onSubmit={handleStartCreateGroup}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={newGroupName}
                  maxLength={MAX_GROUP_NAME_LENGTH}
                  disabled={isBusy}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="New group name (e.g. Friday Crew)"
                  aria-label="New group name"
                  className="flex-1 min-w-0 h-11 rounded-xl bg-surface2 border border-line-strong px-3.5 text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:border-brand"
                />
                <button
                  type="submit"
                  disabled={isBusy || !newGroupName.trim()}
                  className="h-11 px-3.5 rounded-xl bg-brand text-on-brand text-sm font-bold flex items-center gap-1.5 hover:bg-brand-strong disabled:opacity-45 shrink-0 cursor-pointer"
                >
                  <FolderPlus className="w-4 h-4" />
                  <span>Create</span>
                </button>
              </form>

              {groupNames.length === 0 ? (
                <div className="rounded-xl border border-dashed border-line-strong bg-surface2/40 px-4 py-6 text-center space-y-1.5">
                  <Users className="w-7 h-7 text-ink-faint mx-auto" />
                  <p className="text-sm font-semibold text-ink">
                    No groups yet
                  </p>
                  <p className="text-xs text-ink-muted leading-relaxed">
                    Create a group above, then pick the players who belong to it
                    for faster session setup.
                  </p>
                </div>
              ) : (
                <div className="rounded-xl border border-line divide-y divide-line overflow-hidden">
                  {groupNames.map((groupName) => {
                    const count = memberCountFor(groupName);
                    const isRenaming = renamingGroup === groupName;
                    const isDeleting = confirmDeleteGroup === groupName;

                    if (isRenaming) {
                      return (
                        <div
                          key={groupName}
                          className="p-2.5 flex items-center gap-2 bg-surface2/60"
                        >
                          <input
                            type="text"
                            value={renameDraft}
                            maxLength={MAX_GROUP_NAME_LENGTH}
                            disabled={isBusy}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                void handleConfirmRename(groupName);
                              } else if (e.key === "Escape") {
                                setRenamingGroup(null);
                              }
                            }}
                            autoFocus
                            className="flex-1 min-w-0 h-10 rounded-lg bg-surface border border-line-strong px-3 text-sm text-ink focus:outline-none focus:border-brand"
                          />
                          <button
                            type="button"
                            disabled={isBusy || !renameDraft.trim()}
                            onClick={() => void handleConfirmRename(groupName)}
                            aria-label="Save group name"
                            className="w-10 h-10 rounded-lg bg-brand text-on-brand flex items-center justify-center hover:bg-brand-strong disabled:opacity-45 cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setRenamingGroup(null)}
                            aria-label="Cancel rename"
                            className="w-10 h-10 rounded-lg text-ink-muted hover:bg-surface2 flex items-center justify-center cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    }

                    if (isDeleting) {
                      return (
                        <div
                          key={groupName}
                          className="px-3.5 py-2.5 bg-danger/8 flex items-center justify-between gap-2"
                        >
                          <span className="text-xs font-semibold text-ink truncate">
                            Remove &ldquo;{groupName}&rdquo;? Players are kept.
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteGroup(null)}
                              className="min-h-9 px-2.5 rounded-lg text-xs font-semibold text-ink-muted hover:bg-surface2 cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleConfirmDelete(groupName)
                              }
                              className="min-h-9 px-3 rounded-lg bg-danger text-white text-xs font-bold hover:opacity-90 cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={groupName}
                        className="min-h-[54px] pl-3.5 pr-1.5 py-1.5 flex items-center gap-1.5 hover:bg-surface2/50"
                      >
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openGroupMembers(groupName, false)}
                          className="flex-1 min-w-0 py-1.5 text-left cursor-pointer"
                        >
                          <div className="text-sm font-semibold text-ink truncate">
                            {groupName}
                          </div>
                          <div className="text-xs text-ink-muted">
                            {count} {count === 1 ? "player" : "players"} · Tap to
                            edit members
                          </div>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          aria-label={`Rename ${groupName}`}
                          onClick={() => {
                            setConfirmDeleteGroup(null);
                            setRenamingGroup(groupName);
                            setRenameDraft(groupName);
                          }}
                          className="w-10 h-10 rounded-xl flex items-center justify-center text-ink-muted hover:text-brand hover:bg-brand/10 cursor-pointer shrink-0"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          aria-label={`Remove ${groupName}`}
                          onClick={() => {
                            setRenamingGroup(null);
                            setConfirmDeleteGroup(groupName);
                          }}
                          className="w-10 h-10 rounded-xl flex items-center justify-center text-ink-faint hover:text-danger hover:bg-danger/10 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="px-5 py-3 border-t border-line flex justify-end">
              <button
                type="button"
                disabled={isBusy}
                onClick={onDismiss}
                className="min-h-11 px-4 rounded-xl text-sm font-bold text-brand hover:bg-brand/10 cursor-pointer"
              >
                Done
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
