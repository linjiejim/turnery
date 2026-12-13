// Which templates a pull request builds on the kernel (app/e2e/select.mjs → TURNERY_TEMPLATES in ci.yml).
import { describe, expect, it } from "vitest"
import { select } from "../../../e2e/select.mjs"

const templates = (...files: string[]) => select(files).templates

describe("the templates a pull request builds", () => {
  it("builds only the templates whose folders it changes", () => {
    expect(templates("templates/knob/knob.turnery.json")).toBe("knob")
    expect(templates("templates/spin-top/template.json", "templates/knob/preview.png", "templates/knob/knob.turnery.json")).toBe("knob,spin-top")
    // A template it deletes has nothing to build.
    expect(templates("templates/no-such-template/template.json")).toBe("none")
  })

  it("builds every template when it changes the kernel, the engine, the dependencies or the build tests", () => {
    for (const f of [
      "app/src/studio/kernel/node.ts",
      "app/src/studio/features/codegen.ts",
      "app/src/desktop/core/engine.ts",
      "app/src/lib/i18n.ts",
      "app/patches/replicad+1.2.1.patch",
      "app/package-lock.json",
      "app/src/tests/unit/templates-build-3.test.ts",
      "app/src/tests/unit/template-builds.ts",
      ".github/workflows/ci.yml",
    ]) {
      expect(templates(f, "templates/knob/knob.turnery.json"), f).toBe("all")
    }
  })

  it("builds every template when it changes a file in templates/ outside any template", () => {
    expect(templates("templates/README.md")).toBe("all")
  })

  it("builds none when it only changes lessons, pages, interface components or the renderer", () => {
    expect(templates("app/src/content/lessons/revolve.tsx", "app/src/routes/home.tsx", "app/src/components/viewport.tsx", "app/src/three/materials.ts")).toBe("none")
  })

  it("builds every template on a full run, and says nothing when the app isn't checked", () => {
    expect(select(["docs/deploy.md"], { full: true }).templates).toBe("all")
    expect(select(["docs/deploy.md"])).toEqual({ app: false })
  })
})
