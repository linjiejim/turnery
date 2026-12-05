// Pictures the person attaches to a message (a reference photo, a sketch, a screenshot): which
// files are taken, and how big they may be. They travel as data URLs: in the message (the model or
// the agent gets them), in the saved conversation, and over IPC.
import { t } from "@/lib/i18n"

/** A picture waiting in the input, or sent with a message. */
export type Attached = { id: string; url: string; mediaType: string; name: string }

/** Pictures per message. */
export const MAX_IMAGES = 6

/** What every model and agent here takes. */
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"]

/** The long side a picture is brought down to: enough to read a sketch's numbers, small to send and keep. */
export const MAX_SIDE = 1600

/** A picture this small (and no larger than MAX_SIDE) goes as it is. */
const KEEP_BYTES = 900_000

/** The size to draw at: w×h brought inside `max` on the long side, ratio kept. Null: it fits already. */
export function fitWithin(w: number, h: number, max = MAX_SIDE): { w: number; h: number } | null {
  if (w <= max && h <= max) return null
  const k = max / Math.max(w, h)
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }
}

/** The files that are pictures, and how many weren't. */
export function pictureFiles(files: Iterable<File> | ArrayLike<File>): { images: File[]; others: number } {
  const all = Array.from(files)
  const images = all.filter((f) => IMAGE_TYPES.includes(f.type))
  return { images, others: all.length - images.length }
}

/** A drag carries files (not text or a link): only then does the input offer to take a drop. */
export const draggingFiles = (types: readonly string[] | DOMStringList) => Array.from(types as ArrayLike<string>).includes("Files")

/** What the person is told when some of what they dropped or picked wasn't taken. */
export function refusedWords(others: number, overLimit: number) {
  const out: string[] = []
  if (others) out.push(t(`${others} 个文件不是图片（只收 PNG、JPEG、WebP、GIF）`, `${others === 1 ? "1 file isn’t" : `${others} files aren’t`} a picture (PNG, JPEG, WebP or GIF only)`))
  if (overLimit) out.push(t(`一条消息最多 ${MAX_IMAGES} 张图，多出的 ${overLimit} 张没有附上`, `A message takes up to ${MAX_IMAGES} pictures; ${overLimit} more ${overLimit === 1 ? "wasn’t" : "weren’t"} attached`))
  return out.join(t("；", "; "))
}

let seq = 0

const asDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error ?? new Error("read failed"))
    r.readAsDataURL(blob)
  })

/**
 * A picture file as it will be sent: as it is when it's small, else brought down to MAX_SIDE (a
 * screenshot stays PNG unless that's still large; a photo becomes JPEG on white).
 */
export async function readPicture(file: File): Promise<Attached> {
  const id = `img-${Date.now().toString(36)}-${++seq}`
  const name = file.name || t("粘贴的图片", "Pasted picture")
  const bitmap = await createImageBitmap(file)
  try {
    const fit = fitWithin(bitmap.width, bitmap.height)
    // Small enough and no larger than MAX_SIDE: as it is (a GIF keeps its frames). A large GIF is
    // drawn like the rest, which keeps its first frame: providers turn down pictures of several MB.
    if (!fit && file.size <= KEEP_BYTES) return { id, url: await asDataUrl(file), mediaType: file.type, name }
    const size = fit ?? { w: bitmap.width, h: bitmap.height }
    const canvas = document.createElement("canvas")
    canvas.width = size.w
    canvas.height = size.h
    const g = canvas.getContext("2d")
    if (!g) throw new Error("no 2d context")
    if (file.type === "image/png") {
      g.drawImage(bitmap, 0, 0, size.w, size.h)
      const png = canvas.toDataURL("image/png")
      if (png.length * 0.75 <= KEEP_BYTES) return { id, url: png, mediaType: "image/png", name }
    }
    // A photo, or a PNG still too large: JPEG, on white where it was see-through.
    g.globalCompositeOperation = "destination-over"
    g.fillStyle = "white"
    g.fillRect(0, 0, size.w, size.h)
    g.globalCompositeOperation = "source-over"
    g.drawImage(bitmap, 0, 0, size.w, size.h)
    return { id, url: canvas.toDataURL("image/jpeg", 0.85), mediaType: "image/jpeg", name }
  } finally {
    bitmap.close()
  }
}
