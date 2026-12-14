import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog"
import { Field, FieldGroup } from "@/components/ui/field"
import { Input, Textarea } from "@/components/ui/input"
import { notify } from "@/components/ui/toast"
import { t } from "@/lib/i18n"
import type { PartInfo } from "@/studio/info"
import { turnery } from "../bridge"
import { changedInfo, draftOf } from "./part-info-draft"

/**
 * 「零件信息…」: the part number, material and supplier of a part or assembly file, and the rest of what
 * the BOM and the component library read. Saved through set_info, so it is undoable, shows in the activity
 * and rebuilds nothing.
 */
export function PartInfoDialog({ path, name, info, onClose }: { path: string; name: string; info: PartInfo | undefined; onClose: () => void }) {
  // The values it opened with: only what differs from them is saved.
  const [start] = useState(() => draftOf(info))
  const [draft, setDraft] = useState(start)
  const [saving, setSaving] = useState(false)
  const set = (key: keyof typeof draft) => (value: string) => setDraft((d) => ({ ...d, [key]: value }))

  const save = async () => {
    const change = changedInfo(start, draft)
    if (!Object.keys(change).length) return onClose()
    setSaving(true)
    const r = await turnery.call("set_info", { path, info: change })
    setSaving(false)
    if (!r.ok) return notify.error(r.text.replace(/^✗ /, ""))
    onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="lg" className="sm:max-w-3xl">
        <DialogHeader title={t(`「${name}」的零件信息`, `Part info of “${name}”`)} description={t("零件清单（BOM）会列出料号、材料和供应商；改它不会重建模型。", "The BOM lists the part number, material and supplier; changing them doesn’t rebuild the model.")} />
        <DialogBody>
          <FieldGroup className="sm:grid sm:grid-cols-2">
            <Field label={t("名称", "Title")}>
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
            <Field className="sm:col-span-2" label={t("说明", "Description")}>
              <Textarea className="field-sizing-fixed overflow-y-auto" value={draft.description} onChange={(e) => set("description")(e.target.value)} />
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
