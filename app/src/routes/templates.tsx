import { Link, useSearchParams } from "react-router"
import { Download, PencilRuler } from "lucide-react"
import { CodeBlock } from "@/components/code-block"
import { TemplateLibrary } from "@/components/template-grid"
import { Button } from "@/components/ui/button"
import { Page, PageHeader } from "@/components/ui/page"
import { StateView } from "@/components/ui/state"
import { locale, t } from "@/lib/i18n"
import { sourceUrl } from "@/lib/site"
import { templateShelf } from "@/desktop/core/templates"
import { siteTemplateCards, TEMPLATES_BASE } from "@/lib/site-templates"
import { useAsync } from "@/lib/use-async"

/** 模板: ready-made models to start from, in the workbench, the desktop app or an agent's hands. */
export function TemplatesPage() {
  const list = useAsync(siteTemplateCards, [])
  const guide = sourceUrl(locale === "en" ? "docs/dev/templates.en.md" : "docs/dev/templates.md")
  const [params, setParams] = useSearchParams()
  return (
    <Page width="wide">
      <PageHeader
        title={t("模板", "Templates")}
        info={t(
          "现成的参数化模型，每个都带着要求的尺寸和打印核对。在工作台里打开就能改参数，下载 .turnery 分享包在桌面版里打开，或者让 agent 从它开始改。",
          "Ready-made parametric models, each with its required dimensions and printing checks. Open one in the Workbench and change its parameters, download its .turnery package for the desktop app, or have your agent start from it.",
        )}
      />
      {list.error ? (
        <StateView kind="error" description={t("模板列表没加载出来。", "The template list didn't load.")} onRetry={list.retry} />
      ) : (
        <>
          {list.loading && (
            <div className="grid grid-cols-3 gap-3 max-lg:grid-cols-2 max-sm:grid-cols-1">
              {Array.from({ length: 3 }, (_, i) => (
                <div key={i} className="aspect-[4/3] rounded-lg border bg-sunken" />
              ))}
            </div>
          )}
          {list.data && (
            <TemplateLibrary
              items={list.data}
              shelf={templateShelf(params.get("category"))}
              onShelfChange={(shelf) => {
                const next = new URLSearchParams(params)
                if (shelf === "all") next.delete("category")
                else next.set("category", shelf)
                setParams(next, { replace: true })
              }}
              showTry
              actions={(x) => (
                <>
                  <Button asChild size="sm" variant="primary">
                    <Link to={`/studio?template=${x.id}`}>
                      <PencilRuler />
                      {t("在工作台打开", "Open in the Workbench")}
                    </Link>
                  </Button>
                  <Button asChild size="sm" variant="ghost">
                    <a href={`${TEMPLATES_BASE}/${x.packages[locale]}`} download>
                      <Download />
                      {t("下载 .turnery", "Download .turnery")}
                    </a>
                  </Button>
                </>
              )}
            />
          )}
        </>
      )}

      <section className="mt-10 max-w-[44rem]">
        <h2 className="text-heading font-semibold">{t("让 agent 从模板开始", "Have your agent start from one")}</h2>
        <p className="mt-2 text-body text-muted-foreground">
          {t(
            "桌面版自带这些模板。接好 agent 以后，直接说从哪个模板开始、要改成什么样，agent 会把模板复制成一个新项目再改：",
            "The desktop app carries these templates. With your agent connected, say which one to start from and what to change; it copies the template into a new project and changes that:",
          )}
        </p>
        <CodeBlock code={t("用 turnery 从模板 knob 开始，把它改成适合 6.35 mm 的轴，做完核对一遍。", "Use turnery to start from the knob template, make it fit a 6.35 mm shaft, and check it when you're done.")} className="mt-3" />
        <p className="mt-3 text-body text-muted-foreground">
          {t("下载的 .turnery 文件在桌面版里双击就能打开，同样是一个新项目。", "A downloaded .turnery file opens in the desktop app with a double-click, also as a new project.")}{" "}
          <Link to="/desktop" className="font-medium text-foreground underline-offset-4 hover:underline">
            {t("了解桌面版", "About the desktop app")}
          </Link>
        </p>
      </section>

      <section className="mt-8 max-w-[44rem]">
        <h2 className="text-heading font-semibold">{t("投一个模板", "Contribute a template")}</h2>
        <p className="mt-2 text-body text-muted-foreground">
          {t(
            "做了一个别人也用得上的模型？模板是仓库 templates/ 下的一个文件夹：模型文件、一张预览图和一份 template.json。提一个 pull request，或者把 .turnery 文件附在 issue 里。",
            "Made a model others could use? A template is a folder under templates/ in the repository: the model's files, a preview picture and a template.json. Open a pull request, or attach the .turnery file to an issue.",
          )}{" "}
          {guide && (
            <a href={guide} target="_blank" rel="noopener noreferrer" className="font-medium text-foreground underline-offset-4 hover:underline">
              {t("怎么做模板", "How to make one")}
            </a>
          )}
        </p>
      </section>
    </Page>
  )
}
