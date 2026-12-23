import { describe, expect, it } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { Markdown } from "@/studio/ui/markdown"

const html = (text: string) => renderToStaticMarkup(<Markdown text={text} onFile={() => {}} className="text-body" />)

describe("paths in an answer", () => {
  it("become one link each: a path in backticks inside a link stays code", () => {
    const out = html("[`/Users/me/a/b.3mf`](/Users/me/a/b.3mf) and `/Users/me/a/c.3mf`")
    expect(out.match(/<a /g)).toHaveLength(2)
    expect(out).toContain('href="/Users/me/a/b.3mf"')
    expect(out).toContain('href="/Users/me/a/c.3mf"')
  })

  it("keep file:// links, and web links stay web links", () => {
    expect(html("[box](file:///Users/me/box.3mf)")).toContain('href="/Users/me/box.3mf"')
    expect(html("[site](https://turnery.app)")).toContain('target="_blank"')
  })

  it("aren't links without a handler (the website)", () => {
    expect(renderToStaticMarkup(<Markdown text="`/Users/me/a/b.3mf`" />)).not.toContain("<a ")
  })

  it("never loads a picture from an address in an answer: it is a link to click", () => {
    const html = renderToStaticMarkup(<Markdown text="看 ![图](https://example.com/a.png?q=chat)" />)
    expect(html).not.toContain("<img")
    expect(html).toContain('href="https://example.com/a.png?q=chat"')
  })
})
