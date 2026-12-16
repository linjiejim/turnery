import { useEffect, useMemo, useRef, useState } from "react"
import { Box } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog"
import { Field } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { notify } from "@/components/ui/toast"
import { t } from "@/lib/i18n"
import { turnery } from "../bridge"
import { STANDARD, STANDARD_TYPE_NAMES, type LibraryList, type LibraryListItem } from "../core/library"
import type { DocState } from "../core/protocol"

const ALL = "all"
/** Pictures already fetched this time the dialog is open (a component saved again has a new one). */
const pictures = new Map<string, string | null>()

const standardName = (type: keyof typeof STANDARD_TYPE_NAMES) => t(STANDARD_TYPE_NAMES[type].zh, STANDARD_TYPE_NAMES[type].en)
const HEADS: Record<string, { zh: string; en: string }> = {
  socket: { zh: "内六角圆柱头", en: "Socket head" },
  button: { zh: "内六角半圆头", en: "Button head" },
  flat: { zh: "内六角沉头", en: "Flat head" },
  pan: { zh: "十字盘头", en: "Pan head" },
}

function Thumb({ item }: { item: LibraryListItem }) {
  const [src, setSrc] = useState<string | null>(pictures.get(item.id) ?? null)
  useEffect(() => {
    if (!item.preview || pictures.has(item.id)) return
    let alive = true
    void turnery.call("library_preview", { id: item.id }).then((r) => {
      const image = r.ok ? (JSON.parse(r.text) as { image: string | null }).image : null
      pictures.set(item.id, image)
      if (alive) setSrc(image)
    })
    return () => {
      alive = false
    }
  }, [item.id, item.preview])
  return (
    <span className="grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-sm border bg-scene">
      {src ? <img src={src} alt="" className="size-full object-contain" /> : <Box className="size-6 text-faint-foreground" aria-hidden />}
    </span>
  )
}

/** 「从元件库…」: components saved in the library and the standard parts, to put in the open assembly. */
export function LibraryDialog({ doc, onClose }: { doc: DocState; onClose: () => void }) {
  const [query, setQuery] = useState("")
  const [category, setCategory] = useState(ALL)
  const [list, setList] = useState<LibraryList | null>(null)
  const [standardId, setStandardId] = useState<string | null>(null)
  const [choice, setChoice] = useState({ size: "M3", head: "socket", length: "10" })
  const [busy, setBusy] = useState(false)
  const latest = useRef(0)

  useEffect(() => {
    pictures.clear()
  }, [])

  useEffect(() => {
    const mine = ++latest.current
    const timer = setTimeout(() => {
      void turnery.call("library_list", { ...(query.trim() ? { query: query.trim() } : {}), ...(category !== ALL ? { category } : {}) }).then((r) => {
        if (mine === latest.current && r.ok) setList(JSON.parse(r.text) as LibraryList)
      })
    }, 150)
    return () => clearTimeout(timer)
  }, [query, category])

  const categories = useMemo(
    () => [{ value: ALL, label: t("全部分类", "All categories") }, { value: STANDARD, label: t("标准件", "Standard parts") }, ...(list?.categories ?? []).map((c) => ({ value: c, label: c }))],
    [list?.categories],
  )

  const insert = async (id: string, std?: { size: string; head?: string; length?: number }) => {
    setBusy(true)
    const r = await turnery.call("library_insert", { id, ...(std ? { standard: std } : {}) }, doc.path)
    setBusy(false)
    if (!r.ok) return notify.error(r.text.replace(/^✗ /, ""))
    notify.success(r.text.split("\n")[0])
    onClose()
  }

  const standard = list?.items.find((item) => item.id === standardId)
  const kind = standard?.standard
  // By where they are kept: the standard parts, the local library, added folders, each shared space's library (#177).
  const groups = useMemo(() => {
    const out: { key: string; label: string; space: boolean; items: LibraryListItem[] }[] = []
    for (const item of list?.items ?? []) {
      const key = item.standard ? STANDARD : (item.library ?? "")
      let g = out.find((x) => x.key === key)
      if (!g) {
        const place = list?.places.find((p) => p.path === item.library)
        const label = item.standard ? t("标准件", "Standard parts") : !place || place.local ? t("本机元件库", "Local library") : place.space ? t(`空间「${place.label}」`, `Space “${place.label}”`) : place.label
        g = { key, label, space: Boolean(place?.space), items: [] }
        out.push(g)
      }
      g.items.push(item)
    }
    return out
  }, [list])
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="lg" className="h-[30rem] sm:max-w-4xl">
        <DialogHeader title={t("从元件库放进装配", "Add from the component library")} description={t("元件会拷一份到项目的 lib/ 文件夹", "A copy of the component goes into the project’s lib/ folder")} />
        <div className="flex shrink-0 gap-2 px-5 py-2">
          <Input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("搜名称、料号、标签", "Search name, part number, tags")} aria-label={t("搜元件", "Search components")} />
          <Select className="w-40 shrink-0" options={categories} value={category} onValueChange={setCategory} aria-label={t("分类", "Category")} />
        </div>
        <DialogBody>
          {list && !list.items.length && <p className="grid place-items-center py-10 text-body text-muted-foreground">{t("没有匹配的元件。在文件的 ⋯ 菜单里「存到元件库…」就能攒起来。", "Nothing matches. Use “Save to the library…” in a file’s ⋯ menu to build it up.")}</p>}
          {groups.map((g) => (
            <section key={g.key} aria-label={g.label} className="mb-3 last:mb-0">
              {(groups.length > 1 || g.space) && <h3 className="px-1.5 pb-1 text-caption text-faint-foreground">{g.label}</h3>}
              <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,11rem),1fr))] gap-2">
                {g.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={busy}
                    onClick={() => (item.standard ? setStandardId(item.id) : void insert(item.id))}
                    className="group flex min-w-0 flex-col gap-1.5 rounded-md p-1.5 text-left outline-none transition-colors duration-(--duration-fast) hover:bg-accent aria-pressed:bg-selected focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                    aria-pressed={item.standard ? standard?.id === item.id : undefined}
                  >
                    <Thumb item={item} />
                    <span className="w-full truncate px-0.5 text-body font-medium">{item.standard ? standardName(item.standard.type) : item.title}</span>
                    <span className="w-full truncate px-0.5 text-caption text-faint-foreground">
                      {item.standard ? t("标准件", "Standard") : [item.partNumber, item.category].filter(Boolean).join(" · ") || (item.kind === "assembly" ? t("装配", "Assembly") : t("零件", "Part"))}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </DialogBody>
        {standard && kind && (
          <DialogFooter className="flex-wrap items-end justify-start gap-3 border-t py-3">
            <Field label={t("规格", "Size")}>
              <Select className="w-24" options={kind.sizes.map((s) => ({ value: s, label: s }))} value={choice.size} onValueChange={(size) => setChoice((c) => ({ ...c, size }))} />
            </Field>
            {kind.type === "screw" && (
              <>
                <Field label={t("头型", "Head")}>
                  <Select className="w-40" options={kind.heads.map((h) => ({ value: h, label: t(HEADS[h].zh, HEADS[h].en) }))} value={choice.head} onValueChange={(head) => setChoice((c) => ({ ...c, head }))} />
                </Field>
                <Field label={t("长度 mm", "Length mm")}>
                  <Select className="w-24" options={kind.lengths.map((l) => ({ value: String(l), label: String(l) }))} value={choice.length} onValueChange={(length) => setChoice((c) => ({ ...c, length }))} />
                </Field>
              </>
            )}
            <Button
              className="ml-auto"
              variant="primary"
              loading={busy}
              onClick={() => void insert(standard.id, { size: choice.size, ...(kind.type === "screw" ? { head: choice.head, length: Number(choice.length) } : {}) })}
            >
              {t(`放进装配：${standardName(kind.type)}`, `Add ${standardName(kind.type)}`)}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}
