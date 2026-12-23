import * as React from "react"
import { Link } from "react-router"
import ReactMarkdown, { defaultUrlTransform, type Components, type UrlTransform } from "react-markdown"
import remarkGfm from "remark-gfm"
import { ConceptText } from "@/components/concept-term"
import { inApp } from "@/desktop/bridge"
import { t } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { codeFile, localFile } from "@/lib/file-links"
import { remarkTerms, termMentions, type MdNode } from "../md-terms"
import { CIRCLED_RE, circledNumber } from "../annotations"
import { closeOpen, splitBlocks } from "../md-blocks"

/** Paths on this site the assistant may cite; they open in a new tab so the model stays put. */
const SITE_PATH = /^\/(?:lesson|teardown|card|atlas|glossary)\/[A-Za-z0-9._-]+$/
// Not after "(" — that's already a Markdown link target.
const BARE_SITE_PATH = /(^|[\s（，。：、*])(\/(?:lesson|teardown|card|atlas|glossary)\/[A-Za-z0-9._-]+)/g

const linkClass = "font-medium text-primary underline decoration-primary/40 underline-offset-4"

/** Inside a link: a path in backticks there stays code, not a second link inside the first. */
const InLink = React.createContext(false)

function SiteLink({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <Link to={to} target="_blank" className={linkClass}>
      {children}
    </Link>
  )
}

function Anchor({ href, children }: { href?: string; children?: React.ReactNode }) {
  return (
    <InLink.Provider value>
      {href && SITE_PATH.test(href) ? (
        <SiteLink to={href}>{children}</SiteLink>
      ) : (
        <a href={href} target="_blank" rel="noopener noreferrer" className={linkClass}>
          {children}
        </a>
      )}
    </InLink.Provider>
  )
}

/** A file's path: the app shows it in its folder (Finder / Explorer), the website downloads it. Never opened here. */
function FileLink({ path, onFile, children, code = false }: { path: string; onFile: (path: string) => void; children: React.ReactNode; code?: boolean }) {
  return (
    <a
      href={path}
      title={inApp ? t(`在文件夹中显示：${path}`, `Show in folder: ${path}`) : t(`下载 ${path.split("/").pop()}`, `Download ${path.split("/").pop()}`)}
      className={code ? "rounded-sm bg-muted px-1 py-0.5 font-mono text-small text-primary underline decoration-primary/40 underline-offset-4" : linkClass}
      onClick={(e) => {
        e.preventDefault()
        onFile(path)
      }}
    >
      <InLink.Provider value>{children}</InLink.Provider>
    </a>
  )
}

function Code({ className, children, onFile }: { className?: string; children?: React.ReactNode; onFile?: (path: string) => void }) {
  const inLink = React.useContext(InLink)
  const text = String(children)
  // Fenced blocks carry a language class or a newline; everything else is inline.
  if (className || text.includes("\n")) return <code className="font-mono">{children}</code>
  if (SITE_PATH.test(text)) return <SiteLink to={text}>{text}</SiteLink>
  const file = onFile && !inLink ? codeFile(text) : null
  if (file && onFile)
    return (
      <FileLink path={file} onFile={onFile} code>
        {children}
      </FileLink>
    )
  return <code className="rounded-sm bg-muted px-1 py-0.5 font-mono text-small">{children}</code>
}

/** `file:` links survive (they become FileLinks); everything else as react-markdown cleans it. */
const keepFileUrls: UrlTransform = (url) => (/^file:\/\//i.test(url) ? url : defaultUrlTransform(url))

const base: Components = {
  p: ({ children }) => <p className="my-2 first:mt-0 last:mb-0">{children}</p>,
  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
  h1: ({ children }) => <h3 className="mt-3 mb-1 text-heading font-semibold first:mt-0">{children}</h3>,
  h2: ({ children }) => <h3 className="mt-3 mb-1 text-heading font-semibold first:mt-0">{children}</h3>,
  h3: ({ children }) => <h4 className="mt-3 mb-1 text-body font-semibold first:mt-0">{children}</h4>,
  h4: ({ children }) => <h4 className="mt-3 mb-1 text-body font-semibold first:mt-0">{children}</h4>,
  ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-5 first:mt-0 last:mb-0">{children}</ul>,
  ol: ({ children }) => <ol className="my-2 list-decimal space-y-1 pl-5 first:mt-0 last:mb-0">{children}</ol>,
  blockquote: ({ children }) => <blockquote className="my-2 border-l-2 pl-3 text-muted-foreground">{children}</blockquote>,
  hr: () => <hr className="my-3 border-t" />,
  a: ({ href, children }) => <Anchor href={href}>{children}</Anchor>,
  // Never fetched by itself: an address a model was talked into writing (a stranger's file can hold words for it) would carry the conversation away.
  img: ({ src, alt }) => (src ? <Anchor href={String(src)}>{alt || String(src)}</Anchor> : null),
  code: ({ className, children }) => <Code className={className}>{children}</Code>,
  pre: ({ children }) => <pre className="my-2 overflow-x-auto rounded-md border bg-muted p-3 text-small leading-relaxed">{children}</pre>,
  table: ({ children }) => (
    <div className="my-2 overflow-x-auto">
      <table className="w-full border-collapse text-small">{children}</table>
    </div>
  ),
  th: ({ children }) => <th className="border px-2 py-1 text-left font-semibold">{children}</th>,
  td: ({ children }) => <td className="border px-2 py-1 tabular">{children}</td>,
}

/** ①②… in prose become links to `#pin-N`, so a reply can point back at an annotation. */
function remarkPins() {
  const walk = (node: MdNode) => {
    if (!node.children || node.type === "link") return
    node.children = node.children.flatMap((c): MdNode[] => {
      if (c.type !== "text" || !c.value?.match(CIRCLED_RE)) {
        walk(c)
        return [c]
      }
      const out: MdNode[] = []
      let last = 0
      for (const m of c.value.matchAll(CIRCLED_RE)) {
        const at = m.index ?? 0
        if (at > last) out.push({ type: "text", value: c.value.slice(last, at) })
        out.push({ type: "link", url: `#pin-${circledNumber(m[0])}`, children: [{ type: "text", value: m[0] }] })
        last = at + m[0].length
      }
      if (last < c.value.length) out.push({ type: "text", value: c.value.slice(last) })
      return out
    })
  }
  return (tree: MdNode) => walk(tree)
}

/** Plugin lists by what they do, so finished blocks keep the same props while a reply streams. */
const PLUGINS = new Map<string, Plugins>()
function pluginsFor(pins: boolean, ids: string[]): Plugins {
  const key = `${pins ? 1 : 0}|${ids.join(",")}`
  let p = PLUGINS.get(key)
  if (!p) {
    p = [remarkGfm, ...(pins ? [remarkPins] : []), ...(ids.length ? [remarkTerms(ids)] : [])]
    PLUGINS.set(key, p)
  }
  return p
}

/**
 * The assistant's replies: Markdown (GFM) with the site's type and colours.
 * Raw HTML is not rendered. Bare lesson paths become links too; with `onPin`,
 * ①②… are buttons that show that annotation on the model. While `streaming`,
 * finished blocks stay put and only the last one re-renders.
 */
export function Markdown({
  text,
  onPin,
  onFile,
  streaming = false,
  terms = false,
  className = "text-reading",
}: {
  text: string
  onPin?: (n: number) => void
  /** Links and inline code that are paths on this computer call this instead of opening anything. */
  onFile?: (path: string) => void
  streaming?: boolean
  terms?: boolean
  /** The type size (default `text-reading`). */
  className?: string
}) {
  const blocks = React.useMemo(() => {
    const list = splitBlocks(text.replace(BARE_SITE_PATH, "$1[$2]($2)"))
    if (streaming && list.length) list[list.length - 1] = closeOpen(list[list.length - 1])
    return list
  }, [text, streaming])
  const termIds = React.useMemo(() => (terms ? termMentions(blocks) : blocks.map(() => [] as string[])), [blocks, terms])
  const components = React.useMemo<Components>(
    () =>
      onPin || terms || onFile
        ? {
            ...base,
            ...(onFile && {
              code: ({ className, children }) => (
                <Code className={className} onFile={onFile}>
                  {children}
                </Code>
              ),
            }),
            a: (props) => {
              const file = onFile ? localFile(props.href) : null
              if (file && onFile)
                return (
                  <FileLink path={file} onFile={onFile}>
                    {props.children}
                  </FileLink>
                )
              const term = props.href?.match(/^#term-(.+)$/)
              if (term) return <ConceptText id={term[1]}>{props.children}</ConceptText>
              const pin = onPin ? props.href?.match(/^#pin-(\d+)$/) : null
              if (!pin || !onPin) return <Anchor href={props.href}>{props.children}</Anchor>
              return (
                <button
                  type="button"
                  onClick={() => onPin(Number(pin[1]))}
                  className="mx-0.5 font-semibold text-primary underline decoration-primary/40 underline-offset-4"
                  aria-label={t(`在模型上显示备注 ${pin[1]}`, `Show note ${pin[1]} on the model`)}
                >
                  {props.children}
                </button>
              )
            },
          }
        : base,
    [onPin, terms, onFile],
  )
  return (
    <div className={cn(className, "break-words")}>
      {blocks.map((b, i) => (
        <Block key={i} source={b} plugins={pluginsFor(Boolean(onPin), termIds[i] ?? [])} components={components} urlTransform={onFile ? keepFileUrls : undefined} />
      ))}
    </div>
  )
}

type Plugins = NonNullable<React.ComponentProps<typeof ReactMarkdown>["remarkPlugins"]>

const Block = React.memo(function Block({ source, plugins, components, urlTransform }: { source: string; plugins: Plugins; components: Components; urlTransform?: UrlTransform }) {
  return (
    <ReactMarkdown remarkPlugins={plugins} components={components} urlTransform={urlTransform}>
      {source}
    </ReactMarkdown>
  )
})
