import * as React from "react"
import { turnery } from "./bridge"
import type { UpdateStatus } from "./core/protocol"

/** Where the self-update is (UpdateStatus), kept current. */
export function useUpdateStatus() {
  const [status, setStatus] = React.useState<UpdateStatus>({ phase: "idle" })
  React.useEffect(() => {
    let alive = true
    const off = turnery.onUpdate(setStatus)
    void turnery.update().then((s) => alive && setStatus(s))
    return () => {
      alive = false
      off()
    }
  }, [])
  return status
}
