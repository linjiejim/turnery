import { CircleCheck, ListOrdered, MessageSquareText } from "lucide-react"
import { CopyButton } from "@/components/ui/copy-button"
import { t } from "@/lib/i18n"

/**
 * 思路卡: what a played lesson or teardown leaves you with, in place of a quiz
 * (docs/specs/2026-11-30-lesson-playback.md → 形式): the order the part is built in, how to ask an
 * agent for it, and what to check in what comes back.
 */
export type Idea = {
  /** The order, one sentence per step. */
  order: string[]
  /** Words to give an agent: sizes and constraints included, ready to paste. */
  prompt: string
  /** What to check in the result. */
  check: string[]
}

export function IdeaCard({ idea, children }: { idea: Idea; children?: React.ReactNode }) {
  return (
    <section aria-label={t("思路卡", "Idea card")} className="space-y-6">
      <div>
        <h2 className="text-title font-semibold">{t("思路卡", "Idea card")}</h2>
        <p className="mt-1 text-body text-muted-foreground">{t("不用会亲手建：看懂顺序，说得清要求，判得出对错。", "You don't need to build it by hand: follow the order, say what you need, tell right from wrong.")}</p>
      </div>
      <div>
        <h3 className="flex items-center gap-2 text-heading font-semibold [&_svg]:size-4 [&_svg]:text-primary">
          <ListOrdered />
          {t("建模顺序", "Build order")}
        </h3>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-body marker:text-faint-foreground">
          {idea.order.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ol>
      </div>
      <div>
        <div className="flex items-center gap-2">
          <h3 className="flex items-center gap-2 text-heading font-semibold [&_svg]:size-4 [&_svg]:text-primary">
            <MessageSquareText />
            {t("对 agent 这样说", "Ask an agent like this")}
          </h3>
          <CopyButton value={idea.prompt} className="ml-auto" />
        </div>
        <blockquote className="mt-2 rounded-lg border bg-sunken px-3 py-2.5 text-body whitespace-pre-line">{idea.prompt}</blockquote>
      </div>
      <div>
        <h3 className="flex items-center gap-2 text-heading font-semibold [&_svg]:size-4 [&_svg]:text-primary">
          <CircleCheck />
          {t("拿到结果验收", "Check what comes back")}
        </h3>
        <ul className="mt-2 space-y-1.5">
          {idea.check.map((x) => (
            <li key={x} className="flex gap-2 text-body">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />
              {x}
            </li>
          ))}
        </ul>
      </div>
      {children}
    </section>
  )
}
