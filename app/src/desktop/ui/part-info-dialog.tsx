import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog"
import { Field, FieldGroup } from "@/components/ui/field"
import { Input, Textarea } from "@/components/ui/input"
import { notify } from "@/components/ui/toast"
import { t } from "@/lib/i18n"
import type { PartInfo } from "@/studio/info"
import { turnery } from "../bridge"

/** Tags are typed as a comma-separated line (Chinese comma too). */
const splitTags = (line: string) => line.split(/[,，]/).map((s) => s.trim()).filter(Boolean)

/**
 * 「零件信息…」: the part number, material and supplier of a part or assembly file, and the rest of what
 * the BOM and the component library read. Saved through set_info, so it is undoable, shows in the activity
 * and rebuilds nothing.
 */
export function PartInfoDialog({ path, name, info, onClose }: { path: string; name: string; info: PartInfo | undefined; onClose: () => void }) {
  const [draft, setDraft] = useState({
    title: info?.title ?? "",
    partNumber: info?.partNumber ?? "",
    material: info?.material ?? "",
    supplier: info?.supplier ?? "",
    category: info?.category ?? "",
    tags: (info?.tags ?? []).join(", "),
    description: info?.description ?? "",
  })
  const [saving, setSaving] = useState(false)
  const set = (key: keyof typeof draft) => (value: string) => setDraft((d) => ({ ...d, [key]: value }))
  const blank = (v: string) => (v.trim() ? v.trim() : null)

  const save = async () => {
    setSaving(true)
    const tags = splitTags(draft.tags)
    const r = await turnery.call("set_info", {
      path,
      info: {
        title: blank(draft.title),
        partNumber: blank(draft.partNumber),
        material: blank(draft.material),
        supplier: blank(draft.supplier),
        category: blank(draft.category),
        tags: tags.length ? tags : null,
        description: blank(draft.description),
      },
    })
    setSaving(false)
    if (!r.ok) return notify.error(r.text.replace(/^✗ /, ""))
    onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="md">
        <DialogHeader title={t(`「${name}」的零件信息`, `Part info of “${name}”`)} description={t("零件清单（BOM）会列出料号、材料和供应商；改它不会重建模型。", "The BOM lists the part number, material and supplier; changing them doesn’t rebuild the model.")} />
        <DialogBody>
          <FieldGroup>
            <Field label={t("名称", "Title")} hint={t("不填就用文件名", "Leave blank to use the file name")}>
              <Input value={draft.title} onChange={(e) => set("title")(e.target.value)} placeholder={name} />
            </Field>
            <Field label={t("料号", "Part number")}>
              <Input value={draft.partNumber} onChange={(e) => set("partNumber")(e.target.value)} spellCheck={false} />
            </Field>
            <Field label={t("材料", "Material")}>
              <Input value={draft.material} onChange={(e) => set("material")(e.target.value)} placeholder={t("例如 PLA、6061-T6", "e.g. PLA, 6061-T6")} />
            </Field>
            <Field label={t("供应商", "Supplier")}>
              <Input value={draft.supplier} onChange={(e) => set("supplier")(e.target.value)} />
            </Field>
            <Field label={t("分类", "Category")} hint={t("元件库按它归类，例如 电机、支架", "The component library groups by it, e.g. motors, brackets")}>
              <Input value={draft.category} onChange={(e) => set("category")(e.target.value)} />
            </Field>
            <Field label={t("标签", "Tags")} hint={t("用逗号分隔", "Separated by commas")}>
              <Input value={draft.tags} onChange={(e) => set("tags")(e.target.value)} />
            </Field>
            <Field label={t("说明", "Description")}>
              <Textarea value={draft.description} onChange={(e) => set("description")(e.target.value)} />
            </Field>
          </FieldGroup>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t("取消", "Cancel")}
          </Button>
          <Button variant="primary" loading={saving} onClick={() => void save()}>
            {t("保存", "Save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
