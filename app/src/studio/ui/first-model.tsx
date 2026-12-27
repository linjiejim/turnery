import * as React from "react"
import { Play, X } from "lucide-react"
import { Button, IconButton } from "@/components/ui/button"
import { siteTemplateCards } from "@/lib/site-templates"
import { locale, t } from "@/lib/i18n"
import { useAsync } from "@/lib/use-async"

/** The finished part a first visitor is offered: it has checks, two bodies, and every kind of step. */
const FIRST_MODEL = "sensor-enclosure"

/** One template of the site's library, once its list is there. */
function useTemplate(id: string) {
  const { data } = useAsync(siteTemplateCards, [])
  return data?.find((x) => x.id === id) ?? null
}

/** An empty part's first offer: a finished model to look into, with its picture. Nothing while the list loads. */
export function FirstModel({ onOpen }: { onOpen: (id: string) => Promise<void> }) {
  const model = useTemplate(FIRST_MODEL)
  const [opening, setOpening] = React.useState(false)
  if (!model) return null
  return (
    <button
      type="button"
      disabled={opening}
      onClick={() => {
        setOpening(true)
        void onOpen(model.id).finally(() => setOpening(false))
      }}
      className="flex w-full items-center gap-3 overflow-hidden rounded-lg border text-left transition-colors duration-(--duration-fast) hover:border-input hover:bg-accent/40 disabled:opacity-60"
    >
      <span className="aspect-[4/3] w-28 shrink-0 border-r bg-scene">
        <img src={model.image} alt="" className="size-full object-contain" />
      </span>
      <span className="min-w-0 py-2 pr-3">
        <span className="block text-body font-semibold">{opening ? t("正在打开…", "Opening…") : t(`打开做好的「${model.title.zh}」`, `Open a finished ${model.title.en.toLowerCase()}`)}</span>
        <span className="mt-0.5 block text-small text-muted-foreground">{t("回放每一步，改个数看看", "Replay every step, change a number")}</span>
      </span>
    </button>
  )
}

/** A template just opened: the one change worth trying first (its own words), and its replay. */
export function TryIt({ id, onReplay, onClose }: { id: string; onReplay: () => void; onClose: () => void }) {
  const model = useTemplate(id)
  if (!model) return null
  return (
    <section aria-label={t("试一试", "Try it")} className="flex shrink-0 items-start gap-2 border-b bg-sunken py-3 pr-2 pl-4">
      <div className="min-w-0 flex-1">
        <p className="text-body">
          <span className="font-semibold">{t("试试：", "Try this: ")}</span>
          {model.try[locale]}
        </p>
        <Button size="sm" variant="secondary" className="mt-2" onClick={onReplay}>
          <Play />
          {t("回放建模过程", "Replay how it was built")}
        </Button>
      </div>
      <IconButton label={t("关闭提示", "Close this tip")} size="icon-sm" onClick={onClose}>
        <X />
      </IconButton>
    </section>
  )
}
