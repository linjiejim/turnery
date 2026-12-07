import { ta } from "../../../lib/agent-lang"

// build123d's core has no threads (bd_warehouse does): the export keeps the plain cylinder.
export function thread(): string[] {
  return [
    ta(
      `# 螺纹：build123d 本身没有螺纹命令，导出时省略（可以用 bd_warehouse.thread 补上）`,
      `# Thread: build123d itself has no thread command, so the export leaves it out (bd_warehouse.thread can add it)`,
    ),
  ]
}
