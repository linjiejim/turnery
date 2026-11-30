// The learning section (docs/specs/2026-11-30-learn-section.md): the contents hold everything that
// opens, once, in outline order; old addresses move; nothing in the app still links to them.
import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { CHAPTERS, chapterOfCode, codeHref, ELECTIVES, ITEMS, MAIN_LINE, MODELS, neighbours, STAGES, TOC_COUNTS } from "@/content/toc"
import { TRACKS } from "@/content/curriculum"
import { LESSONS } from "@/content/lessons"
import { CARDS } from "@/content/cards"
import { chapterId, learnPath, movedPath } from "@/lib/learn-paths"
import { chapterPageMeta, chapterPaths } from "@/lib/page-meta"

describe("目录", () => {
  it("一条主线四个阶段（T0、T1、T2+T3、T4），两个选修方向（T5、T6）", () => {
    expect(MAIN_LINE.map((s) => [s.n, s.chapters.map((c) => c.module.id.replace(/\.\d+$/, ""))[0]])).toEqual([
      [1, "M0"],
      [2, "M1"],
      [3, "M2"],
      [4, "M4"],
    ])
    expect(STAGES.find((s) => s.id === "assembly")!.chapters.map((c) => c.id)).toEqual(["2.1", "2.2", "2.3", "3.1", "3.2"])
    expect(ELECTIVES.map((s) => s.n)).toEqual([null, null])
    expect(ELECTIVES.map((s) => s.chapters[0].module.id)).toEqual(["M5.1", "M6.0"])
  })

  it("每个模块是一章，顺序和大纲一致，地址是去掉 M 的编号", () => {
    const modules = TRACKS.flatMap((tr) => tr.modules.map((m) => m.id))
    expect(CHAPTERS.map((c) => c.module.id)).toEqual(modules)
    for (const c of CHAPTERS) expect(c.to).toBe(`/learn/${chapterId(c.module.id)}`)
  })

  it("每节互动课、每张图文卡、每个拆解都在目录里，且只出现一次", () => {
    const tos = ITEMS.map((i) => i.to)
    expect(new Set(tos).size).toBe(tos.length)
    for (const l of LESSONS) expect(tos, l.id).toContain(learnPath.lesson(l.id))
    for (const c of CARDS) expect(tos, c.code).toContain(learnPath.card(c.code))
    for (const id of Object.keys(MODELS)) expect(tos, id).toContain(learnPath.teardown(id))
    expect(TOC_COUNTS).toEqual({ lessons: LESSONS.length, cards: CARDS.length, teardowns: Object.keys(MODELS).length })
  })

  it("章里按大纲顺序排；同一编号先互动课，再拆解，最后图文卡", () => {
    const rank = { lesson: 0, teardown: 1, card: 2 }
    for (const c of CHAPTERS) {
      const order = c.module.lessons.map((l) => l.id)
      for (let i = 1; i < c.items.length; i++) {
        const [a, b] = [c.items[i - 1], c.items[i]]
        const [ia, ib] = [order.indexOf(a.code), order.indexOf(b.code)]
        expect(ia, `${c.id}: ${a.code} before ${b.code}`).toBeLessThanOrEqual(ib)
        if (ia === ib) expect(rank[a.kind], `${c.id} ${a.code}: ${a.kind} before ${b.kind}`).toBeLessThanOrEqual(rank[b.kind])
      }
    }
    // 1.2.2: the revolve lesson, then the mug.
    const basics = CHAPTERS.find((c) => c.id === "1.2")!.items.map((i) => i.id)
    expect(basics.indexOf("mug")).toBe(basics.indexOf("revolve") + 1)
  })

  it("一节课覆盖几章时只列在第一章", () => {
    expect(CHAPTERS.find((c) => c.id === "1.1")!.items.map((i) => i.id)).toContain("sketch-to-solid")
    expect(CHAPTERS.find((c) => c.id === "1.2")!.items.map((i) => i.id)).not.toContain("sketch-to-solid")
  })

  it("没有课的编号列为在写，不会同时出现在课里", () => {
    for (const c of CHAPTERS) {
      for (const p of c.planned) expect(c.items.some((i) => i.code === p.code), `${p.code}`).toBe(false)
      const listed = new Set([...c.items.map((i) => i.code), ...c.planned.map((p) => p.code)])
      // Every outline code is either taught here, planned here, or taught by an item listed earlier.
      for (const l of c.module.lessons) if (!listed.has(l.id)) expect(ITEMS.some((i) => i.doneKeys.includes(l.id)), l.id).toBe(true)
    }
    expect(CHAPTERS.find((c) => c.id === "4.2")!.items).toEqual([])
  })

  it("综合项目放在阶段末尾：P3 在为制造而设计", () => {
    expect(STAGES.find((s) => s.id === "making")!.projects.map((p) => p.id)).toContain("P3")
    expect(STAGES.flatMap((s) => s.projects.map((p) => p.id)).sort()).toEqual(["P1", "P2", "P3", "P4", "P5", "P6"])
  })

  it("上一节、下一节跨章跨阶段，按目录顺序", () => {
    const first = ITEMS[0]
    expect(neighbours(first.to).prev).toBeUndefined()
    expect(neighbours(first.to).next).toBe(ITEMS[1])
    const lastOfStage1 = MAIN_LINE[0].chapters.at(-1)!.items.at(-1)!
    expect(neighbours(lastOfStage1.to).next).toBe(MAIN_LINE[1].chapters[0].items[0])
  })

  it("大纲编号链到所在章的锚点", () => {
    expect(codeHref("1.2.3")).toBe("/learn/1.2#1.2.3")
    expect(chapterOfCode("4.2.2")?.id).toBe("4.2")
    expect(codeHref("9.9.9")).toBe("/learn")
  })

  it("每章有标题和描述，预渲染列出每一章", () => {
    expect(chapterPaths()).toEqual(CHAPTERS.map((c) => c.to))
    for (const c of CHAPTERS) {
      const m = chapterPageMeta(c.id, "zh")!
      expect(m.title).toBe(`${c.module.title} · 学习`)
      expect(m.description.length).toBeLessThanOrEqual(112)
    }
  })
})

describe("旧地址", () => {
  it("搬到 /learn 下", () => {
    expect(movedPath("/lesson/revolve")).toBe("/learn/lesson/revolve")
    expect(movedPath("/card/1.1.4")).toBe("/learn/card/1.1.4")
    expect(movedPath("/teardown")).toBe("/learn/teardown")
    expect(movedPath("/teardown/")).toBe("/learn/teardown")
    expect(movedPath("/teardown/mug")).toBe("/learn/teardown/mug")
    expect(movedPath("/atlas")).toBe("/learn/atlas")
    expect(movedPath("/glossary")).toBe("/learn/glossary")
    expect(movedPath("/practice")).toBe("/learn")
    expect(movedPath("/learn")).toBeNull()
    expect(movedPath("/studio")).toBeNull()
    expect(movedPath("/learn/lesson/revolve")).toBeNull()
  })

  it("应用里不再链到旧地址", () => {
    const root = path.join(process.cwd(), "src")
    const files: string[] = []
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name)
        if (e.isDirectory()) {
          if (e.name !== "tests") walk(p)
        } else if (/\.(ts|tsx)$/.test(e.name)) files.push(p)
      }
    }
    walk(root)
    const old = /["'`](\/(?:lesson|card|teardown)\/|\/teardown["'`]|\/(?:atlas|glossary)["'`?#])/
    const allowed = new Set(["App.tsx", "learn-paths.ts"].map((f) => f))
    const hits = files.flatMap((f) =>
      allowed.has(path.basename(f))
        ? []
        : fs
            .readFileSync(f, "utf8")
            .split("\n")
            .flatMap((line, i) => (old.test(line) ? [`${path.relative(root, f)}:${i + 1}: ${line.trim()}`] : [])),
    )
    expect(hits).toEqual([])
  })
})
