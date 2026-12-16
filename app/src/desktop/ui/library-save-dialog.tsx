import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog"
import { Field, FieldGroup } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { notify } from "@/components/ui/toast"
import { t } from "@/lib/i18n"
import type { PartInfo } from "@/studio/info"
import { turnery } from "../bridge"
import type { LibraryList, LibraryPlace } from "../core/library"

const splitTags = (line: string) => line.split(/[,，]/).map((s) => s.trim()).filter(Boolean)
const ADD = "__add__"

/**
 * 「存到元件库…」: a part or assembly with everything it reads goes into a library, with the name,
 * category and tags it will be found by (taken from its part info, changed here for the library's copy).
 */
export function LibrarySaveDialog({ path, name, info, onClose }: { path: string; name: string; info: PartInfo | undefined; onClose: () => void }) {
  const [title, setTitle] = useState(info?.title ?? name)
  const [category, setCategory] = useState(info?.category ?? "")
  const [tags, setTags] = useState((info?.tags ?? []).join(", "))
  const [places, setPlaces] = useState<LibraryPlace[]>([])
  const [place, setPlace] = useState<string | undefined>(undefined)
  const [saving, setSaving] = useState(false)

  // A query nothing matches: only the places are wanted.
  const fetchPlaces = async () => {
    const r = await turnery.call("library_list", { query: "\u0000" })
    return r.ok ? (JSON.parse(r.text) as LibraryList).places : []
  }
  useEffect(() => {
    let alive = true
    void fetchPlaces().then((found) => {
      if (!alive) return
      setPlaces(found)
      setPlace(found[0]?.path)
    })
    return () => {
      alive = false
    }
  }, [])

  const choose = async (value: string) => {
    if (value !== ADD) return setPlace(value)
    const folder = await turnery.pickFolder()
    if (!folder) return
    const r = await turnery.call("library_folder", { path: folder })
    if (!r.ok) return notify.error(r.text.replace(/^✗ /, ""))
    setPlaces(await fetchPlaces())
    setPlace(folder)
  }

  const save = async () => {
    setSaving(true)
    const list = splitTags(tags)
    // Cleared fields go as null: they are cleared in the library's copy (the file in the project is not touched).
    const r = await turnery.call("library_store", { path, title: title.trim() || undefined, category: category.trim() || null, tags: list.length ? list : null, ...(place ? { place } : {}) })
    setSaving(false)
    if (!r.ok) return notify.error(r.text.replace(/^✗ /, ""))
    // The engine's answer is written for an agent (the id, the file count); the person only needs to know it is in.
    notify.success(t(`已存进元件库：${title.trim()}`, `Saved to the library: ${title.trim()}`))
    onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="lg">
        <DialogHeader title={t(`把「${name}」存到元件库`, `Save “${name}” to the library`)} description={t("连同它用到的文件；共享参数会写进各个文件里", "With the files it uses; shared parameters are written into each file")} />
        <DialogBody>
          <FieldGroup className="sm:grid sm:grid-cols-2">
            <Field className="sm:col-span-2" label={t("名字", "Name")}>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <Field label={t("分类", "Category")} hint={t("例如 电机、支架", "e.g. motors, brackets")}>
              <Input value={category} onChange={(e) => setCategory(e.target.value)} />
            </Field>
            <Field label={t("标签", "Tags")} hint={t("用逗号分隔", "Separated by commas")}>
              <Input value={tags} onChange={(e) => setTags(e.target.value)} />
            </Field>
            <Field className="sm:col-span-2" label={t("存到哪个库", "Library")}>
              <Select
                value={place}
                onValueChange={(v) => void choose(v)}
                options={[
                  ...places.filter((p) => !p.readOnly).map((p) => ({ value: p.path, label: p.local ? t("本机元件库", "Local library") : p.space ? t(`空间「${p.label}」（存完推送给空间里的人）`, `Space “${p.label}” (pushed to everyone in it)`) : p.label })),
                  { value: ADD, label: t("添加库文件夹…", "Add a library folder…") },
                ]}
              />
            </Field>
          </FieldGroup>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t("取消", "Cancel")}
          </Button>
          <Button variant="primary" loading={saving} disabled={!title.trim()} onClick={() => void save()}>
            {t("存进去", "Save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
