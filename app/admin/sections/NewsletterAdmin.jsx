"use client";

import { useCallback, useEffect, useRef, useState, useMemo } from "react";
import { collection, deleteDoc, doc, getDoc, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../../lib/Firebase";
import { usePagination } from "../hooks/usePagination";
import PaginationControls from "../components/PaginationControls";
import ConfirmModal from "../components/ConfirmModal";
import AdminSearch from "../components/AdminSearch";
import { toggleExpandWithConfirm } from "../utils/adminUI";
import { adminAuthHeaders } from "../utils/churchHelpers";
import { isValidEmail } from "../../lib/validation";
import { IconChevronDown, IconPlus, IconSave, IconTrash } from "../components/AdminIcons";

const safeStr = (v) => String(v ?? "");

function IconDownload(props) {
    return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
            <path d="M12 3v12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M7 10l5 5 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M4 20h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}

function IconCopy(props) {
    return (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}

function IconUndo(props) {
    return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
            <path d="M3 7v6h6" />
            <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
        </svg>
    );
}

function SubscriberCard({ item, blocked, expanded, draftEmail, saveState, onToggle, onChange, onSave, onDelete, onResubscribe }) {
    const id = safeStr(item?.id).trim();
    const draft = safeStr(draftEmail).trim();
    const dirty = draft.toLowerCase() !== id.toLowerCase();
    const [copied, setCopied] = useState(false);

    const copyEmail = (e) => {
        e.stopPropagation();
        if (!id) return;
        navigator.clipboard.writeText(id).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        });
    };

    return (
        <div className="adminAnnCard" style={item?.unsubscribed ? { backgroundColor: '#fef2f2', borderColor: '#fecaca' } : {}}>
            <div className="adminAnnHeader" style={{ cursor: "pointer", justifyContent: "space-between" }} onClick={() => onToggle(id)}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <div className="adminAnnIdChip" style={{ fontWeight: 700, color: item?.unsubscribed ? '#dc2626' : 'inherit' }}>{id}</div>
                    {item?.unsubscribed && (
                        <span style={{ fontSize: 11, backgroundColor: '#fee2e2', color: '#dc2626', padding: '2px 6px', borderRadius: 4, fontWeight: 600 }}>Unsubscribed</span>
                    )}
                    {blocked && (
                        <span style={{ fontSize: 11, backgroundColor: '#fef3c7', color: '#92400e', padding: '2px 6px', borderRadius: 4, fontWeight: 600, whiteSpace: "nowrap" }}>Blocked by Brevo</span>
                    )}
                    <button
                        type="button"
                        onClick={copyEmail}
                        className="adminSmallBtn"
                        style={{
                            border: "none",
                            padding: 2,
                            background: "transparent",
                            color: copied ? "#10b981" : "inherit",
                            minWidth: 20,
                            height: 20
                        }}
                        title="Copy email"
                    >
                        {copied ? (
                            <span style={{ fontSize: 12, fontWeight: 800 }}>✓</span>
                        ) : (
                            <IconCopy style={{ opacity: 0.6 }} />
                        )}
                    </button>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <button
                        type="button"
                        className="adminSmallBtn"
                    >
                        <IconChevronDown
                            style={{
                                transform: expanded ? "rotate(180deg)" : "rotate(0deg)",
                                transition: "transform 0.2s ease",
                            }}
                        />
                    </button>
                </div>
            </div>

            {expanded ? (
                <div className="adminAnnBody">
                    {item?.createdAt ? (
                        <div style={{ color: "rgba(10, 42, 67, 0.6)", fontWeight: 500, fontSize: 13, marginBottom: 12 }}>
                            Subscribed on: {item.createdAt}
                        </div>
                    ) : null}

                    <label className="adminLabel">
                        Email
                        <input className="adminInput" value={draftEmail} onChange={(e) => onChange(id, e.target.value)} />
                    </label>

                    <div className={`adminMsgActions ${item?.unsubscribed ? 'adminMsgActions--3' : ''}`}>
                        <button
                            type="button"
                            className="adminDeleteBtn"
                            onClick={(e) => {
                                e.stopPropagation();
                                onDelete(id);
                            }}
                            disabled={saveState === "saving"}
                        >
                            <IconTrash />
                            Delete
                        </button>

                        {item?.unsubscribed && (
                            <button
                                type="button"
                                className="adminResubscribeBtn"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onResubscribe(id);
                                }}
                                disabled={saveState === "saving"}
                            >
                                <IconUndo />
                                Resubscribe
                            </button>
                        )}

                        <button
                            type="button"
                            className="adminMsgSaveBtn"
                            onClick={(e) => {
                                e.stopPropagation();
                                onSave(id);
                            }}
                            disabled={!dirty || saveState === "saving"}
                        >
                            <IconSave />
                            {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved ✓" : "Save"}
                        </button>
                    </div>
                </div>
            ) : null}
        </div>
    );
}

function NewSubscriberCard({ email, setEmail, saveState, onCancel, onSave }) {
    return (
        <div className="adminAnnCard is-active">
            <div className="adminAnnHeader">
                <div className="adminAnnIdChip">New Subscriber</div>
            </div>

            <div className="adminAnnBody">
                <label className="adminLabel">
                    Email
                    <input className="adminInput" value={email} onChange={(e) => setEmail(e.target.value)} />
                </label>

                <div className="adminMsgActions">
                    <button type="button" className="adminDeleteBtn" onClick={onCancel} disabled={saveState === "saving"}>
                        Cancel
                    </button>

                    <button type="button" className="adminMsgSaveBtn" onClick={onSave} disabled={saveState === "saving"}>
                        <IconSave />
                        {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved ✓" : "Save"}
                    </button>
                </div>
            </div>
        </div>
    );
}

const PAGE_SIZE = 10;

export default function NewsletterAdmin({ onDirtyChange }) {
    const mountedRef = useRef(true);
    const timeoutRef = useRef(null);

    const [loading, setLoading] = useState(true);

    const [items, setItems] = useState([]);
    const [draftsById, setDraftsById] = useState({});
    const [saveStateById, setSaveStateById] = useState({});
    const [expandedIds, setExpandedIds] = useState(() => new Set());
    const [sortBy, setSortBy] = useState("date-desc");
    const [searchQuery, setSearchQuery] = useState("");

    const [showNew, setShowNew] = useState(false);
    const [newEmail, setNewEmail] = useState("");
    const [newState, setNewState] = useState("idle");

    const [modal, setModal] = useState({ isOpen: false, title: "", message: "", onConfirm: () => { } });

    const openInfoModal = useCallback((title, message) => {
        setModal({
            isOpen: true,
            title,
            message,
            actions: [
                {
                    label: "OK",
                    variant: "primary",
                    onClick: () => setModal((prev) => ({ ...prev, isOpen: false }))
                }
            ]
        });
    }, []);

    // Adresses actives sur le site mais bloquées par Brevo : elles ne reçoivent
    // rien, donc elles ne comptent pas comme actives (même total que Weekly email).
    // null = pas encore lu ; "error" = Brevo n'a pas répondu.
    const [blockedEmails, setBlockedEmails] = useState(null);
    const loadBlocked = useCallback(async () => {
        try {
            const res = await fetch("/api/newsletter/blocked", { method: "POST", headers: await adminAuthHeaders() });
            const data = await res.json().catch(() => ({}));
            if (!mountedRef.current) return;
            setBlockedEmails(res.ok && data.ok ? new Set(data.blocked) : "error");
        } catch (e) {
            console.error("Brevo blocked read error:", e);
            if (mountedRef.current) setBlockedEmails("error");
        }
    }, []);
    const isBlocked = useCallback(
        (item) => !item.unsubscribed && blockedEmails instanceof Set && blockedEmails.has(item.id.toLowerCase()),
        [blockedEmails]
    );

    // Global subscription counts stay independent of search and pagination.
    const subscriptionCounts = useMemo(() => {
        const total = items.length;
        const unsubscribed = items.filter((item) => item.unsubscribed).length;
        const blocked = items.filter(isBlocked).length;
        return { active: total - unsubscribed - blocked, blocked, unsubscribed, total };
    }, [items, isBlocked]);

    // Sorting logic
    const sortedItems = useMemo(() => {
        let arr = [...items];
        if (searchQuery.trim()) {
            const q = searchQuery.toLowerCase();
            arr = arr.filter(it => safeStr(it.id).toLowerCase().includes(q));
        }
        arr.sort((a, b) => {
            if (sortBy === "az") return a.id.localeCompare(b.id);
            if (sortBy === "za") return b.id.localeCompare(a.id);
            if (sortBy === "date-desc") return (b.createdAtMs || 0) - (a.createdAtMs || 0);
            if (sortBy === "date-asc") return (a.createdAtMs || 0) - (b.createdAtMs || 0);
            return 0;
        });
        return arr;
    }, [items, sortBy, searchQuery]);

    // Pagination Hook
    const {
        page,
        setPage,
        totalPages,
        paginatedItems,
        nextPage,
        prevPage,
    } = usePagination(sortedItems, PAGE_SIZE);

    // Report aggregate dirty state to parent
    useEffect(() => {
        if (!onDirtyChange) return;

        const anyExpandedDirty = Array.from(expandedIds).some(id => {
            const draft = safeStr(draftsById[id] ?? id).trim();
            return draft.toLowerCase() !== id.toLowerCase();
        });

        // "New" form is dirty if it has any content
        const isNewDirty = showNew && newEmail.trim() !== "";
        
        onDirtyChange(isNewDirty || anyExpandedDirty);
    }, [showNew, newEmail, expandedIds, draftsById, onDirtyChange]);

    const setTransientState = (id, value = "saved") => {
        setSaveStateById((m) => ({ ...m, [id]: value }));
        if (timeoutRef.current) clearTimeout(timeoutRef.current);
        timeoutRef.current = setTimeout(() => {
            if (!mountedRef.current) return;
            setSaveStateById((m) => ({ ...m, [id]: "idle" }));
        }, 900);
    };

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            if (timeoutRef.current) clearTimeout(timeoutRef.current);
        };
    }, []);

    useEffect(() => {
        const timer = setTimeout(loadBlocked, 0);
        return () => clearTimeout(timer);
    }, [loadBlocked]);

    useEffect(() => {
        const unsub = onSnapshot(
            collection(db, "newsletter"),
            (snap) => {
                if (!mountedRef.current) return;

                const list = snap.docs
                    .map((d) => {
                        const data = d.data() || {};
                        let createdAtText = "";
                        let createdAtMs = 0;
                        const timestampField = data.createdAt || data.subscribedAt;
                        if (timestampField) {
                            try {
                                const dObj = timestampField.toDate ? timestampField.toDate() : new Date(timestampField);
                                createdAtText = dObj.toLocaleDateString("en-US", { year: 'numeric', month: 'long', day: 'numeric' });
                                createdAtMs = dObj.getTime();
                            } catch {
                                // Default to empty string on parse error
                            }
                        }
                        return {
                            id: safeStr(d.id).trim(),
                            createdAt: createdAtText,
                            createdAtMs,
                            unsubscribed: !!data.unsubscribed
                        };
                    })
                    .filter((x) => x.id);

                setItems(list);

                setDraftsById((prev) => {
                    const next = { ...prev };
                    const alive = new Set(list.map((x) => x.id));

                    Object.keys(next).forEach((k) => {
                        if (!alive.has(k)) delete next[k];
                    });

                    list.forEach((it) => {
                        const id = it.id;
                        if (!next[id]) next[id] = id;
                        const cur = safeStr(next[id]).trim();
                        if (cur.toLowerCase() === id.toLowerCase()) next[id] = id;
                    });

                    return next;
                });

                setExpandedIds((prev) => {
                    const alive = new Set(list.map((x) => x.id));
                    const next = new Set();
                    prev.forEach((id) => alive.has(id) && next.add(id));
                    return next;
                });

                setLoading(false);
            },
            (err) => {
                console.error("NewsletterAdmin snapshot error:", err);
                if (!mountedRef.current) return;
                setLoading(false);
            }
        );

        return () => unsub();
    }, []);

    const toggleExpand = useCallback((id) => {
        toggleExpandWithConfirm({
            id,
            items,
            draftsById,
            isDirtyFn: (item, draft) => safeStr(draft).trim().toLowerCase() !== safeStr(item.id).trim().toLowerCase(),
            setModal,
            setExpandedIds,
            setDraftsById
        });
    }, [items, draftsById]);

    // Répercute une action de l'admin sur la liste Brevo. Firestore reste la
    // source de vérité : un échec côté Brevo ne doit jamais bloquer l'admin.
    //
    // Mais un échec ne doit pas non plus passer inaperçu : avant, la réponse
    // n'était jamais lue, et un abonné ajouté ici pouvait manquer dans Brevo
    // sans que personne le sache.
    const syncBrevo = useCallback(async (action, email) => {
        let ok = false;
        try {
            const res = await fetch(`/api/newsletter/${action}`, {
                method: "POST",
                headers: {
                    "content-type": "application/json",
                    ...(await adminAuthHeaders()),
                },
                body: JSON.stringify({ email, source: "admin" }),
            });
            ok = res.ok;
        } catch (e) {
            console.error(`Brevo ${action} error:`, e);
        }
        if (!ok && mountedRef.current) {
            openInfoModal(
                "Brevo did not follow",
                `The change is saved on the site, but Brevo did not apply it for ${email}. Press “Sync Brevo” later to repair the list.`
            );
        }
        if (ok) loadBlocked();
        return ok;
    }, [openInfoModal, loadBlocked]);

    // Retire l'adresse de la liste d'envoi. Si la personne s'était désabonnée, on
    // la met en blocklist au lieu de la supprimer : effacer le contact effacerait
    // aussi la trace du désabonnement, et plus rien n'empêcherait de lui réécrire.
    const removeFromBrevo = useCallback((email, wasUnsubscribed) => {
        syncBrevo(wasUnsubscribed ? "unsubscribe" : "delete", email);
    }, [syncBrevo]);

    // Export active subscribers as a Brevo-ready CSV (unsubscribed contacts excluded).
    const exportCsv = useCallback(() => {
        const active = items.filter((it) => !it.unsubscribed);

        if (!active.length) {
            openInfoModal("Nothing to export", "There is no active subscriber to export.");
            return;
        }

        const rows = [...active].sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
        const csv = ["EMAIL,SUBSCRIBED_AT"]
            .concat(rows.map((it) => `${it.id},${it.createdAtMs ? new Date(it.createdAtMs).toISOString().slice(0, 10) : ""}`))
            .join("\r\n");

        // BOM keeps accented characters readable when the file is opened in Excel.
        const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = `newsletter-bethel-${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
    }, [items, openInfoModal]);

    // Compare les abonnés actifs du site avec la liste Brevo et ajoute ceux qui
    // y manquent (un envoi vers Brevo qui a échoué au moment de l'inscription).
    // Les adresses en blocklist Brevo ne sont jamais débloquées : signalées seulement.
    const [syncing, setSyncing] = useState(false);
    const syncAllToBrevo = useCallback(async () => {
        const emails = items.filter((it) => !it.unsubscribed).map((it) => it.id);
        setSyncing(true);
        try {
            const res = await fetch("/api/newsletter/sync", {
                method: "POST",
                headers: { "content-type": "application/json", ...(await adminAuthHeaders()) },
                body: JSON.stringify({ emails }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.ok) {
                openInfoModal("Sync failed", `Brevo did not answer correctly (${data.status || data.error || res.status}). Nothing was changed. Try again later.`);
                return;
            }
            const lines = [
                `Active on the site: ${data.siteActive}. In the Brevo list: ${data.brevoInList}.`,
                data.added.length
                    ? `Added to Brevo (${data.added.length}): ${data.added.join(", ")}`
                    : "Nobody was missing from Brevo ✓",
            ];
            if (data.failed.length) lines.push(`Could not add (${data.failed.length}): ${data.failed.join(", ")}`);
            if (data.blocked.length) lines.push(`Blocked by Brevo (unsubscribed there, or mailbox full or closed) but still active on the site (${data.blocked.length}): ${data.blocked.join(", ")}. They receive nothing.`);
            if (data.onlyInBrevo.length) lines.push(`In Brevo but not active on the site (${data.onlyInBrevo.length}): ${data.onlyInBrevo.join(", ")}. The weekly email skips them.`);
            const title = data.failed.length ? "Sync partly done" : "Brevo is in sync";
            if (!data.blocked.length) {
                openInfoModal(title, lines.join("\n\n"));
                return;
            }
            // Une désinscription faite dans Brevo dont le webhook n'est jamais
            // arrivé : proposer d'aligner le site, sans jamais débloquer Brevo.
            setModal({
                isOpen: true,
                title,
                message: lines.join("\n\n"),
                actions: [
                    { label: "Leave as is", variant: "secondary", onClick: () => setModal((p) => ({ ...p, isOpen: false })) },
                    {
                        label: `Mark ${data.blocked.length} unsubscribed`,
                        variant: "primary",
                        onClick: async () => {
                            setModal((p) => ({ ...p, isOpen: false }));
                            try {
                                await Promise.all(data.blocked.map((em) =>
                                    setDoc(doc(db, "newsletter", em), { unsubscribed: true, updatedAt: serverTimestamp() }, { merge: true })));
                            } catch (err) {
                                console.error(err);
                                openInfoModal("Action Failed", "Could not update the site.");
                            }
                        },
                    },
                ],
            });
        } catch (e) {
            console.error("Brevo sync error:", e);
            openInfoModal("Sync failed", "Network error. Nothing was changed.");
        } finally {
            if (mountedRef.current) setSyncing(false);
        }
    }, [items, openInfoModal]);

    const startNew = () => {
        setShowNew(true);
        setNewEmail("");
        setNewState("idle");
    };

    const cancelNew = () => {
        setShowNew(false);
        setNewState("idle");
    };

    const saveNew = async () => {
        const clean = safeStr(newEmail).trim().toLowerCase();

        if (!clean || !isValidEmail(clean)) {
            openInfoModal("Action Required", "Please enter a valid email address.");
            return;
        }

        setModal({
            isOpen: true,
            title: "Confirm Subscription",
            message: "Are you sure you want to add this new subscriber?",
            variant: "primary",
            onConfirm: async () => {
                setModal(m => ({ ...m, isOpen: false }));
                setNewState("saving");

                try {
                    const ref = doc(db, "newsletter", clean);
                    const snap = await getDoc(ref);
                    const prev = snap.exists() ? snap.data() || {} : {};
                    const createdAt = prev.createdAt || prev.subscribedAt || serverTimestamp();

                    // Ajouter une adresse connue mais désabonnée la réactive :
                    // Brevo la réactive aussi (route subscribe), le site doit suivre.
                    await setDoc(
                        ref,
                        {
                            email: clean,
                            createdAt,
                            updatedAt: serverTimestamp(),
                            unsubscribed: false,
                        },
                        { merge: true }
                    );

                    syncBrevo("subscribe", clean);

                    if (!mountedRef.current) return;
                    setNewState("saved");
                    setTimeout(() => {
                        if (!mountedRef.current) return;
                        setShowNew(false);
                        setExpandedIds((prevSet) => {
                            const next = new Set(prevSet);
                            next.add(clean);
                            return next;
                        });
                        setNewState("idle");
                    }, 900);
                } catch (err) {
                    console.error(err);
                    if (!mountedRef.current) return;
                    setNewState("error");
                    openInfoModal("Save Error", "Could not save email.");
                }
            }
        });
    };

    const changeDraft = (id, value) => {
        setDraftsById((prev) => ({ ...prev, [id]: value }));
    };

    const saveOne = async (id) => {
        const key = safeStr(id).trim();
        if (!key) return;

        const curDraft = safeStr(draftsById[key] ?? key).trim();
        const clean = curDraft.toLowerCase();

        if (!clean || !isValidEmail(clean)) {
            openInfoModal("Action Required", "Please enter a valid email address.");
            return;
        }

        if (clean !== key.toLowerCase()) {
            setModal({
                isOpen: true,
                title: "Change Email",
                message: `You changed the email. This will create/update: ${clean} and delete the old one: ${key}. Continue?`,
                onConfirm: () => {
                    setModal({ isOpen: false });
                    executeSaveOne(id, clean, key);
                }
            });
            return;
        }

        setModal({
            isOpen: true,
            title: "Confirm Modification",
            message: "Are you sure you want to save these modifications?",
            variant: "primary",
            onConfirm: () => {
                setModal({ isOpen: false });
                executeSaveOne(id, clean, key);
            }
        });
    };

    const executeSaveOne = async (id, clean, key) => {
        setSaveStateById((m) => ({ ...m, [key]: "saving" }));

        try {
            const oldRef = doc(db, "newsletter", key);
            const oldSnap = await getDoc(oldRef);
            const oldData = oldSnap.exists() ? oldSnap.data() || {} : {};
            const createdAt = oldData.createdAt || oldData.subscribedAt || serverTimestamp();

            await setDoc(
                doc(db, "newsletter", clean),
                { email: clean, createdAt, updatedAt: serverTimestamp() },
                { merge: true }
            );

            syncBrevo("subscribe", clean);

            if (clean !== key) {
                await deleteDoc(doc(db, "newsletter", key));
                removeFromBrevo(key, !!oldData.unsubscribed);
            }

            if (!mountedRef.current) return;

            if (clean !== key) {
                setDraftsById((prev) => {
                    const next = { ...prev };
                    next[key] = key;
                    return next;
                });

                setExpandedIds((prev) => {
                    const next = new Set(prev);
                    next.add(clean);
                    return next;
                });

                setSaveStateById((m) => ({ ...m, [key]: "idle" }));
                setTransientState(clean, "saved");
            } else {
                setTransientState(key, "saved");
            }
        } catch (err) {
            console.error(err);
            if (!mountedRef.current) return;
            setSaveStateById((m) => ({ ...m, [key]: "error" }));
            openInfoModal("Save Error", "Could not save email.");
        }
    };

    const deleteOne = async (id) => {
        const key = safeStr(id).trim();
        if (!key) return;

        const wasUnsubscribed = !!items.find((it) => it.id === key)?.unsubscribed;

        setModal({
            isOpen: true,
            title: "Delete Subscriber",
            message: `Are you sure you want to delete ${key} from the newsletter list?`,
            onConfirm: async () => {
                setModal({ isOpen: false });
                setSaveStateById((m) => ({ ...m, [key]: "saving" }));

                try {
                    await deleteDoc(doc(db, "newsletter", key));
                    removeFromBrevo(key, wasUnsubscribed);

                    if (!mountedRef.current) return;
                    setDraftsById((prev) => {
                        const next = { ...prev };
                        delete next[key];
                        return next;
                    });
                    setExpandedIds((prev) => {
                        const next = new Set(prev);
                        next.delete(key);
                        return next;
                    });
                    setSaveStateById((prev) => {
                        const next = { ...prev };
                        delete next[key];
                        return next;
                    });
                } catch (err) {
                    console.error(err);
                    if (!mountedRef.current) return;
                    setSaveStateById((m) => ({ ...m, [key]: "error" }));
                    openInfoModal("Action Failed", "Could not delete email.");
                }
            }
        });
    };

    const resubscribeOne = async (id) => {
        const key = safeStr(id).trim();
        if (!key) return;

        setModal({
            isOpen: true,
            title: "Confirm Resubscribe",
            message: "Are you sure you want to resubscribe this email?",
            variant: "primary",
            onConfirm: async () => {
                setModal(m => ({ ...m, isOpen: false }));
                setSaveStateById((m) => ({ ...m, [key]: "saving" }));

                try {
                    await setDoc(doc(db, "newsletter", key), { unsubscribed: false, updatedAt: serverTimestamp() }, { merge: true });
                    syncBrevo("resubscribe", key);
                    
                    if (!mountedRef.current) return;
                    setTransientState(key, "saved");
                } catch (err) {
                    console.error(err);
                    if (!mountedRef.current) return;
                    setSaveStateById((m) => ({ ...m, [key]: "error" }));
                    openInfoModal("Action Failed", "Could not resubscribe.");
                }
            }
        });
    };

    return (
        <div className="adminFullPage">
            <div className="adminFullTop">
                <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", minHeight: 40 }}>
                    <h2 className="adminTitle" style={{ margin: 0, lineHeight: 1 }}>Newsletter</h2>
                    <span role="status" style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "4px 8px", fontSize: 13, color: "rgba(10, 42, 67, 0.6)", fontWeight: 600 }}>
                        {loading ? "Loading…" : (
                            <>
                                <span style={{ whiteSpace: "nowrap" }}>{subscriptionCounts.active} active</span>
                                <span aria-hidden="true">·</span>
                                {subscriptionCounts.blocked > 0 ? (
                                    <>
                                        <span style={{ whiteSpace: "nowrap", color: "#b45309" }} title="Active on the site, but Brevo no longer sends to them (unsubscribed there, or mailbox full or closed)">{subscriptionCounts.blocked} blocked by Brevo</span>
                                        <span aria-hidden="true">·</span>
                                    </>
                                ) : null}
                                <span style={{ whiteSpace: "nowrap" }}>{subscriptionCounts.unsubscribed} unsubscribed</span>
                                <span aria-hidden="true">·</span>
                                <span style={{ whiteSpace: "nowrap" }}>{subscriptionCounts.total} total</span>
                                {blockedEmails === "error" ? <span style={{ color: "#b45309" }}>Brevo did not answer: blocked addresses not deducted</span> : null}
                            </>
                        )}
                    </span>
                </div>
                <div className="adminActions">
                    <select
                        className="adminSelect"
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value)}
                        aria-label="Sort subscribers"
                    >
                        <option value="date-desc">Newest first</option>
                        <option value="date-asc">Oldest first</option>
                        <option value="az">Alphabetical</option>
                    </select>

                    <button className="adminBtn" type="button" onClick={exportCsv} disabled={loading || !items.length} title="Export active subscribers as CSV">
                        <span className="adminBtnIcon" aria-hidden="true">
                            <IconDownload />
                        </span>
                        Export CSV
                    </button>

                    <button className="adminBtn" type="button" onClick={syncAllToBrevo} disabled={loading || syncing || !items.length} title="Add to Brevo every active subscriber that is missing there">
                        <span className="adminBtnIcon" aria-hidden="true">
                            <IconUndo />
                        </span>
                        {syncing ? "Syncing..." : "Sync Brevo"}
                    </button>

                    <button className="adminBtn adminBtn--new" type="button" onClick={startNew} disabled={loading || showNew}>
                        <span className="adminBtnIcon" aria-hidden="true">
                            <IconPlus />
                        </span>
                        New
                    </button>
                </div>

                <AdminSearch
                    value={searchQuery}
                    onChange={setSearchQuery}
                    placeholder="Search"
                />
            </div>

            {loading ? <div className="adminSkeleton" /> : null}

            {!loading ? (
                <div className="adminFullContent">
                    {showNew ? (
                        <div>
                            <NewSubscriberCard
                                email={newEmail}
                                setEmail={setNewEmail}
                                saveState={newState}
                                onCancel={cancelNew}
                                onSave={saveNew}
                            />
                        </div>
                    ) : null}


                    <div className="adminFullList">
                        {paginatedItems.map((it) => (
                            <SubscriberCard
                                key={it.id}
                                item={it}
                                blocked={isBlocked(it)}
                                expanded={expandedIds.has(it.id)}
                                draftEmail={safeStr(draftsById[it.id] ?? it.id)}
                                saveState={saveStateById[it.id] || "idle"}
                                onToggle={toggleExpand}
                                onChange={changeDraft}
                                onSave={saveOne}
                                onDelete={deleteOne}
                                onResubscribe={resubscribeOne}
                            />
                        ))}

                        {!items.length && !showNew ? <div className="adminEmpty">No subscribers. Click “New”.</div> : null}
                    </div>

                    <div className="adminPaginationFooter">
                        <PaginationControls
                            page={page}
                            totalPages={totalPages}
                            onNext={nextPage}
                            onPrev={prevPage}
                            onPageSet={setPage}
                        />
                    </div>

                    <ConfirmModal
                        isOpen={modal.isOpen}
                        title={modal.title}
                        message={modal.message}
                        variant={modal.variant}
                        actions={modal.actions}
                        onConfirm={modal.onConfirm}
                        onCancel={() => setModal({ ...modal, isOpen: false })}
                    />
                </div>
            ) : null}
        </div>
    );
}